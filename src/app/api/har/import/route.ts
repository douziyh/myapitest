import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { createUnnamedApiName, extractApiDomain, generateParams } from "@/lib/api-utils";

interface ImportEntry {
  name: string;
  method: string;
  url: string;
  domain: string;
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  body: string;
  responseBody: string;
  responseStatus?: number | null;
  responseStatusText?: string;
  responseTime?: number | null;
  responseMimeType?: string;
  originalHarEntry: string;
  featureId?: string | null;
  tagIds?: string[];
}

// POST /api/har/import - 导入选中的 HAR 条目到 API 库
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { entries } = (await request.json()) as { entries: ImportEntry[] };

    if (!entries || !Array.isArray(entries) || entries.length === 0) {
      return NextResponse.json({ error: "请选择要导入的条目" }, { status: 400 });
    }

    const created = [];
    const domainCounters = new Map<string, number>();

    for (const entry of entries) {
      if (!entry.featureId) {
        return NextResponse.json({ error: "HAR 导入时必须选择平台和功能" }, { status: 400 });
      }

      const feature = await prisma.feature.findUnique({
        where: { id: entry.featureId },
      });

      if (!feature) {
        return NextResponse.json({ error: "所选功能不存在，请重新选择" }, { status: 400 });
      }

      if (entry.tagIds?.length) {
        const tagCount = await prisma.tag.count({
          where: { id: { in: entry.tagIds } },
        });
        if (tagCount !== entry.tagIds.length) {
          return NextResponse.json({ error: "所选标签不存在，请重新选择" }, { status: 400 });
        }
      }

      const domain = entry.domain || extractApiDomain(entry.url);
      const nextIndex = (domainCounters.get(domain) || 0) + 1;
      domainCounters.set(domain, nextIndex);

      const api = await prisma.api.create({
        data: {
          name: createUnnamedApiName(domain, nextIndex),
          method: entry.method.toUpperCase(),
          url: entry.url,
          domain,
          headers: JSON.stringify(entry.headers || {}),
          queryParams: JSON.stringify(entry.queryParams || {}),
          body: entry.body || "",
          response: entry.responseBody || "",
          responseStatus: entry.responseStatus ?? null,
          responseStatusText: entry.responseStatusText || "",
          responseTime: entry.responseTime ?? null,
          responseMimeType: entry.responseMimeType || "",
          originalHarEntry: entry.originalHarEntry || "",
          generatedParams: generateParams(entry.url),
          featureId: entry.featureId,
          tags: entry.tagIds?.length
            ? {
                create: entry.tagIds.map((tagId) => ({ tagId })),
              }
            : undefined,
        },
      });
      created.push(api);
    }

    return NextResponse.json({
      message: `成功导入 ${created.length} 个 API`,
      count: created.length,
      apis: created,
    });
  } catch (error) {
    console.error("导入 HAR 条目错误:", error);
    return NextResponse.json({ error: "导入 HAR 条目失败" }, { status: 500 });
  }
}
