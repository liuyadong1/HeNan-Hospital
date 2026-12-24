#!/usr/bin/env node
// 招投标监控 v2
// 结构：多源自动抓取（任一源成功即入库） + 每日人工复核清单 + 合同/开标节点提醒
// 输出：src/data/tenders.json、tools/out/digest.html、tools/out/digest.txt
// 用法： node tools/tender_watch.mjs [--dry]
import fs from 'node:fs'
import path from 'node:path'
import https from 'node:https'
import http from 'node:http'

const ROOT = path.resolve(import.meta.dirname, '..')
const DATA = path.join(ROOT, 'src', 'data', 'tenders.json')
const OUT = path.join(ROOT, 'tools', 'out')
const DRY = process.argv.includes('--dry')

const CITY_NAMES = ['郑州', '开封', '洛阳', '平顶山', '安阳', '鹤壁', '新乡', '焦作', '濮阳',
  '许昌', '漯河', '三门峡', '南阳', '商丘', '信阳', '周口', '驻马店', '济源']

const MUST_HOSPITAL = /医院|卫生院|医疗中心|妇幼保健|疾病预防|卫生服务/
const MUST_ENERGY = /托管|合同能源管理|能源费用|节能改造|能源审计|节能诊断|节能评估|能源评估|能源管理|综合能源|地源热泵|能源站|光伏|低碳|方案编制|方案设计|方案征询|方案征集|能源方案|节能方案/

// 人工复核入口（邮件里直接给可点链接）
const CHECK_LINKS = [
  ['中国政府采购网 · 医院+能源托管', 'https://search.ccgp.gov.cn/bxsearch?searchtype=1&page_index=1&bidSort=0&pinMu=0&bidType=0&dbselect=bidx&kw=' + encodeURIComponent('医院 能源托管')],
  ['中国政府采购网 · 医院+合同能源管理', 'https://search.ccgp.gov.cn/bxsearch?searchtype=1&page_index=1&bidSort=0&pinMu=0&bidType=0&dbselect=bidx&kw=' + encodeURIComponent('医院 合同能源管理')],
  ['河南省政府采购网', 'https://zfcg.henan.gov.cn/'],
  ['河南省公共资源交易中心', 'https://hnsggzyjy.henan.gov.cn/'],
  ['郑州市公共资源交易中心', 'https://zzggzy.zhengzhou.gov.cn/'],
  ['中国招标投标公共服务平台', 'https://www.cebpubservice.com/']
]

function fetchUrl(url, redirects = 0) {
  return new Promise(resolve => {
    const u = new URL(url)
    const mod = u.protocol === 'https:' ? https : http
    const req = mod.request({
      hostname: u.hostname, path: u.pathname + u.search, method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/rss+xml,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Accept-Encoding': 'identity'
      },
      rejectUnauthorized: false,
      minVersion: 'TLSv1',
      timeout: 20000
    }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects < 5) {
        res.resume()
        return resolve(fetchUrl(new URL(res.headers.location, u).href, redirects + 1))
      }
      let d = ''
      res.setEncoding('utf8')
      res.on('data', c => { if (d.length < 400000) d += c })
      res.on('end', () => resolve({ status: res.statusCode, body: d }))
    })
    req.on('error', e => resolve({ status: 0, body: 'ERR ' + (e.code || e.message) }))
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }) })
    req.end()
  })
}

const strip = s => (s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()

const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h).toString(36) }

// 标题归一化：去 HTML、空白、标点与「公告/公示」类后缀，用于跨来源去重
function normTitle(s) {
  return (s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\s【】\[\]（）()「」『』《》·、，,。.:：\-—_]/g, '')
    .replace(/(公开招标公告|招标公告|中标公告|成交公告|结果公告|采购公告|更正公告|终止公告|变更公告|结果公示|中标结果公示|公告|公示)$/g, '')
}

function toDate(s) {
  const d = new Date(s)
  if (isNaN(d.getTime())) return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
  return new Date(d.getTime() + 8 * 3600e3).toISOString().slice(0, 10)
}

