import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    // 接口总数
    const apiCount = await prisma.api.count();

    // 用例总数
    const testCaseCount = await prisma.testCase.count();

    // 执行次数（套件执行记录）
    const executionCount = await prisma.testSuiteExecution.count();

    // 失败用例
    const failedExecutions = await prisma.testCaseExecution.count({
      where: { status: "failed" },
    });

    // 成功率
    const totalCaseExecutions = await prisma.testCaseExecution.count();
    const successRate =
      totalCaseExecutions > 0
        ? Math.round(
            ((totalCaseExecutions - failedExecutions) / totalCaseExecutions) *
              100
          )
        : 100;

    // 最近 7 天执行趋势
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const recentExecutions = await prisma.testSuiteExecution.findMany({
      where: { createdAt: { gte: sevenDaysAgo } },
      orderBy: { createdAt: "asc" },
    });

    // 按天聚合
    const trendData: { date: string; success: number; failed: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = `${date.getMonth() + 1}/${date.getDate()}`;

      const dayStart = new Date(date);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(date);
      dayEnd.setHours(23, 59, 59, 999);

      const dayExecutions = recentExecutions.filter(
        (e) => e.createdAt >= dayStart && e.createdAt <= dayEnd
      );

      const success = dayExecutions.filter(
        (e) => e.status === "completed"
      ).length;
      const failed = dayExecutions.filter((e) => e.status === "failed").length;

      trendData.push({ date: dateStr, success, failed });
    }

    // 最近执行记录
    const recentRecords = await prisma.testSuiteExecution.findMany({
      take: 10,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      stats: {
        apiCount,
        testCaseCount,
        executionCount,
        failedCount: failedExecutions,
        successRate,
      },
      trend: trendData,
      recentRecords,
    });
  } catch (error) {
    console.error("仪表盘数据获取错误:", error);
    return NextResponse.json(
      { error: "获取仪表盘数据失败" },
      { status: 500 }
    );
  }
}
