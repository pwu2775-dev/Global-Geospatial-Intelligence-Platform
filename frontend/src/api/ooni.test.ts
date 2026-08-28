import { beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "./client";
import { fetchOoniCountries, fetchOoniCountry } from "./ooni";

vi.mock("./client", () => ({
  default: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

describe("OONI API client", () => {
  beforeEach(() => get.mockReset());

  it("passes whitelisted overview parameters and abort signal", async () => {
    const signal = new AbortController().signal;
    get.mockResolvedValue({ data: { countries: [], totals: {}, meta: {} } });

    await fetchOoniCountries("7d", "web", signal);

    expect(get).toHaveBeenCalledWith("/osint/ooni/countries", {
      params: { window: "7d", category: "web" }, signal,
    });
  });

  it("normalizes country code for detail requests", async () => {
    get.mockResolvedValue({ data: { country_code: "IR" } });

    await fetchOoniCountry("ir", "24h", "im");

    expect(get).toHaveBeenCalledWith("/osint/ooni/country/IR", {
      params: { window: "24h", category: "im" }, signal: undefined,
    });
  });
});
