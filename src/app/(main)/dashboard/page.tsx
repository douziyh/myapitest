"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Card,
  Col,
  Row,
  Statistic,
  Table,
  Tag,
  Typography,
  Spin,
} from "antd";
import {
  ApiOutlined,
  BranchesOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

const { Title } = Typography;

interface DashboardData {
  stats: {
    apiCount: number;
    testCaseCount: number;
    executionCount: number;
    failedCount: number;
    successRate: number;
  };
  trend: { date: string; success: number; failed: number }[];
  recentRecords: {
    id: string;
    status: string;
    startedAt: string | null;
    finishedAt: string | null;
    createdAt: string;
  }[];
}

export default function DashboardPage() {
  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ["dashboard"],
    queryFn: () => fetch("/api/dashboard/status").then((r) => r.json()),
  });

  if (isLoading) {
    return (
      <div style={{ textAlign: "center", padding: 100 }}>
        <Spin size="large" />
      </div>
    );
  }

  const stats = data?.stats ?? {
    apiCount: 0,
    testCaseCount: 0,
    executionCount: 0,
    failedCount: 0,
    successRate: 100,
  };
  const trend = data?.trend ?? [];
  const recentRecords = data?.recentRecords ?? [];

  const statusColor: Record<string, string> = {
    pending: "default",
    running: "processing",
    completed: "success",
    failed: "error",
    stopped: "warning",
  };

  const statusText: Record<string, string> = {
    pending: "等待中",
    running: "执行中",
    completed: "已完成",
    failed: "失败",
    stopped: "已停止",
  };

  const columns = [
    {
      title: "执行 ID",
      dataIndex: "id",
      key: "id",
      ellipsis: true,
      render: (id: string) => id.slice(0, 8) + "...",
    },
    {
      title: "状态",
      dataIndex: "status",
      key: "status",
      render: (status: string) => (
        <Tag color={statusColor[status] || "default"}>
          {statusText[status] || status}
        </Tag>
      ),
    },
    {
      title: "开始时间",
      dataIndex: "startedAt",
      key: "startedAt",
      render: (v: string | null) =>
        v ? new Date(v).toLocaleString("zh-CN") : "-",
    },
    {
      title: "创建时间",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (v: string) => new Date(v).toLocaleString("zh-CN"),
    },
  ];

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>
        仪表盘
      </Title>

      {/* 统计卡片 */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable>
            <Statistic
              title="接口总数"
              value={stats.apiCount}
              prefix={<ApiOutlined />}
              styles={{ content: { color: "#1677ff" } }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable>
            <Statistic
              title="用例总数"
              value={stats.testCaseCount}
              prefix={<BranchesOutlined />}
              styles={{ content: { color: "#52c41a" } }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable>
            <Statistic
              title="执行次数"
              value={stats.executionCount}
              prefix={<ThunderboltOutlined />}
              valueStyle={{ color: "#faad14" }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable>
            <Statistic
              title="成功率"
              value={stats.successRate}
              suffix="%"
              prefix={
                stats.successRate >= 80 ? (
                  <CheckCircleOutlined />
                ) : (
                  <CloseCircleOutlined />
                )
              }
              valueStyle={{
                color: stats.successRate >= 80 ? "#52c41a" : "#ff4d4f",
              }}
            />
          </Card>
        </Col>
      </Row>

      {/* 趋势图 */}
      <Card title="最近 7 天执行趋势" style={{ marginBottom: 24 }}>
        {trend.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="success" name="成功" fill="#52c41a" radius={[4, 4, 0, 0]} />
              <Bar dataKey="failed" name="失败" fill="#ff4d4f" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div style={{ textAlign: "center", padding: 40, color: "#999" }}>
            暂无执行数据
          </div>
        )}
      </Card>

      {/* 最近执行记录 */}
      <Card title="最近执行记录">
        <Table
          columns={columns}
          dataSource={recentRecords}
          rowKey="id"
          pagination={false}
          size="middle"
          locale={{ emptyText: "暂无执行记录" }}
        />
      </Card>
    </div>
  );
}
