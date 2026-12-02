import hospitals from './data/hospitals.json'
import meta from './data/meta.json'
import type { Hospital, Meta } from './types'

export const HOSPITALS = hospitals as unknown as Hospital[]
export const META = meta as unknown as Meta

export const CITY_ORDER = META.cities.map(c => c.city)

export const GRADE_LABEL: Record<string, string> = {
  A: 'A 优先攻坚',
  B: 'B 重点跟踪',
  C: 'C 择机接触',
  D: 'D 仅建档'
}

export const PIPE_LABEL: Record<string, string> = {
  P0: 'P0 立即行动',
  P1: 'P1 6 个月内',
  P2: 'P2 12 个月内',
  P3: 'P3 2027—2029',
  P4: 'P4 2030 及以后'
}

export const PIPE_DESC: Record<string, string> = {
  P0: '标前可塑、正在招标或招标终止待重启——现在不接触就没有机会',
  P1: '无合同排他且评级 A——随时可谈，是年度攻坚清单',
  P2: '评级 B 或部分系统在位——可平行切入，按节点推进',
  P3: '评级 C/D 或存量合同 2032 年前到期——建档、等节点',
  P4: '长周期锁定（2033 年后到期）或在建——只做关系与增量'
}

export function stClass(emc: string) {
  if (/全托管|功能托管/.test(emc)) return 'lock'
  if (/部分|EMC|冷热|运维/.test(emc)) return 'part'
  if (/在建/.test(emc)) return 'build'
  return 'open'
}

export function fmt(n: number | null | undefined, d = 0) {
  if (n === null || n === undefined || n === ('' as unknown)) return '—'
  return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d })
}

export function byId(id: number) {
  return HOSPITALS.find(h => h.id === id)
}
