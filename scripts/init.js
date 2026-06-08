// 初始化脚本：创建默认管理员账号和平台配置
const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");

const prisma = new PrismaClient();

const ITERATIONS = 100000;
const KEY_LENGTH = 64;
const DIGEST = "sha512";

function hashPassword(password, salt) {
  return crypto
    .pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, DIGEST)
    .toString("hex");
}

async function main() {
  console.log("开始初始化数据库...");

  // 检查是否已存在默认管理员
  const existing = await prisma.user.findUnique({
    where: { username: "zyh" },
  });

  if (existing) {
    console.log("默认管理员 zyh 已存在，跳过创建");
  } else {
    const salt = crypto.randomBytes(16).toString("hex");
    const hashedPassword = hashPassword("zyh123", salt);

    await prisma.user.create({
      data: {
        username: "zyh",
        password: hashedPassword,
        salt: salt,
        role: "admin",
        status: "active",
      },
    });
    console.log("默认管理员 zyh/zyh123 创建成功");
  }

  // 检查平台配置是否存在
  const settingsCount = await prisma.platformSettings.count();
  if (settingsCount === 0) {
    await prisma.platformSettings.create({
      data: {},
    });
    console.log("平台配置初始化成功");
  } else {
    console.log("平台配置已存在，跳过创建");
  }

  console.log("数据库初始化完成！");
}

main()
  .catch((e) => {
    console.error("初始化失败:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
