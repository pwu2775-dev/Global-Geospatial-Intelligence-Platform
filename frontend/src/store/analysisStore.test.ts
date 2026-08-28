import { beforeEach, describe, expect, it } from "vitest";
import { useAnalysisStore } from "./analysisStore";

describe("OONI analysis state", () => {
  beforeEach(() => {
    useAnalysisStore.getState().resetOoni();
  });

  it("uses the approved seven-day website defaults", () => {
    const state = useAnalysisStore.getState();

    expect(state.ooniEnabled).toBe(false);
    expect(state.ooniWindow).toBe("7d");
    expect(state.ooniCategory).toBe("web");
    expect(state.ooniSelectedCountry).toBeNull();
    expect(state.ooniActiveDetailTab).toBe("asn");
  });

  it("clears country selection and detail when disabled", () => {
    const store = useAnalysisStore.getState();
    store.setOoniEnabled(true);
    store.setOoniSelectedCountry("IR");
    store.setOoniCountryDetail({ country_code: "IR" } as any);

    store.setOoniEnabled(false);

    const state = useAnalysisStore.getState();
    expect(state.ooniSelectedCountry).toBeNull();
    expect(state.ooniCountryDetail).toBeNull();
  });

  it("clears stale selection when query dimensions change", () => {
    const store = useAnalysisStore.getState();
    store.setOoniSelectedCountry("RU");

    store.setOoniWindow("30d");

    expect(useAnalysisStore.getState().ooniSelectedCountry).toBeNull();
  });
});
