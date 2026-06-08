"use client";

import { Card, Space, Typography } from "antd";
import { ApiOutlined, ClockCircleOutlined } from "@ant-design/icons";
import { PALETTE_ITEMS } from "./constants";
import type { PaletteItem } from "./types";

const { Text } = Typography;

const iconMap: Record<PaletteItem["type"], React.ReactNode> = {
  api: <ApiOutlined style={{ fontSize: 18, color: "#1677ff" }} />,
  wait: <ClockCircleOutlined style={{ fontSize: 18, color: "#fa8c16" }} />,
};

export default function NodePalette() {
  const handleDragStart = (
    event: React.DragEvent<HTMLDivElement>,
    type: PaletteItem["type"]
  ) => {
    event.dataTransfer.setData("application/test-node-type", type);
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <Space direction="vertical" style={{ width: "100%" }} size="middle">
      {PALETTE_ITEMS.map((item) => (
        <Card
          key={item.type}
          size="small"
          hoverable
          draggable
          onDragStart={(event) => handleDragStart(event, item.type)}
          style={{ cursor: "grab" }}
        >
          <Space align="start">
            {iconMap[item.type]}
            <div>
              <div style={{ fontWeight: 600 }}>{item.label}</div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {item.description}
              </Text>
            </div>
          </Space>
        </Card>
      ))}

      <Card size="small" style={{ background: "#fafafa" }}>
        <Text type="secondary" style={{ fontSize: 12 }}>
          从上方拖动节点到中间画布，开始编排测试流程。
        </Text>
      </Card>
    </Space>
  );
}
