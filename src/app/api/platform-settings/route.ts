import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function trimString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeAllowedHeaders(value: unknown) {
  const headers = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];

  const normalized = headers
    .map((header) => (typeof header === "string" ? header.trim() : ""))
    .filter(Boolean);

  return Array.from(new Set(normalized)).join(",");
}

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
    const data: Prisma.PlatformSettingsUncheckedCreateInput = {
      baseUrl: existing?.baseUrl || "",
      tokenMode: existing?.tokenMode || "custom",
      tokenHeader: existing?.tokenHeader || "Authorization",
      tokenValue: existing?.tokenValue || "",
      sessionLoginApi: existing?.sessionLoginApi || "",
      sessionCookies: existing?.sessionCookies || "",
      allowedHeaders: existing?.allowedHeaders || "Content-Type,Accept,Authorization",
      aiProvider: existing?.aiProvider || "openai",
      aiModel: existing?.aiModel || "gpt-4o-mini",
      aiBaseUrl: existing?.aiBaseUrl || "",
      aiTemperature: existing?.aiTemperature ?? 0.2,
      aiMaxTokens: existing?.aiMaxTokens ?? 2000,
      aiApiKey: existing?.aiApiKey || "",
    };

    if ("baseUrl" in body) data.baseUrl = trimString(body.baseUrl);
    if ("tokenMode" in body) data.tokenMode = trimString(body.tokenMode) || "custom";
    if ("tokenHeader" in body) data.tokenHeader = trimString(body.tokenHeader) || "Authorization";
    if ("tokenValue" in body) data.tokenValue = trimString(body.tokenValue);
    if ("sessionLoginApi" in body) data.sessionLoginApi = trimString(body.sessionLoginApi);
    if ("sessionCookies" in body) data.sessionCookies = trimString(body.sessionCookies);
    if ("allowedHeaders" in body) data.allowedHeaders = normalizeAllowedHeaders(body.allowedHeaders) || "Content-Type,Accept,Authorization";

    if ("aiProvider" in body) data.aiProvider = trimString(body.aiProvider) || "openai";
    if ("aiModel" in body) data.aiModel = trimString(body.aiModel) || "gpt-4o-mini";
    if ("aiBaseUrl" in body) data.aiBaseUrl = trimString(body.aiBaseUrl);
    if ("aiTemperature" in body) data.aiTemperature = toNumber(body.aiTemperature, existing?.aiTemperature ?? 0.2);
    if ("aiMaxTokens" in body) {
      data.aiMaxTokens = Math.max(256, Math.floor(toNumber(body.aiMaxTokens, existing?.aiMaxTokens ?? 2000)));
    }
    if ("aiApiKey" in body) {
      const aiApiKey = trimString(body.aiApiKey);
      data.aiApiKey = aiApiKey || existing?.aiApiKey || "";
    }

    const settings = existing
      ? await prisma.platformSettings.update({ where: { id: existing.id }, data })
      : await prisma.platformSettings.create({ data });

    return NextResponse.json({ settings: normalizeSettings(settings) });
  } catch (error) {
    console.error("保存平台设置失败:", error);
    return NextResponse.json({ error: "保存平台设置失败" }, { status: 500 });
  }
}
