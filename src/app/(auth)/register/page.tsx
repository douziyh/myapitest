"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Form, Input, Button, Card, Typography, App } from "antd";
import { UserOutlined, LockOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";

const { Title, Text } = Typography;

interface RegisterForm {
  username: string;
  password: string;
  confirmPassword: string;
}

export default function RegisterPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);

  const onFinish = async (values: RegisterForm) => {
    setLoading(true);
    try {
      const res = await fetch("/api/user/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: values.username,
          password: values.password,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        message.success("注册成功");
        await refreshUser();
        router.push("/dashboard");
      } else {
        message.error(data.error || "注册失败");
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
          创建账号
        </Title>
        <Text type="secondary">注册一个新的账号</Text>
      </div>

      <Form name="register" onFinish={onFinish} size="large" autoComplete="off">
        <Form.Item
          name="username"
          rules={[
            { required: true, message: "请输入用户名" },
            { min: 2, message: "用户名至少 2 个字符" },
            { max: 20, message: "用户名最多 20 个字符" },
          ]}
        >
          <Input prefix={<UserOutlined />} placeholder="用户名" />
        </Form.Item>

        <Form.Item
          name="password"
          rules={[
            { required: true, message: "请输入密码" },
            { min: 6, message: "密码至少 6 个字符" },
          ]}
        >
          <Input.Password prefix={<LockOutlined />} placeholder="密码" />
        </Form.Item>

        <Form.Item
          name="confirmPassword"
          dependencies={["password"]}
          rules={[
            { required: true, message: "请确认密码" },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue("password") === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error("两次输入的密码不一致"));
              },
            }),
          ]}
        >
          <Input.Password prefix={<LockOutlined />} placeholder="确认密码" />
        </Form.Item>

        <Form.Item>
          <Button type="primary" htmlType="submit" loading={loading} block>
            注册
          </Button>
        </Form.Item>

        <div style={{ textAlign: "center" }}>
          <Text type="secondary">
            已有账号？ <Link href="/login">去登录</Link>
          </Text>
        </div>
      </Form>
    </Card>
  );
}
