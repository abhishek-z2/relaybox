import { prisma } from "../src/lib/prisma.js";

async function main() {
  const [ownerId] = process.argv.slice(2);

  if (!ownerId) {
    throw new Error("Usage: npx tsx scripts/seed-test-endpoints.ts <ownerId>");
  }

  const routes = ["/200", "/500", "/400", "/429"];

  const endpoints = await prisma.endpoint.createManyAndReturn({
    data: routes.map((route) => ({
      ownerId,
      url: `http://localhost:4001${route}`,
      signingSecret: `test-secret-${route.slice(1)}`,
    })),
  });

  console.log("Created test endpoints:");

  for (const endpoint of endpoints) {
    console.log({
      id: endpoint.id,
      url: endpoint.url,
    });
  }
}

await main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
