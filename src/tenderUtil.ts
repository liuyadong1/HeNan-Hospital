import tenders from './data/tenders.json'

export interface Tender {
  id: string; date: string; type: string; title: string; buyer: string
  region: string; county: string; budget: string; term: string
  source: string; url: string; tags: string[]; status: string; note: string
}

export const TENDERS = tenders as unknown as Tender[]

const DAY = 86400000

/** 北京时间的今天（YYYY-MM-DD） */
export function todayStr(): string {
  return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(a + 'T00:00:00+08:00')
  const tb = Date.parse(b + 'T00:00:00+08:00')
  if (isNaN(ta) || isNaN(tb)) return 0
  return Math.round((tb - ta) / DAY)
}

/** 从 status/note 里取投标截止（或开标）日期 */
export function deadlineOf(t: Tender): string | null {
  const s = `${t.status || ''} ${t.note || ''}`
  const m = s.match(/(20\d{2}-\d{2}-\d{2})/)
  return m ? m[1] : null
}

const CLOSED = /已废标|已终止|已流标|已暂停|已中标|已成交|已定标|已签|履约中|已重新招标/
export function isClosed(t: Tender): boolean {
  return CLOSED.test(t.status || '')
}

export type LiveKind = 'bid' | 'plan' | 'scheme'
export interface LiveItem {
  t: Tender
  kind: LiveKind
  deadline: string | null
  daysLeft: number | null
}

/**
 * 「进行中」的招投标（动态依据当天日期计算）：
 *  - bid    ：type=招标，未废标/未中标，有截止日期且未过期；无截止日期的近 45 天内招标
 *  - plan   ：type=采购意向，近 120 天（合同能源管理采购计划）
 *  - scheme ：type=采购/方案征询/其他 且标题含 方案/审计/评估/诊断，近 120 天
 */
export function liveTenders(today = todayStr()): LiveItem[] {
  const out: LiveItem[] = []
  for (const t of TENDERS) {
    const age = daysBetween(t.date, today)
    if (t.type === '招标') {
      if (isClosed(t)) continue
      const dl = deadlineOf(t)
      if (dl) {
        if (dl >= today) out.push({ t, kind: 'bid', deadline: dl, daysLeft: daysBetween(today, dl) })
      } else if (age >= 0 && age <= 45) {
        out.push({ t, kind: 'bid', deadline: null, daysLeft: null })
      }
    } else if (t.type === '采购意向') {
      if (age >= 0 && age <= 120) out.push({ t, kind: 'plan', deadline: null, daysLeft: null })
    } else if (t.type === '采购' || t.type === '方案征询' || t.type === '其他') {
      if (age >= 0 && age <= 120 && /方案|审计|评估|诊断/.test(t.title)) {
        out.push({ t, kind: 'scheme', deadline: null, daysLeft: null })
      }
    }
  }
  return out.sort((a, b) => {
    const ad = a.deadline || '9999-99-99'
    const bd = b.deadline || '9999-99-99'
    if (ad !== bd) return ad < bd ? -1 : 1
    return a.t.date < b.t.date ? 1 : -1
  })
}

/** 近 N 天所有招投标动态（含已开标/中标等） */
export function recentTenders(days = 90, today = todayStr()): Tender[] {
  return TENDERS
    .filter(t => {
      const age = daysBetween(t.date, today)
      return age >= 0 && age <= days
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1))
}

/** 省属单位（region='河南省'）落在郑州显示 */
export function cityOfRegion(region: string): string {
  if (!region) return '河南省'
  if (region === '河南省') return '郑州市'
  return region
}

export const KIND_LABEL: Record<LiveKind, string> = { bid: '进行中招标', plan: '采购意向', scheme: '方案 / 审计' }
