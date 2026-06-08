import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import type { Prisma } from "@prisma/client";
import { applyApiDisplayNames } from "@/lib/api-utils";

// GET /api/api-library - 获取 API 列表（支持搜索、筛选、分页）
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page") || "1");
    const pageSize = parseInt(searchParams.get("pageSize") || "20");
    const keyword = searchParams.get("keyword") || "";
    const method = searchParams.get("method") || "";
    const apiId = searchParams.get("apiId") || "";
    const platform = searchParams.get("platform") || "";
    const platformId = searchParams.get("platformId") || "";
    const feature = searchParams.get("feature") || "";
    const featureId = searchParams.get("featureId") || "";
    const tagId = searchParams.get("tagId") || "";
    const uncategorized = searchParams.get("uncategorized") === "true";

    const where: Prisma.ApiWhereInput = {};

    if (keyword) {
      where.OR = [
        { name: { contains: keyword } },
        { url: { contains: keyword } },
        { domain: { contains: keyword } },
      ];
    }

    if (method) {
      where.method = method.toUpperCase();
    }

    if (apiId) {
      where.id = apiId;
    }

    if (uncategorized) {
      where.featureId = null;
    }

    if (platform || feature || platformId || featureId) {
      where.feature = {};
      if (feature) {
        where.feature.name = feature;
      }
      if (featureId) {
        where.feature.id = featureId;
      }
      if (platform) {
        where.feature.platform = { name: platform };
      }
      if (platformId) {
        where.feature.platform = { id: platformId };
      }
    }

    if (tagId) {
      where.tags = { some: { tagId } };
    }

    const [apis, total] = await Promise.all([
      prisma.api.findMany({
        where,
        include: {
          feature: { include: { platform: true } },
          tags: { include: { tag: true } },
        },
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.api.count({ where }),
    ]);

    return NextResponse.json({ apis: applyApiDisplayNames(apis), total, page, pageSize });
  } catch (error) {
    console.error("获取 API 列表错误:", error);
    return NextResponse.json({ error: "获取 API 列表失败" }, { status: 500 });
  }
}
