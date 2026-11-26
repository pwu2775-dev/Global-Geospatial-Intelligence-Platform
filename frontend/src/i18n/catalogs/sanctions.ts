import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const SANCTIONS_TEXT: Record<string, Trio> = {
  "intro": r("检索美国 OFAC 特别指定国民(SDN)制裁名单。数据来源 OpenSanctions(CC-BY)。", "Search the US OFAC Specially Designated Nationals (SDN) list. Data from OpenSanctions (CC BY).", "米国 OFAC の特別指定国民（SDN）リストを検索します。出典は OpenSanctions（CC BY）です。"),
  "query": r("姓名 / 别名 / 公司 / 船名", "Name / alias / company / vessel", "氏名・別名・企業名・船名"),
  "search": r("检索", "Search", "検索"),
  "searching": r("检索中…", "Searching…", "検索中…"),
  "shortQuery": r("查询至少需要 2 个字符", "Enter at least two characters.", "2 文字以上入力してください。"),
  "failed": r("检索失败，请稍后重试", "Search failed. Try again later.", "検索に失敗しました。しばらくしてからお試しください。"),
  "matches": r("匹配 {{count}} 条", "Matches: {{count}}", "一致：{{count}} 件"),
  "limit": r("(仅显前40)", " (first 40 shown)", "（先頭 40 件を表示）"),
  "empty": r("未找到匹配项。", "No matching records.", "一致する項目がありません。"),
  "copyName": r("复制名称", "Copy name", "名前をコピー"),
  "copied": r("已复制", "Copied", "コピー済み"),
  "copy": r("复制", "Copy", "コピー"),
  "countries": r("国家：{{items}}", "Countries: {{items}}", "国：{{items}}"),
  "programs": r("项目：{{items}}", "Programs: {{items}}", "プログラム：{{items}}"),
  "aliases": r("别名：{{items}}", "Aliases: {{items}}", "別名：{{items}}"),
  "schema.all": r("全部", "All", "すべて"),
  "schema.Person": r("个人", "Person", "個人"),
  "schema.Organization": r("实体", "Organization", "組織"),
  "schema.Company": r("公司", "Company", "企業"),
  "schema.Vessel": r("船舶", "Vessel", "船舶"),
  "schema.Airplane": r("航空器", "Aircraft", "航空機"),
  "schema.LegalEntity": r("法律实体", "Legal entity", "法人"),
  "schema.Security": r("证券", "Security", "有価証券"),
};
