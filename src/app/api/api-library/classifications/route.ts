import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getOrCreateFeature, getOrCreatePlatform } from "@/lib/api-metadata";
import { applyApiDisplayNames } from "@/lib/api-utils";

// GET /api/api-library/classifications - 获取平台、功能和 API 树形元数据
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const [platforms, uncategorizedApis] = await Promise.all([
      prisma.platform.findMany({
        include: {
          features: {
            include: {
              apis: {
                select: {
                  id: true,
                  name: true,
                  method: true,
                  url: true,
                  domain: true,
                  updatedAt: true,
                },
                orderBy: { updatedAt: "desc" },
              },
            },
            orderBy: { name: "asc" },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.api.findMany({
        where: { featureId: null },
        select: {
          id: true,
          name: true,
          method: true,
          url: true,
          domain: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    const platformsWithDisplayNames = platforms.map((platform) => ({
      ...platform,
      features: platform.features.map((feature) => ({
        ...feature,
        apis: applyApiDisplayNames(feature.apis),
      })),
    }));

    const features = platformsWithDisplayNames.flatMap((platform) =>
      platform.features.map((feature) => ({
        id: feature.id,
        name: feature.name,
        platformId: platform.id,
        platformName: platform.name,
      }))
    );

    return NextResponse.json({
      platforms: platformsWithDisplayNames,
      features,
      uncategorizedApis: applyApiDisplayNames(uncategorizedApis),
    });
  } catch (error) {
    console.error("获取平台/功能元数据错误:", error);
    return NextResponse.json({ error: "获取平台/功能元数据失败" }, { status: 500 });
  }
}

// POST /api/api-library/classifications - 创建平台或功能
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const type = body.type as "platform" | "feature" | undefined;

    if (type === "platform") {
      const platform = await getOrCreatePlatform(body.name);
      return NextResponse.json({ platform }, { status: 201 });
    }

    if (type === "feature") {
      let platformId = body.platformId as string | undefined;

      if (!platformId) {
        const platformName = (body.platformName || "").trim();
        if (!platformName) {
          return NextResponse.json({ error: "平台不能为空" }, { status: 400 });
        }
        const platform = await getOrCreatePlatform(platformName);
        platformId = platform.id;
      }

      const feature = await getOrCreateFeature(platformId, body.name);
      const fullFeature = await prisma.feature.findUnique({
        where: { id: feature.id },
        include: { platform: true },
      });

      return NextResponse.json({ feature: fullFeature }, { status: 201 });
    }

    return NextResponse.json(
      { error: "type 必须是 platform 或 feature" },
      { status: 400 }
    );
  } catch (error) {
    console.error("创建平台/功能错误:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "创建平台/功能失败" },
      { status: 500 }
    );
  }
}

// PUT /api/api-library/classifications - 重命名平台或功能
export async function PUT(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const type = body.type as "platform" | "feature" | undefined;
    const id = (body.id || "").trim();
    const name = (body.name || "").trim();

    if (!id || !name) {
      return NextResponse.json({ error: "id 和 name 不能为空" }, { status: 400 });
    }

    if (type === "platform") {
      const existing = await prisma.platform.findFirst({
        where: {
          name,
          NOT: { id },
        },
      });
      if (existing) {
        return NextResponse.json({ error: "平台名称已存在" }, { status: 400 });
      }

      const platform = await prisma.platform.update({
        where: { id },
        data: { name },
      });
      return NextResponse.json({ platform });
    }

    if (type === "feature") {
      const feature = await prisma.feature.findUnique({ where: { id } });
      if (!feature) {
        return NextResponse.json({ error: "功能不存在" }, { status: 404 });
      }

      const existing = await prisma.feature.findFirst({
        where: {
          platformId: feature.platformId,
          name,
          NOT: { id },
        },
      });
      if (existing) {
        return NextResponse.json({ error: "该平台下功能名称已存在" }, { status: 400 });
      }

      const updatedFeature = await prisma.feature.update({
        where: { id },
        data: { name },
        include: { platform: true },
      });
      return NextResponse.json({ feature: updatedFeature });
    }

    return NextResponse.json(
      { error: "type 必须是 platform 或 feature" },
      { status: 400 }
    );
  } catch (error) {
    console.error("重命名平台/功能错误:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "重命名平台/功能失败" },
      { status: 500 }
    );
  }
}

// DELETE /api/api-library/classifications - 删除平台或功能
export async function DELETE(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const type = body.type as "platform" | "feature" | undefined;
    const id = (body.id || "").trim();

    if (!id) {
      return NextResponse.json({ error: "id 不能为空" }, { status: 400 });
    }

    if (type === "platform") {
      const featureCount = await prisma.feature.count({
        where: { platformId: id },
      });
      if (featureCount > 0) {
        return NextResponse.json(
          { error: "该平台下仍有功能，无法删除" },
          { status: 400 }
        );
      }

      await prisma.platform.delete({ where: { id } });
      return NextResponse.json({ message: "平台删除成功" });
    }

    if (type === "feature") {
      const apiCount = await prisma.api.count({
        where: { featureId: id },
      });
      if (apiCount > 0) {
        return NextResponse.json(
          { error: "该功能下仍有关联 API，无法删除" },
          { status: 400 }
        );
      }

      await prisma.feature.delete({ where: { id } });
      return NextResponse.json({ message: "功能删除成功" });
    }

    return NextResponse.json(
      { error: "type 必须是 platform 或 feature" },
      { status: 400 }
    );
  } catch (error) {
    console.error("删除平台/功能错误:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "删除平台/功能失败" },
      { status: 500 }
    );
  }
}
