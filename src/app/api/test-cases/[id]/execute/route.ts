import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { resolveTemplate, type RuntimeVariables } from "@/lib/test-case-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AssertionConfig = {
  type: "statusCode" | "jsonPath" | "regex";
  expected: string;
  jsonPath?: string;
  operator?: "equals" | "contains" | "greaterThan" | "lessThan";
};

type ResponseExtractConfig = {
  variableName: string;
  jsonPath: string;
  defaultValue?: string;
};

function safeJsonParse<T>(input: string, fallback: T): T {
  try {
    return JSON.parse(input) as T;
  } catch {
    return fallback;
  }
}

function getValueBySimpleJsonPath(data: unknown, jsonPath: string): unknown {
  if (!jsonPath || !jsonPath.startsWith("$.")) return undefined;

  const parts = jsonPath.slice(2).split(".").filter(Boolean);
  let current: unknown = data;

  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number(part);
      if (Number.isNaN(index)) return undefined;
      current = current[index];
      continue;
    }
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }

  return current;
}

function compareValues(actual: unknown, expected: string, operator: AssertionConfig["operator"] = "equals") {
  const actualText = actual === null || actual === undefined ? "" : String(actual);

  if (operator === "contains") return actualText.includes(expected);
  if (operator === "greaterThan") return Number(actual) > Number(expected);
  if (operator === "lessThan") return Number(actual) < Number(expected);
  return actualText === expected;
}

function runAssertions(configs: AssertionConfig[], responseStatus: number, responseText: string, responseJson: unknown) {
  return configs.map((config) => {
    let passed = false;
    let actual: unknown = "";

    if (config.type === "statusCode") {
      actual = responseStatus;
      passed = String(responseStatus) === String(config.expected);
    }

    if (config.type === "jsonPath") {
      actual = getValueBySimpleJsonPath(responseJson, config.jsonPath || "");
      passed = compareValues(actual, config.expected, config.operator);
    }

    if (config.type === "regex") {
      actual = responseText;
      try {
        passed = new RegExp(config.expected).test(responseText);
      } catch {
        passed = false;
      }
    }

    return {
      ...config,
      actual,
      passed,
    };
  });
}

function extractVariables(configs: ResponseExtractConfig[], responseJson: unknown): RuntimeVariables {
  const result: RuntimeVariables = {};

  for (const config of configs) {
    if (!config.variableName) continue;
    const value = getValueBySimpleJsonPath(responseJson, config.jsonPath);
    result[config.variableName] = value ?? config.defaultValue ?? "";
  }

  return result;
}

