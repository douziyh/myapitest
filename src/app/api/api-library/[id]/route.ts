import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { resolveFeatureFromInput } from "@/lib/api-metadata";
import { generateParams } from "@/lib/api-utils";

// GET /api/api-library/[id] - 获取 API 详情
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { id } = await params;

    const api = await prisma.api.findUnique({
      where: { id },
      include: {
        feature: { include: { platform: true } },
        tags: { include: { tag: true } },
      },
    });

    if (!api) {
      return NextResponse.json({ error: "API 不存在" }, { status: 404 });
    }

    return NextResponse.json({ api });
  } catch (error) {
    console.error("获取 API 详情错误:", error);
    return NextResponse.json({ error: "获取 API 详情失败" }, { status: 500 });
  }
}

// PUT /api/api-library/[id] - 更新 API
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    const updateData: Record<string, unknown> = {};
    const allowedFields = [
      "name",
      "method",
      "url",
      "domain",
      "headers",
      "queryParams",
      "body",
      "response",
      "responseSchema",
    ];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        if (field === "headers" || field === "queryParams") {
          updateData[field] = JSON.stringify(body[field]);
        } else if (field === "method") {
          updateData[field] = String(body[field]).toUpperCase();
        } else {
          updateData[field] = body[field];
        }
      }
    }

    if (body.url !== undefined) {
      updateData.generatedParams = generateParams(String(body.url));
      if (body.domain === undefined || !String(body.domain).trim()) {
        try {
          updateData.domain = new URL(String(body.url)).hostname;
        } catch {
          updateData.domain = "";
        }
      }
    }

    if (
      body.featureId !== undefined ||
      body.featureName !== undefined ||
      body.platformId !== undefined ||
      body.platformName !== undefined
    ) {
      const resolvedFeature = await resolveFeatureFromInput({
        featureId: body.featureId,
        featureName: body.featureName,
        platformId: body.platformId,
        platformName: body.platformName,
      });
      updateData.featureId = resolvedFeature?.id || null;
    }

    if (body.tagIds !== undefined) {
      await prisma.apiTag.deleteMany({ where: { apiId: id } });
      if (body.tagIds.length > 0) {
        updateData.tags = {
          create: body.tagIds.map((tagId: string) => ({ tagId })),
        };
      }
    }

    const api = await prisma.api.update({
      where: { id },
      data: updateData,
      include: {
        feature: { include: { platform: true } },
        tags: { include: { tag: true } },
      },
    });

    return NextResponse.json({ api });
  } catch (error) {
    console.error("更新 API 错误:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "更新 API 失败" },
      { status: 500 }
    );
  }
}

// DELETE /api/api-library/[id] - 删除 API
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { id } = await params;

    await prisma.apiTag.deleteMany({ where: { apiId: id } });
    await prisma.api.delete({ where: { id } });

    return NextResponse.json({ message: "删除成功" });
  } catch (error) {
    console.error("删除 API 错误:", error);
    return NextResponse.json({ error: "删除 API 失败" }, { status: 500 });
  }
}
