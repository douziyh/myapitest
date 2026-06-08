import crypto from "crypto";

// PBKDF2 加密配置
const ITERATIONS = 100000;
const KEY_LENGTH = 64;
const DIGEST = "sha512";

/** 生成随机盐值 */
export function generateSalt(): string {
  return crypto.randomBytes(16).toString("hex");
}

/** 用 PBKDF2 + salt 加密密码 */
export function hashPassword(password: string, salt: string): string {
  return crypto
    .pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, DIGEST)
    .toString("hex");
}

/** 验证密码是否匹配 */
export function verifyPassword(
  password: string,
  salt: string,
  hashedPassword: string
): boolean {
  const hash = hashPassword(password, salt);
  return hash === hashedPassword;
}

/** 生成随机 token */
export function generateToken(): string {
  return crypto.randomBytes(32).toString("hex");
}
