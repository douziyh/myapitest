"use client";

import {
  Card,
  Empty,
  Form,
  Input,
  InputNumber,
  TreeSelect,
  Typography,
  Button,
  Space,
  Select,
  Divider,
  Collapse,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PlusOutlined, DeleteOutlined } from "@ant-design/icons";
import type { SelectionState, FlowNode, ResponseExtractItem, AssertionItem } from "./types";

const { Text } = Typography;

interface ApiOptionItem {
  id: string;
  name: string;
  displayName?: string;
  method: string;
  url: string;
  headers: string;
  queryParams: string;
  body: string;
  response: string;
  feature?: {
    id: string;
    name: string;
    platform: {
      id: string;
      name: string;
    };
  } | null;
}

interface NodeConfigPanelProps {
  selection: SelectionState;
  onUpdateNode: (nodeId: string, patch: Partial<FlowNode["data"]>) => void;
}

export default function NodeConfigPanel({
  selection,
  onUpdateNode,
}: NodeConfigPanelProps) {
  const [form] = Form.useForm();
  const [responseExtractList, setResponseExtractList] = useState<ResponseExtractItem[]>([]);
  const [assertionList, setAssertionList] = useState<AssertionItem[]>([]);

  const { data: apiLibraryData } = useQuery({
    queryKey: ["api-library", "node-selector"],
    queryFn: async () => {
      const res = await fetch("/api/api-library?page=1&pageSize=200");
      if (!res.ok) throw new Error("获取 API 库失败");
      return res.json();
    },
  });

  const apiOptions: ApiOptionItem[] = apiLibraryData?.apis || [];

  const treeData = useMemo(() => {
    const platformMap = new Map<
      string,
      {
        platformId: string;
        platformName: string;
        features: Map<
          string,
          {
            featureId: string;
            featureName: string;
            apis: ApiOptionItem[];
          }
        >;
      }
    >();

    apiOptions.forEach((api) => {
      const platformId = api.feature?.platform?.id || "uncategorized-platform";
      const platformName = api.feature?.platform?.name || "未分类平台";
      const featureId = api.feature?.id || "uncategorized-feature";
      const featureName = api.feature?.name || "未分类功能";

      if (!platformMap.has(platformId)) {
        platformMap.set(platformId, {
          platformId,
          platformName,
          features: new Map(),
        });
      }

      const platform = platformMap.get(platformId)!;
      if (!platform.features.has(featureId)) {
        platform.features.set(featureId, {
          featureId,
          featureName,
          apis: [],
        });
      }

      platform.features.get(featureId)!.apis.push(api);
    });

    return Array.from(platformMap.values()).map((platform) => ({
      title: platform.platformName,
      value: `platform-${platform.platformId}`,
      key: `platform-${platform.platformId}`,
      selectable: false,
      children: Array.from(platform.features.values()).map((feature) => ({
        title: feature.featureName,
        value: `feature-${feature.featureId}`,
        key: `feature-${feature.featureId}`,
        selectable: false,
        children: feature.apis.map((api) => ({
          title: `${api.displayName || api.name}（${api.method}）`,
          value: api.id,
          key: api.id,
        })),
      })),
    }));
  }, [apiOptions]);

  useEffect(() => {
    if (selection.type === "node" && selection.node) {
      form.setFieldsValue({
        label: selection.node.data.label,
        description: selection.node.data.description,
        waitMs: selection.node.data.waitMs,
        apiId: selection.node.data.apiId,
        apiMethod: selection.node.data.apiMethod,
        apiUrl: selection.node.data.apiUrl,
        apiHeaders: selection.node.data.apiHeaders,
        apiQueryParams: selection.node.data.apiQueryParams,
        apiBody: selection.node.data.apiBody,
      });
      setResponseExtractList(selection.node.data.responseExtract || []);
      setAssertionList(selection.node.data.assertions || []);
    } else {
      form.resetFields();
      setResponseExtractList([]);
      setAssertionList([]);
    }
  }, [selection, form]);

  if (!selection.type) {
    return (
      <Card title="配置区" style={{ height: "100%" }}>
        <Empty description="请选择节点或连线" />
      </Card>
    );
  }

  if (selection.type === "edge" && selection.edge) {
    return (
      <Card title="连线信息" style={{ height: "100%" }}>
        <div style={{ marginBottom: 12 }}>
          <Text type="secondary">起点</Text>
          <div>{selection.edge.source}</div>
        </div>
        <div>
          <Text type="secondary">终点</Text>
          <div>{selection.edge.target}</div>
        </div>
      </Card>
    );
  }

  if (selection.type === "node" && selection.node) {
    const isWaitNode = selection.node.type === "wait";
    const isApiNode = selection.node.type === "api";

    return (
      <Card
        title="节点配置"
        style={{ height: "100%" }}
        styles={{ body: { maxHeight: 760, overflowY: "auto" } }}
      >
        <Form
          form={form}
          layout="vertical"
          onValuesChange={(changedValues) => {
            // TreeSelect 的 onChange 会单独处理 apiId，这里跳过
            if ("apiId" in changedValues) return;
            // responseExtract 和 assertions 手动管理，不通过 Form 更新
            if ("responseExtract" in changedValues || "assertions" in changedValues) return;
            onUpdateNode(selection.node!.id, changedValues);
          }}
        >
          <Form.Item label="节点名称" name="label">
            <Input placeholder="请输入节点名称" />
          </Form.Item>

          <Form.Item label="说明" name="description">
            <Input.TextArea rows={3} placeholder="可选备注：说明这一步做什么，不影响实际执行" />
          </Form.Item>

          {isWaitNode ? (
            <Form.Item label="等待时间（毫秒）" name="waitMs">
              <InputNumber min={0} style={{ width: "100%" }} />
            </Form.Item>
          ) : null}

          {isApiNode ? (
            <>
              <Form.Item label="选择 API" name="apiId">
                <TreeSelect
                  showSearch
                  placeholder="从 API 库中选择一条接口"
                  treeData={treeData}
                  treeDefaultExpandAll={false}
                  allowClear
                  filterTreeNode={(input, node) =>
                    String(node?.title || "")
                      .toLowerCase()
                      .includes(input.toLowerCase())
                  }
                  onChange={(value) => {
                    if (!value) return;

                    const selectedApi = apiOptions.find((api) => api.id === value);
                    if (!selectedApi) return;

                    const apiPatch = {
                      apiId: selectedApi.id,
                      label: selectedApi.displayName || selectedApi.name,
                      description: `${selectedApi.method} ${selectedApi.url}`,
                      apiMethod: selectedApi.method,
                      apiUrl: selectedApi.url,
                      apiHeaders: selectedApi.headers,
                      apiQueryParams: selectedApi.queryParams,
                      apiBody: selectedApi.body,
                      apiResponse: selectedApi.response,
                    };

                    form.setFieldsValue(apiPatch);
                    onUpdateNode(selection.node!.id, apiPatch);
                  }}
                  style={{ width: "100%" }}
                />
              </Form.Item>

              <Card size="small" title="请求配置" style={{ background: "#fafafa" }}>
                <Form.Item label="请求方法" name="apiMethod">
                  <Select
                    placeholder="请选择请求方法"
                    options={[
                      { label: "GET", value: "GET" },
                      { label: "POST", value: "POST" },
                      { label: "PUT", value: "PUT" },
                      { label: "PATCH", value: "PATCH" },
                      { label: "DELETE", value: "DELETE" },
                    ]}
                  />
                </Form.Item>
                <Form.Item label="请求 URL" name="apiUrl">
                  <Input placeholder="例如：/api/users/{{userId}}" />
                </Form.Item>
                <Form.Item label="Query 参数（JSON）" name="apiQueryParams">
                  <Input.TextArea
                    rows={3}
                    placeholder={'例如：{"page":"1","token":"{{token}}"}'}
                  />
                </Form.Item>
                <Form.Item label="请求头（JSON）" name="apiHeaders">
                  <Input.TextArea
                    rows={4}
                    placeholder={'例如：{"Authorization":"Bearer {{token}}"}'}
                  />
                </Form.Item>
                <Form.Item label="请求体（JSON / 文本）" name="apiBody">
                  <Input.TextArea
                    rows={5}
                    placeholder={'例如：{"name":"测试用户","time":"${timestamp()}"}'}
                  />
                </Form.Item>
                <Text type="secondary">
                  可使用变量：{"{{变量名}}"}；可使用运行时函数：{"${timestamp()}"}、{"${uuid()}"}、{"${random()}"}
                </Text>
              </Card>

              <Divider />

              <Collapse
                size="small"
                items={[
                  {
                    key: "extract",
                    label: "响应提取配置",
                    children: (
                      <div>
                        <Space direction="vertical" style={{ width: "100%" }}>
                          {responseExtractList.map((item, index) => (
                            <Card key={index} size="small" style={{ background: "#f5f5f5" }}>
                              <Space direction="vertical" style={{ width: "100%" }} size="small">
                                <Input
                                  placeholder="变量名（如：userId）"
                                  value={item.variableName}
                                  onChange={(e) => {
                                    const newList = [...responseExtractList];
                                    newList[index].variableName = e.target.value;
                                    setResponseExtractList(newList);
                                    onUpdateNode(selection.node!.id, {
                                      responseExtract: newList,
                                    });
                                  }}
                                />
                                <Input
                                  placeholder="JSONPath（如：$.data.id）"
                                  value={item.jsonPath}
                                  onChange={(e) => {
                                    const newList = [...responseExtractList];
                                    newList[index].jsonPath = e.target.value;
                                    setResponseExtractList(newList);
                                    onUpdateNode(selection.node!.id, {
                                      responseExtract: newList,
                                    });
                                  }}
                                />
                                <Input
                                  placeholder="默认值（可选）"
                                  value={item.defaultValue || ""}
                                  onChange={(e) => {
                                    const newList = [...responseExtractList];
                                    newList[index].defaultValue = e.target.value;
                                    setResponseExtractList(newList);
                                    onUpdateNode(selection.node!.id, {
                                      responseExtract: newList,
                                    });
                                  }}
                                />
                                <Button
                                  danger
                                  size="small"
                                  icon={<DeleteOutlined />}
                                  onClick={() => {
                                    const newList = responseExtractList.filter((_, i) => i !== index);
                                    setResponseExtractList(newList);
                                    onUpdateNode(selection.node!.id, {
                                      responseExtract: newList,
                                    });
                                  }}
                                >
                                  删除
                                </Button>
                              </Space>
                            </Card>
                          ))}
                          <Button
                            type="dashed"
                            icon={<PlusOutlined />}
                            onClick={() => {
                              const newList = [
                                ...responseExtractList,
                                { variableName: "", jsonPath: "", defaultValue: "" },
                              ];
                              setResponseExtractList(newList);
                              onUpdateNode(selection.node!.id, {
                                responseExtract: newList,
                              });
                            }}
                            block
                          >
                            添加响应提取
                          </Button>
                        </Space>
                      </div>
                    ),
                  },
                  {
                    key: "assertions",
                    label: "断言配置",
                    children: (
                      <div>
                        <Space direction="vertical" style={{ width: "100%" }}>
                          {assertionList.map((item, index) => (
                            <Card key={index} size="small" style={{ background: "#f5f5f5" }}>
                              <Space direction="vertical" style={{ width: "100%" }} size="small">
                                <Select
                                  placeholder="断言类型"
                                  value={item.type}
                                  onChange={(value) => {
                                    const newList = [...assertionList];
                                    newList[index].type = value;
                                    setAssertionList(newList);
                                    onUpdateNode(selection.node!.id, {
                                      assertions: newList,
                                    });
                                  }}
                                  style={{ width: "100%" }}
                                  options={[
                                    { label: "状态码", value: "statusCode" },
                                    { label: "JSONPath", value: "jsonPath" },
                                    { label: "正则表达式", value: "regex" },
                                  ]}
                                />
                                {item.type === "jsonPath" && (
                                  <>
                                    <Input
                                      placeholder="JSONPath（如：$.code）"
                                      value={item.jsonPath || ""}
                                      onChange={(e) => {
                                        const newList = [...assertionList];
                                        newList[index].jsonPath = e.target.value;
                                        setAssertionList(newList);
                                        onUpdateNode(selection.node!.id, {
                                          assertions: newList,
                                        });
                                      }}
                                    />
                                    <Select
                                      placeholder="比较操作符"
                                      value={item.operator || "equals"}
                                      onChange={(value) => {
                                        const newList = [...assertionList];
                                        newList[index].operator = value;
                                        setAssertionList(newList);
                                        onUpdateNode(selection.node!.id, {
                                          assertions: newList,
                                        });
                                      }}
                                      style={{ width: "100%" }}
                                      options={[
                                        { label: "等于", value: "equals" },
                                        { label: "包含", value: "contains" },
                                        { label: "大于", value: "greaterThan" },
                                        { label: "小于", value: "lessThan" },
                                      ]}
                                    />
                                  </>
                                )}
                                <Input
                                  placeholder={
                                    item.type === "statusCode"
                                      ? "期望状态码（如：200）"
                                      : item.type === "regex"
                                      ? "正则表达式"
                                      : "期望值"
                                  }
                                  value={item.expected}
                                  onChange={(e) => {
                                    const newList = [...assertionList];
                                    newList[index].expected = e.target.value;
                                    setAssertionList(newList);
                                    onUpdateNode(selection.node!.id, {
                                      assertions: newList,
                                    });
                                  }}
                                />
                                <Button
                                  danger
                                  size="small"
                                  icon={<DeleteOutlined />}
                                  onClick={() => {
                                    const newList = assertionList.filter((_, i) => i !== index);
                                    setAssertionList(newList);
                                    onUpdateNode(selection.node!.id, {
                                      assertions: newList,
                                    });
                                  }}
                                >
                                  删除
                                </Button>
                              </Space>
                            </Card>
                          ))}
                          <Button
                            type="dashed"
                            icon={<PlusOutlined />}
                            onClick={() => {
                              const newList = [
                                ...assertionList,
                                { type: "statusCode" as const, expected: "200" },
                              ];
                              setAssertionList(newList);
                              onUpdateNode(selection.node!.id, {
                                assertions: newList,
                              });
                            }}
                            block
                          >
                            添加断言
                          </Button>
                        </Space>
                      </div>
                    ),
                  },
                ]}
              />
            </>
          ) : null}
        </Form>
      </Card>
    );
  }

  return null;
}