const inferType = t =>
  /终止|废标|流标|暂停/.test(t) ? '终止' :
  /中标|成交|结果公告|中选/.test(t) ? '中标' :
  /意向/.test(t) ? '采购意向' :
  /合同公告|合同公示|已签约/.test(t) ? '合同' :
  /招标|采购公告|询价|磋商|比选|遴选/.test(t) ? '招标' : '其他'

const inferRegion = t => {
  for (const c of CITY_NAMES) if (t.includes(c)) return c + '市'
  return '河南省'
}
const inferBuyer = t => {
  const m = t.match(/([\u4e00-\u9fa5]{2,14}(?:医院|卫生院|医疗中心|妇幼保健院))/)
  return m ? m[1] : ''
}

// ---------- 源适配器 ----------
async function srcCcgp() {
  const out = []
  const kws = ['医院 能源托管', '医院 合同能源管理', '医院 节能改造']
  for (const kw of kws) {
    const url = 'https://search.ccgp.gov.cn/bxsearch?searchtype=1&page_index=1&bidSort=0&pinMu=0&bidType=0&dbselect=bidx&kw=' +
      encodeURIComponent(kw) + '&start_time=' + new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10) +
      '&end_time=' + new Date().toISOString().slice(0, 10) + '&timeType=6&displayZone=&zoneId=&pppStatus=0&agentName='
    const r = await fetchUrl(url)
    if (r.status !== 200) { out.push({ src: 'ccgp', kw, status: r.status, n: 0 }); continue }
    const anchors = [...r.body.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([^<]{8,120})<\/a>/g)]
      .filter(m => MUST_HOSPITAL.test(m[2]) && MUST_ENERGY.test(m[2]))
    for (const a of anchors) out.push({ href: a[1], title: strip(a[2]), date: toDate('') })
    out.push({ src: 'ccgp', kw, status: 200, n: anchors.length })
  }
  return out
}

