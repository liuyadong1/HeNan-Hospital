<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { HOSPITALS, META, fmt } from '../data'
import { calib, OPEN, feeOf } from '../caliber'
import CaliberSwitch from '../components/CaliberSwitch.vue'

const router = useRouter()

/* 按当前口径聚合每个地市：年能源费用合计 + 可开发费用池（无实质排他医院费用） */
const cities = computed(() => {
  const map = new Map<string, { pool: number; fee: number }>()
  for (const h of HOSPITALS as any[]) {
    const cur = map.get(h.city) || { pool: 0, fee: 0 }
    const f = feeOf(h)
    cur.fee += f
    if (OPEN.has(h.emc)) cur.pool += f
    map.set(h.city, cur)
  }
  return META.cities.map(c => {
    const agg = map.get(c.city) || { pool: 0, fee: 0 }
    return { ...c, fee: agg.fee, pool: agg.pool }
  })
})

const maxFee = computed(() => Math.max(...cities.value.map(c => c.fee)))

function drill(city: string) {
  router.push({ path: '/hospitals', query: { city } })
}
</script>

<template>
  <div class="page">
    <CaliberSwitch compact />
    <div class="meta-line">
      <div>
        按地市聚合。可开发池 = 该市无实质排他医院的年能源费用合计；色条为该市托管结构。点击卡片下钻到该市医院列表。
        <span v-if="calib === 'calibrated'" style="color:#B00020">（当前为龙头实测校准口径）</span>
      </div>
    </div>
    <div class="citygrid">
      <div class="ccard" v-for="c in cities" :key="c.city" @click="drill(c.city)">
        <div class="top">
          <h3>{{ c.city }}</h3>
          <div class="n">{{ c.n }} 家 · {{ fmt(c.beds) }} 床</div>
        </div>
        <div class="fee">{{ fmt(c.fee) }} <small>万元/年能源费用</small></div>
        <div class="n">建筑面积 {{ fmt(c.area, 1) }} 万㎡ · 可开发池 {{ fmt(c.pool) }} 万元/年</div>
        <div class="mini-bars">
          <i :style="{ width: (c.locked / c.n * 100) + '%', background: '#E08A9B' }"></i>
          <i :style="{ width: (c.partial / c.n * 100) + '%', background: '#E8C57A' }"></i>
          <i :style="{ width: (c.open_ / c.n * 100) + '%', background: '#7CB79A' }"></i>
        </div>
        <div class="legend">
          <span>已托管 {{ c.locked }}</span>
          <span>部分 {{ c.partial }}</span>
          <span>可开发 {{ c.open_ }}</span>
          <span>A/B {{ c.a }}/{{ c.b }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
