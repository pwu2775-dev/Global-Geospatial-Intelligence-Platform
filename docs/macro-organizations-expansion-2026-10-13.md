# 国际组织与合作机制扩展

本轮在欧盟、北约、APEC 基础上新增金砖国家、东盟、上海合作组织、G7 和海湾合作委员会，共 8 个入口。复用既有 World Bank 同年 GDP / 人口及人均 GDP 汇总接口，无新密钥或付费接口。

## 成员口径

成员核查日为 2026-10-13；历史统计仍按当前成员集合计算，不表示当年历史成员构成。

| 入口 | 汇总成员 | 说明 | 官方依据 |
| --- | --- | --- | --- |
| 金砖国家 BRICS | 11 | 按 2026 印度主席国列出的正式成员，包括印度尼西亚与沙特阿拉伯；伙伴国另属类别，未混入 | [印度官方成员列表](https://mybharat.gov.in/pages/brics_new_delhi_2026)、[2026-09 南非政府说明](https://www.gov.za/news/media-advisories/visits-foreign-countries/president-cyril-ramaphosa-participates-18th-brics) |
| 东盟 ASEAN | 11 | 包含 2025-10 加入的东帝汶 | [官方成员](https://asean.org/member-states/)、[官方沿革](https://asean.org/about-asean/) |
| 上海合作组织 SCO | 10 | 包含白俄罗斯；观察员和对话伙伴不混入 | [上合组织官方简介](https://eng.sectsco.org/20170109/192193.html) |
| G7 | 7 个国家 | 欧盟参与信息另行展示；数据只汇总七国，避免把欧盟与其中成员国重复计算 | [G7 官方组成](https://g7.canada.ca/en/g7-information/about/) |
| 海湾合作委员会 GCC | 6 | 巴林、科威特、阿曼、卡塔尔、沙特阿拉伯、阿联酋 | [GCC 官方成员与章程](https://www.gcc-sg.org/en/AboutUs/Pages/default.aspx) |

新增成员使用现有完整 SVG 旗帜库。组织/合作机制使用真实官方或 Wikimedia 标识；BRICS 与 G7 的轮值主席国、峰会标识须注明对应年份，不能当永久会徽。原始文件、来源、使用条件与校验和保留在 `frontend/public/media/macro/organizations/SOURCES.md`。

## 界面与数据

沿用独立组织子页，支持组织切换、官方成员链接、统计报告期、覆盖人数/成员数、成员画像和 CSV。选择区采用紧凑布局，查询只加载当前选中的组织。

所有汇总继续使用真实同年配对 GDP / 人口。完整覆盖才显示组织成员总和，部分覆盖显示小计和缺失名单。人均 GDP 是同组 GDP ÷ 人口，不直接平均成员人均值；欧盟参与 G7 不纳入七国总和。来源失败不补零、不回退演示数据。

接口兼容：`/api/v1/macro/organizations`、`/api/v1/macro/organizations/{id}?year=latest|YYYY`。新增 ID：`brics`、`asean`、`sco`、`g7`、`gcc`。

README 与 World Bank 拓扑消费说明同步更新。用户已要求无需浏览器实测，本轮采用单元测试、类型检查、生产构建及直接 HTTP/上游响应验证。

验证：组织服务 27 项测试通过；前端组织测试 7 项通过；实际本地目录接口返回 8 个组织及正确成员数。新增五组当次上游 WDI 批量查询遇到超时，保持来源失败和空值，不展示演示或缓存伪总量。徽标来源与 SHA256 已检查。
