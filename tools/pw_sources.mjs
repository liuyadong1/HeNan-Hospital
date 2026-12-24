// Playwright 源适配器 v2：
// 1) 中国政府采购网搜索（含诊断，失败时记录页面标题/长度/片段）
// 2) 河南省政府采购网站内搜索 + 逐条打开详情页取真实发布日期、采购人、地区
import fs from 'node:fs'
import path from 'node:path'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const MUST_HOSPITAL = /医院|卫生院|医疗中心|妇幼保健|疾病预防|卫生服务/
const MUST_ENERGY = /托管|合同能源管理|能源费用|节能改造|能源审计|节能诊断|节能评估|能源评估|能源管理|综合能源|地源热泵|能源站|光伏|低碳|方案编制|方案设计|方案征询|方案征集|能源方案|节能方案/
const CCGP_QUERIES = ['医院 能源托管', '医院 合同能源管理', '医院 能源费用托管', '医院 节能改造']

// 县/区 → 市 映射（取自本项目的医院台账）
function buildCountyMap() {
  const map = {}
  try {
    const p = path.resolve(import.meta.dirname, '..', 'src', 'data', 'hospitals.json')
    const list = JSON.parse(fs.readFileSync(p, 'utf8'))
    for (const h of list) {
      if (!h.county || !h.city) continue
      map[h.county] = h.city
      map[h.county.replace(/[市县区]$/, '')] = h.city
    }
  } catch {}
  return map
}

function ccgpUrl(kw) {
  const end = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
  const start = new Date(Date.now() - 30 * 864e5 + 8 * 3600e3).toISOString().slice(0, 10)
  return 'http://search.ccgp.gov.cn/bxsearch?searchtype=1&page_index=1&bidSort=0&pinMu=0&bidType=0&dbselect=bidx' +
    '&kw=' + encodeURIComponent(kw) + '&start_time=' + start + '&end_time=' + end +
    '&timeType=6&displayZone=&zoneId=&pppStatus=0&agentName='
}