function formatStepError(error: unknown) {
  if (error instanceof TypeError && error.message.includes("fetch")) {
    return "服务器无法访问该 API 地址。请检查地址是否只能在你的本机/内网访问，或确认服务器网络可以连通该地址。";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "步骤执行失败";
}

function buildUrl(url: string, queryParamsText: string, baseUrl: string) {
  const queryParams = safeJsonParse<Record<string, string>>(queryParamsText, {});
  const finalUrl = new URL(url, baseUrl);

  Object.entries(queryParams).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      finalUrl.searchParams.set(key, String(value));
    }
  });

  return finalUrl.toString();
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const { id } = await params;
    const requestBaseUrl = new URL(request.url).origin;
    const testCase = await prisma.testCase.findUnique({
      where: { id },
      include: {
        steps: {
          orderBy: { stepOrder: "asc" },
        },
      },
    });

    if (!testCase) {
      return NextResponse.json({ error: "测试用例不存在" }, { status: 404 });
    }

    const caseExecution = await prisma.testCaseExecution.create({
      data: {
        testCaseId: testCase.id,
        status: "running",
        startedAt: new Date(),
      },
    });

    const variables: RuntimeVariables = {};
    let casePassed = true;

    for (const step of testCase.steps) {
      const stepExecution = await prisma.testStepExecution.create({
        data: {
          caseExecutionId: caseExecution.id,
          testStepId: step.id,
          nodeId: step.nodeId,
          status: "running",
          startedAt: new Date(),
        },
      });

      try {
        await prisma.executionLog.create({
          data: {
            stepExecutionId: stepExecution.id,
            level: "info",
            message: `开始执行步骤：${step.label || step.nodeId}`,
          },
        });

        if (step.nodeType === "wait") {
          await new Promise((resolve) => setTimeout(resolve, Math.min(step.waitMs, 10000)));
          await prisma.testStepExecution.update({
            where: { id: stepExecution.id },
            data: {
              status: "passed",
              finishedAt: new Date(),
            },
          });
          continue;
        }

        const method = resolveTemplate(step.method || "GET", variables).toUpperCase();
        const rawUrl = resolveTemplate(step.url, variables);
        const headersText = resolveTemplate(step.headers || "{}", variables);
        const queryParamsText = resolveTemplate(step.queryParams || "{}", variables);
        const bodyText = resolveTemplate(step.body || "", variables);
        const headers = safeJsonParse<Record<string, string>>(headersText, {});
        const finalUrl = buildUrl(rawUrl, queryParamsText, requestBaseUrl);

        const started = Date.now();
        const response = await fetch(finalUrl, {
          method,
          headers,
          body: method === "GET" || method === "HEAD" ? undefined : bodyText || undefined,
        });
        const responseTime = Date.now() - started;
        const responseText = await response.text();
        const responseJson = safeJsonParse<unknown>(responseText, null);

        const assertions = safeJsonParse<AssertionConfig[]>(step.assertions, []);
        const assertionResults = runAssertions(assertions, response.status, responseText, responseJson);
        const assertionsPassed = assertionResults.every((item) => item.passed);

        const extracts = safeJsonParse<ResponseExtractConfig[]>(step.responseExtract, []);
        const extractedVariables = extractVariables(extracts, responseJson);
        Object.assign(variables, extractedVariables);

        const hasAssertions = assertions.length > 0;
        const stepPassed = hasAssertions ? assertionsPassed : response.ok;
        if (!stepPassed) casePassed = false;

        await prisma.testStepExecution.update({
          where: { id: stepExecution.id },
          data: {
            status: stepPassed ? "passed" : "failed",
            requestHeaders: JSON.stringify(headers),
            requestBody: bodyText,
            responseStatus: response.status,
            responseHeaders: JSON.stringify(Object.fromEntries(response.headers.entries())),
            responseBody: responseText,
            responseTime,
            assertionsResult: JSON.stringify(assertionResults),
            extractResult: JSON.stringify(extractedVariables),
            finishedAt: new Date(),
          },
        });

        await prisma.executionLog.create({
          data: {
            stepExecutionId: stepExecution.id,
            level: stepPassed ? "info" : "error",
            message: stepPassed ? "步骤执行通过" : "步骤执行失败",
          },
        });

        if (!stepPassed) break;
      } catch (stepError) {
        casePassed = false;
        const errorMessage = formatStepError(stepError);

        await prisma.testStepExecution.update({
          where: { id: stepExecution.id },
          data: {
            status: "failed",
            errorMessage,
            finishedAt: new Date(),
          },
        });

        await prisma.executionLog.create({
          data: {
            stepExecutionId: stepExecution.id,
            level: "error",
            message: errorMessage,
          },
        });

        break;
      }
    }

    const finishedExecution = await prisma.testCaseExecution.update({
      where: { id: caseExecution.id },
      data: {
        status: casePassed ? "passed" : "failed",
        finishedAt: new Date(),
      },
      include: {
        stepExecutions: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    return NextResponse.json({
      execution: finishedExecution,
      variables,
      error: casePassed ? undefined : finishedExecution.stepExecutions.find((step) => step.status === "failed")?.errorMessage || "测试用例执行失败",
    });
  } catch (error) {
    console.error("执行测试用例错误:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "执行测试用例失败" },
      { status: 500 }
    );
  }
}
