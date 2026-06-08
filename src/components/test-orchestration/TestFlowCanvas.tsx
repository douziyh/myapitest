"use client";

import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import type { FlowNode, FlowEdge, SelectionState, FlowNodeType } from "./types";

interface TestFlowCanvasProps {
  nodes: FlowNode[];
  edges: FlowEdge[];
  onNodesChange: (changes: NodeChange<FlowNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<FlowEdge>[]) => void;
  onConnect: (connection: Connection) => void;
  onAddNode: (type: FlowNodeType, x: number, y: number) => void;
  onSelectionChange: (selection: SelectionState) => void;
}

function getExecutionStyle(data: FlowNode["data"], defaultColor: string) {
  const status = data.execution?.status;

  if (status === "passed") {
    return { color: "#52c41a", label: "执行通过" };
  }
  if (status === "failed") {
    return { color: "#ff4d4f", label: "执行失败" };
  }
  if (status === "running") {
    return { color: "#722ed1", label: "执行中" };
  }
  if (status === "skipped") {
    return { color: "#8c8c8c", label: "已跳过" };
  }

  return { color: defaultColor, label: "未执行" };
}

function BaseNode({
  data,
  accentColor,
  subtitle,
}: {
  data: FlowNode["data"];
  accentColor: string;
  subtitle: string;
}) {
  const executionStyle = getExecutionStyle(data, accentColor);

  return (
    <div
      style={{
        minWidth: 180,
        border: `2px solid ${executionStyle.color}`,
        borderRadius: 12,
        background: "#fff",
        boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
        overflow: "hidden",
      }}
    >
      <Handle type="target" position={Position.Top} />
      <div style={{ padding: "8px 12px", background: executionStyle.color, color: "#fff", fontWeight: 600 }}>
        {data.label}
      </div>
      <div style={{ padding: 12, fontSize: 12, color: "#666" }}>
        <div>{subtitle}</div>
        {typeof data.waitMs === "number" ? <div>等待：{data.waitMs} ms</div> : null}
        <div style={{ marginTop: 6, fontWeight: 600, color: executionStyle.color }}>
          {executionStyle.label}
        </div>
        {typeof data.execution?.responseStatus === "number" ? (
          <div>状态码：{data.execution.responseStatus}</div>
        ) : null}
        {typeof data.execution?.responseTime === "number" ? (
          <div>耗时：{data.execution.responseTime} ms</div>
        ) : null}
        {data.execution?.errorMessage ? (
          <div style={{ color: "#ff4d4f", wordBreak: "break-all" }}>
            错误：{data.execution.errorMessage}
          </div>
        ) : null}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

function ApiNode(props: NodeProps<FlowNode>) {
  return <BaseNode data={props.data} accentColor="#1677ff" subtitle="接口调用节点" />;
}

function WaitNode(props: NodeProps<FlowNode>) {
  return <BaseNode data={props.data} accentColor="#fa8c16" subtitle="等待控制节点" />;
}

const nodeTypes = {
  api: ApiNode,
  wait: WaitNode,
};

function InnerCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onAddNode,
  onSelectionChange,
}: TestFlowCanvasProps) {
  const { screenToFlowPosition } = useReactFlow();

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const type = event.dataTransfer.getData(
      "application/test-node-type"
    ) as FlowNodeType;

    if (!type) return;

    const position = screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    });

    onAddNode(type, position.x, position.y);
  };

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onNodeClick={(_, node) =>
        onSelectionChange({ type: "node", node, edge: null })
      }
      onEdgeClick={(_, edge) =>
        onSelectionChange({ type: "edge", node: null, edge })
      }
      onPaneClick={() => onSelectionChange({ type: null, node: null, edge: null })}
      fitView
      style={{ background: "#fafafa" }}
    >
      <MiniMap />
      <Controls />
      <Background gap={20} size={1} />
    </ReactFlow>
  );
}

export default function TestFlowCanvas(props: TestFlowCanvasProps) {
  return <InnerCanvas {...props} />;
}
