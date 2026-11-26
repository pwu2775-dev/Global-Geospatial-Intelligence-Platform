import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import ts from "typescript";

// Reuse the existing browser audit installation without adding an app dependency.
const require = createRequire(new URL("../../output/perf/i18n5.mjs", import.meta.url));
const puppeteer = require("puppeteer-core");
const firefox = process.argv.includes("--firefox");
const matrix = process.argv.includes("--matrix");
const settings = process.argv.includes("--settings");
const localeFilter = process.env.GGIP_I18N_LANGUAGE;
const selectedViews = process.env.GGIP_I18N_TABS?.split(",").map(Number);
const softwareRenderer = process.argv.includes("--software-renderer");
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
  args: firefox ? ["--width=1920", "--height=1080"] : [
    "--window-size=1940,1180", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    ...(softwareRenderer ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []),
  ],
});
let page = await browser.newPage();
const runs = [];
const locales = (firefox || matrix ? ["zh-CN", "en", "ja"] : ["en", "ja"]).filter((language) => !localeFilter || language === localeFilter);
assert(locales.length || settings, "No matching audit language");
const styles = matrix && !firefox ? ["classic", "tactical", "hud"] : ["classic"];
const themes = matrix && !firefox ? ["dark", "light"] : ["dark"];
const delay = (ms) => new Promise((done) => setTimeout(done, ms));

async function fresh(language, uiStyle, theme, map) {
  if (page.url() !== base) await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(({ language, uiStyle, theme, matrix }) => {
    localStorage.setItem("ggip-locale", JSON.stringify({ state: { language, manual: true }, version: 0 }));
    localStorage.setItem("ggip-ui-settings", JSON.stringify({ state: { view: "landing" }, version: 1 }));
    localStorage.setItem("ggip-appearance", JSON.stringify({ state: { theme, followSystemTheme: false, uiStyle, motion: "reduced" }, version: 0 }));
    localStorage.removeItem("ggip-layers-view");
    if (matrix) {
      localStorage.setItem("ggip-city-watch", JSON.stringify({ state: {
        selectedIds: ["beijing", "tokyo", "newyork", "sanfrancisco", "buenosaires", "kualalumpur"], enabled: true,
      }, version: 1 }));
    }
  }, { language, uiStyle, theme, matrix });
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.reload({ waitUntil: "domcontentloaded" });
    try {
      await page.waitForSelector(".ggipl-btn", { visible: true, timeout: 15000 });
      if (!map) return;
      await page.$eval(".ggipl-btn", (button) => button.click());
      await page.waitForSelector(".ggip-rail-btn", { visible: true, timeout: 20000 });
      await delay(700);
      return;
    } catch (error) {
      if (attempt) throw error;
      await page.evaluate(() => localStorage.setItem("ggip-ui-settings", JSON.stringify({ state: { view: "landing" }, version: 1 })));
    }
  }
}

async function resetPage() {
  await page.close();
  page = await browser.newPage();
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
    for (const el of document.querySelectorAll("button, table, .ggip-rail-btn > span, .header-city-slot, .city-watch-strip, .ggip-statusbar *, .ggip-map-context *, .ggip-legend *, .ggip-side-panel *")) {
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
      themeApplied: document.documentElement.dataset.theme ?? "dark",
      viewport: [innerWidth, innerHeight],
      watchedCities: document.querySelectorAll(".city-watch-chip").length,
      railWidth: document.querySelector(".ggip-rail-btn")?.getBoundingClientRect().width,
      contextWidth: document.querySelector(".ggip-map-context")?.getBoundingClientRect().width,
      basemapSources: [...document.querySelectorAll("[data-basemap-source]")].filter(visible).map((el) => ({ id: el.closest("[data-basemap-id]").dataset.basemapId, label: el.textContent.trim() })),
      toolButtons: [...document.querySelectorAll("[data-map-tools] button, .maplibregl-ctrl-top-right button")].filter(visible).map((el) => ({
        title: el.getAttribute("title"), ariaLabel: el.getAttribute("aria-label"),
      })),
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
  assert.equal(row.htmlLang, language);
  assert.equal(row.viewport.join("x"), "1920x1080");
  assert.equal(row.themeApplied, theme);
  assert.equal(row.style ?? "classic", uiStyle);
  if (matrix && view === "map") assert.equal(row.watchedCities, 6);
  runs.push(row);
  console.log(`${language}/${uiStyle}/${theme} ${view}: exact=${exact.length} simplified=${suspect.length} Han=${englishHan.length} overflow=${row.overflow.length}`);
  const mode = firefox ? "firefox" : matrix ? "chrome-matrix" : "chrome-tabs";
  writeFileSync(resolve(output, `${mode}${localeFilter ? "-" + localeFilter : ""}.json`), JSON.stringify({ chineseCatalogSize: chinese.size, runs }, null, 2));
}

async function clickText(page, selector, label) {
  await page.waitForFunction((sel, text) => [...document.querySelectorAll(sel)].some((el) => el.textContent.trim() === text), {}, selector, label);
  await page.evaluate((sel, text) => [...document.querySelectorAll(sel)].find((el) => el.textContent.trim() === text).click(), selector, label);
}

async function openAppearance(page, title) {
  await page.waitForSelector(".ggip-rail-btn", { visible: true, timeout: 60000 });
  await page.evaluate((name) => [...document.querySelectorAll(".ggip-rail-btn")].find((el) => el.title === name).click(), title);
}

async function verifySettings() {
  assert(!firefox, "The settings download check requires Chrome");
  await fresh("en", "classic", "dark", true);
  await openAppearance(page, "Appearance");
  await clickText(page, 'button[role="radio"]', "日本語");
  await page.waitForFunction(() => document.documentElement.lang === "ja");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.lang === "ja");
  await openAppearance(page, "外観");
  const downloads = resolve(output, "settings-download");
  mkdirSync(downloads, { recursive: true });
  const before = new Set(readdirSync(downloads));
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  await page.evaluate(() => {
    localStorage.setItem("ggip-api-token", "i18n-audit-excluded-fixture");
    const locale = JSON.parse(localStorage.getItem("ggip-locale"));
    locale.state.token = "i18n-audit-redacted-fixture";
    localStorage.setItem("ggip-locale", JSON.stringify(locale));
  });
  await clickText(page, "button", "すべての設定を書き出す");
  let file;
  for (let i = 0; i < 80 && !file; i++) {
    await delay(150);
    file = readdirSync(downloads).find((name) => name.endsWith(".json") && !before.has(name));
  }
  assert(file, "Settings download did not finish");
  const raw = readFileSync(resolve(downloads, file), "utf8");
  assert(!raw.includes("i18n-audit-excluded-fixture") && !raw.includes("i18n-audit-redacted-fixture"));
  const bundle = JSON.parse(raw);
  const locale = bundle.entries.find((entry) => entry.key === "ggip-locale");
  assert.equal(locale?.value.state.language, "ja");
  assert(!bundle.entries.some((entry) => /(^|[-_])(key|token|secret|password|cookie)s?([-_]|$)/i.test(entry.key)));

  const context = await browser.createBrowserContext();
  try {
    const clean = await context.newPage();
    await clean.goto(base, { waitUntil: "domcontentloaded" });
    assert.equal(await clean.evaluate(() => localStorage.getItem("ggip-locale")), null);
    await clean.evaluate(() => localStorage.setItem("ggip-locale", JSON.stringify({ state: { language: "en", manual: true }, version: 0 })));
    await clean.reload({ waitUntil: "domcontentloaded" });
    await clean.waitForSelector(".ggipl-btn", { visible: true });
    await clean.$eval(".ggipl-btn", (button) => button.click());
    await openAppearance(clean, "Appearance");
    const input = await clean.waitForSelector('input[type="file"][aria-label="Choose a settings file"]');
    await input.uploadFile(resolve(downloads, file));
    const reload = clean.waitForNavigation({ waitUntil: "domcontentloaded" });
    await clickText(clean, "button", "Apply and reload");
    await reload;
    await clean.waitForFunction(() => document.documentElement.lang === "ja");
    await clean.screenshot({ path: resolve(output, "chrome-settings-import-ja.png") });
  } finally {
    await context.close();
  }
  writeFileSync(resolve(output, "settings-verified.json"), JSON.stringify({ switchedImmediately: true, persistedAfterReload: true, exportedLanguage: "ja", excludedFixture: true, scrubbedFixture: true, importedLanguage: "ja", file }, null, 2));
}

