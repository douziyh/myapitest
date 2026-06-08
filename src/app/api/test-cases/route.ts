import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  buildTestStepsFromFlowConfig,
  normalizeFlowConfig,
} from "@/lib/test-case-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function collectDescendantCategoryIds(
  categories: { id: string; parentId: string | null }[],
  rootId: string
) {
  const result: string[] = [];
  const queue = [rootId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = categories.filter((category) => category.parentId === currentId);
    children.forEach((child) => {
      result.push(child.id);
      queue.push(child.id);
    });
  }

  return result;
}

async function normalizeCategoryId(categoryId: unknown) {
  if (!categoryId || typeof categoryId !== "string") return null;

  const category = await prisma.testCaseCategory.findUnique({
    where: { id: categoryId },
  });

  if (!category) {
    throw new Error("测试用例分类不存在");
  }

  return categoryId;
}

// GET /api/test-cases - 获取测试用例列表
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
    const categoryId = searchParams.get("categoryId") || "";
    const uncategorized = searchParams.get("uncategorized") === "true";

    const where: {
      OR?: { name?: { contains: string }; description?: { contains: string } }[];
      categoryId?: string | null | { in: string[] };
    } = {};

    if (keyword) {
      where.OR = [
        { name: { contains: keyword } },
        { description: { contains: keyword } },
      ];
    }

    if (uncategorized) {
      where.categoryId = null;
    } else if (categoryId) {
      const category = await prisma.testCaseCategory.findUnique({ where: { id: categoryId } });
      if (!category) {
        return NextResponse.json({ error: "测试用例分类不存在" }, { status: 404 });
      }

      const categories = await prisma.testCaseCategory.findMany({
        select: { id: true, parentId: true },
      });
      where.categoryId = {
        in: [categoryId, ...collectDescendantCategoryIds(categories, categoryId)],
      };
    }

    const [testCases, total] = await Promise.all([
      prisma.testCase.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          category: {
            select: {
              id: true,
              name: true,
              parentId: true,
            },
          },
          _count: {
            select: { steps: true },
          },
        },
      }),
      prisma.testCase.count({ where }),
    ]);

    return NextResponse.json({ testCases, total, page, pageSize });
  } catch (error) {
    console.error("获取测试用例列表错误:", error);
    return NextResponse.json(
      { error: "获取测试用例列表失败" },
      { status: 500 }
    );
  }
}

// POST /api/test-cases - 创建测试用例
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const name = (body.name || "").trim();
    const description = (body.description || "").trim();
    const categoryId = await normalizeCategoryId(body.categoryId);
    const generationMode = body.generationMode === "auto" ? "auto" : "manual";
    const flowConfig = normalizeFlowConfig(body.flowConfig);

    if (!name) {
      return NextResponse.json(
        { error: "测试用例名称不能为空" },
        { status: 400 }
      );
    }

    let flowConfigJson: string;
    try {
      flowConfigJson = JSON.stringify(flowConfig);
    } catch (jsonError) {
      console.error("序列化 flowConfig 失败:", jsonError);
      return NextResponse.json(
        { error: "流程配置序列化失败，请检查节点数据" },
        { status: 400 }
      );
    }

    const steps = buildTestStepsFromFlowConfig(flowConfig);

    const testCase = await prisma.testCase.create({
      data: {
        name,
        description,
        categoryId,
        flowConfig: flowConfigJson,
        generationMode,
        steps: {
          create: steps.map((step) => ({
            stepOrder: step.stepOrder,
            nodeType: step.nodeType,
            nodeId: step.nodeId,
            label: step.label,
            method: step.method,
            url: step.url,
            headers: step.headers,
            queryParams: step.queryParams,
            body: step.body,
            assertions: step.assertions,
            responseExtract: step.responseExtract,
            waitMs: step.waitMs,
          })),
        },
      },
      include: {
        steps: {
          orderBy: { stepOrder: "asc" },
        },
      },
    });

    return NextResponse.json({ testCase }, { status: 201 });
  } catch (error) {
    console.error("创建测试用例错误:", error);
    return NextResponse.json(
      { error: "创建测试用例失败" },
      { status: 500 }
    );
  }
}

// DELETE /api/test-cases - 批量删除测试用例
export async function DELETE(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((id: unknown): id is string => typeof id === "string" && !!id.trim())
      : [];

    if (ids.length === 0) {
      return NextResponse.json({ error: "请选择要删除的测试用例" }, { status: 400 });
    }

    const existing = await prisma.testCase.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    const existingIds = existing.map((item) => item.id);

    if (existingIds.length === 0) {
      return NextResponse.json({ error: "测试用例不存在" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      const caseExecutions = await tx.testCaseExecution.findMany({
        where: { testCaseId: { in: existingIds } },
        select: { id: true },
      });
      const caseExecutionIds = caseExecutions.map((item) => item.id);

      if (caseExecutionIds.length > 0) {
        const stepExecutions = await tx.testStepExecution.findMany({
          where: { caseExecutionId: { in: caseExecutionIds } },
          select: { id: true },
        });
        const stepExecutionIds = stepExecutions.map((item) => item.id);

        if (stepExecutionIds.length > 0) {
          await tx.executionLog.deleteMany({
            where: { stepExecutionId: { in: stepExecutionIds } },
          });
          await tx.testStepExecution.deleteMany({
            where: { id: { in: stepExecutionIds } },
          });
        }

        await tx.testCaseExecution.deleteMany({
          where: { id: { in: caseExecutionIds } },
        });
      }

      await tx.testCase.deleteMany({ where: { id: { in: existingIds } } });
    });

    return NextResponse.json({
      message: `成功删除 ${existingIds.length} 条测试用例`,
      count: existingIds.length,
    });
  } catch (error) {
    console.error("批量删除测试用例错误:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "批量删除测试用例失败" },
      { status: 500 }
    );
  }
}
