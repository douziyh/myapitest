import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toNumber(value: unknown, fallback: number) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function normalizeSettings(settings: Awaited<ReturnType<typeof prisma.platformSettings.findFirst>>) {
  return {
    id: settings?.id || "",
    baseUrl: settings?.baseUrl || "",
    tokenMode: settings?.tokenMode || "custom",
    tokenHeader: settings?.tokenHeader || "Authorization",
    tokenValue: settings?.tokenValue || "",
    sessionLoginApi: settings?.sessionLoginApi || "",
    sessionCookies: settings?.sessionCookies || "",
    allowedHeaders: settings?.allowedHeaders || "Content-Type,Accept,Authorization",
    aiProvider: settings?.aiProvider || "openai",
    aiModel: settings?.aiModel || "gpt-4o-mini",
    aiBaseUrl: settings?.aiBaseUrl || "",
    aiTemperature: settings?.aiTemperature ?? 0.2,
    aiMaxTokens: settings?.aiMaxTokens ?? 2000,
    hasAiApiKey: Boolean(settings?.aiApiKey),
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
    const settings = await prisma.platformSettings.findFirst();
    return NextResponse.json({ settings: normalizeSettings(settings) });
  } catch (error) {
    console.error("获取平台设置失败:", error);
    return NextResponse.json({ error: "获取平台设置失败" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const unauthorized = await requireUser();
  if (unauthorized) return unauthorized;

  try {
    const body = await request.json();
    const existing = await prisma.platformSettings.findFirst();
    const aiApiKey = typeof body.aiApiKey === "string" ? body.aiApiKey.trim() : "";
    const data = {
      aiProvider: "openai",
      aiModel: typeof body.aiModel === "string" && body.aiModel.trim() ? body.aiModel.trim() : "gpt-4o-mini",
      aiBaseUrl: typeof body.aiBaseUrl === "string" ? body.aiBaseUrl.trim() : "",
      aiTemperature: toNumber(body.aiTemperature, existing?.aiTemperature ?? 0.2),
      aiMaxTokens: Math.max(256, Math.floor(toNumber(body.aiMaxTokens, existing?.aiMaxTokens ?? 2000))),
      aiApiKey: aiApiKey || existing?.aiApiKey || "",
    };

    const settings = existing
      ? await prisma.platformSettings.update({ where: { id: existing.id }, data })
      : await prisma.platformSettings.create({ data });

    return NextResponse.json({ settings: normalizeSettings(settings) });
  } catch (error) {
    console.error("保存平台设置失败:", error);
    return NextResponse.json({ error: "保存平台设置失败" }, { status: 500 });
  }
}
