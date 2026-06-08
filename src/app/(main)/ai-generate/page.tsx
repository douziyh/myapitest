"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  List,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import { PlusOutlined, SaveOutlined, SettingOutlined, ThunderboltOutlined } from "@ant-design/icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { ColumnsType } from "antd/es/table";
import type { StoredFlowConfig } from "@/lib/test-case-utils";

const { Title, Paragraph, Text } = Typography;
const { TextArea, Password } = Input;

interface AiDraft {
  name: string;
  description: string;
  flowConfig: StoredFlowConfig;
}

interface StepPreview {
  key: string;
  index: number;
  type: string;
  label: string;
  method: string;
  url: string;
  waitMs?: number;
}

interface AiSettings {
  aiProvider: string;
  aiModel: string;
  aiBaseUrl: string;
  aiTemperature: number;
  aiMaxTokens: number;
  hasAiApiKey: boolean;
}

interface AiSettingsFormValues {
  aiModel: string;
  aiApiKey?: string;
  aiBaseUrl?: string;
  aiTemperature: number;
  aiMaxTokens: number;
}

interface ConversationMessage {
  id: string;
  role: string;
  content: string;
  messageType: string;
  createdAt: string;
}

interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
  messages: ConversationMessage[];
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}

async function putJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}

