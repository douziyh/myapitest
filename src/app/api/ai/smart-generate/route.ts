import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import type { Conversation, ConversationMessage } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { normalizeFlowConfig } from "@/lib/test-case-utils";
import type { StoredFlowConfig } from "@/lib/test-case-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface AiDraftResponse {
  name?: unknown;
  description?: unknown;
  flowConfig?: unknown;
}

function extractJsonObject(content: string) {
  const trimmed = content.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return trimmed;
  return trimmed.slice(start, end + 1);
}

type ConversationWithMessages = Conversation & { messages: ConversationMessage[] };

function normalizeConversation(conversation: ConversationWithMessages) {
  return {
    id: conversation.id,
    title: conversation.title || "未命名对话",
    updatedAt: conversation.updatedAt.toISOString(),
    messages: conversation.messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      messageType: message.messageType,
      createdAt: message.createdAt.toISOString(),
    })),
  };
}

function normalizeDraft(raw: AiDraftResponse, prompt: string) {
  const name = typeof raw.name === "string" && raw.name.trim()
    ? raw.name.trim().slice(0, 80)
    : `AI生成用例-${new Date().toLocaleString("zh-CN", { hour12: false })}`;
  const description = typeof raw.description === "string" ? raw.description.trim() : prompt;
  const flowConfig = normalizeFlowConfig(raw.flowConfig);

  if (flowConfig.nodes.length === 0) {
    throw new Error("AI 没有生成任何步骤，请把接口地址、请求方式或业务流程描述得更具体一点");
  }

  const safeFlowConfig: StoredFlowConfig = {
    nodes: flowConfig.nodes.map((node, index) => ({
      ...node,
      id: node.id || `ai-node-${index + 1}`,
      type: node.type === "wait" ? "wait" : "api",
      position: node.position || { x: 120 + index * 260, y: 120 },
      data: {
        label: node.data?.label || `步骤 ${index + 1}`,
        description: node.data?.description || "",
        waitMs: node.type === "wait" ? Number(node.data?.waitMs || 1000) : undefined,
        apiMethod: node.type === "wait" ? undefined : (node.data?.apiMethod || "GET"),
        apiUrl: node.type === "wait" ? undefined : (node.data?.apiUrl || "/api/example"),
        apiHeaders: node.type === "wait" ? undefined : (node.data?.apiHeaders || "{}"),
        apiQueryParams: node.type === "wait" ? undefined : (node.data?.apiQueryParams || "{}"),
        apiBody: node.type === "wait" ? undefined : (node.data?.apiBody || ""),
        assertions: Array.isArray(node.data?.assertions) ? node.data.assertions : [],
        responseExtract: Array.isArray(node.data?.responseExtract) ? node.data.responseExtract : [],
      },
    })),
    edges: flowConfig.edges,
    variables: flowConfig.variables,
  };

  return { name, description, flowConfig: safeFlowConfig };
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }

    const body = await request.json();
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const conversationId = typeof body.conversationId === "string" ? body.conversationId : "";

    if (!prompt) {
      return NextResponse.json({ error: "请输入你想生成的测试用例需求" }, { status: 400 });
    }

    let conversation = conversationId
      ? await prisma.conversation.findUnique({ where: { id: conversationId } })
      : null;

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: { title: prompt.slice(0, 30) || "新对话" },
      });
    }

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        title: conversation.title === "新对话" || !conversation.title ? prompt.slice(0, 30) : conversation.title,
        messages: {
          create: { role: "user", content: prompt },
        },
      },
    });

    const settings = await prisma.platformSettings.findFirst();
    const apiKey = settings?.aiApiKey || process.env.OPENAI_API_KEY;
    const baseURL = settings?.aiBaseUrl || process.env.OPENAI_BASE_URL || undefined;
    const model = settings?.aiModel || process.env.OPENAI_MODEL || "gpt-4o-mini";

    if (!apiKey) {
      return NextResponse.json(
        { error: "请先在本页面 AI 配置里填写 API Key，或设置 OPENAI_API_KEY 环境变量" },
        { status: 400 }
      );
    }

    const client = new OpenAI({ apiKey, baseURL });
    const completion = await client.chat.completions.create({
      model,
      temperature: settings?.aiTemperature ?? 0.2,
      max_tokens: settings?.aiMaxTokens ?? 2000,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `你是接口测试用例生成助手。只返回 JSON，不要 Markdown。
返回格式：
{
  "name": "测试用例名称",
  "description": "用例说明",
  "flowConfig": {
    "nodes": [
      {
        "id": "api-1",
        "type": "api",
        "position": { "x": 120, "y": 120 },
        "data": {
          "label": "步骤名称",
          "description": "步骤说明",
          "apiMethod": "GET",
          "apiUrl": "/api/example",
          "apiHeaders": "{}",
          "apiQueryParams": "{}",
          "apiBody": "",
          "assertions": [{ "type": "statusCode", "expected": "200" }],
          "responseExtract": []
        }
      }
    ],
    "edges": [],
    "variables": {}
  }
}
规则：
1. nodes 只允许 type 为 api 或 wait。
2. apiHeaders、apiQueryParams 必须是 JSON 字符串。
3. assertions 只使用 statusCode、jsonPath、regex。
4. 如果用户没有提供真实域名或接口路径，用 /api/example 这类占位路径。
5. 多步骤流程要用 edges 串起来。`,
        },
        {
          role: "user",
          content: prompt,
        },
      ],
    });

    const content = completion.choices[0]?.message?.content || "";
    if (!content) {
      return NextResponse.json({ error: "AI 没有返回内容，请重试" }, { status: 502 });
    }

    let rawDraft: AiDraftResponse;
    try {
      rawDraft = JSON.parse(extractJsonObject(content));
    } catch (parseError) {
      console.error("AI 返回 JSON 解析失败:", parseError, content);
      return NextResponse.json({ error: "AI 返回格式不正确，请重试" }, { status: 502 });
    }

    const draft = normalizeDraft(rawDraft, prompt);
    const updatedConversation = await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        messages: {
          create: {
            role: "assistant",
            content: `已生成用例草稿：${draft.name}`,
            messageType: "summary",
            metadata: JSON.stringify({ draft }),
          },
        },
      },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });

    return NextResponse.json({ draft, conversation: normalizeConversation(updatedConversation) });
  } catch (error) {
    console.error("AI 生成用例失败:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI 生成用例失败" },
      { status: 500 }
    );
  }
}
