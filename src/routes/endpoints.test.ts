import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";
import { randomBytes } from "node:crypto";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import { resolveAndValidate } from "../lib/ssrf.js";

vi.mock("../lib/ssrf.js", () => ({
  resolveAndValidate: vi.fn(),
}));

let ownerId: string;
let userId: string;
let sessionAgent: ReturnType<typeof request.agent>;

beforeEach(async () => {
  const owner = await prisma.owner.create({
    data: {
      name: "Endpoint Test Owner",
    },
  });

  ownerId = owner.id;

  // Create a real Better Auth session.
  sessionAgent = request.agent(app);

  const signupResponse = await sessionAgent
    .post("/api/auth/sign-up/email")
    .set("Origin", "http://localhost:5173")
    .send({
      name: "Endpoint Test User",
      email: `endpoint-test-${randomBytes(8).toString("hex")}@example.com`,
      password: "Test-password-123!",
    });

  expect(signupResponse.status).toBe(200);

  userId = signupResponse.body.user.id;

  // Authorize the user for this workspace.
  await prisma.membership.create({
    data: {
      userId,
      ownerId,
      role: "OWNER",
    },
  });

  vi.mocked(resolveAndValidate).mockReset();

  vi.mocked(resolveAndValidate).mockResolvedValue([
    { address: "8.8.8.8", family: 4 },
  ]);
});

