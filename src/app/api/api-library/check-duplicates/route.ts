import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { generateApiFingerprint } from "@/lib/api-utils";

// POST /api/api-library/check-duplicates - 检测 API 是否已存在
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const { apis } = body as { apis: { method: string; url: string }[] };

    if (!apis || !Array.isArray(apis)) {
      return NextResponse.json(
        { error: "请提供 apis 数组" },
        { status: 400 }
      );
    }

    // 获取所有现有 API 的指纹
    const existingApis = await prisma.api.findMany({
      select: { id: true, method: true, url: true, name: true },
    });

    const existingFingerprints = new Map<string, { id: string; name: string }>();
    for (const api of existingApis) {
      const fingerprint = generateApiFingerprint(api.method, api.url);
      existingFingerprints.set(fingerprint, { id: api.id, name: api.name });
    }

    // 比对每个 API
    const results = apis.map((api) => {
      const fingerprint = generateApiFingerprint(api.method, api.url);
      const existing = existingFingerprints.get(fingerprint);
      return {
        method: api.method,
        url: api.url,
        isDuplicate: !!existing,
        existingApi: existing || null,
      };
    });

    return NextResponse.json({ results });
  } catch (error) {
    console.error("去重检测错误:", error);
    return NextResponse.json({ error: "去重检测失败" }, { status: 500 });
  }
}
