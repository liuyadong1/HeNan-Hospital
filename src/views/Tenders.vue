<script setup lang="ts">
import { ref, computed } from 'vue'
import tenders from '../data/tenders.json'

interface Tender {
  id: string; date: string; type: string; title: string; buyer: string
  region: string; county: string; budget: string; term: string
  source: string; url: string; tags: string[]; status: string; note: string
}
const ALL = tenders as Tender[]

const kw = ref('')
const type = ref('')
const region = ref('')
const onlyNew = ref(true)

const types = ['招标', '采购意向', '中标', '终止', '合同', '采购', '方案征询']
const regions = [...new Set(ALL.map(t => t.region))].sort()

const DAY = 86400000
const now = Date.now()
const isNew = (d: string) => (now - new Date(d + 'T00:00:00+08:00').getTime()) <= 14 * DAY

const rows = computed(() => {
  const k = kw.value.trim().toLowerCase()
  return ALL
    .filter(t => {
      if (onlyNew.value && !isNew(t.date)) return false
      if (type.value && t.type !== type.value) return false
      if (region.value && t.region !== region.value) return false
      if (k) {
        const s = (t.title + t.buyer + t.region + t.county + t.tags.join(' ') + t.note).toLowerCase()
        if (!s.includes(k)) return false
      }
      return true
    })
    .sort((a, b) => b.date.localeCompare(a.date))
})

const stats = computed(() => ({
  total: ALL.length,
  fresh: ALL.filter(t => isNew(t.date)).length,
  bid: ALL.filter(t => t.type === '招标' || t.type === '采购意向').length
}))

const typeClass = (t: string) =>
  t === '招标' ? 'bid' : t === '中标' || t === '合同' ? 'win' : t === '终止' ? 'stop' : 'plan'
</script>

<template>
  <div class="page">
    <div class="kpis" style="grid-template-columns:repeat(3,1fr)">
      <div class="kpi"><div class="v">{{ stats.total }}<small>条</small></div><div class="k">累计公告</div></div>
      <div class="kpi"><div class="v">{{ stats.fresh }}<small>条</small></div><div class="k">近 14 天新增</div></div>
      <div class="kpi"><div class="v">{{ stats.bid }}<small>条</small></div><div class="k">招标 / 意向</div></div>
    </div>

    <div class="toolbar" style="grid-template-columns:2fr 1fr 1fr auto">
      <input type="search" v-model="kw" placeholder="搜索医院名 / 地区 / 关键词（如 托管、地源热泵、终止）…" />
      <select v-model="type">
        <option value="">全部类型</option>
        <option v-for="t in types" :key="t" :value="t">{{ t }}</option>
      </select>
      <select v-model="region">
        <option value="">全部地市</option>
        <option v-for="r in regions" :key="r" :value="r">{{ r }}</option>
      </select>
      <button class="btn ghost" @click="onlyNew = !onlyNew">{{ onlyNew ? '看全部历史' : '只看近14天' }}</button>
    </div>

    <div class="meta-line">
      <div>共 <b>{{ rows.length }}</b> 条；数据由「招投标监控」每工作日自动抓取并合并，人工复核后入库</div>
      <div class="small muted">最近更新：{{ ALL.map(t => t.date).sort().slice(-1)[0] }}</div>
    </div>

    <div class="panel">
      <table>
        <thead>
          <tr>
            <th style="width:104px">日期</th>
            <th style="width:76px">类型</th>
            <th>公告标题 / 采购人</th>
            <th class="m-hide" style="width:120px">地区</th>
            <th class="m-hide" style="width:150px">预算 / 中标额</th>
            <th style="width:150px">状态</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in rows" :key="t.id">
            <td class="small">
              {{ t.date }}
              <span v-if="isNew(t.date)" class="tag g-A" style="margin-left:4px">新</span>
            </td>
            <td><span class="st" :class="typeClass(t.type)">{{ t.type }}</span></td>
            <td>
              <a :href="t.url" target="_blank" rel="noopener" class="hname">{{ t.title }}</a>
              <div class="hsub">{{ t.buyer }}<span v-if="t.term !== '—'"> · {{ t.term }}</span></div>
              <div class="hsub" v-if="t.note">　{{ t.note }}</div>
              <div style="margin-top:3px">
                <span class="badge" v-for="g in t.tags" :key="g">{{ g }}</span>
              </div>
            </td>
            <td class="m-hide">{{ t.region }}<span class="hsub"> / {{ t.county }}</span></td>
            <td class="m-hide small">{{ t.budget }}</td>
            <td class="small">{{ t.status }}</td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="6" style="padding:26px;text-align:center" class="muted">没有匹配的公告</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="small muted">
        <b>数据来源</b>：中国政府采购网、河南省政府采购网、各地市公共资源交易中心、医院官网。<br />
        <b>监控频率</b>：工作日每天 08:30 自动抓取，命中关键词（医院 + 合同能源管理 / 能源托管 / 能源费用 / 节能改造 / 能源审计 / 综合能源）即入库，并推送邮件摘要。<br />
        <b>免责</b>：公告以原始链接为准，本页仅作线索汇总；抓取可能因网站改版或反爬失效，重要项目请人工复核。
      </div>
    </div>
  </div>
</template>

<style scoped>
.st.bid{background:#E6EFFA;color:#24548F}
.st.win{background:#E3F3E8;color:#1E6B3A}
.st.stop{background:#FBE9EC;color:#9A1530}
.st.plan{background:#FDF3DC;color:#8A5A05}
</style>
