import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { randomBytes } from "node:crypto";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import { hashApiKey } from "../lib/api-keys.js";

let ownerId: string;
let userId: string;
let sessionAgent: ReturnType<typeof request.agent>;

const createdOwnerIds: string[] = [];
const createdUserIds: string[] = [];

beforeEach(async () => {
  const owner = await prisma.owner.create({
    data: { name: "API Key Test Workspace" },
  });

  ownerId = owner.id;
  createdOwnerIds.push(ownerId);

  sessionAgent = request.agent(app);

  const signupResponse = await sessionAgent
    .post("/api/auth/sign-up/email")
    .set("Origin", "http://localhost:5173")
    .send({
      name: "API Key Test User",
      email: `api-key-test-${randomBytes(8).toString("hex")}@example.com`,
      password: "Test-password-123!",
    });

  expect(signupResponse.status).toBe(200);

  userId = signupResponse.body.user.id;
  createdUserIds.push(userId);

  await prisma.membership.create({
    data: {
      userId,
      ownerId,
      role: "OWNER",
    },
  });
});

afterEach(async () => {
  for (const id of createdOwnerIds.splice(0)) {
    await prisma.owner.delete({ where: { id } });
  }

  for (const id of createdUserIds.splice(0)) {
    await prisma.user.delete({ where: { id } });
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

function workspaceRequest() {
  return sessionAgent.get("/api/api-keys").set("X-Workspace-Id", ownerId);
}

async function createOtherOwner() {
  const owner = await prisma.owner.create({
    data: { name: "Another API Key Workspace" },
  });

  createdOwnerIds.push(owner.id);
  return owner;
}

async function createMember() {
  const agent = request.agent(app);

  const signupResponse = await agent
    .post("/api/auth/sign-up/email")
    .set("Origin", "http://localhost:5173")
    .send({
      name: "API Key Member",
      email: `api-key-member-${randomBytes(8).toString("hex")}@example.com`,
      password: "Test-password-123!",
    });

  expect(signupResponse.status).toBe(200);

  const memberId = signupResponse.body.user.id;
  createdUserIds.push(memberId);

  await prisma.membership.create({
    data: {
      userId: memberId,
      ownerId,
      role: "MEMBER",
    },
  });

  return agent;
}

describe("GET /api/api-keys", () => {
  it("lists keys belonging to the authenticated workspace", async () => {
    const activeKey = await prisma.apiKey.create({
      data: {
        ownerId,
        keyHash: hashApiKey(randomBytes(32).toString("base64url")),
      },
    });

    const revokedKey = await prisma.apiKey.create({
      data: {
        ownerId,
        keyHash: hashApiKey(randomBytes(32).toString("base64url")),
        revokedAt: new Date(),
      },
    });

    const response = await workspaceRequest();

    expect(response.status).toBe(200);
    expect(response.body.apiKeys).toHaveLength(2);

    const returnedIds = response.body.apiKeys.map(
      (key: { id: string }) => key.id,
    );

    expect(returnedIds).toContain(activeKey.id);
    expect(returnedIds).toContain(revokedKey.id);

    for (const key of response.body.apiKeys) {
      expect(key).toHaveProperty("id");
      expect(key).toHaveProperty("createdAt");
      expect(key).toHaveProperty("revokedAt");
      expect(key).not.toHaveProperty("keyHash");
      expect(key).not.toHaveProperty("apiKey");
      expect(key).not.toHaveProperty("ownerId");
    }
  });

  it("returns an empty list when the workspace has no keys", async () => {
    const response = await workspaceRequest();

    expect(response.status).toBe(200);
    expect(response.body.apiKeys).toEqual([]);
  });

  it("does not list keys belonging to another workspace", async () => {
    const otherOwner = await createOtherOwner();

    await prisma.apiKey.create({
      data: {
        ownerId: otherOwner.id,
        keyHash: hashApiKey(randomBytes(32).toString("base64url")),
      },
    });

    const response = await workspaceRequest();

    expect(response.status).toBe(200);
    expect(response.body.apiKeys).toEqual([]);
  });

  it("rejects unauthenticated requests", async () => {
    const response = await request(app)
      .get("/api/api-keys")
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(401);
  });

  it("rejects requests without a workspace header", async () => {
    const response = await sessionAgent.get("/api/api-keys");

    expect(response.status).toBe(400);
  });

  it("rejects access to a workspace without membership", async () => {
    const otherOwner = await createOtherOwner();

    const response = await workspaceRequest().set(
      "X-Workspace-Id",
      otherOwner.id,
    );

    expect(response.status).toBe(403);
  });
});

describe("POST /api/api-keys", () => {
  it("creates a key and returns its raw value once", async () => {
    const response = await sessionAgent
      .post("/api/api-keys")
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(201);
    expect(response.body.id).toBeDefined();
    expect(response.body.createdAt).toBeDefined();

    // 32 random bytes encoded as base64url produce 43 characters.
    expect(response.body.apiKey).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const storedKey = await prisma.apiKey.findUnique({
      where: { id: response.body.id },
    });

    expect(storedKey).not.toBeNull();
    expect(storedKey?.ownerId).toBe(ownerId);
    expect(storedKey?.keyHash).toBe(hashApiKey(response.body.apiKey));
    expect(storedKey?.keyHash).not.toBe(response.body.apiKey);

    // Listing must not expose the raw key again.
    const listResponse = await workspaceRequest();

    expect(listResponse.status).toBe(200);
    expect(listResponse.body.apiKeys).toHaveLength(1);
    expect(listResponse.body.apiKeys[0]).not.toHaveProperty("apiKey");
    expect(listResponse.body.apiKeys[0]).not.toHaveProperty("keyHash");
  });

  it("allows the generated key to authenticate event ingestion", async () => {
    const createResponse = await sessionAgent
      .post("/api/api-keys")
      .set("X-Workspace-Id", ownerId);

    expect(createResponse.status).toBe(201);

    const rawKey = createResponse.body.apiKey;

    const ingestionResponse = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${rawKey}`)
      .set("Idempotency-Key", `api-key-test-${randomBytes(8).toString("hex")}`)
      .send({
        eventType: "test.api-key.created",
        payload: { message: "Testing generated API key" },
      });

    expect(ingestionResponse.status).toBe(202);
    expect(ingestionResponse.body.eventId).toBeDefined();

    const event = await prisma.event.findUnique({
      where: { id: ingestionResponse.body.eventId },
    });

    expect(event?.ownerId).toBe(ownerId);
  });

  it("rejects MEMBER users", async () => {
    const memberAgent = await createMember();

    const response = await memberAgent
      .post("/api/api-keys")
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(403);
  });

  it("rejects unauthenticated requests", async () => {
    const response = await request(app)
      .post("/api/api-keys")
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(401);
  });
});

describe("DELETE /api/api-keys/:id", () => {
  it("revokes an active key", async () => {
    const createResponse = await sessionAgent
      .post("/api/api-keys")
      .set("X-Workspace-Id", ownerId);

    expect(createResponse.status).toBe(201);

    const { id, apiKey: rawKey } = createResponse.body;

    const response = await sessionAgent
      .delete(`/api/api-keys/${id}`)
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(204);

    const storedKey = await prisma.apiKey.findUnique({
      where: { id },
    });

    expect(storedKey?.revokedAt).not.toBeNull();

    // Revocation must immediately invalidate the credential.
    const ingestionResponse = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${rawKey}`)
      .send({
        eventType: "test.api-key.revoked",
        payload: {},
      });

    expect(ingestionResponse.status).toBe(401);
  });

  it("cannot revoke a key belonging to another workspace", async () => {
    const otherOwner = await createOtherOwner();

    const otherKey = await prisma.apiKey.create({
      data: {
        ownerId: otherOwner.id,
        keyHash: hashApiKey(randomBytes(32).toString("base64url")),
      },
    });

    const response = await sessionAgent
      .delete(`/api/api-keys/${otherKey.id}`)
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(404);

    const unchangedKey = await prisma.apiKey.findUnique({
      where: { id: otherKey.id },
    });

    expect(unchangedKey?.revokedAt).toBeNull();
  });

  it("returns 404 when the key is already revoked", async () => {
    const key = await prisma.apiKey.create({
      data: {
        ownerId,
        keyHash: hashApiKey(randomBytes(32).toString("base64url")),
        revokedAt: new Date(),
      },
    });

    const response = await sessionAgent
      .delete(`/api/api-keys/${key.id}`)
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(404);
  });

  it("returns 404 for a nonexistent key", async () => {
    const response = await sessionAgent
      .delete("/api/api-keys/nonexistent-key")
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(404);
  });

  it("rejects MEMBER users", async () => {
    const memberAgent = await createMember();

    const key = await prisma.apiKey.create({
      data: {
        ownerId,
        keyHash: hashApiKey(randomBytes(32).toString("base64url")),
      },
    });

    const response = await memberAgent
      .delete(`/api/api-keys/${key.id}`)
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(403);

    const unchangedKey = await prisma.apiKey.findUnique({
      where: { id: key.id },
    });

    expect(unchangedKey?.revokedAt).toBeNull();
  });

  it("rejects unauthenticated requests", async () => {
    const key = await prisma.apiKey.create({
      data: {
        ownerId,
        keyHash: hashApiKey(randomBytes(32).toString("base64url")),
      },
    });

    const response = await request(app)
      .delete(`/api/api-keys/${key.id}`)
      .set("X-Workspace-Id", ownerId);

    expect(response.status).toBe(401);
  });
});
