import { cookies } from "next/headers";
import prisma from "./prisma";
import { verifySession as checkSession } from "./session";

/** 获取当前登录用户，未登录返回 null */
export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session_token")?.value;

  if (!token) return null;

  const session = await checkSession(token);
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
  });

  if (!user || user.status === "inactive") return null;

  return user;
}

/** 要求登录，未登录抛出错误 */
export async function requireAuth() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("未授权");
  }
  return user;
}

/** 要求管理员权限 */
export async function requireAdmin() {
  const user = await requireAuth();
  if (user.role !== "admin") {
    throw new Error("需要管理员权限");
  }
  return user;
}
