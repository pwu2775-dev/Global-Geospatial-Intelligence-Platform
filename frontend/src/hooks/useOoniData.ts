/** Keep OONI overview/detail requests synchronized with analysis controls. */

import { useEffect } from "react";
import axios from "axios";
import { fetchOoniCountries, fetchOoniCountry } from "../api/ooni";
import { useAnalysisStore } from "../store/analysisStore";
import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const fallback = () => textOf(currentLanguage(), P6D_MISC_TEXT.ooniRequestFailed, "p6dMisc", "ooniRequestFailed");

function message(error: unknown): string {
  if (axios.isAxiosError(error)) {
    return (error.response?.data as any)?.detail || error.message || fallback();
  }
  return error instanceof Error ? error.message : fallback();
}

export function useOoniData() {
  const enabled = useAnalysisStore((s) => s.ooniEnabled);
  const window = useAnalysisStore((s) => s.ooniWindow);
  const category = useAnalysisStore((s) => s.ooniCategory);
  const country = useAnalysisStore((s) => s.ooniSelectedCountry);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const store = useAnalysisStore.getState();
    store.setOoniLoading(true);
    store.setOoniError(null);
    fetchOoniCountries(window, category, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) store.setOoniCountries(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted && !axios.isCancel(error)) store.setOoniError(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) store.setOoniLoading(false);
      });
    return () => controller.abort();
  }, [enabled, window, category]);

  useEffect(() => {
    if (!enabled || !country) return;
    const controller = new AbortController();
    const store = useAnalysisStore.getState();
    store.setOoniDetailLoading(true);
    store.setOoniDetailError(null);
    fetchOoniCountry(country, window, category, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) store.setOoniCountryDetail(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted && !axios.isCancel(error)) store.setOoniDetailError(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) store.setOoniDetailLoading(false);
      });
    return () => controller.abort();
  }, [enabled, country, window, category]);
}
