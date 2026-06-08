import { NextResponse } from "next/server";
import type { Conversation, ConversationMessage } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "未授权" }, { status: 401 });
  }
  return null;
}

export async function GET() {
  const unauthorized = await requireUser();
  if (unauthorized) return unauthorized;

  try {
    const conversations = await prisma.conversation.findMany({
      orderBy: { updatedAt: "desc" },
      take: 20,
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });

    return NextResponse.json({ conversations: conversations.map(normalizeConversation).filter(Boolean) });
  } catch (error) {
    console.error("获取 AI 对话失败:", error);
    return NextResponse.json({ error: "获取 AI 对话失败" }, { status: 500 });
  }
}

export async function POST() {
  const unauthorized = await requireUser();
  if (unauthorized) return unauthorized;

  try {
    const conversation = await prisma.conversation.create({
      data: { title: "新对话" },
      include: { messages: true },
    });

    return NextResponse.json({ conversation: normalizeConversation(conversation) });
  } catch (error) {
    console.error("新建 AI 对话失败:", error);
    return NextResponse.json({ error: "新建 AI 对话失败" }, { status: 500 });
  }
}
