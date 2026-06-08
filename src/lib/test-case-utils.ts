import type { FlowNode, FlowEdge } from "@/components/test-orchestration/types";

export interface StoredFlowConfig {
  nodes: FlowNode[];
  edges: FlowEdge[];
  variables: Record<string, unknown>;
}

interface StepDraft {
  stepOrder: number;
  nodeType: string;
  nodeId: string;
  label: string;
  method: string;
  url: string;
  headers: string;
  queryParams: string;
  body: string;
  assertions: string;
  responseExtract: string;
  waitMs: number;
}

export function normalizeFlowConfig(input: unknown): StoredFlowConfig {
  const empty: StoredFlowConfig = {
    nodes: [],
    edges: [],
    variables: {},
  };

  if (!input || typeof input !== "object") return empty;

  const raw = input as Partial<StoredFlowConfig>;

  return {
    nodes: Array.isArray(raw.nodes) ? raw.nodes : [],
    edges: Array.isArray(raw.edges) ? raw.edges : [],
    variables:
      raw.variables && typeof raw.variables === "object" ? raw.variables : {},
  };
}

export function buildTestStepsFromFlowConfig(
  flowConfig: StoredFlowConfig
): StepDraft[] {
  const { nodes, edges } = flowConfig;
  const indegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  for (const node of nodes) {
    indegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }

  for (const edge of edges) {
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    adjacency.get(edge.source)?.push(edge.target);
    indegree.set(edge.target, (indegree.get(edge.target) || 0) + 1);
  }

  const queue: string[] = [];
  for (const node of nodes) {
    if ((indegree.get(node.id) || 0) === 0) {
      queue.push(node.id);
    }
  }

  const orderedIds: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    orderedIds.push(current);

    for (const next of adjacency.get(current) || []) {
      const nextDegree = (indegree.get(next) || 0) - 1;
      indegree.set(next, nextDegree);
      if (nextDegree === 0) {
        queue.push(next);
      }
    }
  }

  // 若存在环或孤立异常，追加未排序到的节点，保证至少不丢数据
  for (const node of nodes) {
    if (!orderedIds.includes(node.id)) {
      orderedIds.push(node.id);
    }
  }

  const steps: StepDraft[] = [];

  for (const [index, nodeId] of orderedIds.entries()) {
    const node = nodeById.get(nodeId);
    if (!node) continue;

    steps.push({
      stepOrder: index + 1,
      nodeType: node.type || "api",
      nodeId: node.id,
      label: node.data?.label || "",
      method: node.data?.apiMethod || "",
      url: node.data?.apiUrl || "",
      headers: node.data?.apiHeaders || "{}",
      queryParams: node.data?.apiQueryParams || "{}",
      body: node.data?.apiBody || "",
      assertions: JSON.stringify(node.data?.assertions || []),
      responseExtract: JSON.stringify(node.data?.responseExtract || []),
      waitMs: node.type === "wait" ? Number(node.data?.waitMs || 0) : 0,
    });
  }

  return steps;
}

export type RuntimeVariables = Record<string, unknown>;

function stringifyVariableValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function resolveRuntimeFunctions(input: string): string {
  return input
    .replace(/\$\{timestamp\(\)\}/g, () => String(Date.now()))
    .replace(/\$\{uuid\(\)\}/g, () => crypto.randomUUID())
    .replace(/\$\{random\(\)\}/g, () => String(Math.floor(Math.random() * 1000000)));
}

export function replaceVariables(input: string, variables: RuntimeVariables): string {
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, variableName) => {
    if (!(variableName in variables)) return match;
    return stringifyVariableValue(variables[variableName]);
  });
}

export function resolveTemplate(input: string, variables: RuntimeVariables = {}): string {
  return resolveRuntimeFunctions(replaceVariables(input, variables));
}
