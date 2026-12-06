<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { HOSPITALS, META, GRADE_LABEL, fmt, stClass } from '../data'

const router = useRouter()
const T = META.total

/* ---------- 口径切换：行业均值 / 龙头实测校准 ---------- */
type Caliber = 'model' | 'calibrated'
const calib = ref<Caliber>((localStorage.getItem('hnem_calib') as Caliber) || 'model')
watch(calib, v => { try { localStorage.setItem('hnem_calib', v) } catch {} })

const OPEN = new Set(['未托管', '方案编制中'])

/** 修正系数：三甲且≥20万㎡ ×2.0；其他三甲 ×1.5；三级 ×1.25；二级及以下 ×1.0 */
function factor(h: any): number {
  const lv = h.level || ''
  const area = h.area || 0
  if (lv.includes('三甲') && area >= 20) return 2
  if (lv.includes('三甲')) return 1.5
  if (lv.includes('三级')) return 1.25
  return 1
}
const fOf = (h: any) => (calib.value === 'calibrated' ? factor(h) : 1)

const agg = computed(() => {
  let fee = 0, pool = 0, pot = 0
  for (const h of HOSPITALS as any[]) {
    const f = fOf(h)
    fee += (h.fee || 0) * f
    if (OPEN.has(h.emc)) pool += (h.fee || 0) * f
    pot += (h.potFee || 0) * f
  }
  return { fee, pool, pot, contract: fee * 1.15 / 10000 }
})

const kpis = computed(() => [
  { k: '医院数量', v: T.n.toLocaleString('zh-CN'), u: '家' },
  { k: '床位合计', v: (T.beds / 10000).toFixed(2), u: '万张' },
  { k: '建筑面积', v: fmt(T.area, 1), u: '万㎡' },
  { k: '预算收入', v: fmt(T.rev, 1), u: '亿元' },
  { k: '年能源费用', v: (agg.value.fee / 10000).toFixed(2), u: '亿元' },
  { k: '可开发费用池', v: (agg.value.pool / 10000).toFixed(2), u: '亿元' }
])

const top = computed(() =>
  [...HOSPITALS].filter(h => h.grade === 'A' || h.grade === 'B')
    .sort((a, b) => b.fee - a.fee).slice(0, 12)
)

const cityBars = computed(() => {
  const m = new Map<string, number>()
  for (const h of HOSPITALS as any[]) {
    if (!OPEN.has(h.emc)) continue
    m.set(h.city, (m.get(h.city) || 0) + (h.fee || 0) * fOf(h))
  }
  const arr = [...m.entries()].map(([city, pool]) => ({ city, pool })).sort((a, b) => b.pool - a.pool)
  const max = arr.length ? arr[0].pool : 1
  return arr.slice(0, 10).map(c => ({ ...c, pct: Math.round(c.pool / max * 100) }))
})

const gradeRows = computed(() => {
  const rows = [
    { g: 'A', n: T.a, d: '优先攻坚' },
    { g: 'B', n: T.b, d: '重点跟踪' },
    { g: 'C', n: T.c, d: '择机接触' },
    { g: 'D', n: T.d, d: '仅建档' }
  ]
  const max = Math.max(...rows.map(r => r.n))
  return rows.map(r => ({ ...r, pct: Math.round(r.n / max * 100) }))
})

const locked = T.locked, partial = T.partial, free = T.open
const totalN = T.n || 1

function go(id: number) { router.push(`/hospital/${id}`) }
</script>

