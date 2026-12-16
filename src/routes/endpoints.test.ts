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
import { hashApiKey } from "../lib/api-keys.js";
import { resolveAndValidate } from "../lib/ssrf.js";

vi.mock("../lib/ssrf.js", () => ({
  resolveAndValidate: vi.fn(),
}));
let ownerId: string;
let rawApiKey: string;

beforeEach(async () => {
  rawApiKey = randomBytes(32).toString("base64url");

  const owner = await prisma.owner.create({
    data: {
      name: "Endpoint Test Owner",
      apiKeys: {
        create: {
          keyHash: hashApiKey(rawApiKey),
        },
      },
    },
  });
  ownerId = owner.id;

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
});

afterAll(async () => {
  await prisma.$disconnect();
});

function authenticatedRequest() {
  return request(app)
    .post("/api/endpoints")
    .set("Authorization", `Bearer ${rawApiKey}`);
}

describe("POST /api/endpoints", () => {
  it("creates an endpoint for the authenticated owner", async () => {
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
  it("lists only endpoints belonging to the authenticated owner", async () => {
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

    const response = await request(app)
      .get("/api/endpoints")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(200);
    expect(response.body.endpoints).toHaveLength(2);

    for (const endpoint of response.body.endpoints) {
      expect(endpoint.ownerId).toBeUndefined();
      expect(endpoint.signingSecret).toBeUndefined();
    }
  });

  it("returns an empty list when the owner has no endpoints", async () => {
    const response = await request(app)
      .get("/api/endpoints")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(200);
    expect(response.body.endpoints).toEqual([]);
  });
  it("does not list endpoints belonging to another owner", async () => {
    const otherOwner = await prisma.owner.create({
      data: { name: "Another Owner" },
    });

    await prisma.endpoint.create({
      data: {
        ownerId: otherOwner.id,
        url: "https://example.com/other",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const response = await request(app)
      .get("/api/endpoints")
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(200);
    expect(response.body.endpoints).toHaveLength(0);

    await prisma.owner.delete({
      where: { id: otherOwner.id },
    });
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

    const response = await request(app)
      .get("/api/endpoints")
      .set("Authorization", `Bearer ${rawApiKey}`);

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

    const response = await request(app)
      .patch(`/api/endpoints/${endpoint.id}`)
      .set("Authorization", `Bearer ${rawApiKey}`)
      .send({ enabled: false });

    expect(response.status).toBe(200);
    expect(response.body.enabled).toBe(false);

    const updated = await prisma.endpoint.findUnique({
      where: { id: endpoint.id },
    });

    expect(updated?.enabled).toBe(false);
  });

  it("returns 404 when the endpoint belongs to another owner", async () => {
    const otherOwner = await prisma.owner.create({
      data: { name: "Another Owner" },
    });

    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId: otherOwner.id,
        url: "https://example.com/other",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const response = await request(app)
      .patch(`/api/endpoints/${endpoint.id}`)
      .set("Authorization", `Bearer ${rawApiKey}`)
      .send({ enabled: false });

    expect(response.status).toBe(404);

    const unchanged = await prisma.endpoint.findUnique({
      where: { id: endpoint.id },
    });

    expect(unchanged?.enabled).toBe(true);

    await prisma.owner.delete({ where: { id: otherOwner.id } });
  });

  it("rejects an invalid enabled value", async () => {
    const response = await request(app)
      .patch("/api/endpoints/some-id")
      .set("Authorization", `Bearer ${rawApiKey}`)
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

    const response = await request(app)
      .delete(`/api/endpoints/${endpoint.id}`)
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(204);

    const deleted = await prisma.endpoint.findUnique({
      where: { id: endpoint.id },
    });

    expect(deleted).not.toBeNull();
    expect(deleted?.enabled).toBe(false);
  });

  it("returns 404 when the endpoint belongs to another owner", async () => {
    const otherOwner = await prisma.owner.create({
      data: { name: "Another Owner" },
    });

    const endpoint = await prisma.endpoint.create({
      data: {
        ownerId: otherOwner.id,
        url: "https://example.com/other",
        signingSecret: randomBytes(32).toString("base64url"),
      },
    });

    const response = await request(app)
      .delete(`/api/endpoints/${endpoint.id}`)
      .set("Authorization", `Bearer ${rawApiKey}`);

    expect(response.status).toBe(404);

    const unchanged = await prisma.endpoint.findUnique({
      where: { id: endpoint.id },
    });

    expect(unchanged?.enabled).toBe(true);

    await prisma.owner.delete({ where: { id: otherOwner.id } });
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
