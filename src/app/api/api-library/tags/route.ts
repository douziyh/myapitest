import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

// GET /api/api-library/tags - 获取所有标签
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const tags = await prisma.tag.findMany({
      include: { _count: { select: { apiTags: true } } },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ tags });
  } catch (error) {
    console.error("获取标签错误:", error);
    return NextResponse.json({ error: "获取标签失败" }, { status: 500 });
  }
}

// POST /api/api-library/tags - 创建标签
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { name } = await request.json();

    if (!name) {
      return NextResponse.json(
        { error: "标签名称不能为空" },
        { status: 400 }
      );
    }

    // 检查是否已存在
    const existing = await prisma.tag.findUnique({ where: { name } });
    if (existing) {
      return NextResponse.json({ tag: existing });
    }

    const tag = await prisma.tag.create({ data: { name } });
    return NextResponse.json({ tag }, { status: 201 });
  } catch (error) {
    console.error("创建标签错误:", error);
    return NextResponse.json({ error: "创建标签失败" }, { status: 500 });
  }
}

// PUT /api/api-library/tags - 重命名标签
export async function PUT(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { id, name } = await request.json();
    const normalizedName = (name || "").trim();

    if (!id || !normalizedName) {
      return NextResponse.json(
        { error: "id 和标签名称不能为空" },
        { status: 400 }
      );
    }

    const existing = await prisma.tag.findFirst({
      where: {
        name: normalizedName,
        NOT: { id },
      },
    });
    if (existing) {
      return NextResponse.json({ error: "标签名称已存在" }, { status: 400 });
    }

    const tag = await prisma.tag.update({
      where: { id },
      data: { name: normalizedName },
    });

    return NextResponse.json({ tag });
  } catch (error) {
    console.error("重命名标签错误:", error);
    return NextResponse.json({ error: "重命名标签失败" }, { status: 500 });
  }
}

// DELETE /api/api-library/tags - 删除标签
export async function DELETE(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { id } = await request.json();

    await prisma.apiTag.deleteMany({ where: { tagId: id } });
    await prisma.tag.delete({ where: { id } });

    return NextResponse.json({ message: "删除成功" });
  } catch (error) {
    console.error("删除标签错误:", error);
    return NextResponse.json({ error: "删除标签失败" }, { status: 500 });
  }
}