const normDate = s => {
  const m = (s || '').match(/(20\d{2})[-/年.](\d{1,2})[-/月.](\d{1,2})/)
  if (!m) return ''
  return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`
}

const CLOUD_MODE = process.env.CLOUD_MODE === '1'

export async function runPlaywright() {
  const debug = { targets: [], items: [] }
  const countyMap = buildCountyMap()
  const regionOf = text => {
    for (const [county, city] of Object.entries(countyMap)) {
      if (county.length >= 2 && text.includes(county)) return city
    }
    const cities = ['郑州', '开封', '洛阳', '平顶山', '安阳', '鹤壁', '新乡', '焦作', '濮阳', '许昌', '漯河', '三门峡', '南阳', '商丘', '信阳', '周口', '驻马店', '济源']
    for (const c of cities) if (text.includes(c)) return c + '市'
    return '河南省'
  }

  let chromium
  try { ({ chromium } = await import('playwright')) } catch (e) {
    return { items: [], debug: { error: 'playwright 不可用：' + e.message } }
  }
  // 本地用已安装的 Edge（免下载浏览器）；云端留空用内置 Chromium
  const channel = (process.env.PLAYWRIGHT_CHANNEL || '').trim()
  const browser = await chromium.launch({
    headless: true,
    ...(channel ? { channel } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  })
  const ctx = await browser.newContext({
    userAgent: UA, locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true
  })

  // ---------- 源 1：中国政府采购网 ----------
  for (const kw of CCGP_QUERIES) {
    const page = await ctx.newPage()
    const rec = { target: 'ccgp', query: kw, status: '', rows: 0, kept: 0, err: '', title: '', htmlLen: 0 }
    try {
      const resp = await page.goto(ccgpUrl(kw), { waitUntil: 'domcontentloaded', timeout: 45000 })
      rec.status = resp ? resp.status() : 'no-response'
      await page.waitForTimeout(2000)
      rec.title = await page.title()
      rec.htmlLen = (await page.content()).length
      if (/频繁访问|访问过于频繁/.test(rec.title)) {
        rec.blocked = true
        debug.targets.push(rec)
        await page.close()
        break
      }
      let rows = []
      for (const sel of ['ul.vT-srch-result-list-bid > li', '.vT-srch-result-list li', 'ul.vT-srch-result-list-bid li']) {
        rows = await page.$$eval(sel, lis => lis.map(li => {
          const a = li.querySelector('a')
          return { title: (a?.innerText || '').trim(), href: a?.href || '', row: (li.innerText || '').replace(/\s+/g, ' ') }
        })).catch(() => [])
        if (rows.length) { rec.selector = sel; break }
      }
      if (!rows.length) {
        rec.snippet = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)
      }
      rec.rows = rows.length
      for (const r of rows) {
        const text = r.title + ' ' + r.row
        if (!MUST_HOSPITAL.test(text) || !MUST_ENERGY.test(text)) continue
        if (!r.href || !/^https?:/.test(r.href)) continue
        debug.items.push({
          href: r.href, title: r.title, date: normDate(r.row), buyer: '',
          region: regionOf(text), source: '中国政府采购网（浏览器）'
        })
        rec.kept++
      }
    } catch (e) { rec.err = e.message.slice(0, 160) }
    debug.targets.push(rec)
    await page.close()
  }

  // ---------- 源 2：河南省政府采购网 ----------
  {
    const page = await ctx.newPage()
    const rec = { target: 'henan-zfcg', query: '站内搜索 合同能源管理', status: '', rows: 0, kept: 0, err: '', detail: 0 }
    const candidates = []
    try {
      let resp = null
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          resp = await page.goto('https://zfcg.henan.gov.cn/', { waitUntil: 'commit', timeout: 60000 })
          break
        } catch (e) {
          rec.attempt = attempt
          if (attempt === 3) throw e
          await page.waitForTimeout(3000)
        }
      }
      rec.status = resp ? resp.status() : 'no-response'
      await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {})
      await page.waitForTimeout(2500)
      const HENAN_KW = [
        '医院 合同能源管理', '医院 能源托管', '医院 能源费用托管', '医院 节能改造',
        '医院 能源审计', '医院 综合能源', '医院 地源热泵', '医院 锅炉改造',
        '医院 能源站', '医院 空调节能', '医院 供冷', '医院 节能服务',
        '卫生院 节能', '妇幼保健院 能源', '医院 能源管理', '医院 绿色低碳',
        // 2026-12-24 增补：单关键词（省网搜索按标题子串匹配，带“医院”前缀会漏）
        '能源审计', '节能诊断', '节能评估', '能源评估', '合同能源管理', '能源托管',
        '能源费用托管', '能源管理', '综合能源', '节能改造', '能源方案', '节能方案',
        '方案编制', '方案设计', '方案征询', '方案征集'
      ]
      const linkSet = new Map()
      let searchTpl = null // 形如 /henan/search?ctk=xxx&q=__Q__
      const collect = async kw => {
        const links = await page.$$eval('a', as => as.map(a => ({
          title: (a.innerText || '').trim(),
          href: a.href,
          row: (a.closest('li,tr,div')?.innerText || '').replace(/\s+/g, ' ')
        })).filter(x => x.title.length >= 10))
        rec.rows = (rec.rows || 0) + links.length
        for (const l of links) {
          if (!MUST_HOSPITAL.test(l.title) || !MUST_ENERGY.test(l.title)) continue
          if (!linkSet.has(l.href)) linkSet.set(l.href, l)
        }
        rec.kw = (rec.kw ? rec.kw + '/' : '') + kw
      }

      for (const kw of HENAN_KW) {
        try {
          if (searchTpl) {
            // 复用首次搜索得到的 URL 模板，只换 q（比反复操作输入框稳定）
            const u = searchTpl.replace('__Q__', encodeURIComponent(kw))
            await page.goto(u, { waitUntil: 'commit', timeout: 45000 })
            await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
            await page.waitForTimeout(1800)
          } else {
            let inp = await page.$('input[type=search], input[placeholder*="搜索"], input[placeholder*="请输入"]')
            if (!inp) {
              await page.goto('https://zfcg.henan.gov.cn/', { waitUntil: 'commit', timeout: 60000 })
              await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
              await page.waitForTimeout(2000)
              inp = await page.$('input[type=search], input[placeholder*="搜索"], input[placeholder*="请输入"]')
            }
            if (!inp) throw new Error('未找到搜索框')
            await inp.fill(kw)
            await inp.press('Enter')
            await page.waitForTimeout(4000)
            const u = page.url()
            if (/\/henan\/search\?/.test(u)) searchTpl = u.replace(/([?&]q=)[^&]*/, '$1__Q__')
          }
          await collect(kw)
        } catch (e) { rec.err = (rec.err || '') + ` [${kw}] ` + e.message.slice(0, 60) }
      }
      candidates.push(...linkSet.values())
    } catch (e) { rec.err = e.message.slice(0, 160) }
    await page.close()

    // 结果行里已带「发布时间：YYYY-MM-DD」则直接用；缺失时才打开详情页
    const seen = new Set()
    for (const c of candidates.slice(0, 90)) {
      if (seen.has(c.href)) continue
      seen.add(c.href)
      let date = normDate(c.row)
      let buyer = ''
      let region = regionOf(c.title + ' ' + (c.row || ''))
      const bm0 = (c.row || '').match(/发布机构[：:]\s*([\u4e00-\u9fa5A-Za-z0-9（）()]{4,30})/)
      if (bm0) buyer = bm0[1]
      if (!date) {
        try {
          const dp = await ctx.newPage()
          await dp.goto(c.href, { waitUntil: 'domcontentloaded', timeout: 25000 })
          await dp.waitForTimeout(600)
          const body = (await dp.innerText('body').catch(() => '')).replace(/\s+/g, ' ')
          rec.detail++
          date = normDate(body)
          const bm = body.match(/采购人(?:名称)?[：:]\s*([\u4e00-\u9fa5A-Za-z0-9（）()]{4,30})/) ||
            body.match(/采购单位[：:]\s*([\u4e00-\u9fa5A-Za-z0-9（）()]{4,30})/) ||
            body.match(/([\u4e00-\u9fa5]{2,12}(?:医院|卫生院|医疗中心|妇幼保健院))/)
          if (bm) buyer = bm[1]
          region = regionOf(c.title + ' ' + body.slice(0, 400))
          await dp.close()
        } catch {}
      }
      debug.items.push({ href: c.href, title: c.title, date, buyer, region, source: '河南省政府采购网（浏览器）' })
      rec.kept++
    }
    debug.targets.push(rec)
  }

  // ---------- 源 3：18 个地市公共资源交易中心（XHR 拦截，专治 SPA） ----------
  const PORTALS = CLOUD_MODE ? [] : [
    ['郑州市公共资源交易中心', 'https://zzggzy.zhengzhou.gov.cn/'],
    ['洛阳市公共资源交易中心', 'https://lyggzyjy.ly.gov.cn/'],
    ['开封市公共资源交易中心', 'https://www.kfsggzyjyw.cn/'],
    ['新乡市公共资源交易中心', 'https://ggzy.xinxiang.gov.cn/'],
    ['焦作市公共资源交易中心', 'https://ggzy.jiaozuo.gov.cn/'],
    ['安阳市公共资源交易中心', 'https://ggzy.anyang.gov.cn/ayggzy/'],
    ['濮阳市公共资源交易中心', 'https://www.pysggzy.cn/'],
    ['鹤壁市公共资源交易中心', 'https://ggzy.hebi.gov.cn/'],
    ['许昌市公共资源交易中心', 'https://ggzy.xuchang.gov.cn/'],
    ['漯河市公共资源交易中心', 'https://ggzy.luohe.gov.cn/'],
    ['三门峡市公共资源交易中心', 'http://gzjy.smx.gov.cn/xwzx/moreinfo.html'],
    ['南阳市公共资源交易中心', 'https://ggzyjy.nanyang.gov.cn/'],
    ['商丘市公共资源交易中心', 'https://ggzyjy.shangqiu.gov.cn/'],
    ['信阳市公共资源交易中心', 'https://ggzyjy.xinyang.gov.cn/'],
    ['周口市公共资源交易中心', 'http://jyzx.zhoukou.gov.cn/'],
    ['驻马店市公共资源交易中心', 'https://ggzy.zhumadian.gov.cn/TPFront/'],
    ['平顶山市公共资源交易中心', 'http://ggzy.pds.gov.cn/'],
    ['济源市公共资源交易中心', 'https://ggzyjy.jiyuan.gov.cn/']
  ]

  async function scanPortal(pname, purl) {
    const page = await ctx.newPage()
    const rec = { target: 'portal', name: pname, status: '', jsonHits: 0, kept: 0, err: '' }
    const payloads = []
    page.on('response', async resp => {
      try {
        const ct = resp.headers()['content-type'] || ''
        if (!/json/i.test(ct)) return
        const len = Number(resp.headers()['content-length'] || 0)
        if (len > 800000) return
        const txt = await resp.text()
        if (txt.length > 800000) return
        if (/(医院|卫生院|妇幼保健)/.test(txt) && /(托管|合同能源管理|能源费用|节能改造|能源审计|综合能源)/.test(txt)) payloads.push(txt)
      } catch {}
    })
    try {
      const r = await page.goto(purl, { waitUntil: 'commit', timeout: 45000 })
      rec.status = r ? r.status() : 'no-response'
      await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
      await page.waitForTimeout(1500)
      const inp = await page.$('input[type=search], input[placeholder*="搜索"], input[placeholder*="请输入"], input[placeholder*="关键字"]')
      if (inp) {
        await inp.fill('合同能源管理').catch(() => {})
        await inp.press('Enter').catch(() => {})
        await page.waitForTimeout(3500)
      }
      rec.jsonHits = payloads.length

      const picked = []
      const seenTitle = new Set()
      const walk = obj => {
        if (!obj || typeof obj !== 'object') return
        if (Array.isArray(obj)) { obj.forEach(walk); return }
        const vals = Object.values(obj).filter(v => typeof v === 'string')
        const joined = vals.join(' ')
        if (MUST_HOSPITAL.test(joined) && MUST_ENERGY.test(joined)) {
          const title = vals.filter(v => v.length >= 10 && v.length <= 120)
            .sort((a, b) => b.length - a.length)[0] || ''
          const link = vals.find(v => /^https?:\/\//.test(v)) || vals.find(v => /^\//.test(v)) || ''
          const date = (joined.match(/20\d{2}[-/]\d{1,2}[-/]\d{1,2}/) || [''])[0]
          if (title && link && !seenTitle.has(title)) {
            seenTitle.add(title)
            picked.push({ title, link: /^https?:/.test(link) ? link : new URL(link, purl).href, date, region: regionOf(joined), buyer: '' })
          }
        }
        for (const v of Object.values(obj)) if (v && typeof v === 'object') walk(v)
      }
      for (const p of payloads) { try { walk(JSON.parse(p)) } catch {} }
      rec.kept = picked.length
      // 若首页没有结果，尝试点进「政府采购 / 交易信息」类列表页再抓一层
      if (!picked.length) {
        const navLinks = await page.$$eval('a', as => as.map(a => ({
          title: (a.innerText || '').trim(), href: a.href
        })).filter(x => /政府采购|交易信息|招标公告|中标公告|采购公告|交易公告/.test(x.title) && x.href.startsWith('http')))
          .catch(() => [])
        const seenNav = new Set()
        for (const nl of navLinks.slice(0, 1)) {
          if (seenNav.has(nl.href)) continue
          seenNav.add(nl.href)
          try {
            await page.goto(nl.href, { waitUntil: 'commit', timeout: 35000 })
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
            await page.waitForTimeout(1500)
            const links = await page.$$eval('a', as => as.map(a => ({
              title: (a.innerText || '').trim(), href: a.href,
              row: (a.closest('li,tr,div')?.innerText || '').replace(/\s+/g, ' ')
            })).filter(x => x.title.length >= 10)).catch(() => [])
            rec.rows = (rec.rows || 0) + links.length
            for (const l of links) {
              if (!MUST_HOSPITAL.test(l.title) || !MUST_ENERGY.test(l.title)) continue
              if (seenTitle.has(l.title)) continue
              seenTitle.add(l.title)
              picked.push({ title: l.title.replace(/<[^>]+>/g, '').trim(), link: l.href, date: normDate(l.row), region: regionOf(l.title + ' ' + l.row), buyer: '' })
            }
          } catch {}
        }
        rec.kept = picked.length
      }

      picked.slice(0, 6).forEach(x => debug.items.push({ ...x, source: pname + '（浏览器）' }))
    } catch (e) { rec.err = e.message.slice(0, 100) }
    await page.close()
    return rec
  }

  // 并发 4 个，控制总时长
  const queue = [...PORTALS]
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const [n, u] = queue.shift()
      const rec = await scanPortal(n, u)
      debug.targets.push(rec)
      console.log(`  [portal] ${n} → ${rec.status || '-'} json=${rec.jsonHits} kept=${rec.kept} ${rec.err ? '| ' + rec.err.slice(0, 50) : ''}`)
    }
  })
  await Promise.all(workers)

  // ---------- 源 3b：使用 inteligentsearch 接口的地市平台（南阳、许昌） ----------
  const SEARCH_APIS = [
    { name: '南阳市公共资源交易中心', region: '南阳市', home: 'https://ggzyjy.nanyang.gov.cn/jyxx/transactiontop.html', api: 'https://ggzyjy.nanyang.gov.cn/inteligentsearch/rest/esinteligentsearch/getFullTextDataNew', urlBase: 'https://ggzyjy.nanyang.gov.cn/jyxx' },
    { name: '许昌市公共资源交易中心', region: '许昌市', home: 'https://ggzy.xuchang.gov.cn/', api: 'https://ggzy.xuchang.gov.cn/inteligentsearch/rest/esinteligentsearch/getFullTextDataNew', urlBase: 'https://ggzy.xuchang.gov.cn/jyxx' }
  ]
  for (const site of (CLOUD_MODE ? [] : SEARCH_APIS)) {
    const page = await ctx.newPage()
    const rec = { target: 'search-api', name: site.name, status: '', rows: 0, kept: 0, err: '' }
    try {
      await page.goto(site.home, { waitUntil: 'commit', timeout: 35000 })
      await page.waitForTimeout(1800)
      rec.status = '200'
      const API = site.api
      const mkBody = (wd, pn) => ({
        token: '', pn, rn: 100, sdt: '', edt: '', wd, inc_wd: '', exc_wd: '',
        fields: 'title;categorynum', cnum: '001', sort: '{"webdate":0}', ssort: 'title', cl: 500, terminal: '',
        condition: [{ fieldName: 'categorynum', isLike: true, likeType: 2, equal: '002' }],
        time: null, highlights: '', statistics: null, unionCondition: null, accuracy: '', noParticiple: '1',
        searchRange: null, isBusiness: '1'
      })
      const seenT = new Set()
      for (const wd of ['医院', '卫生院', '妇幼保健院']) {
        for (let pn = 0; pn < 5; pn++) {
          let res
          try {
            const txt = await page.evaluate(async ({ u, b }) => {
              const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
              return await r.text()
            }, { u: API, b: mkBody(wd, pn) })
            res = JSON.parse(txt).result || {}
          } catch (e) { rec.err = (rec.err || '') + ' ' + e.message.slice(0, 40); break }
          const recs = res.records || []
          rec.rows += recs.length
          for (const r of recs) {
            const title = (r.title || '').replace(/<[^>]+>/g, '').trim()
            if (!MUST_HOSPITAL.test(title) || !MUST_ENERGY.test(title)) continue
            const key = title.replace(/\s/g, '')
            if (seenT.has(key)) continue
            seenT.add(key)
            const info = r.id || r.infoid || ''
            const cat = info.slice(0, 9)
            const uuid = info.slice(9).replace(/_001$/, '')
            const d = (r.webdate || '').slice(0, 10)
            const dd = d.replace(/-/g, '')
            const url = cat && uuid
              ? `${site.urlBase}/${cat.slice(0, 6)}/${cat}/${dd}/${uuid}.html`
              : (r.linkurl || '')
            const content = (r.content || '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ')
            let buyer = ''
            const bm = content.match(/(?:招标单位|采购人|采购单位|建设单位)[（(]?盖章[)）]?\s*([^\s，,。代]{4,30})/) ||
              content.match(/(?:招标单位|采购人|采购单位|建设单位)[：:]\s*([^\s，,。代]{4,30})/)
            if (bm) buyer = bm[1].replace(/[（(]盖章[)）]/g, '').trim()
            debug.items.push({
              href: url, title, date: d, buyer, region: site.region,
              source: site.name + '（接口）'
            })
            rec.kept++
          }
          if (recs.length < 100) break
          if (pn >= Math.ceil((res.totalcount || 0) / 100) - 1) break
        }
      }
    } catch (e) { rec.err = e.message.slice(0, 100) }
    debug.targets.push(rec)
    console.log(`  [search-api] ${site.region} rows=${rec.rows} kept=${rec.kept} ${rec.err || ''}`)
    await page.close()
  }

  // ---------- 源 3c：商丘市公共资源交易平台（ColTableInfo 表单接口） ----------
  if (!CLOUD_MODE) {
    const page = await ctx.newPage()
    const rec = { target: 'shangqiu-api', name: '商丘市公共资源交易中心', status: '', rows: 0, kept: 0, err: '' }
    try {
      await page.goto('https://ggzyjy.shangqiu.gov.cn/HNSQ/TradeCenter/tradeList.do', { waitUntil: 'commit', timeout: 35000 })
      await page.waitForTimeout(1500)
      rec.status = '200'
      const API = 'https://ggzyjy.shangqiu.gov.cn/HNSQ/TradeCenter/ColTableInfo.do?'
      const seenT = new Map()
      for (const kw of ['医院', '卫生院', '妇幼保健院']) {
        for (let pg = 1; pg <= 5; pg++) {
          const body = `projectName=${encodeURIComponent(kw)}&date=&begin_time=&end_time=&begin_time2=&end_time2=&dealType=Deal_Type8&noticType=90&area=&huanJie=NOTICE&pageIndex=${pg}`
          let html = ''
          try {
            html = await page.evaluate(async ({ u, b }) => {
              const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: b })
              return await r.text()
            }, { u: API, b: body })
          } catch (e) { rec.err = (rec.err || '') + ' ' + e.message.slice(0, 40); break }
          const trs = html.split('<tr').slice(1)
          rec.rows += trs.length
          for (const tr of trs) {
            const am = tr.match(/<a[^>]*title="([^"]+)"[^>]*href="([^"]+)"/)
            if (!am) continue
            const title = am[1].replace(/<[^>]+>/g, '').trim()
            if (!MUST_HOSPITAL.test(title) || !MUST_ENERGY.test(title)) continue
            if (seenT.has(title)) continue
            const dm = tr.match(/发布时间\s*[：:]\s*(20\d{2}-\d{2}-\d{2})/)
            const href = am[2].startsWith('http') ? am[2] : 'https://ggzyjy.shangqiu.gov.cn' + am[2]
            seenT.set(title, 1)
            debug.items.push({
              href, title, date: dm ? dm[1] : '', buyer: '', region: '商丘市',
              source: '商丘市公共资源交易中心（接口）'
            })
            rec.kept++
          }
          const tp = (html.match(/Page_TotalPage" value="(\d+)"/) || [])[1]
          if (!tp || pg >= Number(tp)) break
        }
      }
    } catch (e) { rec.err = e.message.slice(0, 100) }
    debug.targets.push(rec)
    console.log(`  [shangqiu-api] rows=${rec.rows} kept=${rec.kept} ${rec.err || ''}`)
    await page.close()
  }

  // ---------- 源 4：已知静态列表页直采（按站点配置，最稳） ----------
  const SITE_LISTS = CLOUD_MODE ? [] : [
    {
      name: '郑州市公共资源交易中心', region: '郑州市',
      pages: [
        'https://zzggzy.zhengzhou.gov.cn/zfcg/005001/subpage.html', // 采购公告
        'https://zzggzy.zhengzhou.gov.cn/zfcg/005002/subpage.html', // 变更公告
        'https://zzggzy.zhengzhou.gov.cn/zfcg/005003/subpage.html'  // 结果公示
      ]
    },
    {
      name: '洛阳市公共资源交易中心', region: '洛阳市',
      pages: [
        'https://lyggzyjy.ly.gov.cn/jyxx/transaction.html' // 交易信息聚合（含政府采购）
      ]
    },
    {
      name: '周口市公共资源交易中心', region: '周口市',
      pages: [
        'http://jyzx.zhoukou.gov.cn/jyxx/002002/transction_notice.html' // 政府采购
      ]
    }
  ]

  for (const site of SITE_LISTS) {
    const rec = { target: 'sitelist', name: site.name, pages: site.pages.length, rows: 0, kept: 0, err: '' }
    const seenT = new Set()
    for (const url of site.pages) {
      const page = await ctx.newPage()
      try {
        await page.goto(url, { waitUntil: 'commit', timeout: 30000 })
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
        await page.waitForTimeout(1200)
        const rows = await page.$$eval('a', as => as.map(a => ({
          title: (a.innerText || '').trim().replace(/\s+/g, ' ').replace(/^【[^】]*】/, ''),
          href: a.href,
          row: (a.closest('li,tr,div')?.innerText || '').replace(/\s+/g, ' ')
        })).filter(x => x.title.length >= 8 && x.title.length <= 120))
        rec.rows += rows.length
        for (const r of rows) {
          if (!MUST_HOSPITAL.test(r.title) && !MUST_ENERGY.test(r.title)) continue
          if (!MUST_HOSPITAL.test(r.title) || !MUST_ENERGY.test(r.title)) continue
          if (seenT.has(r.title)) continue
          seenT.add(r.title)
          const dm = r.href.match(/\/(20\d{2})(\d{2})(\d{2})\//)
          const date = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : normDate(r.row)
          debug.items.push({ href: r.href, title: r.title, date, buyer: '', region: site.region, source: site.name + '（列表页）' })
          rec.kept++
        }
      } catch (e) { rec.err = (rec.err || '') + ' ' + e.message.slice(0, 50) }
      await page.close()
    }
    debug.targets.push(rec)
    console.log(`  [sitelist] ${site.name} → 行 ${rec.rows} 命中 ${rec.kept}`)
  }

  await browser.close()
  const seen = new Set()
  debug.items = debug.items.filter(i => {
    const k = i.href
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })

  const outDir = path.resolve(import.meta.dirname, 'out')
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'pw-debug.json'), JSON.stringify(debug, null, 2), 'utf8')
  return { items: debug.items, debug }
}
