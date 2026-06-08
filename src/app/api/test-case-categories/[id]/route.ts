import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    const name = (body.name || "").trim();

    if (!name) {
      return NextResponse.json({ error: "分类名称不能为空" }, { status: 400 });
    }

    const existing = await prisma.testCaseCategory.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "分类不存在" }, { status: 404 });
    }

    const duplicate = await prisma.testCaseCategory.findFirst({
      where: {
        id: { not: id },
        name,
        parentId: existing.parentId,
      },
    });

    if (duplicate) {
      return NextResponse.json({ error: "同级分类名称已存在" }, { status: 409 });
    }

    const category = await prisma.testCaseCategory.update({
      where: { id },
      data: { name },
    });

    return NextResponse.json({ category });
  } catch (error) {
    console.error("更新测试用例分类错误:", error);
    return NextResponse.json({ error: "更新测试用例分类失败" }, { status: 500 });
  }
}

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

    const existing = await prisma.testCaseCategory.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            children: true,
            testCases: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "分类不存在" }, { status: 404 });
    }

    if (existing._count.children > 0) {
      return NextResponse.json(
        { error: "该分类下仍有子分类，无法删除" },
        { status: 400 }
      );
    }

    if (existing._count.testCases > 0) {
      return NextResponse.json(
        { error: "该分类下仍有关联测试用例，无法删除" },
        { status: 400 }
      );
    }

    await prisma.testCaseCategory.delete({ where: { id } });

    return NextResponse.json({ message: "分类删除成功" });
  } catch (error) {
    console.error("删除测试用例分类错误:", error);
    return NextResponse.json({ error: "删除测试用例分类失败" }, { status: 500 });
  }
}
