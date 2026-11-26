import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import ts from "typescript";

// Reuse the existing browser audit installation without adding an app dependency.
const require = createRequire(new URL("../../output/perf/i18n5.mjs", import.meta.url));
const puppeteer = require("puppeteer-core");
const firefox = process.argv.includes("--firefox");
const matrix = process.argv.includes("--matrix");
const output = resolve(process.env.GGIP_I18N_OUTPUT ?? "../output/perf/i18n-phase5");
const base = process.env.GGIP_I18N_URL ?? "http://localhost:5173/";
const han = /\p{Script=Han}/u;
const simplified = /[气设图层经纬对时发后实现观测报预记录载过达运飞机场电视广节码标压强风云阴雾冰冻轻阵见长应册营为绘势务续个径变级别计线虚蓝仅请门准无则显热带详检宽调质砾暂离询启关货军业极较满员网远谐队绝户听进优污严确叠绿涨盖处窗几历拖动东车]/u;
const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const autonyms = new Set(["简体中文", "English", "日本語"]);
const normalize = (s) => s.replace(/\s+/g, " ").trim();

function chineseCatalogValues() {
  const locale = new URL("../src/i18n/locales/zh-CN.ts", import.meta.url);
  const catalogs = new URL("../src/i18n/catalogs/", import.meta.url);
  const files = [locale, ...readdirSync(catalogs).filter((name) => name.endsWith(".ts")).map((name) => new URL(name, catalogs))];
  const values = new Set();
  for (const file of files) {
    const source = ts.createSourceFile(file.pathname, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const monolingual = file === locale || file.pathname.endsWith("/layerZh.ts");
    function add(node) {
      if (ts.isStringLiteralLike(node) && han.test(node.text)) values.add(normalize(node.text));
    }
    function visit(node) {
      if (monolingual && ts.isStringLiteralLike(node) && node.parent?.name !== node) add(node);
      if (ts.isPropertyAssignment(node) && ["zh-CN", "zh"].includes(node.name.getText(source).replace(/^['"]|['"]$/g, ""))) add(node.initializer);
      if (ts.isCallExpression(node) && node.arguments.length === 3 && node.arguments.every(ts.isStringLiteralLike)) add(node.arguments[0]);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return values;
}

const chinese = chineseCatalogValues();
mkdirSync(output, { recursive: true });
const browser = await puppeteer.launch({
  browser: firefox ? "firefox" : "chrome",
  executablePath: process.env.GGIP_BROWSER_EXE ?? (firefox ? "C:/Program Files/Mozilla Firefox/firefox.exe" : "C:/Program Files/Google/Chrome/Application/chrome.exe"),
  headless: false,
  defaultViewport: { width: 1920, height: 1080 },
  args: firefox ? ["--width=1920", "--height=1080"] : ["--window-size=1940,1180"],
});
const page = await browser.newPage();
const runs = [];
const locales = firefox || matrix ? ["zh-CN", "en", "ja"] : ["en", "ja"];
const styles = matrix && !firefox ? ["classic", "tactical", "hud"] : ["classic"];
const themes = matrix && !firefox ? ["dark", "light"] : ["dark"];
const delay = (ms) => new Promise((done) => setTimeout(done, ms));

async function fresh(language, uiStyle, theme, map) {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(({ language, uiStyle, theme }) => {
    localStorage.setItem("ggip-locale", JSON.stringify({ state: { language, manual: true }, version: 0 }));
    localStorage.setItem("ggip-ui-settings", JSON.stringify({ state: { view: "landing" }, version: 0 }));
    localStorage.setItem("ggip-appearance", JSON.stringify({ state: { theme, followSystemTheme: false, uiStyle, motion: "reduced" }, version: 1 }));
  }, { language, uiStyle, theme });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".ggipl-btn", { visible: true });
  if (!map) return;
  await page.click(".ggipl-btn");
  await page.waitForSelector(".ggip-rail-btn", { visible: true, timeout: 60000 });
  await delay(300);
}

async function capture(language, uiStyle, theme, view, screenshot = false) {
  const sample = await page.evaluate(() => {
    const text = [];
    const overflow = [];
    const visible = (el) => {
      const bounds = el.getBoundingClientRect();
      return bounds.width > 0 && bounds.height > 0 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    };
    const add = (kind, value) => { if (value?.trim()) text.push({ kind, value: value.trim() }); };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { parentElement: el, textContent } = walker.currentNode;
      if (el && !el.closest("script, style, template, textarea, option") && visible(el)) add("text", textContent);
    }
    for (const el of document.querySelectorAll("[title],[aria-label],[placeholder],select,textarea[readonly]")) {
      if (!visible(el)) continue;
      for (const attr of ["title", "aria-label", "placeholder"]) add(attr, el.getAttribute(attr));
      if (el instanceof HTMLSelectElement) {
        for (const option of el.selectedOptions) add("option", option.textContent);
      }
      if (el instanceof HTMLTextAreaElement) {
        // The config can contain a newly issued token. Inspect the public placeholders only.
        for (const token of el.value.matchAll(/<[^<>\n]+>/g)) add("placeholder", token[0]);
      }
    }
    for (const el of document.querySelectorAll("button, table, .ggip-rail-btn > span, .header-city-slot, .ggip-statusbar *, .ggip-context-row *, .ggip-legend *, .ggip-side-panel *")) {
      if (!(el instanceof HTMLElement) || !el.clientWidth || !visible(el)) continue;
      const bounds = el.getBoundingClientRect();
      const clipped = el.scrollWidth - el.clientWidth;
      const css = getComputedStyle(el);
      if (clipped > 1 || bounds.left < -1 || bounds.right > innerWidth + 1) {
        overflow.push({
          element: el.className || el.tagName, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
          left: Math.round(bounds.left), right: Math.round(bounds.right), overflowX: css.overflowX,
          text: el.matches("input,textarea") ? "" : el.textContent.trim().slice(0, 80),
        });
      }
    }
    return {
      text, overflow, htmlLang: document.documentElement.lang, style: document.documentElement.dataset.uiStyle,
      viewport: [innerWidth, innerHeight],
      citySlots: document.querySelectorAll(".header-city-slot").length,
      railWidth: document.querySelector(".ggip-rail-btn")?.getBoundingClientRect().width,
      contextWidth: document.querySelector(".ggip-map-context")?.getBoundingClientRect().width,
    };
  });
  const { text, ...layout } = sample;
  const unique = [...new Map(text.map((item) => [item.kind + "\0" + item.value, item])).values()];
  const candidates = unique.filter(({ value }) => !autonyms.has(normalize(value)));
  const exact = language === "zh-CN" ? [] : candidates.filter(({ value }) => chinese.has(normalize(value)));
  const suspect = language === "ja" ? candidates.filter(({ value }) => simplified.test(value) && !kana.test(value)) : [];
  const englishHan = language === "en" ? candidates.filter(({ value }) => han.test(value)) : [];
  const file = screenshot ? resolve(output, `${firefox ? "ff" : "chrome"}-${language}-${uiStyle}-${theme}-${view.replace(/[^\w-]/g, "_")}.png`) : undefined;
  if (file) await page.screenshot({ path: file });
  const row = { language, uiStyle, theme, view, ...layout, exact, suspect, englishHan, screenshot: file };
  if (view === "map") row.mapAttributes = unique.filter(({ kind }) => kind === "title" || kind === "aria-label");
  if (row.htmlLang !== language || row.viewport.join("x") !== "1920x1080") throw new Error(JSON.stringify({ language, view, htmlLang: row.htmlLang, viewport: row.viewport }));
  runs.push(row);
  console.log(`${language}/${uiStyle}/${theme} ${view}: exact=${exact.length} simplified=${suspect.length} Han=${englishHan.length} overflow=${row.overflow.length}`);
  writeFileSync(resolve(output, firefox ? "firefox.json" : matrix ? "chrome-matrix.json" : "chrome-tabs.json"), JSON.stringify({ chineseCatalogSize: chinese.size, runs }, null, 2));
}

try {
  for (const language of locales) for (const uiStyle of styles) for (const theme of themes) {
    await fresh(language, uiStyle, theme, false);
    await capture(language, uiStyle, theme, "landing", true);
    await fresh(language, uiStyle, theme, true);
    await capture(language, uiStyle, theme, "map", true);
    const labels = await page.$$eval(".ggip-rail-btn", (buttons) => buttons.map((button) => button.title));
    if (!labels.length) throw new Error("Could not enumerate the sidebar");
    const appearance = { "zh-CN": "外观", en: "Appearance", ja: "外観" }[language];
    if (!labels.includes(appearance)) throw new Error(`Appearance tab missing for ${language}`);
    for (const [index, label] of labels.entries()) {
      if (firefox && label !== appearance) continue;
      await fresh(language, uiStyle, theme, true);
      const tabs = await page.$$(".ggip-rail-btn");
      if ((await tabs[index].evaluate((button) => button.title)) !== label) throw new Error(`Sidebar order changed at ${index}`);
      const active = await tabs[index].evaluate((button) => button.hasAttribute("data-active"));
      if (!active) {
        await tabs[index].evaluate((button) => button.scrollIntoView({ block: "nearest" }));
        await tabs[index].click();
      }
      await delay(Number(process.env.GGIP_I18N_SETTLE ?? 1200));
      await capture(language, uiStyle, theme, `rail-${index}-${label}`, label === appearance);
    }
    if (matrix) {
      await fresh(language, uiStyle, theme, true);
      await page.mouse.click(1150, 600, { button: "right" });
      await page.waitForSelector(".ggip-map-context", { visible: true });
      await capture(language, uiStyle, theme, "context", true);
    }
  }
} finally {
  await browser.close();
}
