<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { META, fmt } from '../data'

const router = useRouter()
const cities = computed(() => META.cities)
const maxFee = Math.max(...cities.value.map(c => c.fee))

function drill(city: string) {
  router.push({ path: '/hospitals', query: { city } })
}
</script>

<template>
  <div class="page">
    <div class="meta-line">
      <div>按地市聚合。可开发池 = 该市无实质排他医院的年能源费用合计；色条为该市托管结构。点击卡片下钻到该市医院列表。</div>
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
