# 河南省医院能源托管市场地图 · 可查询站点

把 122 家医院的能源托管底稿变成一个可搜索、可筛选、可分享链接的内部查询站。

**线上地址**：<https://liuyadong1.github.io/HeNan-Hospital/>

## 当前部署方式（2026-12-02 实际状态）

| 项 | 说明 |
|---|---|
| 仓库 | `liuyadong1/HeNan-Hospital`（Public） |
| 源码 | `main` 分支，30 个文件（源码 + 数据），**不含** `public/reports` 与 `.github/workflows` |
| 构建产物 | `gh-pages` 分支（11 个文件），Pages 从此分支发布（Deploy from a branch → `gh-pages` / `/`） |
| 报告 docx | 未上传（公开仓库下会把 122 份内部报告公开）；本地 `public/reports/` 保留 |
| 自动部署 | 暂用「本地构建 + 推送 gh-pages」；`.github/workflows/deploy.yml` 已写好但未推送，因 Token 需 `workflow` 权限 |

> 若之后想改成 GitHub Actions 自动构建，二选一：
> ① 重新生成带 `repo` + `workflow` 权限的 Token，推送 `.github/workflows/deploy.yml`，并把 Pages 来源改为 GitHub Actions；
> ② 在 GitHub 网页上手动新建 `.github/workflows/deploy.yml` 并粘贴文件内容（网页提交不需要额外权限）。

## 更新数据

```powershell
# 改完 Excel → 重新导出 JSON → 复制到 src/data
cd 工具
python export_json.py
Copy-Item ..\web\data\hospitals.json ..\henan-energy-map\src\data\hospitals.json -Force
Copy-Item ..\web\data\meta.json      ..\henan-energy-map\src\data\meta.json -Force

# 重新构建并发布（会提示输入 Token）
powershell -ExecutionPolicy Bypass -File 工具\update_and_publish.ps1
```


## 页面

| 路由 | 页面 | 说明 |
|---|---|---|
| `/#/` | 总览 | KPI、评级分布、托管结构、地市费用池 TOP10、重点标的 |
| `/#/hospitals` | 医院库 | 搜索 + 5 维筛选 + 排序 + 导出 CSV，条件写入 URL |
| `/#/map` | **地图** | 河南 18 地市分级着色（可开发池 / 能源费用 / 医院数可切换）+ 气泡大小=医院数，点击下钻 |
| `/#/tenders` | **招投标** | 公告台账（招标/意向/中标/终止/合同），近 14 天高亮，支持关键词与地市筛选 |
| `/#/hospital/:id` | 医院详情 | 11 章内容 + 可托管边界表 + 评分 |
| `/#/cities` | 地市概览 | 18 张卡片，点击下钻 |
| `/#/pipeline` | 窗口雷达 | P0—P4 分层 |
| `/#/expiry` | 到期日历 | 合同到期年份 |
| `/#/about` | 口径与说明 | 模型、评分、可信度、免责 |

## 招投标监控（每日）

```bash
node tools/tender_watch.mjs          # 抓取 + 合并 + 生成日报
node tools/tender_watch.mjs --dry    # 只看结果不写文件
```

- 输出：`src/data/tenders.json`、`tools/out/digest.html`、`tools/out/digest.txt`
- 自动源：中国政府采购网搜索、Bing RSS。**政府站点多为动态页且有反爬，命中率不稳定**，脚本会如实记录日志。
- 保底：日报固定附「人工复核清单」（6 个预填关键词的检索入口）+「近期开标/到期节点」，所以即使当日 0 命中，邮件仍有价值。

### 每日自动运行 + 发邮件

`.github/workflows/tender-watch.yml`：每天 08:30（北京时间）抓取 → 提交 `tenders.json` → 构建并发布 `gh-pages` → 发邮件。

需要在仓库 `Settings → Secrets and variables → Actions` 配置：

| Secret | 说明 |
|---|---|
| `SMTP_HOST` | 如 `smtp.qq.com`、`smtp.163.com` |
| `SMTP_PORT` | `465`（SSL）或 `587`（STARTTLS） |
| `SMTP_SECURE` | `true` / `false` |
| `SMTP_USER` | 发件邮箱 |
| `SMTP_PASS` | 邮箱**授权码**（非登录密码） |
| `MAIL_TO` | 收件人，多个用逗号分隔 |

> 该 workflow 文件含 `.github/workflows/`，推送它需要 Token 具备 `workflow` 权限；
> 也可以在 GitHub 网页 `Add file → Create new file` 里粘贴内容创建，网页提交不受此限制。

### 本机也能发（不依赖 Actions）

```powershell
powershell -ExecutionPolicy Bypass -File 工具\发日报.ps1
```

首次运行会生成 `工具\邮件配置.txt` 模板，填好 SMTP 与收件人后再运行一次即可。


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
