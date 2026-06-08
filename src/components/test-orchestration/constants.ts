import type { CreateNodeInput, FlowNode, FlowNodeData, PaletteItem } from "./types";

export const PALETTE_ITEMS: PaletteItem[] = [
  {
    type: "api",
    label: "API 节点",
    description: "表示一次接口调用，后续会接入 API 库选择。",
  },
  {
    type: "wait",
    label: "等待节点",
    description: "表示流程中的等待时间，用于控制节奏。",
  },
];

export function createDefaultNodeData(type: CreateNodeInput["type"]): FlowNodeData {
  if (type === "wait") {
    return {
      label: "等待节点",
      description: "等待一段时间后继续执行",
      waitMs: 1000,
    };
  }

  return {
    label: "API 节点",
    description: "备注：说明这一步接口调用的目的，不影响实际执行",
    apiId: "",
    apiMethod: "",
    apiUrl: "",
    apiHeaders: "{}",
    apiQueryParams: "{}",
    apiBody: "",
    apiResponse: "",
    responseExtract: [],
    assertions: [],
  };
}

export function createFlowNode(input: CreateNodeInput): FlowNode {
  return {
    id: `${input.type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: input.type,
    position: input.position,
    data: createDefaultNodeData(input.type),
  };
}
