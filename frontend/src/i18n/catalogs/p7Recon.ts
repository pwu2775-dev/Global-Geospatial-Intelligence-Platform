import { textOf, type Trio } from "../catalog";
import { currentLanguage } from "../store";
import type { Language } from "../types";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const RECON_NOTE: Record<string, Trio> = {
  kev: r(
    "KEV 是 CISA 认定「已在实际攻击中被利用」的漏洞，不代表全部漏洞；dueDate 是联邦机构修复截止，非通用 deadline；勒索标记为 Known 的条目与已知勒索活动关联。",
    "KEV lists vulnerabilities CISA has confirmed were exploited in the wild; it is not a complete vulnerability list. dueDate is the remediation deadline for federal agencies, not a universal deadline. Entries marked Known are linked to known ransomware activity.",
    "KEV は CISA が実際の攻撃で悪用されたと認定した脆弱性のリストであり、すべての脆弱性を網羅するものではありません。dueDate は連邦機関の修正期限であり、一般的な期限ではありません。Known と表示された項目は既知のランサムウェア活動に関連しています。",
  ),
  censusMissingKey: r(
    "未配置 CENSUS_API_KEY。免费申请：https://api.census.gov/data/key_signup.html ，在「密钥」面板填写后启用。",
    "CENSUS_API_KEY is not configured. Apply for a free key at https://api.census.gov/data/key_signup.html and enter it in the Keys panel to enable this source.",
    "CENSUS_API_KEY が設定されていません。https://api.census.gov/data/key_signup.html で無料キーを申請し、「キー」パネルに入力して有効化してください。",
  ),
  censusStatesScope: r(
    "仅美国州级（50 州 + DC + 属地），2020 十年普查 P1_001N 总人口；官方登记数，非估算。",
    "U.S. state level only (50 states + DC + territories), 2020 decennial census P1_001N total population; official enumerated counts, not estimates.",
    "米国の州単位のみ（50 州 + DC + 準州）、2020 年国勢調査 P1_001N の総人口。公式の登録数であり、推計値ではありません。",
  ),
  censusCountiesScope: r(
    "仅该州下辖县（county），2020 十年普查 P1_001N 总人口；官方登记数，非估算。",
    "Counties within the selected state only, 2020 decennial census P1_001N total population; official enumerated counts, not estimates.",
    "選択した州の下にある郡（county）のみ、2020 年国勢調査 P1_001N の総人口。公式の登録数であり、推計値ではありません。",
  ),
};

export function reconNote(
  lang: Language = currentLanguage(),
  id?: string,
  fallback = "",
): string {
  if (!id) return fallback;
  return textOf(lang, RECON_NOTE[id], "p7Recon", id, fallback);
}

export interface ReconNoteTarget {
  note?: string;
  note_id?: string;
}

export function localizeReconNote<T extends ReconNoteTarget>(
  data: T,
  lang: Language = currentLanguage(),
): T {
  return {
    ...data,
    note: data.note_id ? reconNote(lang, data.note_id, data.note ?? "") : data.note,
  } as T;
}
