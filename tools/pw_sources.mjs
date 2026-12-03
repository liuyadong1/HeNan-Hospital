// Playwright 源适配器：渲染动态页面并抽取公告
// 由 tender_watch.mjs 在 USE_PLAYWRIGHT=1 时动态引入
import fs from 'node:fs'
import path from 'node:path'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const MUST_HOSPITAL = /医院|卫生院|医疗中心|妇幼保健|疾病预防|卫生服务/
const MUST_ENERGY = /托管|合同能源管理|能源费用|节能改造|能源审计|综合能源|地源热泵|能源站|光伏|低碳/

const CCGP_QUERIES = ['医院 能源托管', '医院 合同能源管理', '医院 能源费用托管', '医院 节能改造']

function ccgpUrl(kw) {
  const end = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
  const start = new Date(Date.now() - 30 * 864e5 + 8 * 3600e3).toISOString().slice(0, 10)
  return 'http://search.ccgp.gov.cn/bxsearch?searchtype=1&page_index=1&bidSort=0&pinMu=0&bidType=0&dbselect=bidx' +
    '&kw=' + encodeURIComponent(kw) + '&start_time=' + start + '&end_time=' + end +
    '&timeType=6&displayZone=&zoneId=&pppStatus=0&agentName='
}

export async function runPlaywright() {
  const debug = { targets: [], items: [] }
  let browser
  try {
    const { chromium } = await import('playwright')
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  } catch (e) {
    return { items: [], debug: { error: 'playwright 不可用：' + e.message } }
  }

  const ctx = await browser.newContext({
    userAgent: UA, locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 900 }
  })

  // ---------- 源 1：中国政府采购网 搜索 ----------
  for (const kw of CCGP_QUERIES) {
    const page = await ctx.newPage()
    const rec = { target: 'ccgp', query: kw, status: '', rows: 0, err: '' }
    try {
      const resp = await page.goto(ccgpUrl(kw), { waitUntil: 'domcontentloaded', timeout: 45000 })
      rec.status = resp ? resp.status() : 'no-response'
      await page.waitForTimeout(1500)
      // 结果列表：优先已知选择器，其次退化为通用链接扫描
      let rows = []
      try {
        await page.waitForSelector('ul.vT-srch-result-list-bid > li', { timeout: 12000 })
        rows = await page.$$eval('ul.vT-srch-result-list-bid > li', lis => lis.map(li => {
          const a = li.querySelector('a')
          const span = li.querySelector('span')
          return {
            title: (a?.innerText || '').trim(),
            href: a?.href || '',
            date: (span?.innerText || '').trim()
          }
        }))
      } catch {
        rows = await page.$$eval('a', as => as.map(a => ({ title: (a.innerText || '').trim(), href: a.href, date: '' }))
          .filter(x => x.title.length >= 12 && /公告|采购|中标|结果/.test(x.title)))
      }
      rec.rows = rows.length
      for (const r of rows) {
        const text = r.title + ' ' + r.date
        if (!MUST_HOSPITAL.test(text) || !MUST_ENERGY.test(text)) continue
        if (!r.href || !/^https?:/.test(r.href)) continue
        debug.items.push({ href: r.href, title: r.title, date: r.date, source: '中国政府采购网（浏览器）' })
      }
      rec.kept = debug.items.filter(i => i.source === '中国政府采购网（浏览器）').length
    } catch (e) {
      rec.err = e.message.slice(0, 160)
    }
    debug.targets.push(rec)
    await page.close()
  }

  // ---------- 源 2：河南省政府采购网 ----------
  {
    const page = await ctx.newPage()
    const rec = { target: 'henan-zfcg', query: '站内搜索', status: '', rows: 0, err: '' }
    try {
      const resp = await page.goto('https://zfcg.henan.gov.cn/', { waitUntil: 'domcontentloaded', timeout: 45000 })
      rec.status = resp ? resp.status() : 'no-response'
      await page.waitForTimeout(2500)
      // 尝试找到搜索框并提交关键词
      const input = await page.$('input[type=search], input[placeholder*="搜索"], input[placeholder*="请输入"]')
      if (input) {
        await input.fill('合同能源管理')
        await input.press('Enter')
        await page.waitForTimeout(4000)
      }
      const links = await page.$$eval('a', as => as
        .map(a => ({ title: (a.innerText || '').trim(), href: a.href }))
        .filter(x => x.title.length >= 10))
      rec.rows = links.length
      const kept = links.filter(x => MUST_HOSPITAL.test(x.title) && MUST_ENERGY.test(x.title))
      rec.kept = kept.length
      kept.forEach(x => debug.items.push({ href: x.href, title: x.title, date: '', source: '河南省政府采购网（浏览器）' }))
    } catch (e) {
      rec.err = e.message.slice(0, 160)
    }
    debug.targets.push(rec)
    await page.close()
  }

  await browser.close()

  // 去重（同标题）
  const seen = new Set()
  debug.items = debug.items.filter(i => {
    const k = i.title.replace(/\s/g, '')
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })

  const outDir = path.resolve(import.meta.dirname, 'out')
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'pw-debug.json'), JSON.stringify(debug, null, 2), 'utf8')
  return { items: debug.items, debug }
}
