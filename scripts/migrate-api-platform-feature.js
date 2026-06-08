const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const apis = await prisma.api.findMany({
    where: {
      classificationId: { not: null },
      featureId: null,
    },
    include: {
      classification: true,
    },
  });

  let migratedCount = 0;

  for (const api of apis) {
    if (!api.classification) continue;

    let platform = await prisma.platform.findUnique({
      where: { name: api.classification.platform },
    });

    if (!platform) {
      platform = await prisma.platform.create({
        data: { name: api.classification.platform },
      });
    }

    let feature = await prisma.feature.findFirst({
      where: {
        platformId: platform.id,
        name: api.classification.feature,
      },
    });

    if (!feature) {
      feature = await prisma.feature.create({
        data: {
          platformId: platform.id,
          name: api.classification.feature,
        },
      });
    }

    await prisma.api.update({
      where: { id: api.id },
      data: {
        featureId: feature.id,
      },
    });

    migratedCount += 1;
  }

  console.log(`已迁移 ${migratedCount} 个 API 到新的 Platform / Feature 结构`);
}

main()
  .catch((error) => {
    console.error("迁移失败:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
