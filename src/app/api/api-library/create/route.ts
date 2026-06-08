import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { generateParams } from "@/lib/api-utils";
import { resolveFeatureFromInput } from "@/lib/api-metadata";

// POST /api/api-library/create - 创建 API
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const {
      name,
      method,
      url,
      domain,
      headers,
      queryParams,
      body: requestBody,
      response,
      responseSchema,
      originalHarEntry,
      featureId,
      featureName,
      platformId,
      platformName,
      tagIds,
    } = body;

    if (!name || !method || !url) {
      return NextResponse.json(
        { error: "名称、请求方法和 URL 不能为空" },
        { status: 400 }
      );
    }

    const resolvedFeature = await resolveFeatureFromInput({
      featureId,
      featureName,
      platformId,
      platformName,
    });

    if (!resolvedFeature) {
      return NextResponse.json(
        { error: "请选择或填写平台和功能" },
        { status: 400 }
      );
    }

    const apiDomain =
      domain ||
      (() => {
        try {
          return new URL(url).hostname;
        } catch {
          return "";
        }
      })();

    const generatedParams = generateParams(url);

    const api = await prisma.api.create({
      data: {
        name,
        method: method.toUpperCase(),
        url,
        domain: apiDomain,
        headers: headers ? JSON.stringify(headers) : "{}",
        queryParams: queryParams ? JSON.stringify(queryParams) : "{}",
        body: requestBody || "",
        response: response || "",
        responseSchema: responseSchema || "",
        originalHarEntry: originalHarEntry || "",
        generatedParams,
        featureId: resolvedFeature.id,
        tags: tagIds?.length
          ? {
              create: tagIds.map((tagId: string) => ({ tagId })),
            }
          : undefined,
      },
      include: {
        feature: { include: { platform: true } },
        tags: { include: { tag: true } },
      },
    });

    return NextResponse.json({ api }, { status: 201 });
  } catch (error) {
    console.error("创建 API 错误:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "创建 API 失败" },
      { status: 500 }
    );
  }
}
