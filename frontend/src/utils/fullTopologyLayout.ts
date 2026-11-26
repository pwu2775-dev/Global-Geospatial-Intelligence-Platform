/** 完整拓扑图（信源 ←→ 具体消费方）的纯布局计算，与渲染分离，便于单测。 */

import { STATUS_COLOR, type Svc } from "./statusCategories";
import { consumersForService, localizedServiceConsumers, type ServiceConsumer } from "./serviceConsumers";
import type { Language } from "../i18n/types";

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

const consumerKey = (consumer: ServiceConsumer) => consumer.id ?? consumer.label;

export function buildFullTopologyLayout(services: Svc[], language: Language = "zh-CN"): FullTopologyLayout {
  const rows = [...services].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  const references = rows.map((service) => service.id
    ? localizedServiceConsumers({ id: service.id, label_id: service.label_id }, language)
    : consumersForService(service.name));
  const consumerById = new Map<string, ServiceConsumer>();
  for (const consumers of references) {
    for (const consumer of consumers) consumerById.set(consumerKey(consumer), consumer);
  }
  const consumerRows = Array.from(consumerById.values())
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label, language));
  const consumerRowIndex = new Map(consumerRows.map((consumer, index) => [consumerKey(consumer), index]));

  const edges: FullTopologyEdge[] = [];
  rows.forEach((s, serviceRow) => {
    for (const consumer of references[serviceRow]) {
      const consumerRow = consumerRowIndex.get(consumerKey(consumer));
      if (consumerRow == null) continue;
      edges.push({ key: `${s.id ?? s.name}->${consumerKey(consumer)}`, serviceRow, consumerRow, color: STATUS_COLOR[s.status] });
    }
  });

  return { rows, consumerRows, edges };
}
