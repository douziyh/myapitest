"use client";

import { useEffect, useMemo, useState } from "react";
import {
  App,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tree,
  Typography,
  Upload,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import type { DataNode } from "antd/es/tree";
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
  TagsOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const { Title, Text } = Typography;
const { TextArea } = Input;

type ScopeType = "all" | "platform" | "feature" | "api" | "uncategorized";
type PlatformModalTarget = "create" | "har" | "tree" | null;
type FeatureModalTarget = "create" | "har" | "tree" | null;
type TagModalTarget = "create" | "har" | "manage" | null;
type RenameTargetType = "platform" | "feature" | "tag";

interface ApiTreeItem {
  id: string;
  name: string;
  displayName?: string;
  method: string;
  updatedAt: string;
}

interface FeatureItem {
  id: string;
  name: string;
  apis?: ApiTreeItem[];
}

interface PlatformItem {
  id: string;
  name: string;
  features: FeatureItem[];
}

interface TagItem {
  id: string;
  name: string;
  _count?: {
    apiTags: number;
  };
}

interface ApiItem {
  id: string;
  name: string;
  displayName?: string;
  method: string;
  url: string;
  domain: string;
  headers: string;
  queryParams: string;
  body: string;
  response: string;
  responseStatus: number | null;
  responseStatusText: string;
  responseTime: number | null;
  responseMimeType: string;
  responseSchema: string;
  generatedParams: string;
  originalHarEntry: string;
  updatedAt: string;
  feature?: {
    id: string;
    name: string;
    platform: {
      id: string;
      name: string;
    };
  } | null;
  tags?: { id: string; tag: TagItem }[];
}

interface HarEntry {
  tempId: string;
  name: string;
  method: string;
  url: string;
  domain: string;
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  body: string;
  responseBody: string;
  responseStatus: number;
  responseStatusText: string;
  responseTime: number | null;
  responseMimeType: string;
  hasResponseBodyText: boolean;
  responseBodyMissingReason: string;
  originalHarEntry: string;
  isDuplicate: boolean;
}

interface ApiSettings {
  baseUrl: string;
  tokenMode: string;
  tokenHeader: string;
  tokenValue: string;
  sessionLoginApi: string;
  sessionCookies: string;
  allowedHeaders: string;
}

interface ApiSettingsFormValues {
  baseUrl?: string;
  tokenMode?: string;
  tokenHeader?: string;
  tokenValue?: string;
  sessionLoginApi?: string;
  sessionCookies?: string;
  allowedHeaders?: string[];
}

interface TreeScope {
  type: ScopeType;
  id?: string;
  platformId?: string;
  featureId?: string;
  label?: string;
}

interface RenameTarget {
  type: RenameTargetType;
  id: string;
  name: string;
}

function splitAllowedHeaders(value?: string) {
  return Array.from(
    new Set(
      (value || "Content-Type,Accept,Authorization")
        .split(",")
        .map((header) => header.trim())
        .filter(Boolean)
    )
  );
}

function formatJsonDisplay(value: string) {
  if (!value) return "-";

  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

export default function ApiRepositoryPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState({
    keyword: "",
    method: "",
    tagId: "",
  });
  const [scope, setScope] = useState<TreeScope>({ type: "all", label: "全部 API" });
  const [selectedTreeKeys, setSelectedTreeKeys] = useState<React.Key[]>([]);
  const [page, setPage] = useState(1);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [detailApiId, setDetailApiId] = useState<string | null>(null);
  const [harOpen, setHarOpen] = useState(false);
  const [manageTagsOpen, setManageTagsOpen] = useState(false);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);

  const [platformModalTarget, setPlatformModalTarget] = useState<PlatformModalTarget>(null);
  const [featureModalTarget, setFeatureModalTarget] = useState<FeatureModalTarget>(null);
  const [tagModalTarget, setTagModalTarget] = useState<TagModalTarget>(null);
  const [featureCreatePlatformId, setFeatureCreatePlatformId] = useState<string | undefined>();

  const [harFileList, setHarFileList] = useState<UploadFile[]>([]);
  const [harEntries, setHarEntries] = useState<HarEntry[]>([]);
  const [selectedHarKeys, setSelectedHarKeys] = useState<React.Key[]>([]);
  const [harPlatformId, setHarPlatformId] = useState<string | undefined>();
  const [harFeatureId, setHarFeatureId] = useState<string | undefined>();
  const [harTagIds, setHarTagIds] = useState<string[]>([]);

  const [newPlatformName, setNewPlatformName] = useState("");
  const [newFeatureName, setNewFeatureName] = useState("");
  const [newTagName, setNewTagName] = useState("");

  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const [createForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [apiSettingsForm] = Form.useForm<ApiSettingsFormValues>();

  const selectedCreatePlatformId = Form.useWatch("platformId", createForm) as string | undefined;
  const selectedEditPlatformId = Form.useWatch("platformId", editForm) as string | undefined;

  const { data: metadataData, isLoading: metadataLoading } = useQuery({
    queryKey: ["classifications"],
    queryFn: async () => {
      const res = await fetch("/api/api-library/classifications");
      if (!res.ok) throw new Error("获取平台/功能失败");
      return res.json();
    },
  });

  const { data: tagsData } = useQuery({
    queryKey: ["tags"],
    queryFn: async () => {
      const res = await fetch("/api/api-library/tags");
      if (!res.ok) throw new Error("获取标签失败");
      return res.json();
    },
  });

  const platforms: PlatformItem[] = metadataData?.platforms || [];
  const uncategorizedApis: ApiTreeItem[] = metadataData?.uncategorizedApis || [];
  const tags: TagItem[] = tagsData?.tags || [];

  const { data: apiData, isLoading } = useQuery({
    queryKey: ["api-library", filters, page, scope],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "10",
      });
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      if (scope.type === "platform" && scope.id) {
        params.set("platformId", scope.id);
      }
      if (scope.type === "feature" && scope.featureId) {
        params.set("featureId", scope.featureId);
      }
      if (scope.type === "api" && scope.id) {
        params.set("apiId", scope.id);
      }
      if (scope.type === "uncategorized") {
        params.set("uncategorized", "true");
      }
      const res = await fetch(`/api/api-library?${params.toString()}`);
      if (!res.ok) throw new Error("获取 API 列表失败");
      return res.json();
    },
  });

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ["api-detail", detailApiId],
    enabled: !!detailApiId,
    queryFn: async () => {
      const res = await fetch(`/api/api-library/${detailApiId}`);
      if (!res.ok) throw new Error("获取 API 详情失败");
      return res.json();
    },
  });

  const settingsQuery = useQuery({
    queryKey: ["platform-settings"],
    queryFn: async () => {
      const res = await fetch("/api/platform-settings");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "获取 API 设置失败");
      return data as { settings: ApiSettings };
    },
  });

  const createPlatformOptions = useMemo(
    () => platforms.map((platform) => ({ label: platform.name, value: platform.id })),
    [platforms]
  );

  const filterTagOptions = useMemo(
    () => tags.map((tag) => ({ label: tag.name, value: tag.id })),
    [tags]
  );

  const createFeatureOptions = useMemo(() => {
    const platform = platforms.find((item) => item.id === selectedCreatePlatformId);
    return (platform?.features || []).map((feature) => ({
      label: feature.name,
      value: feature.id,
    }));
  }, [platforms, selectedCreatePlatformId]);

  const editFeatureOptions = useMemo(() => {
    const platform = platforms.find((item) => item.id === selectedEditPlatformId);
    return (platform?.features || []).map((feature) => ({
      label: feature.name,
      value: feature.id,
    }));
  }, [platforms, selectedEditPlatformId]);

  const harFeatureOptions = useMemo(() => {
    const platform = platforms.find((item) => item.id === harPlatformId);
    return (platform?.features || []).map((feature) => ({
      label: feature.name,
      value: feature.id,
    }));
  }, [platforms, harPlatformId]);

  const openApiDetail = (apiId: string, featureId?: string, platformId?: string) => {
    setDetailApiId(apiId);
    setDetailOpen(true);
    setEditMode(false);
    if (featureId) {
      setScope((prev) => ({ ...prev, featureId, platformId }));
    }
  };

  useEffect(() => {
    if (!editMode || !detailData?.api) return;

    editForm.setFieldsValue({
      name: detailData.api.name,
      method: detailData.api.method,
      url: detailData.api.url,
      platformId: detailData.api.feature?.platform.id,
      featureId: detailData.api.feature?.id,
      tagIds: (detailData.api.tags || []).map((item: { tag: { id: string } }) => item.tag.id),
      headers: detailData.api.headers || "{}",
      queryParams: detailData.api.queryParams || "{}",
      body: detailData.api.body || "",
      response: detailData.api.response || "",
    });
  }, [editMode, detailData, editForm]);

  useEffect(() => {
    const settings = settingsQuery.data?.settings;
    if (!settings) return;

    apiSettingsForm.setFieldsValue({
      baseUrl: settings.baseUrl,
      tokenMode: settings.tokenMode || "custom",
      tokenHeader: settings.tokenHeader || "Authorization",
      tokenValue: settings.tokenValue,
      sessionLoginApi: settings.sessionLoginApi,
      sessionCookies: settings.sessionCookies,
      allowedHeaders: splitAllowedHeaders(settings.allowedHeaders),
    });
  }, [apiSettingsForm, settingsQuery.data]);

  const saveApiSettingsMutation = useMutation({
    mutationFn: async (values: ApiSettingsFormValues) => {
      const allowedHeaders = Array.from(
        new Set((values.allowedHeaders || []).map((header) => header.trim()).filter(Boolean))
      );
      const res = await fetch("/api/platform-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: values.baseUrl || "",
          tokenMode: values.tokenMode || "custom",
          tokenHeader: values.tokenHeader || "Authorization",
          tokenValue: values.tokenValue || "",
          sessionLoginApi: values.sessionLoginApi || "",
          sessionCookies: values.sessionCookies || "",
          allowedHeaders: allowedHeaders.join(","),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存 API 设置失败");
      return data;
    },
    onSuccess: () => {
      message.success("API 设置已保存");
      setApiSettingsOpen(false);
      queryClient.invalidateQueries({ queryKey: ["platform-settings"] });
    },
    onError: (error: Error) => {
      message.error(error.message || "保存 API 设置失败");
    },
  });

  const createMutation = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      const checkRes = await fetch("/api/api-library/check-duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apis: [{ method: values.method, url: values.url }],
        }),
      });
      const checkData = await checkRes.json();
      if (checkData.results?.[0]?.isDuplicate) {
        throw new Error("检测到重复 API，请先查看列表中的已有接口");
      }

      const res = await fetch("/api/api-library/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          headers: values.headers ? JSON.parse(String(values.headers)) : {},
          queryParams: values.queryParams ? JSON.parse(String(values.queryParams)) : {},
          tagIds: values.tagIds || [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "创建失败");
      return data;
    },
    onSuccess: (data) => {
      message.success("创建成功");
      setCreateOpen(false);
      createForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ["api-library"] });
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
      if (data?.api?.id) {
        openApiDetail(data.api.id, data.api.feature?.id, data.api.feature?.platform?.id);
      }
    },
    onError: (error: Error) => {
      message.error(error.message || "创建失败");
    },
  });

  const updateApiMutation = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      if (!detailApiId) throw new Error("缺少 API ID");
      const res = await fetch(`/api/api-library/${detailApiId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          headers: values.headers ? JSON.parse(String(values.headers)) : {},
          queryParams: values.queryParams ? JSON.parse(String(values.queryParams)) : {},
          tagIds: values.tagIds || [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存失败");
      return data;
    },
    onSuccess: () => {
      message.success("保存成功");
      setEditMode(false);
      queryClient.invalidateQueries({ queryKey: ["api-library"] });
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
      queryClient.invalidateQueries({ queryKey: ["api-detail", detailApiId] });
    },
    onError: (error: Error) => {
      message.error(error.message || "保存失败");
    },
  });

  const createPlatformMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch("/api/api-library/classifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "platform", name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "新增平台失败");
      return data;
    },
    onSuccess: (data) => {
      message.success("平台创建成功");
      if (platformModalTarget === "create") {
        createForm.setFieldValue("platformId", data.platform.id);
        createForm.setFieldValue("featureId", undefined);
      } else if (platformModalTarget === "har") {
        setHarPlatformId(data.platform.id);
        setHarFeatureId(undefined);
      } else if (platformModalTarget === "tree") {
        setScope({ type: "platform", id: data.platform.id, label: data.platform.name });
        setSelectedTreeKeys([`platform:${data.platform.id}`]);
      }
      setPlatformModalTarget(null);
      setNewPlatformName("");
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
    },
    onError: (error: Error) => {
      message.error(error.message || "新增平台失败");
    },
  });

  const createFeatureMutation = useMutation({
    mutationFn: async ({ platformId, name }: { platformId: string; name: string }) => {
      const res = await fetch("/api/api-library/classifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "feature", platformId, name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "新增功能失败");
      return data;
    },
    onSuccess: (data) => {
      message.success("功能创建成功");
      if (featureModalTarget === "create") {
        createForm.setFieldValue("featureId", data.feature.id);
      } else if (featureModalTarget === "har") {
        setHarFeatureId(data.feature.id);
      } else if (featureModalTarget === "tree") {
        setScope({
          type: "feature",
          id: data.feature.id,
          featureId: data.feature.id,
          platformId: data.feature.platform.id,
          label: `${data.feature.platform.name} / ${data.feature.name}`,
        });
        setSelectedTreeKeys([`feature:${data.feature.id}`]);
      }
      setFeatureModalTarget(null);
      setNewFeatureName("");
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
    },
    onError: (error: Error) => {
      message.error(error.message || "新增功能失败");
    },
  });

  const createTagMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch("/api/api-library/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "新增标签失败");
      return data;
    },
    onSuccess: (data) => {
      message.success("标签创建成功");
      if (tagModalTarget === "create") {
        const currentTagIds = createForm.getFieldValue("tagIds") || [];
        createForm.setFieldValue("tagIds", Array.from(new Set([...currentTagIds, data.tag.id])));
      } else if (tagModalTarget === "har") {
        setHarTagIds((prev) => Array.from(new Set([...prev, data.tag.id])));
      }
      setTagModalTarget(null);
      setNewTagName("");
      queryClient.invalidateQueries({ queryKey: ["tags"] });
    },
    onError: (error: Error) => {
      message.error(error.message || "新增标签失败");
    },
  });

  const renameMutation = useMutation({
    mutationFn: async () => {
      if (!renameTarget) throw new Error("缺少重命名目标");
      if (!renameValue.trim()) throw new Error("名称不能为空");

      if (renameTarget.type === "tag") {
        const res = await fetch("/api/api-library/tags", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: renameTarget.id, name: renameValue.trim() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "重命名失败");
        return data;
      }

      const res = await fetch("/api/api-library/classifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: renameTarget.type, id: renameTarget.id, name: renameValue.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "重命名失败");
      return data;
    },
    onSuccess: () => {
      message.success("重命名成功");
      setRenameTarget(null);
      setRenameValue("");
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
      queryClient.invalidateQueries({ queryKey: ["api-library"] });
      queryClient.invalidateQueries({ queryKey: ["api-detail", detailApiId] });
    },
    onError: (error: Error) => {
      message.error(error.message || "重命名失败");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (payload: { type: RenameTargetType; id: string }) => {
      if (payload.type === "tag") {
        const res = await fetch("/api/api-library/tags", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: payload.id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "删除失败");
        return data;
      }

      const res = await fetch("/api/api-library/classifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: payload.type, id: payload.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "删除失败");
      return data;
    },
    onSuccess: () => {
      message.success("删除成功");
      setScope({ type: "all", label: "全部 API" });
      setSelectedTreeKeys([]);
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
      queryClient.invalidateQueries({ queryKey: ["api-library"] });
      queryClient.invalidateQueries({ queryKey: ["api-detail", detailApiId] });
    },
    onError: (error: Error) => {
      message.error(error.message || "删除失败");
    },
  });

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: React.Key[]) => {
      const res = await fetch("/api/api-library/batch-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "删除失败");
      return data;
    },
    onSuccess: (data) => {
      message.success(data.message || "删除成功");
      setSelectedRowKeys([]);
      queryClient.invalidateQueries({ queryKey: ["api-library"] });
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
    },
    onError: (error: Error) => {
      message.error(error.message || "删除失败");
    },
  });

  const parseHarMutation = useMutation({
    mutationFn: async () => {
      const file = harFileList[0]?.originFileObj;
      if (!file) throw new Error("请先选择 HAR 文件");
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/har/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "HAR 解析失败");
      return data;
    },
    onSuccess: (data) => {
      setHarEntries(data.entries || []);
      setSelectedHarKeys(
        (data.entries || [])
          .filter((e: HarEntry) => !e.isDuplicate)
          .map((e: HarEntry) => e.tempId)
      );
      const missingTextPart = data.missingResponseBodyCount
        ? `，其中 ${data.missingResponseBodyCount} 条没有响应体文本`
        : "";
      message.success(
        `HAR 解析完成，共 ${data.total} 条，可导入 ${data.total - data.duplicateCount} 条${missingTextPart}`
      );
    },
    onError: (error: Error) => {
      message.error(error.message || "HAR 解析失败");
    },
  });

  const importHarMutation = useMutation({
    mutationFn: async () => {
      if (!harPlatformId || !harFeatureId) {
        throw new Error("请先为本次导入选择平台和功能");
      }

      const selectedEntries = harEntries
        .filter((e) => selectedHarKeys.includes(e.tempId))
        .map((entry) => ({
          ...entry,
          featureId: harFeatureId,
          tagIds: harTagIds,
        }));

      if (selectedEntries.length === 0) {
        throw new Error("请至少选择一条要导入的记录");
      }
      const res = await fetch("/api/har/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: selectedEntries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "导入失败");
      return data;
    },
    onSuccess: (data) => {
      message.success(data.message || "导入成功");
      setHarEntries([]);
      setSelectedHarKeys([]);
      setHarFileList([]);
      setHarPlatformId(undefined);
      setHarFeatureId(undefined);
      setHarTagIds([]);
      setHarOpen(false);
      queryClient.invalidateQueries({ queryKey: ["api-library"] });
      queryClient.invalidateQueries({ queryKey: ["classifications"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
    },
    onError: (error: Error) => {
      message.error(error.message || "导入失败");
    },
  });

  const treeData: DataNode[] = useMemo(() => {
    const platformNodes = platforms.map((platform) => ({
      key: `platform:${platform.id}`,
      title: platform.name,
      nodeType: "platform",
      id: platform.id,
      platformName: platform.name,
      children: platform.features.map((feature) => ({
        key: `feature:${feature.id}`,
        title: feature.name,
        nodeType: "feature",
        id: feature.id,
        platformId: platform.id,
        platformName: platform.name,
        featureName: feature.name,
        children: (feature.apis || []).map((api) => ({
          key: `api:${api.id}`,
          title: api.displayName || api.name,
          nodeType: "api",
          id: api.id,
          platformId: platform.id,
          featureId: feature.id,
          platformName: platform.name,
          featureName: feature.name,
        })),
      })),
    }));

    if (uncategorizedApis.length === 0) return platformNodes;

    return [
      ...platformNodes,
      {
        key: "uncategorized",
        title: `未分类 API（${uncategorizedApis.length}）`,
        nodeType: "uncategorized",
        children: uncategorizedApis.map((api) => ({
          key: `api:${api.id}`,
          title: api.displayName || api.name,
          nodeType: "api",
          id: api.id,
        })),
      },
    ];
  }, [platforms, uncategorizedApis]);

  const apiColumns = [
    {
      title: "名称",
      dataIndex: "name",
      key: "name",
      width: 280,
      render: (_: string, record: ApiItem) => (
        <Button
          type="link"
          icon={<EyeOutlined />}
          style={{ paddingInline: 0, maxWidth: "100%" }}
          onClick={() => openApiDetail(record.id, record.feature?.id, record.feature?.platform.id)}
        >
          <span
            style={{
              display: "inline-block",
              maxWidth: 220,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              verticalAlign: "bottom",
            }}
          >
            {record.displayName || record.name}
          </span>
        </Button>
      ),
    },
    {
      title: "方法",
      dataIndex: "method",
      key: "method",
      width: 90,
      render: (value: string) => {
        const colorMap: Record<string, string> = {
          GET: "green",
          POST: "blue",
          PUT: "orange",
          DELETE: "red",
          PATCH: "purple",
        };
        return <Tag color={colorMap[value] || "default"}>{value}</Tag>;
      },
    },
    {
      title: "URL",
      dataIndex: "url",
      key: "url",
      ellipsis: true,
    },
    {
      title: "平台 / 功能",
      key: "feature",
      render: (_: unknown, record: ApiItem) =>
        record.feature ? `${record.feature.platform.name} / ${record.feature.name}` : "-",
    },
    {
      title: "标签",
      key: "tags",
      render: (_: unknown, record: ApiItem) => (
        <Space wrap>
          {(record.tags || []).map((item) => (
            <Tag key={item.id}>{item.tag.name}</Tag>
          ))}
        </Space>
      ),
    },
    {
      title: "更新时间",
      dataIndex: "updatedAt",
      key: "updatedAt",
      width: 180,
      render: (value: string) => new Date(value).toLocaleString("zh-CN"),
    },
  ];

  const harColumns = [
    {
      title: "方法",
      dataIndex: "method",
      key: "method",
      width: 90,
      render: (value: string) => <Tag>{value}</Tag>,
    },
    {
      title: "URL",
      dataIndex: "url",
      key: "url",
      ellipsis: true,
    },
    {
      title: "响应体示例",
      key: "responseBodyText",
      width: 260,
      render: (_: unknown, record: HarEntry) =>
        record.hasResponseBodyText ? (
          <Tag color="green">已保存</Tag>
        ) : (
          <div>
            <Tag color="orange">无正文文本</Tag>
            <div style={{ fontSize: 12, color: "#999", lineHeight: 1.4 }}>
              {record.responseBodyMissingReason}
            </div>
          </div>
        ),
    },
    {
      title: "重复",
      dataIndex: "isDuplicate",
      key: "isDuplicate",
      width: 100,
      render: (value: boolean) =>
        value ? <Tag color="red">已存在</Tag> : <Tag color="green">新接口</Tag>,
    },
  ];

  const tagColumns = [
    {
      title: "标签名称",
      dataIndex: "name",
      key: "name",
    },
    {
      title: "关联 API 数量",
      key: "count",
      width: 140,
      render: (_: unknown, record: TagItem) => record._count?.apiTags || 0,
    },
    {
      title: "操作",
      key: "actions",
      width: 200,
      render: (_: unknown, record: TagItem) => (
        <Space>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              setRenameTarget({ type: "tag", id: record.id, name: record.name });
              setRenameValue(record.name);
            }}
          >
            重命名
          </Button>
          <Popconfirm
            title="确认删除这个标签？"
            onConfirm={() => deleteMutation.mutate({ type: "tag", id: record.id })}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: "flex", gap: 16, alignItems: "stretch" }}>
      <Card
        title="平台 / 功能 / API"
        loading={metadataLoading}
        style={{ width: 290, minHeight: 680, flexShrink: 0 }}
        extra={
          <Button
            type="primary"
            size="small"
            icon={<PlusOutlined />}
            onClick={() => setPlatformModalTarget("tree")}
          >
            新增平台
          </Button>
        }
      >
        {treeData.length === 0 ? (
          <Empty description="暂无平台和功能" />
        ) : (
          <Tree
            selectedKeys={selectedTreeKeys}
            treeData={treeData}
            defaultExpandAll
            onSelect={(keys, info) => {
              const node = info.node as DataNode & {
                nodeType?: ScopeType;
                id?: string;
                platformId?: string;
                featureId?: string;
                platformName?: string;
                featureName?: string;
              };

              setSelectedTreeKeys(keys);
              setPage(1);

              if (node.nodeType === "platform" && node.id) {
                setScope({ type: "platform", id: node.id, platformId: node.id, label: node.platformName });
                return;
              }

              if (node.nodeType === "feature" && node.id) {
                setScope({
                  type: "feature",
                  id: node.id,
                  featureId: node.id,
                  platformId: node.platformId,
                  label: `${node.platformName} / ${node.featureName}`,
                });
                return;
              }

              if (node.nodeType === "api" && node.id) {
                setScope({
                  type: "api",
                  id: node.id,
                  featureId: node.featureId,
                  platformId: node.platformId,
                  label: node.title as string,
                });
                openApiDetail(node.id, node.featureId, node.platformId);
                return;
              }

              if (node.nodeType === "uncategorized") {
                setScope({ type: "uncategorized", label: "未分类 API" });
                return;
              }
            }}
            titleRender={(node) => {
              const treeNode = node as DataNode & {
                nodeType?: ScopeType;
                id?: string;
                platformId?: string;
                title?: string;
              };

              if (treeNode.nodeType === "platform") {
                return (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4, minWidth: 0 }}>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {treeNode.title}
                    </span>
                    <Space size={0} style={{ flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                      <Button
                        type="text"
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() => {
                          setFeatureCreatePlatformId(treeNode.id);
                          setFeatureModalTarget("tree");
                        }}
                      />
                      <Button
                        type="text"
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => {
                          setRenameTarget({ type: "platform", id: treeNode.id || "", name: String(treeNode.title || "") });
                          setRenameValue(String(treeNode.title || ""));
                        }}
                      />
                      <Popconfirm
                        title="确认删除这个平台？"
                        onConfirm={() => deleteMutation.mutate({ type: "platform", id: treeNode.id || "" })}
                      >
                        <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                      </Popconfirm>
                    </Space>
                  </div>
                );
              }

              if (treeNode.nodeType === "feature") {
                return (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4, minWidth: 0 }}>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {treeNode.title}
                    </span>
                    <Space size={0} style={{ flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                      <Button
                        type="text"
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => {
                          setRenameTarget({ type: "feature", id: treeNode.id || "", name: String(treeNode.title || "") });
                          setRenameValue(String(treeNode.title || ""));
                        }}
                      />
                      <Popconfirm
                        title="确认删除这个功能？"
                        onConfirm={() => deleteMutation.mutate({ type: "feature", id: treeNode.id || "" })}
                      >
                        <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                      </Popconfirm>
                    </Space>
                  </div>
                );
              }

              return (
                <span style={{ display: "inline-block", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {treeNode.title}
                </span>
              );
            }}
          />
        )}
      </Card>

      <div style={{ flex: 1, minWidth: 0 }}>
        <Space style={{ width: "100%", justifyContent: "space-between", marginBottom: 16 }}>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              API 库
            </Title>
            <Text type="secondary">当前视图：{scope.label || "全部 API"}</Text>
          </div>
          <Space>
            <Button icon={<TagsOutlined />} onClick={() => setManageTagsOpen(true)}>
              管理标签
            </Button>
            <Button icon={<UploadOutlined />} onClick={() => setHarOpen(true)}>
              导入 HAR
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
              手动新建 API
            </Button>
            <Button icon={<SettingOutlined />} onClick={() => setApiSettingsOpen(true)}>
              API 设置
            </Button>
          </Space>
        </Space>

        <Card style={{ marginBottom: 16 }}>
          <Space wrap>
            <Input
              allowClear
              placeholder="搜索名称 / URL / 域名"
              prefix={<SearchOutlined />}
              style={{ width: 240 }}
              value={filters.keyword}
              onChange={(e) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, keyword: e.target.value }));
              }}
            />
            <Select
              allowClear
              placeholder="请求方法"
              style={{ width: 120 }}
              value={filters.method || undefined}
              onChange={(value) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, method: value || "" }));
              }}
              options={[
                { label: "GET", value: "GET" },
                { label: "POST", value: "POST" },
                { label: "PUT", value: "PUT" },
                { label: "DELETE", value: "DELETE" },
                { label: "PATCH", value: "PATCH" },
              ]}
            />
            <Select
              allowClear
              placeholder="标签"
              style={{ width: 180 }}
              value={filters.tagId || undefined}
              onChange={(value) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, tagId: value || "" }));
              }}
              options={filterTagOptions}
            />
            <Button
              onClick={() => {
                setPage(1);
                setFilters({ keyword: "", method: "", tagId: "" });
                setScope({ type: "all", label: "全部 API" });
                setSelectedTreeKeys([]);
              }}
            >
              重置
            </Button>
          </Space>
        </Card>

        <Card>
          <Space style={{ marginBottom: 16 }}>
            <Popconfirm
              title="确认批量删除已选 API？"
              onConfirm={() => batchDeleteMutation.mutate(selectedRowKeys)}
              disabled={selectedRowKeys.length === 0}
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

          <Table
            rowKey="id"
            loading={isLoading}
            tableLayout="fixed"
            columns={apiColumns}
            dataSource={apiData?.apis || []}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys,
            }}
            pagination={{
              current: page,
              total: apiData?.total || 0,
              pageSize: 10,
              showTotal: (total, range) => {
                const currentCount = total === 0 ? 0 : range[1] - range[0] + 1;
                return `当前显示 ${currentCount} 条 / 共 ${total} 条 API`;
              },
              onChange: setPage,
            }}
          />
        </Card>
      </div>

      <Modal
        title="手动新建 API"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => createForm.submit()}
        confirmLoading={createMutation.isPending}
        width={860}
      >
        <Form form={createForm} layout="vertical" onFinish={(values) => createMutation.mutate(values)}>
          <Space style={{ width: "100%" }} align="start">
            <Form.Item label="API 名称" name="name" rules={[{ required: true, message: "请输入 API 名称" }]} style={{ width: 320 }}>
              <Input placeholder="例如：获取用户详情" />
            </Form.Item>
            <Form.Item label="请求方法" name="method" rules={[{ required: true, message: "请选择请求方法" }]} style={{ width: 140 }}>
              <Select
                options={[
                  { label: "GET", value: "GET" },
                  { label: "POST", value: "POST" },
                  { label: "PUT", value: "PUT" },
                  { label: "DELETE", value: "DELETE" },
                  { label: "PATCH", value: "PATCH" },
                ]}
              />
            </Form.Item>
          </Space>

          <Form.Item label="URL" name="url" rules={[{ required: true, message: "请输入 URL" }]}>
            <Input placeholder="例如：https://api.example.com/user/{id}" />
          </Form.Item>

          <Space style={{ width: "100%" }} align="start">
            <Form.Item label="平台名称" name="platformId" rules={[{ required: true, message: "请选择平台" }]} style={{ width: 240 }}>
              <Select
                allowClear
                placeholder="选择平台"
                options={createPlatformOptions}
                onChange={() => createForm.setFieldValue("featureId", undefined)}
              />
            </Form.Item>
            <Form.Item label="" style={{ marginTop: 30 }}>
              <Button icon={<PlusOutlined />} onClick={() => setPlatformModalTarget("create")}>
                新增平台
              </Button>
            </Form.Item>

            <Form.Item label="功能名称" name="featureId" rules={[{ required: true, message: "请选择功能" }]} style={{ width: 240 }}>
              <Select
                allowClear
                placeholder={selectedCreatePlatformId ? "选择功能" : "请先选择平台"}
                disabled={!selectedCreatePlatformId}
                options={createFeatureOptions}
              />
            </Form.Item>
            <Form.Item label="" style={{ marginTop: 30 }}>
              <Button
                icon={<PlusOutlined />}
                disabled={!selectedCreatePlatformId}
                onClick={() => {
                  setFeatureCreatePlatformId(selectedCreatePlatformId);
                  setFeatureModalTarget("create");
                }}
              >
                新增功能
              </Button>
            </Form.Item>
          </Space>

          <Space style={{ width: "100%" }} align="start">
            <Form.Item label="标签" name="tagIds" style={{ width: 520 }}>
              <Select mode="multiple" allowClear placeholder="选择标签" options={filterTagOptions} />
            </Form.Item>
            <Form.Item label="" style={{ marginTop: 30 }}>
              <Button icon={<PlusOutlined />} onClick={() => setTagModalTarget("create")}>
                新增标签
              </Button>
            </Form.Item>
          </Space>

          <Form.Item label="请求头（JSON）" name="headers" initialValue="{}">
            <TextArea rows={4} />
          </Form.Item>
          <Form.Item label="查询参数（JSON）" name="queryParams" initialValue="{}">
            <TextArea rows={3} />
          </Form.Item>
          <Form.Item label="请求体" name="body">
            <TextArea rows={4} placeholder='例如：{"name":"张三"}' />
          </Form.Item>
          <Form.Item label="响应示例" name="response">
            <TextArea rows={4} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="新增平台"
        open={platformModalTarget !== null}
        onCancel={() => {
          setPlatformModalTarget(null);
          setNewPlatformName("");
        }}
        onOk={() => createPlatformMutation.mutate(newPlatformName)}
        confirmLoading={createPlatformMutation.isPending}
      >
        <Input value={newPlatformName} onChange={(e) => setNewPlatformName(e.target.value)} placeholder="请输入平台名称，例如：商城系统" />
      </Modal>

      <Modal
        title="新增功能"
        open={featureModalTarget !== null}
        onCancel={() => {
          setFeatureModalTarget(null);
          setNewFeatureName("");
        }}
        onOk={() => createFeatureMutation.mutate({ platformId: featureCreatePlatformId || "", name: newFeatureName })}
        confirmLoading={createFeatureMutation.isPending}
      >
        <Input value={newFeatureName} onChange={(e) => setNewFeatureName(e.target.value)} placeholder="请输入功能名称，例如：用户中心" />
      </Modal>

      <Modal
        title="新增标签"
        open={tagModalTarget !== null}
        onCancel={() => {
          setTagModalTarget(null);
          setNewTagName("");
        }}
        onOk={() => createTagMutation.mutate(newTagName)}
        confirmLoading={createTagMutation.isPending}
      >
        <Input value={newTagName} onChange={(e) => setNewTagName(e.target.value)} placeholder="请输入标签名称，例如：核心接口" />
      </Modal>

      <Modal
        title={`重命名${renameTarget?.type === "platform" ? "平台" : renameTarget?.type === "feature" ? "功能" : "标签"}`}
        open={renameTarget !== null}
        onCancel={() => {
          setRenameTarget(null);
          setRenameValue("");
        }}
        onOk={() => renameMutation.mutate()}
        confirmLoading={renameMutation.isPending}
      >
        <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} placeholder="请输入新名称" />
      </Modal>

      <Modal
        title="API 设置"
        open={apiSettingsOpen}
        onCancel={() => setApiSettingsOpen(false)}
        onOk={() => apiSettingsForm.submit()}
        confirmLoading={saveApiSettingsMutation.isPending}
        width={760}
      >
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <Text type="secondary">
            这些配置用于 API 维护、HAR 导入和后续接口请求场景；AI 模型和密钥仍在 AI 生成页面配置。
          </Text>
          <Form<ApiSettingsFormValues>
            layout="vertical"
            form={apiSettingsForm}
            onFinish={(values) => saveApiSettingsMutation.mutate(values)}
          >
            <Form.Item
              label="环境 Base URL"
              name="baseUrl"
              extra="相对路径接口的默认前缀，例如 https://api.example.com。"
            >
              <Input placeholder="https://api.example.com" />
            </Form.Item>

            <Form.Item
              label="Token 模式"
              name="tokenMode"
              extra="控制接口请求时如何携带认证信息。"
            >
              <Select
                options={[
                  { label: "不追加 Token", value: "none" },
                  { label: "自定义 Header", value: "custom" },
                  { label: "Session / Cookie", value: "session" },
                ]}
              />
            </Form.Item>

            <Space align="start" style={{ width: "100%" }}>
              <Form.Item
                label="Token Header"
                name="tokenHeader"
                extra="例如 Authorization、X-Token。"
                style={{ flex: 1, minWidth: 260 }}
              >
                <Input placeholder="Authorization" />
              </Form.Item>
              <Form.Item
                label="Token Value"
                name="tokenValue"
                extra="例如 Bearer xxx，输入框会以密码形式隐藏。"
                style={{ flex: 1, minWidth: 320 }}
              >
                <Input.Password placeholder="Bearer eyJ..." />
              </Form.Item>
            </Space>

            <Form.Item
              label="Session 登录接口"
              name="sessionLoginApi"
              extra="为后续自动维护 Session 预留；当前先保存配置。"
            >
              <Input placeholder="/api/login 或 https://example.com/login" />
            </Form.Item>

            <Form.Item
              label="Session Cookies"
              name="sessionCookies"
              extra="需要使用 Cookie 鉴权时填写，例如 sid=xxx; token=yyy。"
            >
              <TextArea rows={3} placeholder="sid=xxx; token=yyy" />
            </Form.Item>

            <Form.Item
              label="请求头白名单"
              name="allowedHeaders"
              extra="HAR 导入时只保留这些 Header，其余 User-Agent、Referer、Sec-Fetch-* 等浏览器噪音 Header 会被过滤。"
            >
              <Select
                mode="tags"
                tokenSeparators={[","]}
                placeholder="输入 Header 后回车，例如 Authorization"
                options={[
                  { label: "Content-Type", value: "Content-Type" },
                  { label: "Accept", value: "Accept" },
                  { label: "Authorization", value: "Authorization" },
                ]}
              />
            </Form.Item>
          </Form>
        </Space>
      </Modal>

      <Modal
        title="管理标签"
        open={manageTagsOpen}
        onCancel={() => setManageTagsOpen(false)}
        footer={null}
        width={720}
      >
        <Space direction="vertical" style={{ width: "100%" }} size="middle">
          <Space>
            <Input
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder="请输入标签名称"
              style={{ width: 240 }}
            />
            <Button
              type="primary"
              icon={<PlusOutlined />}
              loading={createTagMutation.isPending && tagModalTarget === null}
              onClick={() => createTagMutation.mutate(newTagName)}
            >
              新增标签
            </Button>
          </Space>
          <Table rowKey="id" columns={tagColumns} dataSource={tags} pagination={false} />
        </Space>
      </Modal>

      <Modal
        title="导入 HAR 文件"
        open={harOpen}
        onCancel={() => {
          setHarOpen(false);
          setHarFileList([]);
          setHarEntries([]);
          setSelectedHarKeys([]);
          setHarPlatformId(undefined);
          setHarFeatureId(undefined);
          setHarTagIds([]);
        }}
        width={1000}
        footer={[
          <Button key="parse" onClick={() => parseHarMutation.mutate()} loading={parseHarMutation.isPending}>
            解析 HAR
          </Button>,
          <Button
            key="import"
            type="primary"
            onClick={() => importHarMutation.mutate()}
            loading={importHarMutation.isPending}
            disabled={selectedHarKeys.length === 0 || !harPlatformId || !harFeatureId}
          >
            导入选中项
          </Button>,
        ]}
      >
        <Upload beforeUpload={() => false} accept=".har,.json" fileList={harFileList} maxCount={1} onChange={({ fileList }) => setHarFileList(fileList)}>
          <Button icon={<UploadOutlined />}>选择 HAR 文件</Button>
        </Upload>

        {harEntries.length > 0 && (
          <Card size="small" style={{ marginTop: 16 }} title="本次导入统一归类设置">
            <Space wrap align="start">
              <div>
                <Text type="secondary">平台</Text>
                <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                  <Select
                    allowClear
                    placeholder="选择平台"
                    style={{ width: 220 }}
                    value={harPlatformId}
                    onChange={(value) => {
                      setHarPlatformId(value);
                      setHarFeatureId(undefined);
                    }}
                    options={createPlatformOptions}
                  />
                  <Button icon={<PlusOutlined />} onClick={() => setPlatformModalTarget("har")}>
                    新增平台
                  </Button>
                </div>
              </div>

              <div>
                <Text type="secondary">功能</Text>
                <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                  <Select
                    allowClear
                    placeholder={harPlatformId ? "选择功能" : "请先选择平台"}
                    disabled={!harPlatformId}
                    style={{ width: 220 }}
                    value={harFeatureId}
                    onChange={(value) => setHarFeatureId(value)}
                    options={harFeatureOptions}
                  />
                  <Button
                    icon={<PlusOutlined />}
                    disabled={!harPlatformId}
                    onClick={() => {
                      setFeatureCreatePlatformId(harPlatformId);
                      setFeatureModalTarget("har");
                    }}
                  >
                    新增功能
                  </Button>
                </div>
              </div>

              <div>
                <Text type="secondary">标签</Text>
                <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                  <Select
                    mode="multiple"
                    allowClear
                    placeholder="选择标签"
                    style={{ width: 260 }}
                    value={harTagIds}
                    onChange={(value) => setHarTagIds(value)}
                    options={filterTagOptions}
                  />
                  <Button icon={<PlusOutlined />} onClick={() => setTagModalTarget("har")}>
                    新增标签
                  </Button>
                </div>
              </div>
            </Space>
          </Card>
        )}

        {harEntries.length > 0 && (
          <Table
            style={{ marginTop: 16 }}
            rowKey="tempId"
            columns={harColumns}
            dataSource={harEntries}
            rowSelection={{
              selectedRowKeys: selectedHarKeys,
              onChange: setSelectedHarKeys,
              getCheckboxProps: (record: HarEntry) => ({
                disabled: record.isDuplicate,
              }),
            }}
            pagination={{ pageSize: 8 }}
          />
        )}
      </Modal>

      <Drawer
        title={editMode ? "编辑 API" : "API 详情"}
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setEditMode(false);
        }}
        size="large"
      >
        {detailLoading ? (
          <Text>加载中...</Text>
        ) : !detailData?.api ? (
          <Empty description="未找到 API 详情" />
        ) : (
          <Space direction="vertical" style={{ width: "100%" }} size="large">
            <Space>
              {!editMode ? (
                <Button type="primary" icon={<EditOutlined />} onClick={() => setEditMode(true)}>
                  编辑
                </Button>
              ) : (
                <>
                  <Button onClick={() => setEditMode(false)}>取消</Button>
                  <Button type="primary" loading={updateApiMutation.isPending} onClick={() => editForm.submit()}>
                    保存
                  </Button>
                </>
              )}
            </Space>

            {!editMode ? (
              <>
                <Descriptions column={1} bordered>
                  <Descriptions.Item label="名称">{detailData.api.name}</Descriptions.Item>
                  <Descriptions.Item label="请求方法">
                    <Tag>{detailData.api.method}</Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="URL">{detailData.api.url}</Descriptions.Item>
                  <Descriptions.Item label="域名">{detailData.api.domain || "-"}</Descriptions.Item>
                  <Descriptions.Item label="平台">{detailData.api.feature?.platform.name || "-"}</Descriptions.Item>
                  <Descriptions.Item label="功能">{detailData.api.feature?.name || "-"}</Descriptions.Item>
                  <Descriptions.Item label="标签">
                    <Space wrap>
                      {(detailData.api.tags || []).map((item: { id: string; tag: TagItem }) => (
                        <Tag key={item.id}>{item.tag.name}</Tag>
                      ))}
                    </Space>
                  </Descriptions.Item>
                  <Descriptions.Item label="响应状态码">
                    {detailData.api.responseStatus ?? "-"}
                  </Descriptions.Item>
                  <Descriptions.Item label="响应状态文本">
                    {detailData.api.responseStatusText || "-"}
                  </Descriptions.Item>
                  <Descriptions.Item label="响应时间">
                    {detailData.api.responseTime !== null && detailData.api.responseTime !== undefined
                      ? `${detailData.api.responseTime} ms`
                      : "-"}
                  </Descriptions.Item>
                  <Descriptions.Item label="响应数据类型">
                    {detailData.api.responseMimeType || "-"}
                  </Descriptions.Item>
                  <Descriptions.Item label="自动生成参数">
                    <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{detailData.api.generatedParams}</pre>
                  </Descriptions.Item>
                </Descriptions>

                <div>
                  <Title level={5}>请求头</Title>
                  <pre style={{ whiteSpace: "pre-wrap" }}>{detailData.api.headers || "{}"}</pre>
                </div>
                <div>
                  <Title level={5}>查询参数</Title>
                  <pre style={{ whiteSpace: "pre-wrap" }}>{detailData.api.queryParams || "{}"}</pre>
                </div>
                <div>
                  <Title level={5}>请求体</Title>
                  <pre style={{ whiteSpace: "pre-wrap" }}>{detailData.api.body || ""}</pre>
                </div>
                <div>
                  <Title level={5}>响应示例</Title>
                  <pre style={{ whiteSpace: "pre-wrap" }}>{detailData.api.response || ""}</pre>
                </div>
                <div>
                  <Space style={{ width: "100%", justifyContent: "space-between", marginBottom: 8 }}>
                    <Title level={5} style={{ margin: 0 }}>HAR 原始数据</Title>
                    <Button
                      size="small"
                      onClick={async () => {
                        const raw = detailData.api.originalHarEntry || "";
                        if (!raw) {
                          message.warning("这条 API 没有 HAR 原始数据可复制");
                          return;
                        }

                        try {
                          await navigator.clipboard.writeText(formatJsonDisplay(raw));
                          message.success("HAR 原始数据已复制");
                        } catch {
                          message.error("复制失败，请手动复制");
                        }
                      }}
                    >
                      复制原始数据
                    </Button>
                  </Space>
                  <pre
                    style={{
                      whiteSpace: "pre-wrap",
                      maxHeight: 320,
                      overflow: "auto",
                      background: "#fafafa",
                      border: "1px solid #f0f0f0",
                      borderRadius: 8,
                      padding: 12,
                    }}
                  >
                    {formatJsonDisplay(detailData.api.originalHarEntry)}
                  </pre>
                </div>
              </>
            ) : (
              <Form form={editForm} layout="vertical" onFinish={(values) => updateApiMutation.mutate(values)}>
                <Space style={{ width: "100%" }} align="start">
                  <Form.Item label="API 名称" name="name" rules={[{ required: true, message: "请输入 API 名称" }]} style={{ width: 320 }}>
                    <Input />
                  </Form.Item>
                  <Form.Item label="请求方法" name="method" rules={[{ required: true, message: "请选择请求方法" }]} style={{ width: 140 }}>
                    <Select
                      options={[
                        { label: "GET", value: "GET" },
                        { label: "POST", value: "POST" },
                        { label: "PUT", value: "PUT" },
                        { label: "DELETE", value: "DELETE" },
                        { label: "PATCH", value: "PATCH" },
                      ]}
                    />
                  </Form.Item>
                </Space>

                <Form.Item label="URL" name="url" rules={[{ required: true, message: "请输入 URL" }]}>
                  <Input />
                </Form.Item>

                <Space style={{ width: "100%" }} align="start">
                  <Form.Item label="平台名称" name="platformId" rules={[{ required: true, message: "请选择平台" }]} style={{ width: 240 }}>
                    <Select
                      allowClear
                      placeholder="选择平台"
                      options={createPlatformOptions}
                      onChange={() => editForm.setFieldValue("featureId", undefined)}
                    />
                  </Form.Item>
                  <Form.Item label="功能名称" name="featureId" rules={[{ required: true, message: "请选择功能" }]} style={{ width: 240 }}>
                    <Select
                      allowClear
                      placeholder={selectedEditPlatformId ? "选择功能" : "请先选择平台"}
                      disabled={!selectedEditPlatformId}
                      options={editFeatureOptions}
                    />
                  </Form.Item>
                </Space>

                <Form.Item label="标签" name="tagIds">
                  <Select mode="multiple" allowClear options={filterTagOptions} />
                </Form.Item>
                <Form.Item label="请求头（JSON）" name="headers">
                  <TextArea rows={4} />
                </Form.Item>
                <Form.Item label="查询参数（JSON）" name="queryParams">
                  <TextArea rows={3} />
                </Form.Item>
                <Form.Item label="请求体" name="body">
                  <TextArea rows={4} />
                </Form.Item>
                <Form.Item label="响应示例" name="response">
                  <TextArea rows={4} />
                </Form.Item>
              </Form>
            )}
          </Space>
        )}
      </Drawer>
    </div>
  );
}
