import prisma from "@/lib/prisma";

function normalizeName(value: string | undefined | null): string {
  return (value || "").trim();
}

export async function getOrCreatePlatform(name: string) {
  const normalizedName = normalizeName(name);
  if (!normalizedName) {
    throw new Error("平台名称不能为空");
  }

  const existing = await prisma.platform.findUnique({
    where: { name: normalizedName },
  });

  if (existing) return existing;

  return prisma.platform.create({
    data: { name: normalizedName },
  });
}

export async function getOrCreateFeature(platformId: string, name: string) {
  const normalizedName = normalizeName(name);
  if (!platformId) {
    throw new Error("缺少平台 ID");
  }
  if (!normalizedName) {
    throw new Error("功能名称不能为空");
  }

  const existing = await prisma.feature.findFirst({
    where: {
      platformId,
      name: normalizedName,
    },
  });

  if (existing) return existing;

  return prisma.feature.create({
    data: {
      platformId,
      name: normalizedName,
    },
  });
}

export async function resolveFeatureFromInput(input: {
  featureId?: string | null;
  featureName?: string | null;
  platformId?: string | null;
  platformName?: string | null;
}) {
  if (input.featureId) {
    const existingFeature = await prisma.feature.findUnique({
      where: { id: input.featureId },
      include: { platform: true },
    });

    if (!existingFeature) {
      throw new Error("指定的功能不存在");
    }

    return existingFeature;
  }

  const platformName = normalizeName(input.platformName);
  const featureName = normalizeName(input.featureName);

  if (!platformName && !input.platformId && !featureName) {
    return null;
  }

  if (!platformName && !input.platformId) {
    throw new Error("请选择或填写平台名称");
  }

  if (!featureName) {
    throw new Error("请选择或填写功能名称");
  }

  let platformId = input.platformId || null;
  if (!platformId) {
    const platform = await getOrCreatePlatform(platformName);
    platformId = platform.id;
  }

  const feature = await getOrCreateFeature(platformId, featureName);
  return prisma.feature.findUnique({
    where: { id: feature.id },
    include: { platform: true },
  });
}
