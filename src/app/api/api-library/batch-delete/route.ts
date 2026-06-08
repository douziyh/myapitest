import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

// POST /api/api-library/batch-delete - 批量删除 API
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { ids } = await request.json();

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json(
        { error: "请提供要删除的 ID 列表" },
        { status: 400 }
      );
    }

    // 先删除关联的标签
    await prisma.apiTag.deleteMany({
      where: { apiId: { in: ids } },
    });

    // 再删除 API
    const result = await prisma.api.deleteMany({
      where: { id: { in: ids } },
    });

    return NextResponse.json({
      message: `成功删除 ${result.count} 个 API`,
      count: result.count,
    });
  } catch (error) {
    console.error("批量删除错误:", error);
    return NextResponse.json({ error: "批量删除失败" }, { status: 500 });
  }
}
