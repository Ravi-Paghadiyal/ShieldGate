import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const existingCount = await prisma.serviceRoute.count();

  if (existingCount > 0) {
    console.log(
      `[seed] Found ${existingCount} existing service route(s); skipping initial seed.`
    );
    return;
  }

  await prisma.serviceRoute.create({
    data: {
      name: "Demo Store",
      slug: "demo-store",
      targetBaseUrl: "https://dummyjson.com",
      apiKey: "sg_live_demo123",
      maxRequests: 5,
      windowSeconds: 10,
      isActive: true,
    },
  });

  console.log(
    "[seed] Seeded initial route: demo-store -> https://dummyjson.com (sg_live_demo123)"
  );
}

main()
  .catch((error: unknown) => {
    console.error("[seed] Failed to seed database:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