async function srcBing() {
  const out = []
  for (const q of ['河南 医院 合同能源管理 中标', '河南 医院 能源托管 招标']) {
    const r = await fetchUrl('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&format=rss&mkt=zh-CN&count=30')
    if (r.status !== 200) { out.push({ src: 'bing', q, status: r.status, n: 0 }); continue }
    const items = [...r.body.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => ({
      title: strip((m[1].match(/<title>([\s\S]*?)<\/title>/) || [])[1]),
      link: strip((m[1].match(/<link>([\s\S]*?)<\/link>/) || [])[1]),
      date: strip((m[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1])
    })).filter(i => MUST_HOSPITAL.test(i.title) && MUST_ENERGY.test(i.title) &&
      /(gov\.cn|ccgp|ggzy|zfcg|chinabidding|cebpub)/.test(i.link))
    items.forEach(i => out.push({ href: i.link, title: i.title, date: toDate(i.date) }))
    out.push({ src: 'bing', q, status: 200, n: items.length })
  }
  return out
}

// ---------- 主流程 ----------
async function main() {
  const existing = JSON.parse(fs.readFileSync(DATA, 'utf8'))
  const seenUrl = new Set(existing.map(t => t.url))
  // 2026-12-21 修复：原来用「标题归一化 + 类型」去重，导致「废标后重新招标」的同名公告
  // （标题相同、URL/日期不同）被当成重复丢掉。改为「URL 相同，或 同名同类型且公告日期相差 ≤2 天」才算重复。
  const seenKD = new Map() // normTitle|type -> [date,...]
  const addKD = (title, type, date) => {
    const k = normTitle(title) + '|' + (type || '')
    if (!seenKD.has(k)) seenKD.set(k, [])
    seenKD.get(k).push(date || '')
  }
  existing.forEach(t => addKD(t.title, t.type, t.date))
  const dayDiff = (a, b) => {
    if (!a || !b) return 0
    const ta = new Date(a).getTime(), tb = new Date(b).getTime()
    if (isNaN(ta) || isNaN(tb)) return 0
    return Math.abs(ta - tb) / 864e5
  }
  const isDup = (href, title, type, date) => {
    if (seenUrl.has(href)) return true
    const arr = seenKD.get(normTitle(title) + '|' + (type || '')) || []
    return arr.some(d => dayDiff(d, date) <= 2)
  }
  const remember = (href, title, type, date) => { seenUrl.add(href); addKD(title, type, date) }
  const runLog = []
  const found = []

  // Playwright 源（USE_PLAYWRIGHT=1 时启用；不可用则自动跳过）
  if (process.env.USE_PLAYWRIGHT === '1') {
    try {
      const { runPlaywright } = await import('./pw_sources.mjs')
      const { items, debug } = await runPlaywright()
      ;(debug.targets || []).forEach(t => {
        runLog.push(`浏览器 · ${t.name || t.target} ${t.query || ''} → HTTP ${t.status || '-'}，解析 ${t.rows || 0} 条，命中 ${t.kept || 0}${t.err ? '｜错误：' + t.err : ''}`)
      })
      if (debug.error) runLog.push('浏览器 · ' + debug.error)
      for (const raw of items) {
        const it = { ...raw, href: raw.href || raw.link, title: (raw.title || '').replace(/<[^>]+>/g, '').trim() }
        if (!it.href || !it.title) continue
        const _ty = inferType(it.title)
        const date = /^20\d{2}-\d{2}-\d{2}$/.test(it.date || '') ? it.date : toDate('')
        if (isDup(it.href, it.title, _ty, date)) continue
        remember(it.href, it.title, _ty, date)
        found.push({
          id: 'auto-' + hash(it.href),
          date,
          type: inferType(it.title),
          title: it.title,
          buyer: it.buyer || inferBuyer(it.title),
          region: it.region || inferRegion(it.title),
          county: '',
          budget: '—',
          term: '—',
          source: it.source,
          url: it.href,
          tags: ['自动抓取', '待复核'],
          status: '待人工复核',
          note: ''
        })
      }
    } catch (e) {
      runLog.push('浏览器源异常：' + (e.stack || e.message))
    }
  }

  for (const [name, fn] of [['中国政府采购网', srcCcgp], ['Bing 检索', srcBing]]) {
    try {
      const res = await fn()
      const stats = res.filter(x => x.src)
      stats.forEach(s => runLog.push(`${name} · ${s.kw || s.q} → HTTP ${s.status}，解析 ${s.n} 条`))
      for (const it of res.filter(x => x.href && x.title)) {
        const _ty2 = inferType(it.title)
        if (isDup(it.href, it.title, _ty2, it.date)) continue
        remember(it.href, it.title, _ty2, it.date)
        found.push({
          id: 'auto-' + hash(it.href),
          date: it.date,
          type: inferType(it.title),
          title: it.title,
          buyer: inferBuyer(it.title),
          region: inferRegion(it.title),
          county: '',
          budget: '—',
          term: '—',
          source: name,
          url: it.href,
          tags: ['自动抓取', '待复核'],
          status: '待人工复核',
          note: ''
        })
      }
    } catch (e) {
      runLog.push(`${name} 异常：${e.message}`)
    }
  }

  // ---------- 采购意向（合同能源管理采购计划）内容扫描 ----------
  // 2026-12-24 新增：标题只写「XX医院2027年X月政府采购意向」，不含能源关键词；按列表翻页 + 读正文匹配。
  // 轻量 HTTP，不走浏览器，约 1—2 分钟（30 天窗口）。
  try {
    const { scanIntents } = await import('./intent_scan.mjs')
    const { items: intentItems, stats: is } = await scanIntents({ days: 30, verbose: false })
    let kept = 0
    for (const raw of intentItems) {
      const it = { ...raw, href: raw.url }
      if (!it.href || !it.title) continue
      const _tyi = '采购意向'
      if (isDup(it.href, it.title, _tyi, it.date)) continue
      remember(it.href, it.title, _tyi, it.date)
      found.push(it)
      kept++
    }
    runLog.push(`采购意向扫描（省网 channelCode=9102，近30天）→ 列表 ${is.pages} 页 / ${is.total} 条，医院 ${is.hospital} 条，读正文 ${is.checked}（失败 ${is.err}），命中 ${is.hits}，入库 ${kept}`)
  } catch (e) {
    runLog.push('采购意向扫描异常：' + e.message.slice(0, 160))
  }

  // ---------- 全国公共资源交易平台定向扫描（覆盖 18 地市交易中心：能源审计 / 方案 / 合同能源管理） ----------
  // 2026-12-24 新增：有的地市（平顶山、焦作等）只在本地交易中心发「能源审计/方案编制」公告，省网标题搜不到。
  try {
    const { scanGgzy } = await import('./ggzy_scan.mjs')
    const { items: ggItems, stats: gs } = await scanGgzy({ days: 90, maxPages: 3 })
    let kept = 0
    for (const raw of ggItems) {
      const it = { ...raw, href: raw.url }
      if (!it.href || !it.title || !it.date) continue
      if (isDup(it.href, it.title, it.type, it.date)) continue
      remember(it.href, it.title, it.type, it.date)
      found.push(it)
      kept++
    }
    runLog.push(`全国公共资源交易平台定向扫描（近90天，18地市）→ 请求 ${gs.reqs} 次，河南医院命中 ${gs.hits}，入库 ${kept}`)
  } catch (e) {
    runLog.push('全国公共资源交易平台扫描异常：' + e.message.slice(0, 160))
  }

  const merged = [...found, ...existing].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 300)
  console.log(runLog.join('\n'))
  console.log(`新增 ${found.length} 条，合并后 ${merged.length} 条`)

  // ---- 状态联动：废标/终止 ↔ 招标（同名项目）----
  // 2026-12-21 新增：废标后重新招标时，旧招标自动置「已废标」，新招标备注「重新招标」。
  let statusChanged = 0
  {
    const byName = new Map()
    for (const t of merged) {
      const k = normTitle(t.title)
      if (!k) continue
      if (!byName.has(k)) byName.set(k, [])
      byName.get(k).push(t)
    }
    // 2026-12-24：招标 → 中标/合同 联动（已定标的不再算「进行中」）
    for (const arr of byName.values()) {
      const wins = arr.filter(x => x.type === '中标' || x.type === '合同').sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      if (!wins.length) continue
      for (const t of arr) {
        if (t.type !== '招标') continue
        const later = wins.filter(x => (x.date || '') > (t.date || ''))
        if (!later.length) continue
        if (/已废标|已终止|已流标/.test(t.status || '')) continue
        if (!/已中标|已成交|已定标|已签|履约/.test(t.status || '')) {
          t.status = later[0].type === '合同' ? '已签合同（' + later[0].date + '）' : '已中标（' + later[0].date + '）'
          statusChanged++
        }
      }
    }
    for (const arr of byName.values()) {
      const terms = arr.filter(x => x.type === '终止').sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      if (!terms.length) continue
      for (const t of arr) {
        if (t.type !== '招标') continue
        const later = terms.filter(x => (x.date || '') >= (t.date || ''))
        if (!later.length) continue
        if (!/^已废标/.test(t.status || '')) {
          t.status = '已废标（' + later[0].date + '）'
          statusChanged++
        }
      }
      for (const term of terms) {
        const prev = arr.filter(x => x.type === '招标' && (x.date || '') < (term.date || ''))
        const next = arr.filter(x => x.type === '招标' && (x.date || '') > (term.date || ''))
        if (!next.length) continue
        if (!/重新招标|二次/.test(term.status || '')) {
          term.status = '已废标；已重新招标（' + next[0].date + '）'
          statusChanged++
        }
        for (const nx of next) {
          if (!/重新招标/.test(nx.note || '')) {
            nx.note = (nx.note ? nx.note + '；' : '') + '废标后重新招标（首次招标 ' + (prev[0] ? prev[0].date : term.date) + '）'
            statusChanged++
          }
        }
      }
    }
  }
  if (statusChanged) console.log(`状态联动：${statusChanged} 处`)

  if (!DRY && (found.length || statusChanged)) fs.writeFileSync(DATA, JSON.stringify(merged, null, 2) + '\n', 'utf8')

  // 近期节点：状态含开标/到期/临近，且日期在 60 天内（从 merged 取，含本次新增）
  const horizon = Date.now() + 60 * 864e5
  const upcoming = merged
    .filter(t => /开标|到期|临近|截止|履约/.test(t.status || ''))
    .filter(t => {
      const m = (t.status + ' ' + t.note).match(/20\d{2}-\d{2}-\d{2}/g)
      if (!m) return true
      return m.some(d => new Date(d).getTime() <= horizon)
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 8)

  fs.mkdirSync(OUT, { recursive: true })
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
  // 近 7 天公告（按公告日期，不依赖“本次新增”，云端只整理时也有内容）
  const since7 = new Date(Date.now() + 8 * 3600e3 - 6 * 864e5).toISOString().slice(0, 10)
  const recent7 = merged
    .filter(t => t.date && t.date >= since7)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 10)
  // 2026-12-24：采购计划（采购意向）/ 能源审计 / 方案 —— 近 60 天独立成块，便于查看
  const since60 = new Date(Date.now() + 8 * 3600e3 - 59 * 864e5).toISOString().slice(0, 10)
  const planAudit = merged
    .filter(t => t.date && t.date >= since60 && (t.type === '采购意向' || /审计|方案|征询|诊断/.test(t.title || '')))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 10)

  const txt = [
    `河南医院能源托管 · 招投标日报 ${today}`,
    `本次新增：${found.length} 条　近7天公告：${recent7.length} 条　累计台账：${merged.length} 条`,
    '',
    found.length ? '【本次新增】' : '【本次新增】无（今日抓取未命中新公告；本机抓取结果已并入台账，见下方“近7天公告”）',
    ...found.map(t => `  · [${t.type}] ${t.title}\n    ${t.url}`),
    '',
    '【近7天公告】',
    ...(recent7.length
      ? recent7.map(t => `  · ${t.date} [${t.type}] ${t.title}\n    ${t.url}`)
      : ['  · 近7天无公告']),
    '',
    '【采购计划 / 能源审计 / 方案（近60天）】',
    ...(planAudit.length
      ? planAudit.map(t => `  · ${t.date} [${t.type}] ${t.title}\n    ${t.url}`)
      : ['  · 近60天未命中（采购意向按正文关键词扫描）']),
    '',
    '【今日人工复核清单】',
    ...CHECK_LINKS.map(([n, u]) => `  · ${n}\n    ${u}`),
    '',
    '【近期节点】',
    ...upcoming.map(t => `  · ${t.date} [${t.type}] ${t.title} — ${t.status}`),
    '',
    '【抓取日志】',
    ...runLog
  ].join('\n')
  fs.writeFileSync(path.join(OUT, 'digest.txt'), txt, 'utf8')

  const html = `<div style="font-family:'Microsoft YaHei',sans-serif;max-width:760px;color:#1B2433">
  <h2 style="color:#1F3864;margin:0 0 4px">河南医院能源托管 · 招投标日报</h2>
  <div style="color:#6B7785;font-size:13px">${today}　本次新增 <b>${found.length}</b> 条　近7天公告 <b>${recent7.length}</b> 条　台账累计 ${merged.length} 条</div>

  <h3 style="color:#1F3864;font-size:15px;margin:18px 0 6px">一、本次新增</h3>
  ${found.length
      ? `<table cellpadding="7" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px">
        <tr style="background:#EDF1F8;color:#1F3864"><th align="left">日期</th><th align="left">类型</th><th align="left">标题</th></tr>
        ${found.map(t => `<tr style="border-bottom:1px solid #EEF1F5"><td>${t.date}</td><td>${t.type}</td>
          <td><a href="${t.url}" style="color:#2E5FA3">${t.title}</a></td></tr>`).join('')}
      </table>`
      : `<div style="color:#6B7785;font-size:13px;background:#F8FAFD;border:1px solid #E3E8EF;border-radius:8px;padding:10px 12px">
          今日未自动命中新公告。政府招标站点普遍为动态页面且有反爬，建议用下方入口人工复核（约 2 分钟）。</div>`}

  <h3 style="color:#1F3864;font-size:15px;margin:18px 0 6px">二、近 7 天公告</h3>
  ${recent7.length
      ? `<table cellpadding="7" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px">
        <tr style="background:#EDF1F8;color:#1F3864"><th align="left">日期</th><th align="left">类型</th><th align="left">地区</th><th align="left">标题</th></tr>
        ${recent7.map(t => `<tr style="border-bottom:1px solid #EEF1F5"><td>${t.date}</td><td>${t.type}</td><td>${t.region || ''}</td>
          <td><a href="${t.url}" style="color:#2E5FA3">${t.title}</a></td></tr>`).join('')}
      </table>`
      : `<div style="color:#6B7785;font-size:13px">近 7 天无公告。</div>`}

  <h3 style="color:#1F3864;font-size:15px;margin:18px 0 6px">二·补、采购计划 / 能源审计 / 方案（近 60 天）</h3>
  ${planAudit.length
      ? `<table cellpadding="7" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px">
        <tr style="background:#EDF1F8;color:#1F3864"><th align="left">日期</th><th align="left">类型</th><th align="left">标题</th></tr>
        ${planAudit.map(t => `<tr style="border-bottom:1px solid #EEF1F5"><td>${t.date}</td><td>${t.type}</td>
          <td><a href="${t.url}" style="color:#2E5FA3">${t.title}</a></td></tr>`).join('')}
      </table>`
      : `<div style="color:#6B7785;font-size:13px">近 60 天未命中采购意向/能源审计/方案类公告（采购意向按正文关键词扫描）。</div>`}

  <h3 style="color:#1F3864;font-size:15px;margin:18px 0 6px">三、人工复核入口（已预填关键词）</h3>
  <ul style="font-size:13px;line-height:1.9;padding-left:18px">
    ${CHECK_LINKS.map(([n, u]) => `<li><a href="${u}" style="color:#2E5FA3">${n}</a></li>`).join('')}
  </ul>

  <h3 style="color:#1F3864;font-size:15px;margin:18px 0 6px">四、近期节点</h3>
  ${upcoming.length ? `<ul style="font-size:13px;line-height:1.8;padding-left:18px">
    ${upcoming.map(t => `<li><b>${t.date}</b> [${t.type}] ${t.title} — ${t.status}</li>`).join('')}
  </ul>` : `<div style="color:#6B7785;font-size:13px">暂无 60 天内的开标/到期节点。</div>`}

  <h3 style="color:#1F3864;font-size:15px;margin:18px 0 6px">五、抓取日志</h3>
  <pre style="font-size:12px;color:#6B7785;white-space:pre-wrap;background:#F8FAFD;border:1px solid #E3E8EF;border-radius:8px;padding:10px">${runLog.join('\n')}</pre>

  <p style="color:#8A95A3;font-size:12px;margin-top:16px">
    自动抓取结果需人工复核后转为正式台账。<br/>
    看板：<a href="https://liuyadong1.github.io/HeNan-Hospital/#/tenders" style="color:#2E5FA3">招投标看板</a>
  </p></div>`
  fs.writeFileSync(path.join(OUT, 'digest.html'), html, 'utf8')
  fs.writeFileSync(path.join(OUT, 'run.log'), runLog.join('\n') + `\n新增 ${found.length}\n`, 'utf8')
  process.exit(0)
}

main().catch(e => { console.error('运行失败:', e.message); process.exit(1) })
