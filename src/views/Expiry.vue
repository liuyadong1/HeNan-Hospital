<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { HOSPITALS, fmt, stClass } from '../data'

const router = useRouter()

/** 只统计已签约/在建医院的合同到期年份 */
const rows = computed(() => {
  const m = new Map<number, typeof HOSPITALS>()
  for (const h of HOSPITALS) {
    if (!h.expiryYear) continue
    if (!m.has(h.expiryYear)) m.set(h.expiryYear, [] as any)
    m.get(h.expiryYear)!.push(h)
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0])
    .map(([year, items]) => ({
      year,
      items: items.sort((a: any, b: any) => b.fee - a.fee),
      fee: items.reduce((s: number, h: any) => s + h.fee, 0)
    }))
})

const now = new Date().getFullYear()
const near = (y: number) => y - now <= 2
function open(id: number) { router.push(`/hospital/${id}`) }
</script>

<template>
  <div class="page">
    <div class="card" style="margin-bottom:14px">
      <h2 class="sec" style="margin-top:0">合同到期日历</h2>
      <div class="small muted">
        仅列已签约或在建医院（{{ HOSPITALS.filter(h => h.expiryYear).length }} 家）。年份由合同期限文本提取，
        标注「推算」的项目需以合同原件核实。到期前 24 个月即应启动关系重建与备标。
      </div>
    </div>

    <div class="card">
      <div class="yearrow" v-for="r in rows" :key="r.year">
        <div>
          <div class="y">{{ r.year }}</div>
          <div class="small muted">{{ r.items.length }} 家</div>
          <div v-if="near(r.year)" class="pill p0" style="margin-top:4px">临近</div>
        </div>
        <div>
          <div class="small muted" style="margin-bottom:6px">到期标的年能源费用合计 {{ fmt(r.fee) }} 万元</div>
          <div class="items">
            <div class="chip" v-for="h in r.items" :key="h.id" @click="open(h.id)" style="cursor:pointer">
              <b>{{ h.name }}</b>
              <span class="hsub"> · {{ h.city }} · {{ h.emc }} · {{ fmt(h.fee) }} 万/年</span>
            </div>
          </div>
        </div>
      </div>
      <div v-if="!rows.length" class="muted">暂无到期数据</div>
    </div>
  </div>
</template>
