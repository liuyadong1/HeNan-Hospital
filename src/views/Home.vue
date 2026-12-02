<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { HOSPITALS, META, GRADE_LABEL, fmt, stClass } from '../data'

const router = useRouter()
const T = META.total

const kpis = computed(() => [
  { k: '医院数量', v: T.n.toLocaleString('zh-CN'), u: '家' },
  { k: '床位合计', v: (T.beds / 10000).toFixed(2), u: '万张' },
  { k: '建筑面积', v: fmt(T.area, 1), u: '万㎡' },
  { k: '预算收入', v: fmt(T.rev, 1), u: '亿元' },
  { k: '年能源费用', v: (T.fee / 10000).toFixed(2), u: '亿元' },
  { k: '可开发费用池', v: (T.pool / 10000).toFixed(2), u: '亿元' }
])

const top = computed(() =>
  [...HOSPITALS].filter(h => h.grade === 'A' || h.grade === 'B').sort((a, b) => b.fee - a.fee).slice(0, 12)
)

const cityBars = computed(() => {
  const max = Math.max(...META.cities.map(c => c.pool))
  return [...META.cities].sort((a, b) => b.pool - a.pool).slice(0, 10)
    .map(c => ({ ...c, pct: Math.round(c.pool / max * 100) }))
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
    <div class="kpis">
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
          可开发费用池 <b>{{ fmt(T.pool) }}</b> 万元/年（无实质排他医院的年能源费用合计）；
          托管标的额合计约 <b>{{ T.contract }}</b> 亿元（含运行人员 10%—15%）。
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
        <RouterLink to="/hospitals" class="small">查看全部 122 家 →</RouterLink>
      </div>
      <div class="panel" style="margin-top:10px;border:none">
        <table>
          <thead>
            <tr>
              <th style="width:44px" class="num">#</th>
              <th>医院</th><th class="m-hide">地市 / 县区</th>
              <th class="num m-hide">床位</th><th class="num">年能源费(万元)</th>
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
              <td class="num"><b>{{ fmt(h.fee) }}</b></td>
              <td class="m-hide"><span class="st" :class="stClass(h.emc)">{{ h.emc }}</span></td>
              <td><span class="tag" :class="'g-' + h.grade">{{ h.grade }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
