import type { Trio } from "../catalog";
import type { Language } from "../types";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P7_BA_NAMES: Record<string, Trio> = {
  CISO: r("加州 ISO", "California Independent System Operator (CAISO)", "カリフォルニア独立系統運用機関（CAISO）"),
  ERCO: r("德州电力可靠性委员会(ERCOT)", "Electric Reliability Council of Texas (ERCOT)", "テキサス電力信頼性評議会（ERCOT）"),
  PJM: r("PJM 互联", "PJM Interconnection", "PJM 相互連系"),
  MISO: r("中陆独立系统运营商", "Midcontinent Independent System Operator (MISO)", "中西部独立系統運用機関（MISO）"),
  SWPP: r("西南电力联营", "Southwest Power Pool (SPP)", "サウスウエスト電力プール（SPP）"),
  NYIS: r("纽约 ISO", "New York Independent System Operator (NYISO)", "ニューヨーク独立系統運用機関（NYISO）"),
  ISNE: r("新英格兰 ISO", "ISO New England", "ニューイングランド独立系統運用機関（ISO-NE）"),
  TVA: r("田纳西河谷管理局", "Tennessee Valley Authority (TVA)", "テネシー川流域開発公社（TVA）"),
  DUK: r("杜克能源卡罗来纳", "Duke Energy Carolinas", "デューク・エナジー・カロライナス"),
  SOCO: r("南方公司", "Southern Company", "サザン・カンパニー"),
  FPL: r("佛罗里达电力与照明", "Florida Power & Light (FPL)", "フロリダ・パワー・アンド・ライト（FPL）"),
  FPC: r("杜克能源佛罗里达", "Duke Energy Florida", "デューク・エナジー・フロリダ"),
  AZPS: r("亚利桑那公共服务", "Arizona Public Service (APS)", "アリゾナ・パブリック・サービス（APS）"),
  SRP: r("盐河项目", "Salt River Project (SRP)", "ソルト・リバー・プロジェクト（SRP）"),
  PNM: r("新墨西哥公共服务", "Public Service Company of New Mexico (PNM)", "ニューメキシコ公益サービス会社（PNM）"),
  PSCO: r("科罗拉多公共服务", "Public Service Company of Colorado (PSCo)", "コロラド公益サービス会社（PSCo）"),
  WACM: r("西部电力管理局-落基山区", "Western Area Power Administration – Rocky Mountain Region", "ウエスタン・エリア・パワー・アドミニストレーション ロッキー・マウンテン地域"),
  WALC: r("西部电力管理局-西南沙漠区", "Western Area Power Administration – Lower Colorado Region", "ウエスタン・エリア・パワー・アドミニストレーション ロワーコロラド地域"),
  NEVP: r("内华达电力(NV Energy)", "Nevada Power Company (NV Energy)", "ネバダ・パワー・カンパニー（NV Energy）"),
  IPCO: r("爱达荷电力", "Idaho Power Company", "アイダホ・パワー・カンパニー"),
  PACE: r("太平洋电力-东", "PacifiCorp East", "パシフィック・コープ東部"),
  PACW: r("太平洋电力-西", "PacifiCorp West", "パシフィック・コープ西部"),
  BPAT: r("邦纳维尔电力管理局", "Bonneville Power Administration", "ボンネビル電力管理局"),
  PSEI: r("普吉特海湾能源", "Puget Sound Energy", "プジェット・サウンド・エナジー"),
  SCL: r("西雅图市电力局", "Seattle City Light", "シアトル市電力局"),
  AVA: r("阿维斯塔", "Avista Corporation", "アビスタ・コーポレーション"),
  NWMT: r("西北能源(蒙大拿)", "NorthWestern Energy (Montana)", "ノースウェスタン・エナジー（モンタナ）"),
  BANC: r("北加州电力管理局", "Balancing Authority of Northern California", "北カリフォルニア電力管理局"),
  LDWP: r("洛杉矶水电局", "Los Angeles Department of Water and Power", "ロサンゼルス水道電力局"),
  IID: r("帝国灌溉区", "Imperial Irrigation District", "インペリアル灌漑地区"),
  TEPC: r("图森电力", "Tucson Electric Power", "ツーソン・エレクトリック・パワー"),
  EPE: r("艾尔帕索电力", "El Paso Electric", "エルパソ・エレクトリック"),
  AECI: r("美国联合电力合作社", "Associated Electric Cooperative", "米国電力合作社連合会"),
  LGEE: r("LG&E 与 KU(肯塔基)", "LG&E and KU Energy (Kentucky)", "LG&E と KU エナジー（ケンタッキー）"),
  SC: r("南卡罗来纳公共服务局", "South Carolina Public Service Authority", "サウスカロライナ公共サービス局"),
  SCEG: r("多米尼恩能源南卡", "Dominion Energy South Carolina", "ドミニオン・エナジー・サウスカロライナ"),
  CPLE: r("杜克能源进步-东", "Duke Energy Progress East", "デューク・エナジー・プログレス東部"),
  GVL: r("盖恩斯维尔区域公用事业", "Gainesville Regional Utilities", "ゲインズビル地域公益事業"),
  JEA: r("杰克逊维尔电力局(JEA)", "Jacksonville Electric Authority (JEA)", "ジャクソンビル電力局（JEA）"),
  SPA: r("西南电力管理局", "Southwestern Power Administration", "サウスウエスト電力管理局"),
};

export const P7_POWER_NOTES: Record<string, Trio> = {
  "未配置 EIA_API_KEY。免费申请：https://www.eia.gov/opendata/register.php ，填入根目录 .env 或在左侧「密钥」面板手动填写即可启用。": r(
    "未配置 EIA_API_KEY。免费申请：https://www.eia.gov/opendata/register.php ，填入根目录 .env 或在左侧「密钥」面板手动填写即可启用。",
    "EIA_API_KEY is not configured. Apply for a free key at https://www.eia.gov/opendata/register.php , then add it to the root .env file or enter it manually in the Keys panel.",
    "EIA_API_KEY が未設定です。https://www.eia.gov/opendata/register.php で無料申請し、ルートの .env に入力するか、左の「キー」パネルで手動設定してください。",
  ),
  "EIA 密钥不可用": r("EIA 密钥不可用", "EIA API key unavailable", "EIA の API キーが利用できません"),
  "UK Carbon Intensity 请求失败": r("UK Carbon Intensity 请求失败", "UK Carbon Intensity request failed", "英国 Carbon Intensity の取得に失敗しました"),
  "Electricity Maps 分区目录请求失败": r("Electricity Maps 分区目录请求失败", "Electricity Maps zone directory request failed", "Electricity Maps のゾーン一覧取得に失敗しました"),
};

const baNames = P7_BA_NAMES as Record<string, Trio | undefined>;
const noteNames = P7_POWER_NOTES as Record<string, Trio | undefined>;

export function p7BaName(code: string | null | undefined, language: Language): string | undefined {
  if (!code) return undefined;
  return baNames[code.toUpperCase()]?.[language];
}

export function p7PowerNote(note: string | null | undefined, language: Language): string | undefined {
  if (!note) return undefined;
  return noteNames[note]?.[language];
}
