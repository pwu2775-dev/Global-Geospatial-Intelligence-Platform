// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import StatusFullTopology from "./StatusFullTopology";

afterEach(cleanup);

it("highlights both directions, all related edges, and resets after leaving", () => {
  const { container } = render(<StatusFullTopology onClose={() => {}} services={[
    { name: "OsmAnd 照片索引", category: "imagery", status: "up", http: 200, latency_ms: 10 },
    { name: "Wikimedia Commons 在线照片", category: "imagery", status: "up", http: 200, latency_ms: 10 },
    { name: "USGS 地震", category: "geo", status: "down", http: 500, latency_ms: 10 },
  ]} />);
  const source = screen.getByText("OsmAnd 照片索引").parentElement!;
  const consumer = screen.getByText("在线照片浏览与下载").parentElement!;
  fireEvent.mouseEnter(source);
  expect(container.querySelectorAll('path[data-highlighted="true"]')).toHaveLength(1);
  expect(consumer.dataset.highlighted).toBe("true");
  fireEvent.mouseLeave(source);
  expect(container.querySelectorAll('path[data-highlighted="true"]')).toHaveLength(0);
  fireEvent.focus(consumer);
  expect(container.querySelectorAll('path[data-highlighted="true"]')).toHaveLength(2);
  expect(source.dataset.highlighted).toBe("true");
  expect(screen.getByText("USGS 地震").parentElement!.dataset.highlighted).toBe("false");
});
