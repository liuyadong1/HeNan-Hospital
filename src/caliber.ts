import { ref, watch } from 'vue'

/** 统计口径：行业均值（模型） / 龙头实测校准 */
export type Caliber = 'model' | 'calibrated'

const saved = (() => {
  try { return (localStorage.getItem('hnem_calib') as Caliber) || 'model' } catch { return 'model' as Caliber }
})()

export const calib = ref<Caliber>(saved)
watch(calib, v => { try { localStorage.setItem('hnem_calib', v) } catch {} })

/** 无实质排他（计入可开发费用池）的托管状态 */
export const OPEN = new Set(['未托管', '方案编制中'])

/** 修正系数：三甲且≥20万㎡ ×2.0；其他三甲 ×1.5；三级 ×1.25；二级及以下 ×1.0 */
export function factor(h: any): number {
  const lv = h?.level || ''
  const area = h?.area || 0
  if (lv.includes('三甲') && area >= 20) return 2
  if (lv.includes('三甲')) return 1.5
  if (lv.includes('三级')) return 1.25
  return 1
}

/** 当前口径下的系数 */
export const fOf = (h: any): number => (calib.value === 'calibrated' ? factor(h) : 1)

/** 当前口径下的年能源费用 / 托管标的额 */
export const feeOf = (h: any): number => (h?.fee || 0) * fOf(h)
export const contractOf = (h: any): number => (h?.feeContract || (h?.fee || 0) * 1.15) * fOf(h)
