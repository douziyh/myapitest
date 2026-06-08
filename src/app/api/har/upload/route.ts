import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { parseHarFile } from "@/lib/har-parser";
import { createUnnamedApiName, extractApiDomain, generateApiFingerprint } from "@/lib/api-utils";

// POST /api/har/upload - 上传并解析 HAR 文件（仅预览，不入库）
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "请选择 HAR 文件" }, { status: 400 });
    }

    const text = await file.text();
    const harData = JSON.parse(text);

    const settings = await prisma.platformSettings.findFirst();
    const configuredHeaders = settings?.allowedHeaders
      ? settings.allowedHeaders.split(",").map((h) => h.trim()).filter(Boolean)
      : [];
    const allowedHeaders = configuredHeaders.length > 0
      ? configuredHeaders
      : ["Content-Type", "Accept", "Authorization"];

    const parsedEntries = parseHarFile(harData, allowedHeaders);

    // 读取现有 API 指纹，用于标记重复项
    const existingApis = await prisma.api.findMany({
      select: { id: true, name: true, method: true, url: true },
    });
    const existingMap = new Map<string, { id: string; name: string }>();
    for (const api of existingApis) {
      existingMap.set(generateApiFingerprint(api.method, api.url), {
        id: api.id,
        name: api.name,
      });
    }

    const domainCounters = new Map<string, number>();

    const entries = parsedEntries.map((entry, index) => {
      const fingerprint = generateApiFingerprint(entry.method, entry.url);
      const duplicate = existingMap.get(fingerprint);
      const domain = entry.domain || extractApiDomain(entry.url);
      const nextIndex = (domainCounters.get(domain) || 0) + 1;
      domainCounters.set(domain, nextIndex);

      return {
        tempId: `har_${index}_${Date.now()}`,
        name: createUnnamedApiName(domain, nextIndex),
        ...entry,
        domain,
        isDuplicate: !!duplicate,
        duplicateApi: duplicate || null,
      };
    });

    const missingResponseBodyCount = entries.filter(
      (entry) => !entry.hasResponseBodyText
    ).length;

    return NextResponse.json({
      entries,
      total: entries.length,
      duplicateCount: entries.filter((e) => e.isDuplicate).length,
      missingResponseBodyCount,
    });
  } catch (error) {
    console.error("解析 HAR 文件错误:", error);
    return NextResponse.json({ error: "解析 HAR 文件失败，请检查文件格式" }, { status: 500 });
  }
}
