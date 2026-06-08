import { NextRequest, NextResponse } from "next/server";
import { deleteSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get("session_token")?.value;

    if (token) {
      await deleteSession(token);
    }

    const response = NextResponse.json({ message: "已登出" });
    response.cookies.set("session_token", "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 0,
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("登出错误:", error);
    return NextResponse.json(
      { error: "登出失败" },
      { status: 500 }
    );
  }
}
