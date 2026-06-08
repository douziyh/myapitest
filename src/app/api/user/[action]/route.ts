import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { generateSalt, hashPassword, verifyPassword } from "@/lib/crypto";
import { createSession, cleanExpiredSessions } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleLogin(request: NextRequest) {
  const { username, password } = await request.json();

  if (!username || !password) {
    return NextResponse.json(
      { error: "用户名和密码不能为空" },
      { status: 400 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { username },
  });

  if (!user) {
    return NextResponse.json(
      { error: "用户名或密码错误" },
      { status: 401 }
    );
  }

  if (user.status === "inactive") {
    return NextResponse.json(
      { error: "账号已被禁用" },
      { status: 403 }
    );
  }

  const isValid = verifyPassword(password, user.salt, user.password);
  if (!isValid) {
    return NextResponse.json(
      { error: "用户名或密码错误" },
      { status: 401 }
    );
  }

  await cleanExpiredSessions(user.id);
  const token = await createSession(user.id);

  const response = NextResponse.json({
    message: "登录成功",
    user: { id: user.id, username: user.username, role: user.role },
  });

  response.cookies.set("session_token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 24 * 60 * 60,
    path: "/",
  });

  return response;
}

async function handleRegister(request: NextRequest) {
  const { username, password } = await request.json();

  if (!username || !password) {
    return NextResponse.json(
      { error: "用户名和密码不能为空" },
      { status: 400 }
    );
  }

  if (username.length < 2 || username.length > 20) {
    return NextResponse.json(
      { error: "用户名长度应为 2-20 个字符" },
      { status: 400 }
    );
  }

  if (password.length < 6) {
    return NextResponse.json(
      { error: "密码长度不能少于 6 个字符" },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findUnique({
    where: { username },
  });
  if (existing) {
    return NextResponse.json(
      { error: "用户名已存在" },
      { status: 409 }
    );
  }

  const salt = generateSalt();
  const hashedPassword = hashPassword(password, salt);

  const user = await prisma.user.create({
    data: {
      username,
      password: hashedPassword,
      salt,
      role: "user",
      status: "active",
    },
  });

  const token = await createSession(user.id);

  const response = NextResponse.json({
    message: "注册成功",
    user: { id: user.id, username: user.username, role: user.role },
  });

  response.cookies.set("session_token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 24 * 60 * 60,
    path: "/",
  });

  return response;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ action: string }> }
) {
  try {
    const { action } = await params;

    if (action === "login") {
      return await handleLogin(request);
    }

    if (action === "register") {
      return await handleRegister(request);
    }

    return NextResponse.json({ error: "接口不存在" }, { status: 404 });
  } catch (error) {
    console.error("用户动作接口错误:", error);
    return NextResponse.json(
      { error: "请求失败，请稍后重试" },
      { status: 500 }
    );
  }
}
