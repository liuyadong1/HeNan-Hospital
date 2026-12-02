# 河南省医院能源托管市场地图 · 可查询站点

把 122 家医院的能源托管底稿变成一个可搜索、可筛选、可分享链接的内部查询站。

- 技术栈：Vue 3 + Vite + TypeScript + vue-router（hash 模式），纯静态，无后端
- 数据：`src/data/hospitals.json`（每院 1 条，约 40 字段）+ `meta.json`（汇总）
- 部署：GitHub Pages（或 Cloudflare Pages / Netlify），支持访问码与报告下载码

## 页面

| 路由 | 页面 | 说明 |
|---|---|---|
| `/#/` | 总览 | 6 项 KPI、评级分布、托管结构、地市费用池 TOP10、重点标的 |
| `/#/hospitals` | 医院库 | 搜索 + 地市/县区/等级/托管状态/评级筛选 + 排序 + 导出 CSV，筛选条件写入 URL |
| `/#/hospital/:id` | 医院详情 | 基本情况、能源系统、已做改造、能源审计、托管现状、**可托管边界表**、评分、建议、来源，可下载 docx 报告 |
| `/#/cities` | 地市概览 | 18 个地市卡片，点击下钻 |
| `/#/pipeline` | 窗口雷达 | P0—P4 分层，按可介入时点排序 |
| `/#/expiry` | 到期日历 | 已签约医院合同到期年份时间轴 |
| `/#/about` | 口径与说明 | 模型、评分、可信度、免责 |

## 本地运行

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm build        # 产物在 dist/
pnpm preview
```

## 配置访问码

访问码与报告下载码都是「密码 → SHA-256 → 前端比对」，不传明文。

```bash
node scripts/hash.mjs 你的密码
# 输出 VITE_SITE_PASS_HASH / VITE_REPORT_CODE_HASH
```

在项目根目录新建 `.env`：

```ini
VITE_SITE_PASS_HASH=第 1 行输出的哈希
VITE_REPORT_CODE_HASH=第 2 行输出的哈希
```

- 不配置 `VITE_SITE_PASS_HASH` → 站点不设访问码（仅适合本地预览）
- 不配置 `VITE_REPORT_CODE_HASH` → 报告下载不校验下载码

> 说明：前端访问码只是**弱门禁**（源码里能看到哈希，懂技术的人可以绕过）。真正的私有访问请用
> **Cloudflare Access**（免费版支持 50 用户，邮箱验证码登录）或 Netlify / Vercel 的 Password Protection。
> 最稳的组合：GitHub 仓库私有 + Cloudflare Pages 私有部署 + Cloudflare Access。

## 更新数据

数据唯一入口是 Excel 工作簿，`工具/` 目录下的脚本负责导出：

```bash
# 在仓库上一级目录（含 工具/ 与 web/ 的工作区）执行
cd 工具
python export_json.py        # 生成 web/data/hospitals.json、meta.json
python export_json.py && python build_prototype.py
```

把生成的 `web/data/*.json` 复制到本仓库 `src/data/`，重新构建即可。

字段字典见 `src/types.ts`。

## 报告文件

`public/reports/<医院id>.docx`，与 `hospitals.json` 的 `id` 一一对应。
把导出的 122 份报告重命名为 id 后放入该目录（构建时会原样拷到 `dist/reports/`）。

## 部署到 GitHub Pages

1. 新建仓库，推送本目录
2. Settings → Pages → Source 选 **GitHub Actions**
3. 在 Settings → Secrets and variables → Actions 添加 `VITE_SITE_PASS_HASH`、`VITE_REPORT_CODE_HASH`
4. push 到 `main`，`.github/workflows/deploy.yml` 自动构建并发布

若部署在子路径（`https://user.github.io/repo/`），`vite.config.ts` 的 `base: './'` 已适配，无需修改。

## 目录结构

```
src/
├── main.ts / router.ts / App.vue / styles.css
├── data.ts            # 数据入口与工具函数
├── types.ts           # 字段字典
├── data/              # hospitals.json / meta.json
└── views/             # Home / List / Detail / Cities / Pipeline / Expiry / About
public/
├── favicon.svg
└── reports/           # 122 份 docx（可选）
```

## 数据口径

能源费用 = 计费面积 ×（电耗强度×0.68 + 气耗强度×3.60 + 水 4.60）；托管标的额 = 能源费用 × 1.15。
评分 100 分 = 规模 25 + 费用体量 20 + 可介入性 20 + 付费能力 15 + 系统可节能性 10 + 政策环境 10。
**测算值不等于医院账单**，投标前须以能源审计与 12 个月账单复核。

## License

代码 MIT；数据 CC BY-NC 4.0（仅限非商业研究使用，转载需注明来源）。