afterEach(async () => {
  if (ownerId) {
    await prisma.owner.delete({
      where: { id: ownerId },
    });
  }

  if (userId) {
    await prisma.user.delete({
      where: { id: userId },
    });
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

function authenticatedRequest() {
  return sessionAgent.post("/api/endpoints").set("X-Workspace-Id", ownerId);
}

describe("POST /api/endpoints", () => {
  it("creates an endpoint for the authenticated workspace", async () => {
    const response = await authenticatedRequest().send({
      url: "https://example.com/webhooks",
    });

    expect(response.status).toBe(201);
    expect(response.body.url).toBe("https://example.com/webhooks");
    expect(response.body.enabled).toBe(true);
    expect(response.body.id).toBeDefined();

    // A 32-byte base64url secret is 43 characters.
    expect(response.body.signingSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // Verify the endpoint was actually persisted.
    const endpoint = await prisma.endpoint.findUnique({
      where: { id: response.body.id },
    });

    expect(endpoint).not.toBeNull();
    expect(endpoint?.ownerId).toBe(ownerId);
    expect(endpoint?.signingSecret).toBe(response.body.signingSecret);
  });

  it("rejects an invalid URL", async () => {
    const response = await authenticatedRequest().send({
      url: "not-a-url",
    });

    expect(response.status).toBe(400);
  });

  it("rejects unsupported URL protocols", async () => {
    const response = await authenticatedRequest().send({
      url: "ftp://example.com/file",
    });

    expect(response.status).toBe(400);
  });

  it("rejects requests without authentication", async () => {
    const response = await request(app).post("/api/endpoints").send({
      url: "https://example.com/webhooks",
    });

    expect(response.status).toBe(401);
  });

  it("rejects unexpected request fields", async () => {
    const response = await authenticatedRequest().send({
      url: "https://example.com/webhooks",
      ownerId: "another-owner-id",
    });

    expect(response.status).toBe(400);
  });
});

describe("GET /api/endpoints", () => {
  it("lists only endpoints belonging to the authenticated workspace", async () => {
    await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/first",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/second",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const response = await sessionAgent
      .get("/api/endpoints")
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(200);
    expect(response.body.endpoints).toHaveLength(2);

    for (const endpoint of response.body.endpoints) {
      expect(endpoint.ownerId).toBeUndefined();
      expect(endpoint.signingSecret).toBeUndefined();
    }
  });

  it("returns an empty list when the workspace has no endpoints", async () => {
    const response = await sessionAgent
      .get("/api/endpoints")
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(200);
    expect(response.body.endpoints).toEqual([]);
  });

  it("does not list endpoints belonging to another workspace", async () => {
    const otherOwner = await prisma.owner.create({
      data: { name: "Another Owner" },
    });

    try {
      await prisma.endpoint.create({
        data: {
          ownerId: otherOwner.id,
          url: "https://example.com/other",
          signingSecret: randomBytes(32).toString("base64url"),
        },
      });

      const response = await sessionAgent
        .get("/api/endpoints")
        .set("X-Workspace-Id", ownerId);

      expect(response.status).toBe(200);
      expect(response.body.endpoints).toHaveLength(0);
    } finally {
      await prisma.owner.delete({
        where: { id: otherOwner.id },
      });
    }
  });

  it("returns disabled endpoints with enabled set to false", async () => {
    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/disabled",
        signingSecret: randomBytes(32).toString("base64url"),
        enabled: false,
      },
    });

    const response = await sessionAgent
      .get("/api/endpoints")
      .set("X-Workspace-Id", ownerId);

    const returnedEndpoint = response.body.endpoints.find(
      (item: { id: string }) => item.id === endpoint.id,
    );

    expect(returnedEndpoint).toBeDefined();
    expect(returnedEndpoint.enabled).toBe(false);
  });
});

describe("PATCH /api/endpoints/:id", () => {
  it("updates the enabled state of an owned endpoint", async () => {
    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/webhooks",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const response = await sessionAgent
      .patch(`/api/endpoints/${endpoint.id}`)
      .set("X-Workspace-Id", ownerId)
      .send({ enabled: false });

    expect(response.status).toBe(200);
    expect(response.body.enabled).toBe(false);

    const updated = await prisma.endpoint.findUnique({
      where: { id: endpoint.id },
    });

    expect(updated?.enabled).toBe(false);
  });

  it("returns 404 when the endpoint belongs to another workspace", async () => {
    const otherOwner = await prisma.owner.create({
      data: { name: "Another Owner" },
    });

    try {
      const endpoint = await prisma.endpoint.create({
        data: {
          ownerId: otherOwner.id,
          url: "https://example.com/other",
          signingSecret: randomBytes(32).toString("base64url"),
        },
      });

      const response = await sessionAgent
        .patch(`/api/endpoints/${endpoint.id}`)
        .set("X-Workspace-Id", ownerId)
        .send({ enabled: false });

      expect(response.status).toBe(404);

      const unchanged = await prisma.endpoint.findUnique({
        where: { id: endpoint.id },
      });

      expect(unchanged?.enabled).toBe(true);
    } finally {
      await prisma.owner.delete({ where: { id: otherOwner.id } });
    }
  });

  it("rejects an invalid enabled value", async () => {
    const response = await sessionAgent
      .patch("/api/endpoints/some-id")
      .set("X-Workspace-Id", ownerId)
      .send({ enabled: "false" });

    expect(response.status).toBe(400);
  });
});

describe("DELETE /api/endpoints/:id", () => {
  it("soft-disables an owned endpoint", async () => {
    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId,
        url: "https://example.com/webhooks",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const response = await sessionAgent
      .delete(`/api/endpoints/${endpoint.id}`)
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(204);

    const deleted = await prisma.endpoint.findUnique({
      where: { id: endpoint.id },
    });

    expect(deleted).not.toBeNull();
    expect(deleted?.enabled).toBe(false);
  });

  it("returns 404 when the endpoint belongs to another workspace", async () => {
    const otherOwner = await prisma.owner.create({
      data: { name: "Another Owner" },
    });

    try {
      const endpoint = await prisma.endpoint.create({
        data: {
          ownerId: otherOwner.id,
          url: "https://example.com/other",
          signingSecret: randomBytes(32).toString("base64url"),
        },
      });

      const response = await sessionAgent
        .delete(`/api/endpoints/${endpoint.id}`)
        .set("X-Workspace-Id", ownerId);

      expect(response.status).toBe(404);

      const unchanged = await prisma.endpoint.findUnique({
        where: { id: endpoint.id },
      });

      expect(unchanged?.enabled).toBe(true);
    } finally {
      await prisma.owner.delete({ where: { id: otherOwner.id } });
    }
  });

  it("validates the endpoint URL before creating an endpoint", async () => {
    const response = await authenticatedRequest().send({
      url: "https://example.com/webhooks",
    });

    expect(response.status).toBe(201);

    expect(resolveAndValidate).toHaveBeenCalledWith(
      "https://example.com/webhooks",
    );
  });

  it("rejects an unsafe destination without creating an endpoint", async () => {
    vi.mocked(resolveAndValidate).mockRejectedValueOnce(
      new Error("Non-global destination"),
    );

    const response = await authenticatedRequest().send({
      url: "http://127.0.0.1/webhooks",
    });

    expect(response.status).toBe(400);

    expect(await prisma.endpoint.count({ where: { ownerId } })).toBe(0);
  });
});