export default function AiGeneratePage() {
  const { message } = App.useApp();
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState<AiDraft | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [form] = Form.useForm<{ name: string; description: string }>();
  const [settingsForm] = Form.useForm<AiSettingsFormValues>();

  const settingsQuery = useQuery({
    queryKey: ["platform-settings"],
    queryFn: async () => getJson<{ settings: AiSettings }>("/api/platform-settings"),
  });

  const conversationsQuery = useQuery({
    queryKey: ["ai-conversations"],
    queryFn: async () => getJson<{ conversations: ConversationSummary[] }>("/api/ai/conversations"),
  });

  const conversations = conversationsQuery.data?.conversations || [];
  const activeConversation = conversations.find((item) => item.id === activeConversationId) || conversations[0];

  useEffect(() => {
    if (!activeConversationId && conversations.length > 0) {
      setActiveConversationId(conversations[0].id);
    }
  }, [activeConversationId, conversations]);

  useEffect(() => {
    const settings = settingsQuery.data?.settings;
    if (!settings) return;
    settingsForm.setFieldsValue({
      aiModel: settings.aiModel,
      aiBaseUrl: settings.aiBaseUrl,
      aiTemperature: settings.aiTemperature,
      aiMaxTokens: settings.aiMaxTokens,
      aiApiKey: "",
    });
  }, [settingsForm, settingsQuery.data]);

  const createConversationMutation = useMutation({
    mutationFn: async () => postJson<{ conversation: ConversationSummary }>("/api/ai/conversations", {}),
    onSuccess: (data) => {
      setActiveConversationId(data.conversation.id);
      setPrompt("");
      setDraft(null);
      conversationsQuery.refetch();
      message.success("已新建对话");
    },
    onError: (error) => message.error(error instanceof Error ? error.message : "新建对话失败"),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async (values: AiSettingsFormValues) => putJson<{ settings: AiSettings }>("/api/platform-settings", values),
    onSuccess: () => {
      message.success("AI 配置已保存");
      settingsQuery.refetch();
      setSettingsOpen(false);
    },
    onError: (error) => message.error(error instanceof Error ? error.message : "保存 AI 配置失败"),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      return postJson<{ draft: AiDraft; conversation: ConversationSummary }>("/api/ai/smart-generate", {
        prompt,
        conversationId: activeConversation?.id,
      });
    },
    onSuccess: (data) => {
      setDraft(data.draft);
      setActiveConversationId(data.conversation.id);
      form.setFieldsValue({ name: data.draft.name, description: data.draft.description });
      conversationsQuery.refetch();
      message.success("AI 已生成用例草稿");
    },
    onError: (error) => message.error(error instanceof Error ? error.message : "AI 生成失败"),
  });

  const saveMutation = useMutation({
    mutationFn: async (values: { name: string; description: string }) => {
      if (!draft) throw new Error("请先生成用例草稿");
      return postJson<{ testCase: { id: string } }>("/api/test-cases", {
        name: values.name,
        description: values.description,
        categoryId: null,
        generationMode: "auto",
        flowConfig: draft.flowConfig,
      });
    },
    onSuccess: (data) => {
      message.success("已保存到用例库");
      router.push(`/test-orchestration?id=${data.testCase.id}`);
    },
    onError: (error) => message.error(error instanceof Error ? error.message : "保存失败"),
  });

  const steps = useMemo<StepPreview[]>(() => {
    if (!draft) return [];
    return draft.flowConfig.nodes.map((node, index) => ({
      key: node.id,
      index: index + 1,
      type: node.type,
      label: node.data?.label || `步骤 ${index + 1}`,
      method: node.data?.apiMethod || "-",
      url: node.type === "wait" ? `${node.data?.waitMs || 0} ms` : node.data?.apiUrl || "-",
      waitMs: node.data?.waitMs,
    }));
  }, [draft]);

  const columns: ColumnsType<StepPreview> = [
    { title: "序号", dataIndex: "index", width: 70 },
    {
      title: "类型",
      dataIndex: "type",
      width: 90,
      render: (type: string) => <Tag color={type === "wait" ? "orange" : "blue"}>{type === "wait" ? "等待" : "接口"}</Tag>,
    },
    { title: "步骤名称", dataIndex: "label" },
    { title: "方法", dataIndex: "method", width: 100 },
    { title: "地址 / 等待时间", dataIndex: "url", ellipsis: true },
  ];

  const handleGenerate = () => {
    if (!prompt.trim()) {
      message.warning("请先输入你想生成的测试用例需求");
      return;
    }
    generateMutation.mutate();
  };

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "280px minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
        <Card
          title="对话记录"
          extra={
            <Button size="small" icon={<PlusOutlined />} onClick={() => createConversationMutation.mutate()} loading={createConversationMutation.isPending}>
              新建
            </Button>
          }
          styles={{ body: { padding: 12 } }}
        >
          {conversations.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无对话" />
          ) : (
            <List
              size="small"
              dataSource={conversations}
              renderItem={(item) => (
                <List.Item
                  style={{
                    cursor: "pointer",
                    paddingLeft: 8,
                    paddingRight: 8,
                    background: item.id === activeConversation?.id ? "rgba(22, 119, 255, 0.08)" : undefined,
                    borderRadius: 6,
                  }}
                  onClick={() => setActiveConversationId(item.id)}
                >
                  <List.Item.Meta title={<Text ellipsis>{item.title || "未命名对话"}</Text>} description={`${item.messages.length} 条消息`} />
                </List.Item>
              )}
            />
          )}
        </Card>

        <Space direction="vertical" size="large" style={{ width: "100%" }}>
          <Card
            title="AI 生成用例"
            extra={
              <Space>
                {settingsQuery.data?.settings.hasAiApiKey ? <Tag color="green">AI Key 已配置</Tag> : <Tag color="red">AI Key 未配置</Tag>}
                <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>
                  平台设置
                </Button>
              </Space>
            }
          >
            <Title level={3}>AI 生成对话</Title>
            <Paragraph type="secondary">像聊天一样描述你要测试的接口流程，AI 会生成用例草稿，你确认后再保存。</Paragraph>

            <div style={{ minHeight: 300, maxHeight: 480, overflowY: "auto", padding: 12, marginBottom: 16, background: "rgba(0, 0, 0, 0.02)", borderRadius: 8 }}>
              {!activeConversation?.messages.length ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有对话消息" />
              ) : (
                <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                  {activeConversation.messages.map((item) => (
                    <div key={item.id} style={{ textAlign: item.role === "user" ? "right" : "left" }}>
                      <div style={{ display: "inline-block", maxWidth: "80%", padding: "8px 12px", borderRadius: 8, background: item.role === "user" ? "#1677ff" : "#fff", color: item.role === "user" ? "#fff" : undefined }}>
                        <Text style={{ color: item.role === "user" ? "#fff" : undefined, whiteSpace: "pre-wrap" }}>{item.content}</Text>
                      </div>
                    </div>
                  ))}
                </Space>
              )}
            </div>

            <TextArea rows={6} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="例如：生成一个登录接口测试用例，先 POST /api/login，断言状态码 200，并提取 token。" />
            <Space style={{ marginTop: 16 }}>
              <Button type="primary" icon={<ThunderboltOutlined />} loading={generateMutation.isPending} onClick={handleGenerate}>
                发送并生成草稿
              </Button>
              <Text type="secondary">生成后不会自动保存，你可以先检查内容。</Text>
            </Space>
          </Card>

          {draft && (
            <Card title="生成结果预览">
              <Form form={form} layout="vertical" initialValues={{ name: draft.name, description: draft.description }} onFinish={(values) => saveMutation.mutate(values)}>
                <Descriptions bordered size="small" column={1} style={{ marginBottom: 16 }}>
                  <Descriptions.Item label="步骤数量">{steps.length}</Descriptions.Item>
                  <Descriptions.Item label="变量数量">{Object.keys(draft.flowConfig.variables || {}).length}</Descriptions.Item>
                </Descriptions>
                <Form.Item label="用例名称" name="name" rules={[{ required: true, message: "请输入用例名称" }]}>
                  <Input placeholder="请输入用例名称" />
                </Form.Item>
                <Form.Item label="用例说明" name="description">
                  <TextArea rows={3} placeholder="请输入用例说明" />
                </Form.Item>
                <Table columns={columns} dataSource={steps} pagination={false} size="small" style={{ marginBottom: 16 }} />
                <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saveMutation.isPending}>
                  保存到用例库并打开编排
                </Button>
              </Form>
            </Card>
          )}
        </Space>
      </div>

      <Drawer title="AI 平台设置" width={420} open={settingsOpen} onClose={() => setSettingsOpen(false)} destroyOnHidden>
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message="这里先配置 AI 生成用例需要的模型和密钥。API 请求相关设置建议放到 API 库里。" />
        <Form form={settingsForm} layout="vertical" onFinish={(values) => saveSettingsMutation.mutate(values)} initialValues={{ aiModel: "gpt-4o-mini", aiTemperature: 0.2, aiMaxTokens: 2000 }}>
          <Form.Item label="模型名称" name="aiModel" rules={[{ required: true, message: "请输入模型名称" }]}>
            <Input placeholder="例如：gpt-4o-mini、deepseek-chat" />
          </Form.Item>
          <Form.Item label="API Key" name="aiApiKey" extra="不填写则保留原来的 Key。">
            <Password placeholder={settingsQuery.data?.settings.hasAiApiKey ? "已保存，留空表示不修改" : "请输入 API Key"} />
          </Form.Item>
          <Form.Item label="Base URL" name="aiBaseUrl" extra="官方 OpenAI 可留空；兼容服务填写它提供的地址。">
            <Input placeholder="例如：https://api.openai.com/v1" />
          </Form.Item>
          <Space size="middle" wrap>
            <Form.Item label="温度" name="aiTemperature">
              <InputNumber min={0} max={2} step={0.1} style={{ width: 130 }} />
            </Form.Item>
            <Form.Item label="最大 Token" name="aiMaxTokens">
              <InputNumber min={256} max={16000} step={256} style={{ width: 150 }} />
            </Form.Item>
          </Space>
          <Button type="primary" htmlType="submit" block loading={saveSettingsMutation.isPending}>
            保存 AI 平台设置
          </Button>
        </Form>
      </Drawer>
    </div>
  );
}
