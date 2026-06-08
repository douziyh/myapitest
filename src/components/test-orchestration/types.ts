import type { Edge, Node, XYPosition } from "@xyflow/react";

export type FlowNodeType = "api" | "wait";

export interface ResponseExtractItem {
  variableName: string;
  jsonPath: string;
  defaultValue?: string;
}

export interface AssertionItem {
  type: "statusCode" | "jsonPath" | "regex";
  expected: string;
  jsonPath?: string;
  operator?: "equals" | "contains" | "greaterThan" | "lessThan";
}

export interface NodeExecutionState {
  status: "pending" | "running" | "passed" | "failed" | "skipped";
  responseStatus?: number | null;
  responseTime?: number | null;
  errorMessage?: string;
  assertionsResult?: string;
  extractResult?: string;
}

export interface FlowNodeData extends Record<string, unknown> {
  label: string;
  description?: string;
  waitMs?: number;
  apiId?: string;
  apiMethod?: string;
  apiUrl?: string;
  apiHeaders?: string;
  apiQueryParams?: string;
  apiBody?: string;
  apiResponse?: string;
  responseExtract?: ResponseExtractItem[];
  assertions?: AssertionItem[];
  execution?: NodeExecutionState;
}

export type FlowNode = Node<FlowNodeData, FlowNodeType>;
export type FlowEdge = Edge;

export interface PaletteItem {
  type: FlowNodeType;
  label: string;
  description: string;
}

export interface SelectionState {
  type: "node" | "edge" | null;
  node: FlowNode | null;
  edge: FlowEdge | null;
}

export interface CreateNodeInput {
  type: FlowNodeType;
  position: XYPosition;
}
