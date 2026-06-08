"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Form, Input, Button, Card, Typography, App } from "antd";
import { UserOutlined, LockOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";

const { Title, Text } = Typography;

interface LoginForm {
  username: string;
  password: string;
}

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);

  const onFinish = async (values: LoginForm) => {
    setLoading(true);
    try {
      const res = await fetch("/api/user/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      const data = await res.json();

      if (res.ok) {
        message.success("登录成功");
        // 刷新 AuthProvider 中的用户状态，避免闪退回登录页
        await refreshUser();
        router.push("/dashboard");
      } else {
        message.error(data.error || "登录失败");
      }
    } catch {
      message.error("网络错误，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      style={{ width: 400, borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,0.15)" }}
    >
      <div style={{ textAlign: "center", marginBottom: 24 }}>
        <Title level={3} style={{ marginBottom: 4 }}>
          API 测试编排平台
        </Title>
        <Text type="secondary">请登录您的账号</Text>
      </div>

      <Form name="login" onFinish={onFinish} size="large" autoComplete="off">
        <Form.Item
          name="username"
          rules={[{ required: true, message: "请输入用户名" }]}
        >
          <Input prefix={<UserOutlined />} placeholder="用户名" />
        </Form.Item>

        <Form.Item
          name="password"
          rules={[{ required: true, message: "请输入密码" }]}
        >
          <Input.Password prefix={<LockOutlined />} placeholder="密码" />
        </Form.Item>

        <Form.Item>
          <Button type="primary" htmlType="submit" loading={loading} block>
            登录
          </Button>
        </Form.Item>

        <div style={{ textAlign: "center" }}>
          <Text type="secondary">
            还没有账号？ <Link href="/register">立即注册</Link>
          </Text>
        </div>
      </Form>
    </Card>
  );
}
