import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import request from "supertest";

import app from "../app.js";
import { prisma } from "../lib/prisma.js";
import { hashApiKey } from "../lib/api-keys.js";

const validRawKey = randomBytes(32).toString("base64url");
const revokedRawKey = randomBytes(32).toString("base64url");

let ownerId: string;

beforeAll(async () => {
  const owner = await prisma.owner.create({
    data: {
      name: "Authentication Test Owner",
    },
  });

  ownerId = owner.id;

  await prisma.apiKey.createMany({
    data: [
      {
        ownerId,
        keyHash: hashApiKey(validRawKey),
      },
      {
        ownerId,
        keyHash: hashApiKey(revokedRawKey),
        revokedAt: new Date(),
      },
    ],
  });
});

afterAll(async () => {
  if (ownerId) {
    await prisma.owner.delete({
      where: { id: ownerId },
    });
  }

  await prisma.$disconnect();
});

describe("API-key authentication", () => {
  const eventPayload = {
    eventType: "test.event",
    payload: {
      message: "Authentication test",
    },
  };

  it("rejects requests without an API key", async () => {
    const response = await request(app).post("/api/events").send(eventPayload);

    expect(response.status).toBe(401);
  });

  it("rejects malformed authorization headers", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", "Basic something")
      .send(eventPayload);

    expect(response.status).toBe(401);
  });

  it("rejects unknown API keys", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", "Bearer unknown-api-key")
      .send(eventPayload);

    expect(response.status).toBe(401);
  });

  it("rejects revoked API keys", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${revokedRawKey}`)
      .send(eventPayload);

    expect(response.status).toBe(401);
  });

  it("allows valid API keys to authenticate event ingestion", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${validRawKey}`)
      .send(eventPayload);

    console.log("Response:", response.status, response.body);
    expect(response.status).toBe(202);
  });
});
