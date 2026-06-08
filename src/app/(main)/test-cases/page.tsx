"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  App,
  Button,
  Card,
  Input,
  Modal,
  Popconfirm,
  Space,
  Statistic,
  Table,
  Tag,
  Tree,
  Typography,
} from "antd";
import {
  DeleteOutlined,
  EditOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DataNode } from "antd/es/tree";

const { Title, Text } = Typography;

type CategoryScope = "all" | "uncategorized" | `cat:${string}`;

interface CategoryNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  testCaseCount: number;
  children: CategoryNode[];
}

interface TestCaseItem {
  id: string;
  name: string;
  description: string;
  generationMode: string;
  updatedAt: string;
  category?: {
    id: string;
    name: string;
    parentId: string | null;
  } | null;
  _count?: {
    steps: number;
  };
}

function buildTreeData(categories: CategoryNode[]): DataNode[] {
  return categories.map((category) => ({
    key: `cat:${category.id}`,
    title: `${category.name}（${category.testCaseCount}）`,
    children: buildTreeData(category.children),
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

export default function TestCasesPage() {
  const { message } = App.useApp();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [selectedScope, setSelectedScope] = useState<CategoryScope>("all");
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categoryModalMode, setCategoryModalMode] = useState<"root" | "child" | "rename">("root");
  const [categoryName, setCategoryName] = useState("");

  const selectedCategoryId = selectedScope.startsWith("cat:")
    ? selectedScope.replace("cat:", "")
    : null;

  const { data: categoryData } = useQuery({
    queryKey: ["test-case-categories"],
    queryFn: async () => {
      const res = await fetch("/api/test-case-categories");
      if (!res.ok) throw new Error("获取测试用例分类失败");
      return res.json();
    },
  });

  const categories: CategoryNode[] = categoryData?.categories || [];
  const selectedCategory = selectedCategoryId
    ? findCategory(categories, selectedCategoryId)
    : null;

  const categoryTreeData = useMemo<DataNode[]>(
    () => [
      { key: "all", title: "全部用例" },
      { key: "uncategorized", title: "未分类" },
      ...buildTreeData(categories),
    ],
    [categories]
  );

  const { data, isLoading } = useQuery({
    queryKey: ["test-cases", keyword, page, selectedScope],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "10",
      });
      if (keyword) params.set("keyword", keyword);
      if (selectedScope === "uncategorized") params.set("uncategorized", "true");
      if (selectedCategoryId) params.set("categoryId", selectedCategoryId);

      const res = await fetch(`/api/test-cases?${params.toString()}`);
      if (!res.ok) throw new Error("获取测试用例列表失败");
      return res.json();
    },
  });

  const refreshCategoriesAndCases = () => {
    queryClient.invalidateQueries({ queryKey: ["test-case-categories"] });
    queryClient.invalidateQueries({ queryKey: ["test-cases"] });
  };

  const createCategoryMutation = useMutation({
    mutationFn: async (values: { name: string; parentId?: string | null }) => {
      const res = await fetch("/api/test-case-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "创建分类失败");
      return body;
    },
    onSuccess: () => {
      message.success("分类创建成功");
      setCategoryModalOpen(false);
      setCategoryName("");
      refreshCategoriesAndCases();
    },
    onError: (error: Error) => message.error(error.message || "创建分类失败"),
  });

  const renameCategoryMutation = useMutation({
    mutationFn: async (values: { id: string; name: string }) => {
      const res = await fetch(`/api/test-case-categories/${values.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: values.name }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "重命名分类失败");
      return body;
    },
    onSuccess: () => {
      message.success("分类重命名成功");
      setCategoryModalOpen(false);
      setCategoryName("");
      refreshCategoriesAndCases();
    },
    onError: (error: Error) => message.error(error.message || "重命名分类失败"),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/test-case-categories/${id}`, { method: "DELETE" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "删除分类失败");
      return body;
    },
    onSuccess: () => {
      message.success("分类删除成功");
      setSelectedScope("all");
      setPage(1);
      refreshCategoriesAndCases();
    },
    onError: (error: Error) => message.error(error.message || "删除分类失败"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/test-cases/${id}`, {
        method: "DELETE",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "删除失败");
      return body;
    },
    onSuccess: () => {
      message.success("测试用例删除成功");
      setSelectedRowKeys([]);
      refreshCategoriesAndCases();
    },
    onError: (error: Error) => {
      message.error(error.message || "删除失败");
    },
  });

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: React.Key[]) => {
      const res = await fetch("/api/test-cases", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "批量删除失败");
      return body;
    },
    onSuccess: (body) => {
      message.success(body.message || "批量删除成功");
      setSelectedRowKeys([]);
      refreshCategoriesAndCases();
    },
    onError: (error: Error) => {
      message.error(error.message || "批量删除失败");
    },
  });

  const testCases: TestCaseItem[] = data?.testCases || [];
  const total = data?.total || 0;

  const openCategoryModal = (mode: "root" | "child" | "rename") => {
    if ((mode === "child" || mode === "rename") && !selectedCategory) {
      message.warning("请先选择一个分类");
      return;
    }
    setCategoryModalMode(mode);
    setCategoryName(mode === "rename" ? selectedCategory?.name || "" : "");
    setCategoryModalOpen(true);
  };

  const submitCategoryModal = () => {
    const name = categoryName.trim();
    if (!name) {
      message.warning("请输入分类名称");
      return;
    }

    if (categoryModalMode === "rename") {
      if (!selectedCategoryId) return;
      renameCategoryMutation.mutate({ id: selectedCategoryId, name });
      return;
    }

    createCategoryMutation.mutate({
      name,
      parentId: categoryModalMode === "child" ? selectedCategoryId : null,
    });
  };

  const columns = [
    {
      title: "用例名称",
      dataIndex: "name",
      key: "name",
      width: 260,
      render: (value: string) => (
        <span style={{ display: "inline-block", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {value}
        </span>
      ),
    },
    {
      title: "描述",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
      render: (value: string) => value || "-",
    },
    {
      title: "分类",
      key: "category",
      width: 120,
      render: (_: unknown, record: TestCaseItem) =>
        record.category ? <Tag color="blue">{record.category.name}</Tag> : <Tag>未分类</Tag>,
    },
    {
      title: "节点数",
      key: "stepsCount",
      width: 90,
      render: (_: unknown, record: TestCaseItem) => record._count?.steps || 0,
    },
    {
      title: "生成方式",
      dataIndex: "generationMode",
      key: "generationMode",
      width: 110,
      render: (value: string) => <Tag>{value}</Tag>,
    },
    {
      title: "更新时间",
      dataIndex: "updatedAt",
      key: "updatedAt",
      width: 170,
      render: (value: string) => new Date(value).toLocaleString("zh-CN"),
    },
    {
      title: "操作",
      key: "actions",
      width: 210,
      render: (_: unknown, record: TestCaseItem) => (
        <Space>
          <Button
            type="link"
            icon={<FolderOpenOutlined />}
            onClick={() => router.push(`/test-orchestration?id=${record.id}`)}
          >
            打开编排
          </Button>
          <Popconfirm
            title="确认删除这条测试用例？"
            description="删除后不可恢复。"
            onConfirm={() => deleteMutation.mutate(record.id)}
          >
            <Button type="link" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>测试用例库</Title>
          <Text type="secondary">集中管理已保存的测试用例，并可按自定义分类整理。</Text>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 16 }}>
        <Card
          title="用例分类"
          extra={
            <Button size="small" icon={<PlusOutlined />} onClick={() => openCategoryModal("root")}>
              新建
            </Button>
          }
        >
          <Space style={{ marginBottom: 12 }} wrap>
            <Button size="small" disabled={!selectedCategory} onClick={() => openCategoryModal("child")}>
              新建子分类
            </Button>
            <Button size="small" icon={<EditOutlined />} disabled={!selectedCategory} onClick={() => openCategoryModal("rename")}>
              重命名
            </Button>
            <Popconfirm
              title="确认删除这个分类？"
              description="有子分类或关联用例时不能删除。"
              onConfirm={() => selectedCategoryId && deleteCategoryMutation.mutate(selectedCategoryId)}
            >
              <Button size="small" danger icon={<DeleteOutlined />} disabled={!selectedCategory}>
                删除
              </Button>
            </Popconfirm>
          </Space>
          <Tree
            selectedKeys={[selectedScope]}
            defaultExpandAll
            treeData={categoryTreeData}
            onSelect={(keys) => {
              const key = String(keys[0] || "all") as CategoryScope;
              setSelectedScope(key);
              setPage(1);
            }}
          />
        </Card>

        <div>
          <Space style={{ width: "100%", marginBottom: 16 }} size="middle" align="start">
            <Card style={{ width: 220 }}>
              <Statistic title="当前筛选用例数" value={total} />
            </Card>
            <Card style={{ flex: 1 }}>
              <Space wrap>
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="按名称或描述搜索测试用例"
                  value={keyword}
                  style={{ width: 280 }}
                  onChange={(e) => {
                    setPage(1);
                    setKeyword(e.target.value);
                  }}
                />
                <Button
                  onClick={() => {
                    setPage(1);
                    setKeyword("");
                    setSelectedScope("all");
                    setSelectedRowKeys([]);
                  }}
                >
                  重置
                </Button>
                <Popconfirm
                  title={`确认删除选中的 ${selectedRowKeys.length} 条测试用例？`}
                  description="删除后不可恢复。"
                  disabled={selectedRowKeys.length === 0}
                  onConfirm={() => batchDeleteMutation.mutate(selectedRowKeys)}
                >
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                    disabled={selectedRowKeys.length === 0}
                    loading={batchDeleteMutation.isPending}
                  >
                    批量删除
                  </Button>
                </Popconfirm>
                <Text type="secondary">已选择 {selectedRowKeys.length} 项</Text>
              </Space>
            </Card>
          </Space>

          <Card>
            <Table
              rowKey="id"
              loading={isLoading}
              columns={columns}
              dataSource={testCases}
              rowSelection={{
                selectedRowKeys,
                onChange: setSelectedRowKeys,
              }}
              tableLayout="fixed"
              pagination={{
                current: page,
                total,
                pageSize: 10,
                showTotal: (count, range) => {
                  const currentCount = count === 0 ? 0 : range[1] - range[0] + 1;
                  return `当前显示 ${currentCount} 条 / 共 ${count} 条测试用例`;
                },
                onChange: setPage,
              }}
            />
          </Card>
        </div>
      </div>

      <Modal
        open={categoryModalOpen}
        title={
          categoryModalMode === "root"
            ? "新建分类"
            : categoryModalMode === "child"
            ? "新建子分类"
            : "重命名分类"
        }
        onCancel={() => setCategoryModalOpen(false)}
        onOk={submitCategoryModal}
        confirmLoading={createCategoryMutation.isPending || renameCategoryMutation.isPending}
      >
        <Input
          placeholder="请输入分类名称"
          value={categoryName}
          onChange={(e) => setCategoryName(e.target.value)}
        />
      </Modal>
    </div>
  );
}
