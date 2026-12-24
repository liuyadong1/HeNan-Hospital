// 采购意向（合同能源管理采购计划）专项扫描
// 背景：2026-12-24 增补。河南省政府采购网的采购意向标题通常只有「XX医院2027年X月政府采购意向」，
// 不含能源关键词，按标题搜不到；需按列表翻页 + 打开正文，用内容关键词判断是否涉及能源托管/合同能源管理/能源审计/方案。
// 来源：河南省政府采购网「采购意向」列表 channelCode=9102（bz=1 省级 / bz=2 市县级），正文为 $.get 加载的静态 htm。
import https from 'node:https'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const HOSPITALS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'hospitals.json'), 'utf8'))
const META = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'meta.json'), 'utf8'))
const CITY_NAMES = (META.cities || []).map(c => c.city)

const ENERGY_CONTENT = /合同能源管理|能源费用托管|能源托管|能源审计|节能改造|节能诊断|节能技改|能源管理|综合能源|地源热泵|能源站|光伏|锅炉改造|中央空调改造|空调节能|供热改造|供冷|绿色低碳|能源费用/
const HOSP = /(医院|卫生院|妇幼保健|医疗中心|疾病预防控制中心|卫生服务中心)/

function get(url, timeout = 20000) {
  return new Promise(resolve => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Accept-Encoding': 'identity'
      }
    }, res => {
      if (res.statusCode !== 200) { res.resume(); return resolve('') }
      const c = []; res.on('data', x => c.push(x)); res.on('end', () => resolve(Buffer.concat(c).toString('utf8')))
    })
    req.on('error', () => resolve(''))
    req.on('timeout', () => { req.destroy(); resolve('') })
    req.setTimeout(timeout)
  })
}

function stripHtml(s) {
  return (s || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#\d+;/g, ' ').replace(/\s+/g, ' ').trim()
}

function parseList(html) {
  const out = []
  const re = /<a href="\/henan\/content\?infoId=(\d+)&(?:amp;)?channelCode=([^"]+)">([\s\S]*?)<\/a>([\s\S]{0,420}?)<\/li>/g
  let m
  while ((m = re.exec(html))) {
    const title = m[3].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    const dm = m[4].match(/(20\d{2}-\d{2}-\d{2}) \d{2}:\d{2}/)
    const bm = m[4].match(/发布机构：<span[^>]*>([^<]+)<\/span>/)
    out.push({ id: m[1], ch: m[2], title, date: dm ? dm[1] : '', org: bm ? bm[1].trim() : '' })
  }
  return out
}

function beijingToday() {
  return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
}

// 用医院台账匹配采购人：标题里包含哪家医院（name 或 alias）
function matchHospital(title) {
  let best = null
  for (const h of HOSPITALS) {
    const names = [h.name, h.alias].filter(Boolean)
    for (const n of names) {
      if (n.length >= 4 && title.includes(n)) {
        if (!best || n.length > best.len) best = { h, len: n.length }
      }
    }
  }
  if (best) return { buyer: best.h.name, region: best.h.city, county: best.h.county || '' }
  const bm = title.match(/([\u4e00-\u9fa5]{2,16}(?:医院|卫生院|妇幼保健院|妇幼保健计划生育服务中心|医疗中心|疾病预防控制中心))/)
  // 地区回退：标题里含哪个地市名
  let region = ''
  for (const c of CITY_NAMES) { if (title.includes(c.replace(/市$/, ''))) { region = c; break } }
  return { buyer: bm ? bm[1] : '', region, county: '' }
}