try {
  if (settings) await verifySettings();
  else {
  for (const language of locales) for (const uiStyle of styles) for (const theme of themes) {
    await resetPage();
    await fresh(language, uiStyle, theme, false);
    await capture(language, uiStyle, theme, "landing", true);
    if (!matrix && !firefox) {
      await page.$eval(".ggipl-btn-g", (button) => button.click());
      await page.waitForFunction(() => !document.querySelector(".ggipl-btn"));
      await delay(700);
      await capture(language, uiStyle, theme, "sources", true);
    }
    await fresh(language, uiStyle, theme, true);
    await capture(language, uiStyle, theme, "map", true);
    const labels = await page.$$eval(".ggip-rail-btn", (buttons) => buttons.map((button) => ({ title: button.title, id: button.dataset.tabId })));
    if (!labels.length) throw new Error("Could not enumerate the sidebar");
    const appearance = { "zh-CN": "外观", en: "Appearance", ja: "外観" }[language];
    if (!labels.some(({ title }) => title === appearance)) throw new Error(`Appearance tab missing for ${language}`);
    for (const [index, { title: label, id } ] of labels.entries()) {
      if (selectedViews && !selectedViews.includes(index)) continue;
      if ((firefox || matrix) && label !== appearance && (!matrix || !["production", "status", "localdata"].includes(id))) continue;
      // Give the previous map's WebGL context a chance to be released before creating another.
      await resetPage();
      await fresh(language, uiStyle, theme, true);
      const tabs = await page.$$(".ggip-rail-btn");
      if ((await tabs[index].evaluate((button) => button.title)) !== label) throw new Error(`Sidebar order changed at ${index}`);
      const active = await tabs[index].evaluate((button) => button.hasAttribute("data-active"));
      if (!active) {
        await tabs[index].evaluate((button) => {
          button.scrollIntoView({ block: "nearest" });
          button.click();
        });
      }
      await page.waitForFunction((index) => document.querySelectorAll(".ggip-rail-btn")[index]?.hasAttribute("data-active"), {}, index);
      await delay(Number(process.env.GGIP_I18N_SETTLE ?? 1200));
      await capture(language, uiStyle, theme, `rail-${index}-${label}`, label === appearance);
    }
    if (!firefox) {
      await fresh(language, uiStyle, theme, true);
      if (uiStyle !== "classic") await clickText(page, 'button[role="tab"]', { "zh-CN": "底图与视图", en: "Basemap & view", ja: "ベースマップとビュー" }[language]);
      const source = await page.waitForSelector("[data-basemap-source]");
      await source.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await capture(language, uiStyle, theme, "basemaps", true);
    }
    if (matrix) {
      await fresh(language, uiStyle, theme, true);
      await page.mouse.click(1150, 600, { button: "right" });
      await page.waitForSelector(".ggip-map-context", { visible: true });
      await capture(language, uiStyle, theme, "context", true);
    }
  }
  }
} finally {
  await browser.close();
}
