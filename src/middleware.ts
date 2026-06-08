import { NextRequest, NextResponse } from "next/server";

// 不需要登录就能访问的路径
const publicPaths = ["/login", "/register"];

// 不需要鉴权的 API 路径
const publicApiPaths = ["/api/user/login", "/api/user/register"];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 静态资源和 Next.js 内部请求放行
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // 公开页面放行
  if (publicPaths.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // 公开 API 放行
  if (publicApiPaths.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // 检查 session token
  const token = request.cookies.get("session_token")?.value;

  if (!token) {
    // API 请求返回 401
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }
    // 页面请求重定向到登录
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * 匹配所有路径，除了：
     * - _next/static (静态文件)
     * - _next/image (图片优化)
     */
    "/((?!_next/static|_next/image).*)",
  ],
};
