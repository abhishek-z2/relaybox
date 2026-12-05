import { createHash } from "node:crypto";
import { prisma } from "./prisma.js";

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export async function findValidApiKey(rawKey: string) {
  const keyHash = hashApiKey(rawKey);

  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash },
    select: {
      id: true,
      ownerId: true,
      revokedAt: true,
    },
  });

  if (!apiKey || apiKey.revokedAt !== null) {
    return null;
  }
  return {
    id: apiKey.id,
    ownerId: apiKey.ownerId,
  };
}
