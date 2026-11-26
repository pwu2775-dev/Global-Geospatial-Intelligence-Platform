import { create } from "zustand";
import { localReceiversApi, type LocalSnapshot } from "../api/localReceivers";
import { textOf } from "../i18n/catalog";
import { P6D_MISC_TEXT } from "../i18n/catalogs/p6dMisc";
import { currentLanguage } from "../i18n/store";

const unavailable = () => textOf(currentLanguage(), P6D_MISC_TEXT.localReceiverUnavailable, "p6dMisc", "localReceiverUnavailable");

interface LocalReceiversState { snapshot: LocalSnapshot | null; error: string | null; refresh: () => Promise<void> }
let pending: Promise<void> | null = null;
export const useLocalReceiversStore = create<LocalReceiversState>((set) => ({
  snapshot: null, error: null,
  refresh: () => {
    if (pending) return pending;
    pending = localReceiversApi.snapshot().then(snapshot => set({ snapshot, error: null }))
      .catch(() => set({ snapshot: null, error: unavailable() }))
      .finally(() => { pending = null; });
    return pending;
  },
}));
