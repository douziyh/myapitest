import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  buildTestStepsFromFlowConfig,
  normalizeFlowConfig,
} from "@/lib/test-case-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

// GET /api/test-cases/[id] - 获取测试用例详情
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

    const testCase = await prisma.testCase.findUnique({
      where: { id },
      include: {
        category: {
          select: {
            id: true,
            name: true,
            parentId: true,
          },
        },
        steps: {
          orderBy: { stepOrder: "asc" },
        },
      },
    });

    if (!testCase) {
      return NextResponse.json(
        { error: "测试用例不存在" },
        { status: 404 }
      );
    }

    return NextResponse.json({ testCase });
  } catch (error) {
    console.error("获取测试用例详情错误:", error);
    return NextResponse.json(
      { error: "获取测试用例详情失败" },
      { status: 500 }
    );
  }
}

// PUT /api/test-cases/[id] - 更新测试用例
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
    const description = (body.description || "").trim();
    const categoryId = await normalizeCategoryId(body.categoryId);
    const flowConfig = normalizeFlowConfig(body.flowConfig);

    if (!name) {
      return NextResponse.json(
        { error: "测试用例名称不能为空" },
        { status: 400 }
      );
    }

    const existing = await prisma.testCase.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "测试用例不存在" },
        { status: 404 }
      );
    }

    const flowConfigJson = JSON.stringify(flowConfig);
    const steps = buildTestStepsFromFlowConfig(flowConfig);

    const oldSteps = await prisma.testStep.findMany({
      where: { testCaseId: id },
      select: { id: true },
    });
    const oldStepIds = oldSteps.map((step) => step.id);

    await prisma.$transaction(async (tx) => {
      if (oldStepIds.length > 0) {
        const oldStepExecutions = await tx.testStepExecution.findMany({
          where: { testStepId: { in: oldStepIds } },
          select: { id: true },
        });
        const oldStepExecutionIds = oldStepExecutions.map((item) => item.id);

        if (oldStepExecutionIds.length > 0) {
          await tx.executionLog.deleteMany({
            where: { stepExecutionId: { in: oldStepExecutionIds } },
          });
          await tx.testStepExecution.deleteMany({
            where: { id: { in: oldStepExecutionIds } },
          });
        }
      }

      await tx.testStep.deleteMany({ where: { testCaseId: id } });
    });

    const testCase = await prisma.testCase.update({
      where: { id },
      data: {
        name,
        description,
        categoryId,
        flowConfig: flowConfigJson,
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
        category: {
          select: {
            id: true,
            name: true,
            parentId: true,
          },
        },
        steps: {
          orderBy: { stepOrder: "asc" },
        },
      },
    });

    return NextResponse.json({ testCase });
  } catch (error) {
    console.error("更新测试用例错误:", error);
    return NextResponse.json(
      { error: "更新测试用例失败" },
      { status: 500 }
    );
  }
}

// DELETE /api/test-cases/[id] - 删除测试用例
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

    const existing = await prisma.testCase.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "测试用例不存在" },
        { status: 404 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const caseExecutions = await tx.testCaseExecution.findMany({
        where: { testCaseId: id },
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

      await tx.testCase.delete({ where: { id } });
    });

    return NextResponse.json({ message: "测试用例删除成功" });
  } catch (error) {
    console.error("删除测试用例错误:", error);
    return NextResponse.json(
      { error: "删除测试用例失败" },
      { status: 500 }
    );
  }
}
