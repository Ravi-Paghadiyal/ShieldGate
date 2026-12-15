import bcrypt from "bcrypt";
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const demoEmail = "demo@shieldgate.dev";
  let demoUser = await prisma.user.findUnique({
    where: { email: demoEmail },
  });

  if (!demoUser) {
    const passwordHash = await bcrypt.hash("DemoPass123!", 10);
    demoUser = await prisma.user.create({
      data: {
        email: demoEmail,
        name: "ShieldGate Demo",
        passwordHash,
      },
    });
    console.log(`[seed] Created demo user: ${demoEmail} (password: DemoPass123!)`);
  }

  const existingRoute = await prisma.serviceRoute.findUnique({
    where: { slug: "demo-store" },
  });

  if (existingRoute) {
    console.log("[seed] Found existing demo-store route; skipping initial route seed.");
    return;
  }

  await prisma.serviceRoute.create({
    data: {
      userId: demoUser.id,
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
