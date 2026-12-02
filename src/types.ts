export interface Hospital {
  id: number
  city: string
  county: string
  name: string
  alias: string
  level: string
  nature: string
  beds: number
  bedsNote: string
  staff: number
  area: number
  areaNote: string
  areaEff: number
  revenue: number
  revSrc: string
  revNote: string
  fee: number
  feeContract: number
  intensity: number
  wanyuan: number
  feeShare: number
  emc: string
  vendor: string
  mode: string
  term: string
  window: string
  audit: string
  boundary: string
  systems: string[][]
  energy: string
  retrofit: string
  note: string
  src: string
  conf: string
  flag: string
  score: number
  grade: 'A' | 'B' | 'C' | 'D'
  s: number[]
  kind: string
  climate: string
  tier: string
  potFee: number
  potRate: number
  pipeline: 'P0' | 'P1' | 'P2' | 'P3' | 'P4'
  expiryYear: number | null
}

export interface CityAgg {
  city: string
  n: number
  beds: number
  area: number
  rev: number
  fee: number
  pot: number
  locked: number
  partial: number
  open_: number
  a: number
  b: number
  c: number
  dd: number
  pool: number
}

export interface Meta {
  generated: string
  total: {
    n: number; beds: number; area: number; rev: number; fee: number; pot: number
    pool: number; contract: number; locked: number; partial: number; open: number
    a: number; b: number; c: number; d: number
  }
  cities: CityAgg[]
  counties: Record<string, string[]>
  levels: string[]
  emcs: string[]
}
