import type { Trio } from "../catalog";
import type { Language } from "../types";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const P7_CAMERA_NAMES: Record<string, Trio> = {
  "z-jYdOIKcTQ": r("纽约·时代广场", "New York · Times Square", "ニューヨーク・タイムズスクエア"),
  "z_Dn0wGfGSU": r("檀香山·威基基海滩", "Honolulu · Waikiki Beach", "ホノルル・ワイキキビーチ"),
  "VJSMy-H_GKE": r("黄石公园·老忠实间歇泉", "Yellowstone · Old Faithful Geyser", "イエローストーン・オールドフェイスフル間欠泉"),
  "gIv9J38Dax8": r("尼亚加拉大瀑布", "Niagara Falls", "ナイアガラの滝"),
  "M3EYAY2MftI": r("伦敦·Abbey Road 斑马线", "London · Abbey Road crossing", "ロンドン・アビーロードの横断歩道"),
  "a1mcaV3Sf9U": r("威尼斯·环游直播镜头", "Venice · sightseeing live camera", "ヴェネツィア・周遊ライブカメラ"),
  "dfVK7ld38Ys": r("东京·涩谷十字路口", "Tokyo · Shibuya Crossing", "東京・渋谷スクランブル交差点"),
  "KJuGU7v5oYw": r("拉斯维加斯·贝拉吉奥温室植物园", "Las Vegas · Bellagio Conservatory & Botanical Gardens", "ラスベガス・ベラージオ温室植物園"),
  "bNOWG3jcOlQ": r("香港·太平山/维多利亚港", "Hong Kong · Victoria Peak / Victoria Harbour", "香港・ビクトリアピーク／ビクトリアハーバー"),
  "7pcL-0Wo77U": r("悉尼·海港大桥/歌剧院", "Sydney · Harbour Bridge / Opera House", "シドニー・ハーバーブリッジ／オペラハウス"),
  "2PJfQY9LUoU": r("里约热内卢·科帕卡巴纳海滩", "Rio de Janeiro · Copacabana Beach", "リオデジャネイロ・コパカバーナビーチ"),
};

const names = P7_CAMERA_NAMES as Record<string, Trio | undefined>;

export function p7CameraName(id: string | null | undefined, language: Language): string | undefined {
  if (!id) return undefined;
  return names[id]?.[language];
}