export async function scanIntents({ days = 30, maxPages = 50, verbose = false } = {}) {
  const cutoff = new Date(Date.parse(beijingToday()) - days * 864e5).toISOString().slice(0, 10)
  const all = new Map()
  let pages = 0
  // 市县级(bz=2) + 省级(bz=1)
  for (const bz of [2, 1]) {
    for (let page = 1; page <= maxPages; page++) {
      const h = await get(`https://zfcg.henan.gov.cn/henan/list2?channelCode=9102&pageNo=${page}&pageSize=16&bz=${bz}&gglx=0`)
      if (!h) break
      const items = parseList(h)
      pages++
      if (!items.length) break
      for (const it of items) if (!all.has(it.id)) all.set(it.id, it)
      const last = items[items.length - 1]
      if (last.date && last.date < cutoff) break
    }
  }
  const hospitalItems = [...all.values()].filter(x => HOSP.test(x.title) && /(采购意向|采购计划|采购需求)/.test(x.title))
  const hits = []
  let checked = 0
  let detailErr = 0
  for (const it of hospitalItems) {
    const page = await get(`https://zfcg.henan.gov.cn/henan/content?infoId=${it.id}&channelCode=${it.ch}`)
    let body = ''
    if (page) {
      const mm = page.match(/\$\.get\("([^"]+)"/)
      if (mm) {
        const u = mm[1].startsWith('http') ? mm[1] : 'https://zfcg.henan.gov.cn' + mm[1]
        body = await get(u)
      }
    }
    checked++
    if (!body) { detailErr++; continue }
    const text = stripHtml(body)
    const em = text.match(ENERGY_CONTENT)
    if (!em) continue
    const i = text.indexOf(em[0])
    const snippet = text.slice(Math.max(0, i - 70), i + 120)
    // 预算：优先正文「预算金额」「采购预算」，否则 —
    let budget = '—'
    const bm = text.match(/(?:预算金额|采购预算|预算总额|项目预算)[：:]\s*([0-9,.，]+\s*(?:万元|元))/)
    if (bm) budget = bm[1].replace(/\s+/g, '')
    // 期望采购时间
    let when = ''
    const wm = text.match(/(?:预计采购时间|采购时间|预计采购日期)[：:]\s*([^。；;]{2,30})/)
    if (wm) when = wm[1].replace(/\s+/g, ' ').trim()
    // 表格型采购意向：预算金额与采购时间在同一行（如「4,073.42 2027年1月」）
    if (budget === '—' || !when) {
      const tbm = text.match(/([0-9][0-9,]*(?:\.[0-9]+)?)\s+(20\d{2}年\s?\d{1,2}(?:至\d{1,2})?月)/)
      if (tbm) {
        if (budget === '—') budget = tbm[1] + ' 万元'
        if (!when) when = tbm[2]
      }
    }
    const mh = matchHospital(it.title)
    const buyer = mh.buyer || it.org || ''
    // 用发布机构再校正地区（如标题未含医院全称）
    let region = mh.region
    if (!region && it.org) { const r2 = matchHospital(it.org); region = r2.region }
    const tags = ['自动抓取', '待复核', '采购意向']
    if (/合同能源管理/.test(text)) tags.push('合同能源管理')
    if (/能源审计/.test(text)) tags.push('能源审计')
    if (/方案编制|方案设计|方案征询|实施方案/.test(text)) tags.push('方案')
    hits.push({
      id: 'intent-' + it.id,
      date: it.date,
      type: '采购意向',
      title: it.title,
      buyer,
      region: region || '河南省',
      county: mh.county || '',
      budget,
      term: '—',
      source: '河南省政府采购网（采购意向）',
      url: `https://zfcg.henan.gov.cn/henan/content?infoId=${it.id}&channelCode=${it.ch}`,
      tags,
      status: '待人工复核',
      note: `采购意向内容命中「${em[0]}」${when ? '；预计采购时间：' + when : ''}：${snippet}`
    })
    if (verbose) console.log('  [intent-hit]', it.date, it.title.slice(0, 40), '→', em[0])
  }
  if (verbose) console.log(`  [intent] 列表 ${pages} 页 / ${all.size} 条；医院采购意向 ${hospitalItems.length} 条；已读正文 ${checked}（失败 ${detailErr}）；命中 ${hits.length}`)
  return { items: hits, stats: { pages, total: all.size, hospital: hospitalItems.length, checked, err: detailErr, hits: hits.length } }
}
