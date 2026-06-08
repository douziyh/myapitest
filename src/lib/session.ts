import prisma from "./prisma";

const SESSION_DURATION_HOURS = 24;

/** 创建新会话 */
export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomUUID().replace(/-/g, "") + Date.now().toString(36);
  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000
  );

  await prisma.session.create({
    data: { userId, token, expiresAt },
  });

  return token;
}

/** 验证 session token，有效则返回 session 记录 */
export async function verifySession(token: string) {
  const session = await prisma.session.findUnique({
    where: { token },
  });

  if (!session) return null;

  // 过期则删除
  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } });
    return null;
  }

  return session;
}

/** 删除会话（登出） */
export async function deleteSession(token: string) {
  try {
    await prisma.session.delete({ where: { token } });
  } catch {
    // session 不存在也无所谓
  }
}

/** 清理用户所有过期会话 */
export async function cleanExpiredSessions(userId: string) {
  await prisma.session.deleteMany({
    where: {
      userId,
      expiresAt: { lt: new Date() },
    },
  });
}
