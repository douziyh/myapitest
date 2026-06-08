"use client";

import "@xyflow/react/dist/style.css";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  ReactFlowProvider,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import {
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  TreeSelect,
  Typography,
} from "antd";
import {
  DeleteOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import styles from "./page.module.css";
import NodePalette from "@/components/test-orchestration/NodePalette";
import NodeConfigPanel from "@/components/test-orchestration/NodeConfigPanel";
import TestFlowCanvas from "@/components/test-orchestration/TestFlowCanvas";
import { createFlowNode } from "@/components/test-orchestration/constants";
import type {
  FlowNode,
  FlowEdge,
  SelectionState,
  FlowNodeType,
} from "@/components/test-orchestration/types";
import { normalizeFlowConfig } from "@/lib/test-case-utils";

const { Title, Text } = Typography;
const { TextArea } = Input;

function getStatusTag(status: string) {
  if (status === "passed") return <Tag color="green">通过</Tag>;
  if (status === "failed") return <Tag color="red">失败</Tag>;
  if (status === "running") return <Tag color="purple">执行中</Tag>;
  if (status === "skipped") return <Tag>跳过</Tag>;
  return <Tag>等待</Tag>;
}

function summarizeAssertions(assertionsResult?: string) {
  if (!assertionsResult) return "-";

  try {
    const assertions = JSON.parse(assertionsResult) as { passed?: boolean }[];
    if (!Array.isArray(assertions) || assertions.length === 0) return "无断言";
    const passedCount = assertions.filter((item) => item.passed).length;
    return `${passedCount}/${assertions.length} 通过`;
  } catch {
    return "解析失败";
  }
}

function formatJsonText(value?: string) {
  if (!value) return "-";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function cleanExecutionFromNodes(nodes: FlowNode[]): FlowNode[] {
  return nodes.map((node) => {
    const { execution, ...dataWithoutExecution } = node.data;
    return {
      id: node.id,
      type: node.type,
      position: node.position,
      data: dataWithoutExecution,
    };
  });
}

function cleanFlowEdges(edges: FlowEdge[]): FlowEdge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle,
    targetHandle: edge.targetHandle,
  }));
}

function createFlowSnapshot(nodes: FlowNode[], edges: FlowEdge[]) {
  return JSON.stringify({
    nodes: cleanExecutionFromNodes(nodes),
    edges: cleanFlowEdges(edges),
  });
}

interface TestCaseSummary {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  categoryId?: string | null;
  category?: {
    id: string;
    name: string;
    parentId: string | null;
  } | null;
}

interface CategoryNode {
  id: string;
  name: string;
  parentId: string | null;
  testCaseCount: number;
  children: CategoryNode[];
}

interface CategoryTreeSelectNode {
  title: string;
  value: string;
  children?: CategoryTreeSelectNode[];
}

function buildCategoryTreeSelectData(categories: CategoryNode[]): CategoryTreeSelectNode[] {
  return categories.map((category) => ({
    title: category.name,
    value: category.id,
    children: buildCategoryTreeSelectData(category.children),
  }));
}

function findCategory(categories: CategoryNode[], id: string): CategoryNode | null {
  for (const category of categories) {
    if (category.id === id) return category;
    const child = findCategory(category.children, id);
    if (child) return child;
  }
  return null;
}

