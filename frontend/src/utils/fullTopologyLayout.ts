/** 完整拓扑图（信源 ←→ 具体消费方）的纯布局计算，与渲染分离，便于单测。 */

import { STATUS_COLOR, type Svc } from "./statusCategories";
import { SERVICE_CONSUMERS, type ServiceConsumer } from "./serviceConsumers";

export interface FullTopologyEdge {
  key: string;
  serviceRow: number;
  consumerRow: number;
  color: string;
}

export interface FullTopologyLayout {
  rows: Svc[];
  consumerRows: ServiceConsumer[];
  edges: FullTopologyEdge[];
}

export function buildFullTopologyLayout(services: Svc[]): FullTopologyLayout {
  const rows = [...services].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  const consumerByLabel = new Map<string, ServiceConsumer>();
  for (const s of rows) {
    for (const c of SERVICE_CONSUMERS[s.name] ?? []) consumerByLabel.set(c.label, c);
  }
  const consumerRows = Array.from(consumerByLabel.values())
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
  const consumerRowIndex = new Map(consumerRows.map((c, i) => [c.label, i]));

  const edges: FullTopologyEdge[] = [];
  rows.forEach((s, serviceRow) => {
    for (const c of SERVICE_CONSUMERS[s.name] ?? []) {
      const consumerRow = consumerRowIndex.get(c.label);
      if (consumerRow == null) continue;
      edges.push({ key: `${s.name}->${c.label}`, serviceRow, consumerRow, color: STATUS_COLOR[s.status] });
    }
  });

  return { rows, consumerRows, edges };
}
