<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import * as echarts from 'echarts/core'
import { MapChart, ScatterChart, EffectScatterChart } from 'echarts/charts'
import { TooltipComponent, VisualMapComponent, TitleComponent, GeoComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { META, fmt } from '../data'
import { liveTenders, recentTenders, cityOfRegion, KIND_LABEL, todayStr } from '../tenderUtil'
import type { LiveItem, Tender } from '../tenderUtil'

echarts.use([MapChart, ScatterChart, EffectScatterChart, TooltipComponent, VisualMapComponent, TitleComponent, GeoComponent, CanvasRenderer])

const router = useRouter()
const el = ref<HTMLDivElement>()
const listEl = ref<HTMLDivElement>()
const loading = ref(true)
const error = ref('')
const mode = ref<'pool' | 'fee' | 'count'>('pool')
const showTender = ref(true)
const selectedCity = ref('')
const today = ref(todayStr())
let chart: echarts.ECharts | null = null
let geo: any = null

const metricLabel = computed(() => ({ pool: '可开发费用池', fee: '年能源费用', count: '医院数量' }[mode.value]))

/* ---------- 招投标（动态：按当天日期实时计算） ---------- */
const live = computed<LiveItem[]>(() => liveTenders(today.value))
const recent = computed<Tender[]>(() => recentTenders(90, today.value))
const liveByCity = computed<Record<string, LiveItem[]>>(() => {
  const m: Record<string, LiveItem[]> = {}
  for (const it of live.value) {
    const c = cityOfRegion(it.t.region)
    if (!m[c]) m[c] = []
    m[c].push(it)
  }
  return m
})
const listLive = computed<LiveItem[]>(() =>
  selectedCity.value ? live.value.filter(i => cityOfRegion(i.t.region) === selectedCity.value) : live.value)
const nBid = computed(() => live.value.filter(i => i.kind === 'bid').length)
const nPlan = computed(() => live.value.filter(i => i.kind === 'plan').length)
const nScheme = computed(() => live.value.filter(i => i.kind === 'scheme').length)

const cityMap = computed(() => {
  const m: Record<string, any> = {}
  for (const c of META.cities) m[c.city] = c
  return m
})

function esc(s: any) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function centers() {
  const out: Record<string, [number, number]> = {}
  for (const f of geo.features) {
    const p = f.properties
    const c = p.centroid || p.center
    if (c) out[p.name] = c
  }
  return out
}

function buildOption() {
  const cs = centers()
  const names = Object.keys(cityMap.value)
  const values = names.map(n => {
    const c = cityMap.value[n]
    const v = mode.value === 'pool' ? c.pool : mode.value === 'fee' ? c.fee : c.n
    return { name: n, value: v }
  })
  const maxV = Math.max(...values.map(v => v.value), 1)

  const bubbles = names.map(n => {
    const c = cityMap.value[n]
    const p = cs[n] || [113.6, 34.7]
    return {
      name: n,
      value: [...p, c.n, c.pool, c.fee, c.a, c.b, c.locked],
      itemStyle: { color: c.pool > 8000 ? '#B00020' : c.pool > 3000 ? '#B5760F' : c.pool > 800 ? '#2E5FA3' : '#7C93B0' }
    }
  })

  const tenderPoints = Object.keys(liveByCity.value).map(n => ({
    name: n,
    value: [...(cs[n] || [113.6, 34.7]), liveByCity.value[n].length]
  })).filter(p => cityMap.value[p.name])

  const series: any[] = [
    { type: 'map', map: 'henan', geoIndex: 0, data: values },
    {
      type: 'scatter',
      name: '医院规模',
      coordinateSystem: 'geo',
      symbolSize: (v: any) => Math.max(9, Math.min(34, 7 + Math.sqrt(v[2]) * 1.6)),
      itemStyle: { opacity: 0.78, borderColor: '#fff', borderWidth: 1.2 },
      emphasis: { itemStyle: { opacity: 1 } },
      data: bubbles
    }
  ]
  if (showTender.value && tenderPoints.length) {
    series.push({
      name: '进行中招投标',
      type: 'effectScatter',
      coordinateSystem: 'geo',
      data: tenderPoints,
      symbolSize: (v: any) => 10 + Math.min(16, v[2] * 4),
      showEffectOn: 'render',
      rippleEffect: { brushType: 'stroke', scale: 3.2, period: 4 },
      itemStyle: { color: '#D9480F', borderColor: '#fff', borderWidth: 1, shadowBlur: 10, shadowColor: 'rgba(217,72,15,.45)' },
      zlevel: 3,
      z: 6,
      emphasis: { scale: 1.3 }
    })
  }

  return {
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(255,255,255,.97)',
      borderColor: '#E3E8EF',
      textStyle: { color: '#1B2433', fontSize: 12.5 },
      formatter: (p: any) => {
        const n = p.name
        if (p.seriesName === '进行中招投标') {
          const arr = liveByCity.value[n] || []
          const rows = arr.slice(0, 4).map(it => {
            const tag = it.kind === 'bid' ? '招标' : it.kind === 'plan' ? '采购意向' : '方案/审计'
            const dl = it.deadline ? `（截止 ${it.deadline}）` : ''
            return `<div style="margin:2px 0">· [${tag}] ${esc(it.t.title).slice(0, 46)}${dl}</div>`
          }).join('')
          return `<b style="color:#B00020">${n} · 进行中招投标 ${arr.length} 条</b><br/>${rows}
            ${arr.length > 4 ? `<div style="color:#6B7785">… 共 ${arr.length} 条</div>` : ''}
            <span style="color:#6B7785">点击查看该市列表 →</span>`
        }
        const c = cityMap.value[n]
        if (!c) return n
        return `<b style="color:#1F3864">${n}</b><br/>
          医院 ${c.n} 家 ｜ 床位 ${fmt(c.beds)} 张<br/>
          建筑面积 ${fmt(c.area, 1)} 万㎡<br/>
          年能源费用 <b>${fmt(c.fee)}</b> 万元<br/>
          可开发池 <b>${fmt(c.pool)}</b> 万元<br/>
          评级 A/B：${c.a} / ${c.b}　已托管 ${c.locked} 家<br/>
          <span style="color:#6B7785">点击查看该市医院 →</span>`
      }
    },
    visualMap: {
      min: 0,
      max: maxV,
      left: 16,
      bottom: 16,
      text: ['高', '低'],
      calculable: true,
      inRange: { color: ['#EAF0F7', '#C6D8EE', '#8FB4E0', '#4E7FBF', '#1F3864'] },
      textStyle: { color: '#42505F', fontSize: 11.5 },
      formatter: (v: number) => (mode.value === 'count' ? v + ' 家' : (v / 10000).toFixed(1) + ' 亿')
    },
    series,
    geo: {
      map: 'henan',
      roam: true,
      scaleLimit: { min: 1, max: 6 },
      layoutCenter: ['50%', '52%'],
      layoutSize: '96%',
      label: { show: true, fontSize: 10.5, color: '#33404F' },
      itemStyle: { areaColor: '#EEF2F8', borderColor: '#9FB3CC', borderWidth: 0.8 },
      emphasis: { label: { color: '#1F3864', fontWeight: 'bold' }, itemStyle: { areaColor: '#DCE7F5' } }
    }
  }
}

