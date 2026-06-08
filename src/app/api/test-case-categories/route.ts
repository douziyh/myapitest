import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface CategoryRow {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  _count: {
    testCases: number;
  };
}

interface CategoryNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  testCaseCount: number;
  children: CategoryNode[];
}

function buildCategoryTree(categories: CategoryRow[]): CategoryNode[] {
  const nodeMap = new Map<string, CategoryNode>();
  const roots: CategoryNode[] = [];

  categories.forEach((category) => {
    nodeMap.set(category.id, {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      sortOrder: category.sortOrder,
      testCaseCount: category._count.testCases,
      children: [],
    });
  });

  categories.forEach((category) => {
    const node = nodeMap.get(category.id)!;
    if (category.parentId && nodeMap.has(category.parentId)) {
      nodeMap.get(category.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const categories = await prisma.testCaseCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        _count: {
          select: { testCases: true },
        },
      },
    });

    return NextResponse.json({ categories: buildCategoryTree(categories) });
  } catch (error) {
    console.error("获取测试用例分类错误:", error);
    return NextResponse.json({ error: "获取测试用例分类失败" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const name = (body.name || "").trim();
    const parentId = body.parentId || null;

    if (!name) {
      return NextResponse.json({ error: "分类名称不能为空" }, { status: 400 });
    }

    if (parentId) {
      const parent = await prisma.testCaseCategory.findUnique({ where: { id: parentId } });
      if (!parent) {
        return NextResponse.json({ error: "父分类不存在" }, { status: 404 });
      }
    }

    const duplicate = await prisma.testCaseCategory.findFirst({
      where: {
        name,
        parentId,
      },
    });

    if (duplicate) {
      return NextResponse.json({ error: "同级分类名称已存在" }, { status: 409 });
    }

    const category = await prisma.testCaseCategory.create({
      data: {
        name,
        parentId,
      },
    });

    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    console.error("创建测试用例分类错误:", error);
    return NextResponse.json({ error: "创建测试用例分类失败" }, { status: 500 });
  }
}
