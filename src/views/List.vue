<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { HOSPITALS, META, CITY_ORDER, GRADE_LABEL, fmt, stClass } from '../data'
import tendersRaw from '../data/tenders.json'
import { calib, factor, fOf, feeOf, contractOf } from '../caliber'
import CaliberSwitch from '../components/CaliberSwitch.vue'

/* 每家医院命中的招投标记录数（严格全名匹配，与详情页口径一致） */
const normName = (s: string) => String(s || '').replace(/[（）()\s·、，,。.]/g, '')
const TENDER_TEXTS = (tendersRaw as any[]).map(t => normName((t.title || '') + ' ' + (t.buyer || '')))
const BUILD_N = (HOSPITALS as any[]).filter(x => x.buildNote).length
const TENDER_COUNT = new Map<number, number>()
for (const x of HOSPITALS as any[]) {
  const key = normName(x.name)
  if (key.length < 4) continue
  const n = TENDER_TEXTS.filter(s => s.includes(key)).length
  if (n) TENDER_COUNT.set(x.id, n)
}
const tenderCount = (h: any) => TENDER_COUNT.get(h.id) || 0

const route = useRoute()
const router = useRouter()

function q(key: string) { return (route.query[key] as string) || '' }
function setQ(patch: Record<string, string | undefined>) {
  const next: Record<string, string> = {}
  for (const [k, v] of Object.entries({ ...route.query, ...patch })) {
    if (v !== undefined && v !== '') next[k] = String(v)
  }
  router.replace({ query: next })
}

const kw = computed({ get: () => q('q'), set: v => setQ({ q: v }) })
const city = computed({ get: () => q('city'), set: v => setQ({ city: v, county: undefined }) })
const county = computed({ get: () => q('county'), set: v => setQ({ county: v }) })
const level = computed({ get: () => q('level'), set: v => setQ({ level: v }) })
const emc = computed({ get: () => q('emc'), set: v => setQ({ emc: v }) })
const grade = computed({ get: () => q('grade'), set: v => setQ({ grade: v }) })
const buildOnly = computed({ get: () => q('b') === '1', set: v => setQ({ b: v ? '1' : undefined }) })
const sort = computed({ get: () => q('sort') || 'fee', set: v => setQ({ sort: v }) })

const countyList = computed(() => {
  if (city.value) return META.counties[city.value] || []
  return [...new Set(Object.values(META.counties).flat())].sort()
})

const rows = computed(() => {
  const k = kw.value.trim().toLowerCase()
  const list = HOSPITALS.filter(h => {
    if (city.value && h.city !== city.value) return false
    if (county.value && h.county !== county.value) return false
    if (level.value && h.level !== level.value) return false
    if (emc.value && h.emc !== emc.value) return false
    if (grade.value && h.grade !== grade.value) return false
    if (buildOnly.value && !h.buildNote) return false
    if (k) {
      const s = `${h.name} ${h.alias} ${h.city} ${h.county} ${h.vendor}`.toLowerCase()
      if (!s.includes(k)) return false
    }
    return true
  })
  const cmp: Record<string, (a: any, b: any) => number> = {
    fee: (a, b) => b.fee - a.fee,
    score: (a, b) => b.score - a.score,
    area: (a, b) => b.area - a.area,
    revenue: (a, b) => b.revenue - a.revenue,
    beds: (a, b) => b.beds - a.beds,
    city: (a, b) => CITY_ORDER.indexOf(a.city) - CITY_ORDER.indexOf(b.city) || b.fee - a.fee
  }
  return list.sort(cmp[sort.value] || cmp.fee)
})

const sumFee = computed(() => rows.value.reduce((s, h) => s + feeOf(h), 0))
const filtered = computed(() => !!(kw.value || city.value || county.value || level.value || emc.value || grade.value || buildOnly.value))