function render() {
  if (!chart) return
  chart.setOption(buildOption() as any, true)
}

function scrollToList() {
  nextTick(() => listEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

onMounted(async () => {
  try {
    const url = import.meta.env.BASE_URL + 'geo/henan.json'
    const res = await fetch(url)
    if (!res.ok) throw new Error('HTTP ' + res.status)
    geo = await res.json()
    echarts.registerMap('henan', geo)
    if (!el.value) return
    chart = echarts.init(el.value)
    render()
    chart.on('click', (p: any) => {
      if (p.seriesName === '进行中招投标') {
        selectedCity.value = selectedCity.value === p.name ? '' : p.name
        scrollToList()
        return
      }
      const name = p.name
      if (cityMap.value[name]) router.push({ path: '/hospitals', query: { city: name } })
    })
    window.addEventListener('resize', onResize)
  } catch (e: any) {
    error.value = '地图数据加载失败：' + (e?.message || e)
  } finally {
    loading.value = false
  }
})

function onResize() { chart?.resize() }
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  chart?.dispose()
})

function setMode(m: 'pool' | 'fee' | 'count') { mode.value = m; render() }
function toggleTender() { showTender.value = !showTender.value; render() }
function chooseCity(name: string) {
  selectedCity.value = selectedCity.value === name ? '' : name
  scrollToList()
}
</script>