function TestOrchestrationContent() {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [selection, setSelection] = useState<SelectionState>({
    type: null,
    node: null,
    edge: null,
  });
  const [currentTestCaseId, setCurrentTestCaseId] = useState<string | null>(null);
  const [currentTestCaseName, setCurrentTestCaseName] = useState("");
  const [currentTestCaseDescription, setCurrentTestCaseDescription] = useState("");
  const [currentTestCaseCategoryId, setCurrentTestCaseCategoryId] = useState<string | null>(null);
  const [lastExecution, setLastExecution] = useState<{
    status: string;
    stepExecutions: Array<{
      id?: string;
      nodeId: string;
      status: "pending" | "running" | "passed" | "failed" | "skipped";
      requestHeaders?: string;
      requestBody?: string;
      responseStatus?: number | null;
      responseHeaders?: string;
      responseBody?: string;
      responseTime?: number | null;
      errorMessage?: string;
      assertionsResult?: string;
      extractResult?: string;
    }>;
  } | null>(null);
  const [selectedStepExecution, setSelectedStepExecution] = useState<{
    id?: string;
    nodeId: string;
    status: "pending" | "running" | "passed" | "failed" | "skipped";
    requestHeaders?: string;
    requestBody?: string;
    responseStatus?: number | null;
    responseHeaders?: string;
    responseBody?: string;
    responseTime?: number | null;
    errorMessage?: string;
    assertionsResult?: string;
    extractResult?: string;
  } | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState("{\"nodes\":[],\"edges\":[]}");
  const [saveForm] = Form.useForm();

  const { data: testCasesData } = useQuery({
    queryKey: ["test-cases", "all"],
    queryFn: async () => {
      const res = await fetch("/api/test-cases?page=1&pageSize=100");
      if (!res.ok) throw new Error("获取测试用例列表失败");
      return res.json();
    },
  });

  const { data: categoryData } = useQuery({
    queryKey: ["test-case-categories"],
    queryFn: async () => {
      const res = await fetch("/api/test-case-categories");
      if (!res.ok) throw new Error("获取测试用例分类失败");
      return res.json();
    },
  });

  const categories: CategoryNode[] = categoryData?.categories || [];
  const categoryTreeSelectData = useMemo(
    () => buildCategoryTreeSelectData(categories),
    [categories]
  );
  const currentCategory = currentTestCaseCategoryId
    ? findCategory(categories, currentTestCaseCategoryId)
    : null;

  const { data: detailData } = useQuery({
    queryKey: ["test-case-detail", currentTestCaseId],
    enabled: !!currentTestCaseId,
    queryFn: async () => {
      const res = await fetch(`/api/test-cases/${currentTestCaseId}`);
      if (!res.ok) throw new Error("获取测试用例详情失败");
      return res.json();
    },
  });

  useEffect(() => {
    if (!detailData?.testCase) return;

    const testCase = detailData.testCase;
    if (testCase.id !== currentTestCaseId) return;

    let parsedFlow = normalizeFlowConfig({});

    try {
      parsedFlow = normalizeFlowConfig(JSON.parse(testCase.flowConfig || "{}"));
    } catch {
      parsedFlow = normalizeFlowConfig({});
    }

    setNodes(parsedFlow.nodes);
    setEdges(parsedFlow.edges);
    setSelection({ type: null, node: null, edge: null });
    setCurrentTestCaseName(testCase.name || "");
    setCurrentTestCaseDescription(testCase.description || "");
    setCurrentTestCaseCategoryId(testCase.categoryId || null);
    setLastExecution(null);
    setSelectedStepExecution(null);
    setLastSavedSnapshot(
      createFlowSnapshot(parsedFlow.nodes, parsedFlow.edges)
    );
  }, [detailData, currentTestCaseId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;

      // 如果焦点在输入框、文本框或可编辑元素上，不删除节点
      const target = event.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }

      if (selection.type === "node" && selection.node) {
        setNodes((prev) => prev.filter((node) => node.id !== selection.node!.id));
        setEdges((prev) =>
          prev.filter(
            (edge) =>
              edge.source !== selection.node!.id && edge.target !== selection.node!.id
          )
        );
        setSelection({ type: null, node: null, edge: null });
      }

      if (selection.type === "edge" && selection.edge) {
        setEdges((prev) => prev.filter((edge) => edge.id !== selection.edge!.id));
        setSelection({ type: null, node: null, edge: null });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selection, nodes, edges]);

  const currentFlowSnapshot = useMemo(
    () => createFlowSnapshot(nodes, edges),
    [nodes, edges]
  );

  const isDirty = useMemo(() => {
    return currentFlowSnapshot !== lastSavedSnapshot;
  }, [currentFlowSnapshot, lastSavedSnapshot]);

  useEffect(() => {
    const routeId = searchParams.get("id");

    // URL 是打开哪个测试用例的来源。
    // 如果 URL 里没有 id，说明当前就是新建空白画布，必须清空当前用例 id。
    setCurrentTestCaseId(routeId || null);
  }, [searchParams]);

  const selectedCount = useMemo(() => {
    if (selection.type === "node" || selection.type === "edge") return 1;
    return 0;
  }, [selection]);

  const testCaseOptions = useMemo(
    () =>
      ((testCasesData?.testCases || []) as TestCaseSummary[]).map((item) => ({
        label: item.name,
        value: item.id,
        desc: `分类：${item.category?.name || "未分类"} / 更新于 ${new Date(item.updatedAt).toLocaleString("zh-CN")}`,
      })),
    [testCasesData]
  );

  const readResponseBody = async (res: Response) => {
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return res.json();
    }

    const text = await res.text();
    return {
      error: text.startsWith("<!DOCTYPE")
        ? "服务端返回了页面错误，请查看开发终端日志"
        : text || "请求失败",
    };
  };

  const saveMutation = useMutation({
    mutationFn: async (values: { name: string; description?: string; categoryId?: string }) => {
      const payload = {
        name: values.name,
        description: values.description || "",
        categoryId: values.categoryId || null,
        flowConfig: {
          nodes: cleanExecutionFromNodes(nodes),
          edges: cleanFlowEdges(edges),
          variables: {},
        },
      };

      if (currentTestCaseId) {
        const res = await fetch(`/api/test-cases/${currentTestCaseId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await readResponseBody(res);
        if (!res.ok) throw new Error(data.error || "保存失败");
        return data;
      }

      const res = await fetch("/api/test-cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await readResponseBody(res);
      if (!res.ok) throw new Error(data.error || "创建失败");
      return data;
    },
    onSuccess: (data) => {
      const testCase = data.testCase;
      setCurrentTestCaseId(testCase.id);
      setCurrentTestCaseName(testCase.name);
      setCurrentTestCaseDescription(testCase.description || "");
      setCurrentTestCaseCategoryId(testCase.categoryId || null);
      setLastSavedSnapshot(currentFlowSnapshot);
      setSaveModalOpen(false);
      router.replace(`/test-orchestration?id=${testCase.id}`);
      message.success("测试用例保存成功");
      queryClient.invalidateQueries({ queryKey: ["test-cases"] });
      queryClient.invalidateQueries({ queryKey: ["test-case-detail", testCase.id] });
    },
    onError: (error: Error) => {
      message.error(error.message || "保存失败");
    },
  });

  const saveCurrentTestCaseBeforeExecute = async () => {
    if (!currentTestCaseId) throw new Error("请先保存测试用例再执行");

    const payload = {
      name: currentTestCaseName,
      description: currentTestCaseDescription || "",
      categoryId: currentTestCaseCategoryId || null,
      flowConfig: {
        nodes: cleanExecutionFromNodes(nodes),
        edges: cleanFlowEdges(edges),
        variables: {},
      },
    };

    const res = await fetch(`/api/test-cases/${currentTestCaseId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await readResponseBody(res);
    if (!res.ok) throw new Error(data.error || "保存失败");
    setLastSavedSnapshot(currentFlowSnapshot);
    queryClient.invalidateQueries({ queryKey: ["test-cases"] });
    queryClient.invalidateQueries({ queryKey: ["test-case-detail", currentTestCaseId] });
  };

  const executeMutation = useMutation({
    mutationFn: async () => {
      if (!currentTestCaseId) throw new Error("请先保存测试用例再执行");
      if (isDirty) {
        await saveCurrentTestCaseBeforeExecute();
      }

      setLastExecution(null);
      setSelectedStepExecution(null);
      setNodes((prev) =>
        prev.map((node) => ({
          ...node,
          data: {
            ...node.data,
            execution: { status: "running" },
          },
        }))
      );

      const res = await fetch(`/api/test-cases/${currentTestCaseId}/execute`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "执行失败");
      return data;
    },
    onSuccess: (data) => {
      const execution = data.execution;
      const status = execution?.status;
      const stepExecutions = execution?.stepExecutions || [];

      setLastExecution({
        status,
        stepExecutions,
      });

      setNodes((prev) =>
        prev.map((node) => {
          const stepExecution = stepExecutions.find(
            (item: { nodeId: string }) => item.nodeId === node.id
          );
          if (!stepExecution) return node;

          return {
            ...node,
            data: {
              ...node.data,
              execution: {
                status: stepExecution.status,
                responseStatus: stepExecution.responseStatus,
                responseTime: stepExecution.responseTime,
                errorMessage: stepExecution.errorMessage,
                assertionsResult: stepExecution.assertionsResult,
                extractResult: stepExecution.extractResult,
              },
            },
          };
        })
      );

      if (status === "passed") {
        message.success("测试用例执行通过");
      } else {
        const failedStep = stepExecutions.find(
          (item: { status: string; errorMessage?: string }) => item.status === "failed" && item.errorMessage
        );
        message.error(data.error || failedStep?.errorMessage || "测试用例执行失败");
      }
    },
    onError: (error: Error) => {
      message.error(error.message || "执行失败");
    },
  });

  const handleNodesChange = (changes: NodeChange<FlowNode>[]) => {
    setNodes((prev) => applyNodeChanges(changes, prev));
  };

  const handleEdgesChange = (changes: EdgeChange<FlowEdge>[]) => {
    setEdges((prev) => applyEdgeChanges(changes, prev));
  };

  const handleConnect = (connection: Connection) => {
    setEdges((prev) => addEdge(connection, prev));
  };

  const handleAddNode = (type: FlowNodeType, x: number, y: number) => {
    setNodes((prev) => [...prev, createFlowNode({ type, position: { x, y } })]);
  };

  const handleUpdateNode = (nodeId: string, patch: Partial<FlowNode["data"]>) => {
    setNodes((prev) =>
      prev.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                ...patch,
              },
            }
          : node
      )
    );

    setSelection((prev) => {
      if (prev.type === "node" && prev.node?.id === nodeId) {
        return {
          ...prev,
          node: {
            ...prev.node,
            data: {
              ...prev.node.data,
              ...patch,
            },
          },
        };
      }
      return prev;
    });
  };

  const handleDeleteSelection = () => {
    if (selection.type === "node" && selection.node) {
      setNodes((prev) => prev.filter((node) => node.id !== selection.node!.id));
      setEdges((prev) =>
        prev.filter(
          (edge) =>
            edge.source !== selection.node!.id && edge.target !== selection.node!.id
        )
      );
      setSelection({ type: null, node: null, edge: null });
      return;
    }

    if (selection.type === "edge" && selection.edge) {
      setEdges((prev) => prev.filter((edge) => edge.id !== selection.edge!.id));
      setSelection({ type: null, node: null, edge: null });
    }
  };

  const handleNewBlank = () => {
    modal.confirm({
      title: "新建空白画布",
      content: "当前未保存的编辑内容将丢失，确定继续吗？",
      okText: "确定",
      cancelText: "取消",
      onOk: () => {
        setNodes([]);
        setEdges([]);
        setSelection({ type: null, node: null, edge: null });
        setCurrentTestCaseId(null);
        setCurrentTestCaseName("");
        setCurrentTestCaseDescription("");
        setCurrentTestCaseCategoryId(null);
        setLastExecution(null);
        setSelectedStepExecution(null);
        setLastSavedSnapshot('{"nodes":[],"edges":[]}');
        router.replace(`/test-orchestration`);
      },
    });
  };

  const openSaveModal = () => {
    saveForm.setFieldsValue({
      name: currentTestCaseId ? currentTestCaseName : "",
      description: currentTestCaseId ? currentTestCaseDescription : "",
      categoryId: currentTestCaseId ? currentTestCaseCategoryId || undefined : undefined,
    });
    setSaveModalOpen(true);
  };

  return (
    <ReactFlowProvider>
      <div className={styles.headerRow}>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            测试用例编排
          </Title>
          <Text type="secondary">
            当前用例：{currentTestCaseName || "未命名（尚未保存）"}
            {currentTestCaseId ? ` ｜ 分类：${currentCategory?.name || "未分类"}` : ""}
          </Text>
        </div>
        <Space wrap>
          <Select
            showSearch
            allowClear
            placeholder="打开已保存测试用例"
            style={{ width: 320 }}
            value={currentTestCaseId || undefined}
            onChange={(value) => {
              const nextId = value || null;
              const openTarget = () => {
                setCurrentTestCaseId(nextId);
                if (nextId) {
                  router.replace(`/test-orchestration?id=${nextId}`);
                } else {
                  setCurrentTestCaseName("");
                  setCurrentTestCaseDescription("");
                  setCurrentTestCaseCategoryId(null);
                  setLastExecution(null);
                  setNodes([]);
                  setEdges([]);
                  setSelection({ type: null, node: null, edge: null });
                  setLastSavedSnapshot('{"nodes":[],"edges":[]}');
                  router.replace(`/test-orchestration`);
                }
              };

              if (isDirty) {
                modal.confirm({
                  title: "切换测试用例",
                  content: "当前画布有未保存改动，切换后这些改动会丢失，确定继续吗？",
                  okText: "继续切换",
                  cancelText: "取消",
                  onOk: openTarget,
                });
                return;
              }

              openTarget();
            }}
            filterOption={(input, option) =>
              String(option?.label || "")
                .toLowerCase()
                .includes(input.toLowerCase())
            }
            options={testCaseOptions}
            optionRender={(option) => (
              <div>
                <div style={{ fontWeight: 500 }}>{option.data.label}</div>
                <div style={{ fontSize: 12, color: "#999" }}>{option.data.desc}</div>
              </div>
            )}
          />
          <Button
            icon={<DeleteOutlined />}
            disabled={!selection.type}
            onClick={handleDeleteSelection}
          >
            删除选中
          </Button>
          <Button icon={<ReloadOutlined />} onClick={handleNewBlank}>
            新建空白画布
          </Button>
          <Button
            icon={<PlayCircleOutlined />}
            disabled={!currentTestCaseId}
            loading={executeMutation.isPending}
            onClick={() => executeMutation.mutate()}
          >
            执行当前用例
          </Button>
          <Button type="primary" icon={<SaveOutlined />} onClick={openSaveModal}>
            保存测试用例
          </Button>
        </Space>
      </div>

      <div className={styles.page}>
        <div className={styles.leftPanel}>
          <Card title="节点面板" className={styles.panelCard}>
            <NodePalette />
          </Card>
        </div>

        <div className={styles.centerPanel}>
          <Card
            title="流程图画布"
            className={styles.canvasCard}
            extra={
              <Text type="secondary" className={styles.helperText}>
                当前选中：{selectedCount} 项
              </Text>
            }
            styles={{ body: { height: "760px", padding: 0 } }}
          >
            <TestFlowCanvas
              nodes={nodes}
              edges={edges}
              onNodesChange={handleNodesChange}
              onEdgesChange={handleEdgesChange}
              onConnect={handleConnect}
              onAddNode={handleAddNode}
              onSelectionChange={setSelection}
            />
          </Card>

          {lastExecution ? (
            <Card size="small" title="最近一次执行结果" style={{ marginTop: 12 }}>
              <Space wrap style={{ marginBottom: 12 }}>
                <Tag color={lastExecution.status === "passed" ? "green" : "red"}>
                  {lastExecution.status === "passed" ? "用例通过" : "用例失败"}
                </Tag>
                <Text type="secondary">
                  步骤数：{lastExecution.stepExecutions.length}
                </Text>
                <Text type="secondary">
                  通过：{lastExecution.stepExecutions.filter((item) => item.status === "passed").length}
                </Text>
                <Text type="secondary">
                  失败：{lastExecution.stepExecutions.filter((item) => item.status === "failed").length}
                </Text>
              </Space>
              <Table
                size="small"
                rowKey={(record) => record.id || record.nodeId}
                pagination={false}
                dataSource={lastExecution.stepExecutions}
                columns={[
                  {
                    title: "节点 ID",
                    dataIndex: "nodeId",
                    key: "nodeId",
                    ellipsis: true,
                  },
                  {
                    title: "状态",
                    dataIndex: "status",
                    key: "status",
                    width: 90,
                    render: (value: string) => getStatusTag(value),
                  },
                  {
                    title: "状态码",
                    dataIndex: "responseStatus",
                    key: "responseStatus",
                    width: 90,
                    render: (value: number | null) => value ?? "-",
                  },
                  {
                    title: "耗时",
                    dataIndex: "responseTime",
                    key: "responseTime",
                    width: 90,
                    render: (value: number | null) =>
                      typeof value === "number" ? `${value} ms` : "-",
                  },
                  {
                    title: "断言",
                    dataIndex: "assertionsResult",
                    key: "assertionsResult",
                    width: 120,
                    render: (value: string) => summarizeAssertions(value),
                  },
                  {
                    title: "错误信息",
                    dataIndex: "errorMessage",
                    key: "errorMessage",
                    ellipsis: true,
                    render: (value: string) => value || "-",
                  },
                ]}
              />
            </Card>
          ) : null}
        </div>

        <div className={styles.rightPanel}>
          <NodeConfigPanel selection={selection} onUpdateNode={handleUpdateNode} />
        </div>
      </div>

      <Modal
        open={saveModalOpen}
        title={currentTestCaseId ? "保存测试用例" : "新建测试用例"}
        onCancel={() => setSaveModalOpen(false)}
        onOk={() => saveForm.submit()}
        confirmLoading={saveMutation.isPending}
      >
        <Form form={saveForm} layout="vertical" onFinish={(values) => saveMutation.mutate(values)}>
          <Form.Item
            label="测试用例名称"
            name="name"
            rules={[{ required: true, message: "请输入测试用例名称" }]}
          >
            <Input placeholder="例如：登录后查询余额流程" />
          </Form.Item>
          <Form.Item label="分类" name="categoryId">
            <TreeSelect
              allowClear
              showSearch
              placeholder="选择分类，可留空表示未分类"
              treeData={categoryTreeSelectData}
              filterTreeNode={(input, node) =>
                String(node?.title || "").toLowerCase().includes(input.toLowerCase())
              }
              style={{ width: "100%" }}
            />
          </Form.Item>
          <Form.Item label="描述" name="description">
            <TextArea rows={3} placeholder="可选：补充说明这个测试用例要验证什么" />
          </Form.Item>
        </Form>
      </Modal>
    </ReactFlowProvider>
  );
}

export default function TestOrchestrationPage() {
  return (
    <Suspense fallback={null}>
      <TestOrchestrationContent />
    </Suspense>
  );
}