function reset() { router.replace({ query: {} }) }
function open(id: number) { router.push(`/hospital/${id}`) }
function exportCsv() {
  const head = ['序号', '医院', '地市', '县区', '等级', '性质', '床位', '建筑面积(万㎡)', '预算收入(亿元)',
    '年能源费用(万元)', '托管标的额(万元)', '托管现状', '在位方', '评级', '评分']
  const body = rows.value.map((h, i) => [i + 1, h.name, h.city, h.county, h.level, h.nature, h.beds,
    h.area, h.revenue, Math.round(feeOf(h)), Math.round(contractOf(h)), h.emc, h.vendor, h.grade, h.score])
  const csv = [head, ...body].map(r => r.map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `河南医院能源托管标的_${calib.value === 'calibrated' ? '校准口径_' : ''}${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <input type="search" v-model="kw" placeholder="搜索医院名称 / 别名 / 地市 / 县区 / 在位单位…" />
      <select v-model="city">
        <option value="">全部地市</option>
        <option v-for="c in CITY_ORDER" :key="c" :value="c">{{ c }}</option>
      </select>
      <select v-model="county">
        <option value="">全部县区</option>
        <option v-for="c in countyList" :key="c" :value="c">{{ c }}</option>
      </select>
      <select v-model="level">
        <option value="">全部等级</option>
        <option v-for="l in META.levels" :key="l" :value="l">{{ l }}</option>
      </select>
      <select v-model="emc">
        <option value="">全部托管状态</option>
        <option v-for="e in META.emcs" :key="e" :value="e">{{ e }}</option>
      </select>
      <select v-model="grade">
        <option value="">全部评级</option>
        <option v-for="g in ['A', 'B', 'C', 'D']" :key="g" :value="g">{{ GRADE_LABEL[g] }}</option>
      </select>
      <button class="btn" :class="{ ghost: !buildOnly }" @click="buildOnly = !buildOnly">在建/新院区 ({{ BUILD_N }})</button>`r`n      <button class="btn ghost" @click="reset">重置</button>
    </div>

    <CaliberSwitch compact />

    <div class="meta-line">
      <div>
        共 <b>{{ rows.length }}</b> 家，能源费用合计 <b>{{ fmt(sumFee) }}</b> 万元/年
        <span v-if="calib === 'calibrated'" class="small" style="color:#B00020">（已按龙头实测校准）</span>
        <span v-if="filtered" class="small">（已筛选，链接可直接分享）</span>
      </div>
      <div style="display:flex;gap:10px;align-items:center">
        <select v-model="sort" style="width:auto;padding:5px 8px">
          <option value="fee">年能源费用（高→低）</option>
          <option value="score">适配度评分（高→低）</option>
          <option value="area">建筑面积（大→小）</option>
          <option value="revenue">预算收入（高→低）</option>
          <option value="beds">床位（多→少）</option>
          <option value="city">地市顺序</option>
        </select>
        <button class="btn ghost" @click="exportCsv">导出 CSV</button>
      </div>
    </div>

    <div class="panel">
      <table>
        <thead>
          <tr>
            <th style="width:44px" class="num">#</th>
            <th>医院</th>
            <th class="m-hide">地市 / 县区</th>
            <th class="m-hide">等级</th>
            <th class="num m-hide">床位</th>
            <th class="num m-hide">面积(万㎡)</th>
            <th class="num">年能源费(万元)</th>
            <th>托管状态</th>
            <th style="width:56px">评级</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(h, i) in rows" :key="h.id" @click="open(h.id)">
            <td class="num muted">{{ i + 1 }}</td>
            <td>
              <div class="hname">
                {{ h.name }}
                <span v-if="tenderCount(h) " class="badge" style="background:#E6EFFA;color:#24548F" title="已抓到招投标记录">
                  招标 {{ tenderCount(h) }}
                </span>
                <span v-if="h.buildNote" class="badge" style="background:#FDF3DC;color:#8A5A05;margin-left:4px" :title="h.buildNote">在建</span>
              </div>
              <div class="hsub">{{ h.alias || (h.kind + '医院') }}{{ h.nature === '民营' ? ' · 民营' : '' }}</div>
            </td>
            <td class="m-hide">{{ h.city }}<span class="hsub"> / {{ h.county }}</span></td>
            <td class="m-hide">{{ h.level }}</td>
            <td class="num m-hide">{{ fmt(h.beds) }}</td>
            <td class="num m-hide">{{ fmt(h.area, 1) }}</td>
            <td class="num">
              <b>{{ fmt(feeOf(h)) }}</b>
              <span v-if="calib === 'calibrated'" class="hsub"> ×{{ factor(h) }}</span>
            </td>
            <td><span class="st" :class="stClass(h.emc)">{{ h.emc }}</span></td>
            <td><span class="tag" :class="'g-' + h.grade">{{ h.grade }}</span></td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="9" style="padding:26px;text-align:center" class="muted">没有匹配的医院，试试放宽条件</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