<template>
  <div class="page">
    <div class="card" style="padding:12px 16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div>
        <b style="color:#1F3864">统计口径</b>
        <span class="hsub" style="margin-left:8px">
          {{ calib === 'model'
            ? '行业均值（三甲 132 kWh/㎡·a），保守口径'
            : '龙头实测校准（按等级+规模 ×1.0—2.0），接近真实' }}
        </span>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn" :class="{ ghost: calib !== 'model' }" @click="calib = 'model'">行业均值</button>
        <button class="btn" :class="{ ghost: calib !== 'calibrated' }" @click="calib = 'calibrated'">龙头实测校准</button>
      </div>
    </div>
    <div class="note" style="margin:8px 2px 0">
      校准依据：河南省人民医院 2026-12 能源托管招标文件披露年用电 10,095 万kWh、用气 369.9 万m³、用水 210.8 万吨，
      折标煤 17,079 吨；按 35 万㎡ 折算电耗强度 288 kWh/㎡·a，为模型假定（132）的 2.2 倍。
      校准系数：三甲且≥20万㎡ ×2.0、其他三甲 ×1.5、三级 ×1.25、二级及以下 ×1.0；床位/面积/收入等实测字段不参与放大。
    </div>

    <div class="kpis" style="margin-top:14px">
      <div class="kpi" v-for="x in kpis" :key="x.k">
        <div class="v">{{ x.v }}<small>{{ x.u }}</small></div>
        <div class="k">{{ x.k }}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px">
      <div class="card">
        <h2 class="sec">评级分布</h2>
        <div class="bars">
          <div class="bar" v-for="r in gradeRows" :key="r.g">
            <div><span class="tag" :class="'g-' + r.g">{{ GRADE_LABEL[r.g] }}</span></div>
            <div class="t"><i :style="{ width: r.pct + '%' }"></i></div>
            <div class="num">{{ r.n }} 家</div>
          </div>
        </div>
        <div class="note">
          评级 = 规模 25 + 费用体量 20 + 可介入性 20 + 付费能力 15 + 系统可节能性 10 + 政策环境 10。
          A≥80，B 68—79，C 55—67，D &lt;55 或合同已长期锁定。
        </div>
      </div>

      <div class="card">
        <h2 class="sec">托管结构</h2>
        <div class="mini-bars" style="height:12px">
          <i :style="{ width: (locked / totalN * 100) + '%', background: '#E08A9B' }"></i>
          <i :style="{ width: (partial / totalN * 100) + '%', background: '#E8C57A' }"></i>
          <i :style="{ width: (free / totalN * 100) + '%', background: '#7CB79A' }"></i>
        </div>
        <div class="legend" style="margin-top:10px;font-size:12.5px">
          <span>已整体托管 <b>{{ locked }}</b> 家</span>
          <span>部分 / EMC / 运维 <b>{{ partial }}</b> 家</span>
          <span>无实质排他 <b>{{ free }}</b> 家</span>
        </div>
        <div class="note" style="margin-top:14px">
          可开发费用池 <b>{{ fmt(agg.pool) }}</b> 万元/年（无实质排他医院的年能源费用合计）；
          托管标的额合计约 <b>{{ agg.contract.toFixed(1) }}</b> 亿元（含运行人员 10%—15%）；
          年节能潜力约 <b>{{ fmt(agg.pot) }}</b> 万元。
          <span v-if="calib === 'calibrated'" style="color:#B00020">（已按龙头实测校准）</span>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <h2 class="sec">地市可开发费用池 TOP10</h2>
      <div class="bars">
        <div class="bar" v-for="c in cityBars" :key="c.city" style="grid-template-columns:88px 1fr 110px">
          <div>{{ c.city }}</div>
          <div class="t"><i :style="{ width: c.pct + '%' }"></i></div>
          <div class="num">{{ fmt(c.pool) }} 万元</div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h2 class="sec" style="margin:0">重点标的（A/B 级 · 按年能源费用排序）</h2>
        <RouterLink to="/hospitals" class="small">查看全部 {{ T.n }} 家 →</RouterLink>
      </div>
      <div class="panel" style="margin-top:10px;border:none">
        <table>
          <thead>
            <tr>
              <th style="width:44px" class="num">#</th>
              <th>医院</th><th class="m-hide">地市 / 县区</th>
              <th class="num m-hide">床位</th>
              <th class="num">年能源费(万元)</th>
              <th class="m-hide">托管状态</th><th style="width:56px">评级</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(h, i) in top" :key="h.id" @click="go(h.id)">
              <td class="num muted">{{ i + 1 }}</td>
              <td>
                <div class="hname">{{ h.name }}</div>
                <div class="hsub">{{ h.level }} · {{ h.kind }}医院</div>
              </td>
              <td class="m-hide">{{ h.city }}<span class="hsub"> / {{ h.county }}</span></td>
              <td class="num m-hide">{{ fmt(h.beds) }}</td>
              <td class="num">
                <b>{{ fmt(h.fee * fOf(h)) }}</b>
                <span v-if="calib === 'calibrated'" class="hsub"> ×{{ factor(h) }}</span>
              </td>
              <td class="m-hide"><span class="st" :class="stClass(h.emc)">{{ h.emc }}</span></td>
              <td><span class="tag" :class="'g-' + h.grade">{{ h.grade }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
