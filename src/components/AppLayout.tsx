"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Layout,
  Menu,
  Dropdown,
  Breadcrumb,
  Button,
  Space,
  Avatar,
  App,
} from "antd";
import {
  DashboardOutlined,
  ApiOutlined,
  ThunderboltOutlined,
  BranchesOutlined,
  UserOutlined,
  LogoutOutlined,
  SunOutlined,
  MoonOutlined,
  CodeOutlined,
  DatabaseOutlined,
} from "@ant-design/icons";
import { useTheme } from "@/components/ThemeProvider";
import type { MenuProps } from "antd";

const { Header, Content, Footer } = Layout;

// 导航菜单项
const navItems: MenuProps["items"] = [
  { key: "/dashboard", icon: <DashboardOutlined />, label: "仪表盘" },
  { key: "/api-repository", icon: <ApiOutlined />, label: "API 库" },
  {
    key: "/ai-generate",
    icon: <ThunderboltOutlined />,
    label: "AI 生成用例",
  },
  {
    key: "/test-orchestration",
    icon: <BranchesOutlined />,
    label: "测试用例编排",
  },
  {
    key: "/test-cases",
    icon: <DatabaseOutlined />,
    label: "测试用例库",
  },
  {
    key: "/execution",
    icon: <CodeOutlined />,
    label: "用例执行和监控",
  },
];

// 面包屑名称映射
const breadcrumbNameMap: Record<string, string> = {
  "/dashboard": "仪表盘",
  "/api-repository": "API 库",
  "/ai-generate": "AI 生成用例",
  "/test-orchestration": "测试用例编排",
  "/test-cases": "测试用例库",
  "/execution": "用例执行和监控",
  "/reports": "测试报告",
  "/test-suites": "测试套件",
  "/users": "用户管理",
};

interface UserInfo {
  id: string;
  username: string;
  role: string;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { themeMode, toggleTheme } = useTheme();
  const { message } = App.useApp();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/user/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setUser(data.user);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleLogout = async () => {
    await fetch("/api/user/logout", { method: "POST" });
    message.success("已登出");
    router.push("/login");
  };

  // 用户下拉菜单
  const userMenuItems: MenuProps["items"] = [
    {
      key: "users",
      icon: <UserOutlined />,
      label: "用户管理",
      onClick: () => router.push("/users"),
    },
    { type: "divider" },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      label: "退出登录",
      danger: true,
      onClick: handleLogout,
    },
  ];

  // 面包屑
  const breadcrumbItems = (() => {
    const paths = pathname.split("/").filter(Boolean);
    return [
      { title: "首页" },
      ...paths.map((_, index) => {
        const url = "/" + paths.slice(0, index + 1).join("/");
        return { title: breadcrumbNameMap[url] || paths[index] };
      }),
    ];
  })();

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 24px",
          position: "sticky",
          top: 0,
          zIndex: 100,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0, marginRight: 16 }}>
          <div
            style={{
              color: "#fff",
              fontSize: 18,
              fontWeight: "bold",
              marginRight: 20,
              whiteSpace: "nowrap",
            }}
          >
            API 测试平台
          </div>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              overflowX: "auto",
              overflowY: "hidden",
            }}
          >
            <Menu
              theme="dark"
              mode="horizontal"
              selectedKeys={[pathname]}
              items={navItems}
              onClick={({ key }) => router.push(key)}
              style={{ minWidth: "max-content", borderBottom: "none" }}
            />
          </div>
        </div>
        <Space>
          <Button
            type="text"
            icon={themeMode === "dark" ? <SunOutlined /> : <MoonOutlined />}
            onClick={toggleTheme}
            style={{ color: "#fff" }}
          />
          {user && (
            <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
              <Space style={{ color: "#fff", cursor: "pointer" }}>
                <Avatar icon={<UserOutlined />} />
                <span>{user.username}</span>
              </Space>
            </Dropdown>
          )}
        </Space>
      </Header>
      <Content style={{ padding: "0 24px" }}>
        <Breadcrumb items={breadcrumbItems} style={{ margin: "16px 0" }} />
        <div
          style={{
            padding: 24,
            minHeight: 360,
            borderRadius: 8,
            background: themeMode === "dark" ? "#141414" : "#fff",
          }}
        >
          {children}
        </div>
      </Content>
      <Footer style={{ textAlign: "center" }}>
        API 测试编排平台 ©{new Date().getFullYear()}
      </Footer>
    </Layout>
  );
}
