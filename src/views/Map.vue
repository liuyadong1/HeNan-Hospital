<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed } from 'vue'
import { useRouter } from 'vue-router'
import * as echarts from 'echarts/core'
import { MapChart, ScatterChart } from 'echarts/charts'
import { TooltipComponent, VisualMapComponent, TitleComponent, GeoComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { META, fmt, GRADE_LABEL } from '../data'

echarts.use([MapChart, ScatterChart, TooltipComponent, VisualMapComponent, TitleComponent, GeoComponent, CanvasRenderer])

const router = useRouter()
const el = ref<HTMLDivElement>()
const loading = ref(true)
const error = ref('')
const mode = ref<'pool' | 'fee' | 'count'>('pool')
let chart: echarts.ECharts | null = null
let geo: any = null

const metricLabel = computed(() => ({ pool: '可开发费用池', fee: '年能源费用', count: '医院数量' }[mode.value]))

const cityMap = computed(() => {
  const m: Record<string, any> = {}
  for (const c of META.cities) m[c.city] = c
  return m
})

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

  return {
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(255,255,255,.97)',
      borderColor: '#E3E8EF',
      textStyle: { color: '#1B2433', fontSize: 12.5 },
      formatter: (p: any) => {
        const n = p.name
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
    series: [
      {
        type: 'map',
        map: 'henan',
        geoIndex: 0,
        data: values
      },
      {
        type: 'scatter',
        coordinateSystem: 'geo',
        symbolSize: (v: any) => Math.max(9, Math.min(34, 7 + Math.sqrt(v[2]) * 1.6)),
        itemStyle: { opacity: 0.78, borderColor: '#fff', borderWidth: 1.2 },
        emphasis: { itemStyle: { opacity: 1 } },
        data: bubbles
      }
    ],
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
</script>

<template>
  <div class="page">
    <div class="card" style="padding:12px 16px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <b style="color:#1F3864">地市分布地图</b>
          <span class="small muted" style="margin-left:8px">色块按「{{ metricLabel }}」着色，气泡大小＝该市医院数；点击城市下钻</span>
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn" :class="{ ghost: mode !== 'pool' }" @click="setMode('pool')">可开发池</button>
          <button class="btn" :class="{ ghost: mode !== 'fee' }" @click="setMode('fee')">能源费用</button>
          <button class="btn" :class="{ ghost: mode !== 'count' }" @click="setMode('count')">医院数</button>
        </div>
      </div>
    </div>

    <div class="card" style="padding:8px;position:relative">
      <div v-if="loading" class="muted" style="padding:80px;text-align:center">地图加载中…</div>
      <div v-if="error" class="muted" style="padding:40px;text-align:center;color:#B00020">{{ error }}</div>
      <div ref="el" style="width:100%;height:min(72vh,680px)"></div>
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
