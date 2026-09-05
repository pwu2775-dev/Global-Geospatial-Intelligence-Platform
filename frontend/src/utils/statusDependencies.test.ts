import { describe, it, expect } from "vitest";
import { DEPENDENCIES, resolveDependencyStatus } from "./statusDependencies";
import type { Svc } from "./statusCategories";

describe("DEPENDENCIES registry", () => {
  it("every entry has at least one downstream effect documented", () => {
    for (const dep of DEPENDENCIES) {
      expect(dep.effects.length).toBeGreaterThan(0);
    }
  });

  it("backend-service entries carry a statusServiceName to match against /status/services", () => {
    for (const dep of DEPENDENCIES.filter((d) => d.kind === "backend-service")) {
      expect(dep.statusServiceName).toBeTruthy();
    }
  });
});

describe("resolveDependencyStatus", () => {
  const maptilerDep = DEPENDENCIES.find((d) => d.id === "maptiler")!;
  const overpassDep = DEPENDENCIES.find((d) => d.id === "overpass")!;

  it("a frontend-key dependency with no key configured resolves to down with an explanatory note", () => {
    const r = resolveDependencyStatus(maptilerDep, [], false, false);
    expect(r.status).toBe("down");
    expect(r.note).toContain("未配置");
  });

  it("a frontend-key dependency configured but currently exhausted resolves to down, distinct note", () => {
    const r = resolveDependencyStatus(maptilerDep, [], true, false);
    expect(r.status).toBe("down");
    expect(r.note).toContain("失效");
  });

  it("a frontend-key dependency configured and active resolves to up", () => {
    const r = resolveDependencyStatus(maptilerDep, [], true, true);
    expect(r.status).toBe("up");
  });

  it("a backend-service dependency mirrors the matching service's live status", () => {
    const services: Svc[] = [
      { name: "Overpass API (OSM)", category: "geo", status: "down", http: null, latency_ms: null, error: "ConnectError" },
    ];
    const r = resolveDependencyStatus(overpassDep, services, false, false);
    expect(r.status).toBe("down");
  });

  it("a backend-service dependency with no matching probe entry (not yet checked) resolves to a neutral 'unknown' status", () => {
    const r = resolveDependencyStatus(overpassDep, [], false, false);
    expect(r.status).toBe("unknown");
  });
});
