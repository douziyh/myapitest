import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 声明空 turbopack 配置，表示我们确认使用 Turbopack
  turbopack: {},
  allowedDevOrigins: ["192.168.1.114", "172.17.224.1"],
};

export default nextConfig;