<template>
  <div class="page">
    <div class="card" style="padding:12px 16px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <b style="color:#1F3864">地市分布地图</b>
          <span class="small muted" style="margin-left:8px">色块按「{{ metricLabel }}」着色，气泡大小＝该市医院数；点击城市下钻</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn" :class="{ ghost: mode !== 'pool' }" @click="setMode('pool')">可开发池</button>
          <button class="btn" :class="{ ghost: mode !== 'fee' }" @click="setMode('fee')">能源费用</button>
          <button class="btn" :class="{ ghost: mode !== 'count' }" @click="setMode('count')">医院数</button>
          <button class="btn" :class="{ ghost: !showTender }" @click="toggleTender" :title="'红色脉冲点＝该市进行中的招投标'">
            ● 进行中招投标（{{ live.length }}）
          </button>
        </div>
      </div>
    </div>

    <div class="card" style="padding:8px;position:relative">
      <div v-if="loading" class="muted" style="padding:80px;text-align:center">地图加载中…</div>
      <div v-if="error" class="muted" style="padding:40px;text-align:center;color:#B00020">{{ error }}</div>
      <div ref="el" style="width:100%;height:min(72vh,680px)"></div>
    </div>

    <div class="card" v-if="showTender" ref="listEl" style="padding:14px 16px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px">
        <div>
          <b style="color:#1F3864">进行中招投标</b>
          <span class="badge" style="background:#FDECEA;color:#B00020;margin-left:6px">{{ live.length }} 条</span>
          <span class="small muted" style="margin-left:8px">进行中招标 {{ nBid }} · 采购意向 {{ nPlan }} · 方案/审计 {{ nScheme }}</span>
        </div>
        <div class="small muted">「进行中」按当天日期动态计算（{{ today }}）；每日抓取后数据自动更新</div>
      </div>
      <div class="small muted" style="margin-bottom:10px">
        红色脉冲点＝该市进行中的招投标（点上的数字＝条数）；点击红点或下方城市筛选。点击标题直达公告原文。数据源：河南省政府采购网、各地市公共资源交易中心、中国政府采购网（部分）。
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px" v-if="Object.keys(liveByCity).length">
        <button v-for="(arr, cname) in liveByCity" :key="cname" class="btn tiny"
                :class="{ ghost: selectedCity !== cname }" @click="chooseCity(String(cname))">
          {{ cname }} {{ arr.length }}
        </button>
        <button v-if="selectedCity" class="btn tiny ghost" @click="selectedCity = ''">清除筛选</button>
      </div>

      <div class="tlist">
        <div class="titem" v-for="it in listLive" :key="it.t.id">
          <div class="tline">
            <span class="kind" :class="it.kind">{{ KIND_LABEL[it.kind] }}</span>
            <a :href="it.t.url" target="_blank" rel="noopener" class="ttitle">{{ it.t.title }}</a>
          </div>
          <div class="tmeta">
            <span>{{ it.t.buyer || '—' }}</span> · <span>{{ it.t.region }}{{ it.t.county ? ' / ' + it.t.county : '' }}</span> · <span>{{ it.t.date }}</span>
            <template v-if="it.deadline"> · <b style="color:#B00020">截止 {{ it.deadline }}（剩 {{ it.daysLeft }} 天）</b></template>
            <template v-if="it.t.budget && it.t.budget !== '—'"> · 预算 {{ it.t.budget }}</template>
            <template v-if="it.t.term && it.t.term !== '—'"> · {{ it.t.term }}</template>
            <span class="badge" v-for="g in it.t.tags" :key="g" style="margin-left:4px">{{ g }}</span>
          </div>
          <div class="tnote" v-if="it.t.note">{{ it.t.note }}</div>
        </div>
        <div v-if="!listLive.length" class="muted small" style="padding:10px 0">当前没有进行中的招投标</div>
      </div>

      <details style="margin-top:12px">
        <summary class="small" style="cursor:pointer">近 90 天招投标动态（{{ recent.length }} 条）</summary>
        <div style="margin-top:8px">
          <div class="titem" v-for="t in recent" :key="t.id">
            <div class="tline">
              <span class="kind" :class="t.type === '招标' ? 'bid' : t.type === '采购意向' ? 'plan' : 'other'">{{ t.type }}</span>
              <a :href="t.url" target="_blank" rel="noopener" class="ttitle">{{ t.title }}</a>
            </div>
            <div class="tmeta">
              <span>{{ t.region }}{{ t.county ? ' / ' + t.county : '' }}</span> · <span>{{ t.date }}</span>
              <span v-if="t.status && t.status !== '待人工复核'"> · {{ t.status }}</span>
            </div>
          </div>
          <div v-if="!recent.length" class="muted small">近 90 天无招投标记录</div>
        </div>
      </details>
    </div>

    <div class="card">
      <div class="small muted">
        说明：地图为地市级聚合视图（{{ META.cities.length }} 个地市），点位位于各市地理中心，用于规模对比，
        <b>不代表医院精确坐标</b>。气泡颜色：<span style="color:#B00020">■</span> 可开发池 &gt; 8000 万元 ·
        <span style="color:#B5760F">■</span> 3000—8000 万 · <span style="color:#2E5FA3">■</span> 800—3000 万 ·
        <span style="color:#7C93B0">■</span> &lt; 800 万。数据基准日 {{ META.generated }}。
      </div>
    </div>
  </div>
</template>

<style scoped>
.tlist { display:flex; flex-direction:column; gap:8px }
.titem { border:1px solid #E3E8EF; border-radius:8px; padding:8px 10px; background:#FBFCFE }
.tline { display:flex; align-items:flex-start; gap:6px; flex-wrap:wrap }
.ttitle { color:#1F3864; font-weight:600; text-decoration:none; font-size:13.5px; line-height:1.35 }
.ttitle:hover { text-decoration:underline }
.tmeta { margin-top:3px; font-size:12px; color:#42505F; line-height:1.6 }
.tnote { margin-top:2px; font-size:11.5px; color:#6B7785; line-height:1.55 }
.kind { flex:0 0 auto; font-size:11px; padding:1px 6px; border-radius:4px; margin-top:2px; border:1px solid transparent }
.kind.bid { background:#E6EFFA; color:#24548F; border-color:#C9DAF2 }
.kind.plan { background:#FDF3DC; color:#8A5A05; border-color:#F0D9A8 }
.kind.scheme { background:#E8F3EC; color:#1E6B3A; border-color:#BFE0CB }
.kind.other { background:#EEF1F5; color:#4A5666; border-color:#DAE1EA }
.btn.tiny { padding:3px 9px; font-size:12px; border-radius:5px }
</style>
