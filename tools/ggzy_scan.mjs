// 全国公共资源交易平台定向抓取（覆盖河南 18 地市交易中心）
// 背景：2026-12-24 增补。部分地市（如平顶山、焦作）的「能源审计 / 方案编制 / 方案设计」等采购
// 只在本地交易中心发，省政采网标题搜不到；全国公共资源交易平台（ggzy.gov.cn）汇总省市平台数据，
// 走它的交易公开检索接口（POST /information/pubTradingInfo/getTradList）统一扫一遍。
import https from 'node:https'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

// 定向关键词（「能源审计 / 方案编制 / 方案设计 / 合同能源管理 / 能源托管」等）
const KWS = [
  '能源审计', '能源审计服务', '合同能源管理', '合同能源管理服务', '能源托管', '能源费用托管',
  '能源管理', '能源管理服务', '节能诊断', '节能评估', '能源评估', '地源热泵', '能源站',
  '锅炉改造', '空调节能', '能源方案', '节能方案', '能源费用'
]

function postTradList(params, timeout = 20000) {
  return new Promise(resolve => {
    const body = new URLSearchParams(params).toString()
    const req = https.request({
      hostname: 'www.ggzy.gov.cn', path: '/information/pubTradingInfo/getTradList', method: 'POST',
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Referer': 'https://www.ggzy.gov.cn/deal/dealList.html',
        'Origin': 'https://www.ggzy.gov.cn',
        'Content-Length': Buffer.byteLength(body)
      }, timeout
    }, res => {
      const c = []; res.on('data', x => c.push(x)); res.on('end', () => {
        const t = Buffer.concat(c).toString('utf8')
        try { resolve(JSON.parse(t)) } catch { resolve(null) }
      })
    })
    req.on('error', () => resolve(null))
    req.on('timeout', () => { req.destroy(); resolve(null) })
    req.write(body); req.end()
  })
}

const mustHospital = /(医院|卫生院|妇幼|医疗中心|疾病预防控制|卫生服务中心)/
const CITY_NAMES = ['郑州', '开封', '洛阳', '平顶山', '安阳', '鹤壁', '新乡', '焦作', '濮阳', '许昌', '漯河', '三门峡', '南阳', '商丘', '信阳', '周口', '驻马店', '济源']

function inferType(title) {
  if (/终止|废标|流标|暂停/.test(title)) return '终止'
  if (/中标|成交|结果公告|中选/.test(title)) return '中标'
  if (/更正|变更|澄清/.test(title)) return '其他'
  if (/采购意向|采购计划/.test(title)) return '采购意向'
  if (/合同公告|合同公示/.test(title)) return '合同'
  if (/招标|采购公告|磋商|谈判|询价|比选|遴选/.test(title)) return '招标'
  return '其他'
}
function inferBuyer(title) {
  const m = title.match(/([\u4e00-\u9fa5]{2,16}(?:医院|卫生院|妇幼保健院|医疗中心|疾病预防控制中心))/)
  return m ? m[1] : ''
}
function inferRegion(title) {
  for (const c of CITY_NAMES) if (title.includes(c)) return c + '市'
  return '河南省'
}

export async function scanGgzy({ days = 90, maxPages = 3, verbose = false } = {}) {
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
  const begin = new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10)
  const all = new Map()
  let reqs = 0, pagesOk = 0
  for (const kw of KWS) {
    for (let pg = 1; pg <= maxPages; pg++) {
      reqs++
      const j = await postTradList({ SOURCE_TYPE: '1', DEAL_TIME: '05', TIMEBEGIN: begin, TIMEEND: today, PAGENUMBER: String(pg), FINDTXT: kw })
      if (!j || !j.data) break
      pagesOk++
      const recs = j.data.records || []
      if (!recs.length) break
      for (const x of recs) {
        if (x.provinceText !== '河南省') continue
        const title = (x.title || '').replace(/\s+/g, ' ').trim()
        if (!mustHospital.test(title)) continue
        if (!all.has(x.id)) all.set(x.id, { ...x, kw })
      }
      if (recs.length < 20) break
      const total = j.data.total || 0
      if (pg * 20 >= total) break
    }
  }
  // 泛词（方案编制/方案设计）全国口径上千条 → 只扫最近 10 天（按时间倒序，前 4 页），避免被总量截断
  const BROAD = ['方案编制', '方案设计', '方案咨询', '方案征集']
  const begin10 = new Date(Date.parse(today) - 10 * 864e5).toISOString().slice(0, 10)
  for (const kw of BROAD) {
    for (let pg = 1; pg <= 4; pg++) {
      reqs++
      const j = await postTradList({ SOURCE_TYPE: '1', DEAL_TIME: '05', TIMEBEGIN: begin10, TIMEEND: today, PAGENUMBER: String(pg), FINDTXT: kw })
      if (!j || !j.data) break
      pagesOk++
      const recs = j.data.records || []
      if (!recs.length) break
      for (const x of recs) {
        if (x.provinceText !== '河南省') continue
        const title = (x.title || '').replace(/\s+/g, ' ').trim()
        if (!mustHospital.test(title)) continue
        // 泛词命中须再含能源相关词（排除「绩效方案咨询」之类无关项）
        if (!/能源|节能|光伏|锅炉|空调|供热|供冷|电力|低碳|地源热泵|充电桩|综合能/.test(title)) continue
        if (!all.has(x.id)) all.set(x.id, { ...x, kw })
      }
      if (recs.length < 20) break
    }
  }

  const items = []
  for (const x of all.values()) {
    const title = (x.title || '').replace(/\s+/g, ' ').trim()
    const url = x.url && x.url.startsWith('http') ? x.url : 'https://www.ggzy.gov.cn' + (x.url || '')
    items.push({
      id: 'ggzy-' + x.id,
      date: (x.publishTime || '').slice(0, 10),
      type: inferType(title),
      title,
      buyer: inferBuyer(title),
      region: inferRegion(title),
      county: '',
      budget: '—',
      term: '—',
      source: '全国公共资源交易平台（覆盖河南18地市）',
      url,
      tags: ['自动抓取', '待复核', '全国平台'],
      status: '待人工复核',
      note: `全国公共资源交易平台 · ${x.informationTypeText || ''} · 命中词「${x.kw}」`
    })
  }
  items.sort((a, b) => (a.date < b.date ? 1 : -1))
  if (verbose) console.log(`  [ggzy] 请求 ${reqs} 次（成功 ${pagesOk}），河南医院命中 ${items.length} 条`)
  return { items, stats: { reqs, pagesOk, hits: items.length } }
}
