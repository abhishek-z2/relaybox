import { randomBytes } from "node:crypto";
import { prisma } from "../src/lib/prisma.ts";
import { hashApiKey } from "../src/lib/api-keys.ts";

async function main() {
  const ownerName =
    process.argv.slice(2).join(" ").trim() || "Development Owner";

  const rawApiKey = randomBytes(32).toString("base64url");
  const keyHash = hashApiKey(rawApiKey);

  const owner = await prisma.owner.create({
    data: {
      name: ownerName,
      apiKeys: {
        create: { keyHash },
      },
    },
  });
  console.log("\nOwner created successfully.");
  console.log(`Owner ID: ${owner.id}`);
  console.log("\nYour API key (save it now; it won't be shown again):");
  console.log(rawApiKey);
}

await main()
  .catch((error) => {
    console.error("Bootstrap failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
