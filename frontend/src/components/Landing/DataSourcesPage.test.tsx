/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const setViewSpy = vi.hoisted(() => vi.fn());
vi.mock("../../store/uiStore", () => ({
  useUIStore: (selector: (state: { setView: typeof setViewSpy }) => unknown) => selector({ setView: setViewSpy }),
}));

import DataSourcesPage from "./DataSourcesPage";

/** 说明默认收起（页面才不会太长）：需要断言说明文字的用例先展开 */
function renderWithNotes() {
  const view = render(<DataSourcesPage />);
  fireEvent.click(screen.getByText("显示来源说明"));
  return view;
}

describe("DataSourcesPage", () => {
  afterEach(() => {
    cleanup();
    setViewSpy.mockClear();
  });

  it("渲染标题、品牌标记与至少覆盖航空/海事/气象/OSINT 几个既有功能领域的分类", () => {
    renderWithNotes();
    expect(screen.getByText("数据源与覆盖")).toBeTruthy();
    // 品牌标：复用现成的官方图标资源，而不是另画一版
    const mark = document.querySelector("img.ggipsrc-mark");
    expect(mark).not.toBeNull();
    expect(mark?.getAttribute("src")).toBe("/ggip-favicon.svg");

    for (const title of ["航空", "海事", "气象与海洋", "OSINT 信源", "太空与科研", "监控画面"]) {
      expect(screen.getByText(title)).toBeTruthy();
    }
  });

  it("每个数据源条目都有名称和说明文字，不是只有名字的空壳", () => {
    renderWithNotes();
    expect(screen.getByText("OpenSky Network")).toBeTruthy();
    expect(screen.getByText(/实时 ADS-B 位置/)).toBeTruthy();
  });

  it("AWC 航空气象登记了实测飞行类别与 SIGMET，并写明口径与局限", () => {
    renderWithNotes();
    expect(screen.getByText(/Aviation Weather Center/)).toBeTruthy();
    // 不得把聚合方说成原始签发方；不得暗示会自行推算缺失类别
    expect(screen.getByText(/AWC 只是聚合方/)).toBeTruthy();
    expect(screen.getByText(/也不按能见度\/云底自行推算/)).toBeTruthy();
    expect(screen.getByText(/各站观测时刻而非请求时刻/)).toBeTruthy();
  });

  it("登记了 EUROCONTROL 与 UN/LOCODE，并写明 IFR 口径与坐标覆盖率的真实局限", () => {
    renderWithNotes();
    expect(screen.getByText(/EUROCONTROL（欧洲航空安全组织）AIU/)).toBeTruthy();
    // IFR 不是子集关系，这一点必须写出来
    expect(screen.getByText(/不构成子集关系/)).toBeTruthy();
    expect(screen.getByText(/界面不把它当占比展示/)).toBeTruthy();

    expect(screen.getByText("UNECE UN/LOCODE")).toBeTruthy();
    // 坐标覆盖率必须写出来，否则用户以为筛出来的机场都能落图
    expect(screen.getByText(/机场类仅约三分之一带坐标/)).toBeTruthy();
    expect(screen.getByText(/无坐标的条目不能落图/)).toBeTruthy();
  });

  it("能源类新增信源都登记了，且写明各自的推算性质与未接入状态", () => {
    renderWithNotes();
    expect(screen.getByText("Our World in Data 全球能源数据集")).toBeTruthy();
    // OWID 表里混着聚合实体，这一点必须写出来
    expect(screen.getByText(/不当作国家/)).toBeTruthy();

    expect(screen.getByText("NASA POWER")).toBeTruthy();
    expect(screen.getByText(/不是当前实测/)).toBeTruthy();

    expect(screen.getByText("Global Solar Atlas（Solargis）")).toBeTruthy();
    expect(screen.getByText(/不是现场实测/)).toBeTruthy();

    // 三个单位变体不可互换，这一点必须写出来
    expect(screen.getByText(/三者不可互相换算/)).toBeTruthy();
    // ENTSO-E 未接入，须如实标注而不是漏掉
    expect(screen.getByText("ENTSO-E Transparency Platform")).toBeTruthy();
    expect(screen.getByText(/未接入/)).toBeTruthy();
  });

  it("三维 Cesium 原型用到的数据源都登记了（含诚实的局限说明），已有的 Mapterhorn/AWS 条目仍在", () => {
    renderWithNotes();
    // 既有，不能被挤掉
    expect(screen.getByText("Mapterhorn 地形瓦片")).toBeTruthy();
    expect(screen.getByText("AWS Terrain Tiles（Mapzen Terrarium）")).toBeTruthy();
    // 新增
    expect(screen.getByText(/EGM96 大地水准面/)).toBeTruthy();
    expect(screen.getByText(/Esri Canvas/)).toBeTruthy();
    expect(screen.getByText(/Natural Earth II/)).toBeTruthy();
    expect(screen.getByText(/HYG 恒星星表/)).toBeTruthy();
    expect(screen.getByText(/Live Cloud Maps/)).toBeTruthy();
    expect(screen.getByText(/陆地掩膜/)).toBeTruthy();
    // 局限必须写明：CARTO 栅格占位图、云图非实时、银河无暗尘带
    expect(screen.getByText(/API KEY REQUIRED/)).toBeTruthy();
    expect(screen.getByText(/每 3 小时更新、非实时/)).toBeTruthy();
    expect(screen.getByText(/银河没有暗尘带/)).toBeTruthy();
  });

  it("三个新免密钥源都登记了，且各写明地域/口径/非实时局限", () => {
    renderWithNotes();
    // 芬兰 AIS：仅芬兰经济区，不是全球
    expect(screen.getByText("Digitraffic 芬兰 AIS")).toBeTruthy();
    expect(screen.getByText(/仅芬兰经济区、不是全球/)).toBeTruthy();
    // WRI 电厂：非实时快照
    expect(screen.getByText("WRI 全球电厂清单")).toBeTruthy();
    expect(screen.getByText(/快照库，非实时/)).toBeTruthy();
    expect(screen.getByText(/2000–2019/)).toBeTruthy();
    // NDBC 浮标：现场实测、缺失不补 0
    expect(screen.getByText("NOAA NDBC")).toBeTruthy();
    expect(screen.getByText(/DART 海啸浮标实时站表/)).toBeTruthy();
    expect(screen.getByText(/缺失字段标「—」，不补 0/)).toBeTruthy();
  });

  it("Eurostat 与 UNCTAD 登记了，且写明非实时/基准口径", () => {
    renderWithNotes();
    expect(screen.getByText("Eurostat 航空统计")).toBeTruthy();
    expect(screen.getByText("Eurostat 海运统计")).toBeTruthy();
    expect(screen.getByText(/季度数据滞后约 10 个月、年度约 16 个月/)).toBeTruthy();
    expect(screen.getByText("UNCTAD LSCI / PLSCI")).toBeTruthy();
    expect(screen.getByText(/2023 Q1 = 100/)).toBeTruthy();
    // 不是实时船位，别让人误当成货量/船位
    expect(screen.getByText(/不是货量或实时船位/)).toBeTruthy();
  });

  it("GADM / WorldPop / GHSL / Census 登记了，且写明各自局限", () => {
    renderWithNotes();
    // GADM：不构成官方领土主张（与 OpenCage 的同名词句分开断言，取 GADM 专属措辞）
    expect(screen.getByText("GADM")).toBeTruthy();
    expect(screen.getByText(/边界系第三方整理，不构成官方领土主张/)).toBeTruthy();
    // WorldPop：只给下载链接、模型估算
    expect(screen.getByText("WorldPop")).toBeTruthy();
    expect(screen.getByText(/不提供按经纬度取人口值/)).toBeTruthy();
    expect(screen.getByText(/模型估算/)).toBeTruthy();
    // GHSL：无机器目录、仅登记入口
    expect(screen.getByText(/GHSL（全球人居栅格）/)).toBeTruthy();
    expect(screen.getByText(/无机器可读目录/)).toBeTruthy();
    // Census：需 key、权威官方普查
    expect(screen.getByText("US Census")).toBeTruthy();
    expect(screen.getByText(/官方十年普查/)).toBeTruthy();
    expect(screen.getByText(/未配置密钥/)).toBeTruthy();
  });

  it("UCDP 冲突事件库登记了，且写明死亡阈值与估计口径", () => {
    renderWithNotes();
    expect(screen.getByText(/UCDP（乌普萨拉冲突数据计划）/)).toBeTruthy();
    expect(screen.getByText(/仅收录达死亡阈值的冲突/)).toBeTruthy();
    expect(screen.getByText(/死亡数是 UCDP 估计、可能修订/)).toBeTruthy();
    expect(screen.getByText(/坐标随精度递减/)).toBeTruthy();
  });

  it("Argo / GBIF / NWIS 登记了，且写明各自的实测口径与局限", () => {
    renderWithNotes();
    // Argo：水下剖面、非实时船位
    expect(screen.getByText("Argo 海洋剖面浮标")).toBeTruthy();
    expect(screen.getByText(/非实时船位/)).toBeTruthy();
    // GBIF：聚合库、不代表完整分布
    expect(screen.getByText("GBIF 生物多样性")).toBeTruthy();
    expect(screen.getByText(/不代表某物种完整分布/)).toBeTruthy();
    // NWIS：仅美国
    expect(screen.getByText("USGS NWIS 水文")).toBeTruthy();
    expect(screen.getByText(/仅美国，非全球/)).toBeTruthy();
  });

  it("生物概览统计登记了，且写明记录数非物种总数、单源失败不写 0", () => {
    renderWithNotes();
    expect(screen.getByText("生物概览统计")).toBeTruthy();
    expect(screen.getByText(/不等于物种总数或真实生物多样性/)).toBeTruthy();
    expect(screen.getByText(/三库口径不可相互比较/)).toBeTruthy();
    // 两条新本地数据集如实说明（IUCN 是清单快照，非官方空间分布批量包）
    expect(screen.getByText(/GBIF Backbone 简化版分类树/)).toBeTruthy();
    expect(screen.getByText(/是清单快照而非 IUCN 官方空间分布批量包/)).toBeTruthy();
  });

  it("OpenAQ 空气质量登记了，且写明覆盖随上报而异、不可跨污染物换算 AQI", () => {
    renderWithNotes();
    expect(screen.getByText("OpenAQ 空气质量")).toBeTruthy();
    // 覆盖随上报而异，查不到站点/污染物不等于空气达标
    expect(screen.getByText(/覆盖随各站点上报而异/)).toBeTruthy();
    expect(screen.getByText(/不等于该处空气达标/)).toBeTruthy();
    // 不同污染物数值不可跨污染物比大小/换算 AQI
    expect(screen.getByText(/不可跨污染物比大小或换算 AQI/)).toBeTruthy();
    // -9999 无数据填充值按缺失处理，不写 0
    expect(screen.getByText(/-9999 无数据填充值按缺失处理，不写 0/)).toBeTruthy();
  });

  it("OpenCage 地理编码登记了，且写明第三方数据不构成领土主张、置信度非精度", () => {
    renderWithNotes();
    expect(screen.getByText("OpenCage 地理编码")).toBeTruthy();
    expect(screen.getByText(/第三方数据，地址与边界来自 OSM 等贡献者，不构成官方领土主张/)).toBeTruthy();
    expect(screen.getByText(/confidence 是置信度\(0~10\)非精度米数/)).toBeTruthy();
    expect(screen.getByText(/无结果与上游失败是两回事/)).toBeTruthy();
  });

  it("UNDP HDR 人类发展指数登记了，且写明不是民权/自由/治理评分", () => {
    renderWithNotes();
    expect(screen.getByText("UNDP HDR 人类发展指数")).toBeTruthy();
    expect(screen.getByText(/HDI 是健康\/教育\/生活水平三项的综合指数，不是民权\/自由\/治理评分/)).toBeTruthy();
    expect(screen.getByText(/IHDI 仅 2010 年起有值/)).toBeTruthy();
  });

  it("CISA KEV 登记了，且写明等于已在实际攻击中被利用、不等于全部漏洞", () => {
    renderWithNotes();
    expect(screen.getByText("CISA KEV")).toBeTruthy();
    expect(screen.getByText(/已在实际攻击中被利用/)).toBeTruthy();
    expect(screen.getByText(/KEV 不等于全部漏洞/)).toBeTruthy();
  });

  it("新接入的信源都登记了：Protomaps 兜底、FAA CIFP/OurAirports、历史发射档案、航天维基媒体", () => {
    renderWithNotes();
    // Protomaps：零密钥兜底 + 可直接切换
    expect(screen.getByText("Protomaps（PMTiles 矢量底图）")).toBeTruthy();
    expect(screen.getByText(/自动无感兜底/)).toBeTruthy();
    // 航空：航点仅美国、导航台全球
    expect(screen.getByText("FAA CIFP（美国航路航点）")).toBeTruthy();
    expect(screen.getByText(/仅覆盖美国/)).toBeTruthy();
    expect(screen.getByText("OurAirports")).toBeTruthy();
    expect(screen.getByText(/VOR\/DME\/NDB\/TACAN/)).toBeTruthy();
    // 太空：历史档案是本地静态快照而非 LL2 实时；LL2 条目写明分工
    expect(screen.getByText("mcval.org / Zenodo 历史发射档案")).toBeTruthy();
    expect(screen.getByText(/7,651 次轨道发射 \/ 51 个发射场/)).toBeTruthy();
    expect(screen.getByText(/低频手动更新/)).toBeTruthy();
    expect(screen.getByText(/The Space Devs（Launch Library 2）/)).toBeTruthy();
    expect(screen.getByText(/全量历史发射不走它/)).toBeTruthy();
    // 航天媒体：版权归属说明
    expect(screen.getByText(/Wikipedia \/ Wikimedia Commons（航天媒体）/)).toBeTruthy();
    expect(screen.getByText(/版权归原权利人/)).toBeTruthy();
    // GeoNames 只保留一条（此前重复两条）
    expect(screen.getAllByText("GeoNames").length).toBe(1);
  });

  it("「返回首页」按钮切换回 landing 视图（页首与页脚各一个）", () => {
    renderWithNotes();
    const buttons = screen.getAllByText("返回首页");
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(buttons[0]);
    expect(setViewSpy).toHaveBeenCalledWith("landing");
  });

  it("「进入地图」按钮切换到 map 视图（页首与页脚各一个）", () => {
    renderWithNotes();
    const buttons = screen.getAllByText("进入地图");
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(buttons[0]);
    expect(setViewSpy).toHaveBeenCalledWith("map");
  });

  it("默认只列信源名称（避免整页过长），可切换显示说明并单条展开", () => {
    render(<DataSourcesPage />);
    expect(document.querySelectorAll(".ggipsrc-note").length).toBe(0);

    fireEvent.click(screen.getByText("显示来源说明"));
    expect(document.querySelectorAll(".ggipsrc-note").length).toBeGreaterThan(0);

    const clamped = document.querySelectorAll(".ggipsrc-note.is-clamped");
    expect(clamped.length).toBeGreaterThan(0);
    fireEvent.click(clamped[0] as HTMLElement);
    expect(document.querySelectorAll(".ggipsrc-note.is-clamped").length).toBe(clamped.length - 1);

    fireEvent.click(screen.getByText("隐藏来源说明"));
    expect(document.querySelectorAll(".ggipsrc-note").length).toBe(0);
  });
});
