<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import tenders from '../data/tenders.json'

interface Tender {
  id: string; date: string; type: string; title: string; buyer: string
  region: string; county: string; budget: string; term: string
  source: string; url: string; tags: string[]; status: string; note: string
}
const ALL = tenders as Tender[]

/* ---------- 人工复核（localStorage，仅本机生效） ---------- */
const REVIEW_KEY = 'hnem_tender_review_v1'
const review = ref<Record<string, 'ok' | 'ignored'>>((() => {
  try { return JSON.parse(localStorage.getItem(REVIEW_KEY) || '{}') } catch { return {} }
})())
watch(review, v => { try { localStorage.setItem(REVIEW_KEY, JSON.stringify(v)) } catch {} }, { deep: true })

const isAuto = (t: Tender) => (t.tags || []).includes('自动抓取')
const stateOf = (t: Tender) => review.value[t.id] || (isAuto(t) ? 'pending' : 'ok')
function mark(t: Tender, v: 'ok' | 'ignored') { review.value = { ...review.value, [t.id]: v } }
function resetReview() { review.value = {} }

const pendingCount = computed(() => ALL.filter(t => stateOf(t) === 'pending').length)
const ignoredCount = computed(() => ALL.filter(t => stateOf(t) === 'ignored').length)
const okCount = computed(() => ALL.filter(t => stateOf(t) === 'ok').length)

/* ---------- 筛选 ---------- */
const kw = ref('')
const type = ref('')
const region = ref('')
const onlyNew = ref(false)
const showIgnored = ref(false)
const onlyPending = ref(false)

const types = ['招标', '采购意向', '中标', '终止', '合同', '采购', '方案征询', '其他']
const regions = [...new Set(ALL.map(t => t.region))].sort()

const DAY = 86400000
const now = Date.now()
const isNew = (d: string) => (now - new Date(d + 'T00:00:00+08:00').getTime()) <= 14 * DAY

const rows = computed(() => {
  const k = kw.value.trim().toLowerCase()
  return ALL
    .filter(t => {
      const st = stateOf(t)
      if (st === 'ignored' && !showIgnored.value) return false
      if (onlyPending.value && st !== 'pending') return false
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

const typeClass = (t: string) =>
  t === '招标' ? 'bid' : t === '中标' || t === '合同' ? 'win' : t === '终止' ? 'stop' : 'plan'
</script>

<template>
  <div class="page">
    <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
      <div class="kpi"><div class="v">{{ ALL.length }}<small>条</small></div><div class="k">累计公告</div></div>
      <div class="kpi"><div class="v">{{ pendingCount }}<small>条</small></div><div class="k">待人工复核</div></div>
      <div class="kpi"><div class="v">{{ okCount }}<small>条</small></div><div class="k">已确认 / 人工录入</div></div>
      <div class="kpi"><div class="v">{{ ignoredCount }}<small>条</small></div><div class="k">已忽略</div></div>
    </div>

    <div class="toolbar" style="grid-template-columns:2fr 1fr 1fr auto auto auto">
      <input type="search" v-model="kw" placeholder="搜索医院名 / 地区 / 关键词…" />
      <select v-model="type">
        <option value="">全部类型</option>
        <option v-for="t in types" :key="t" :value="t">{{ t }}</option>
      </select>
      <select v-model="region">
        <option value="">全部地市</option>
        <option v-for="r in regions" :key="r" :value="r">{{ r }}</option>
      </select>
      <button class="btn" :class="{ ghost: !onlyPending }" @click="onlyPending = !onlyPending">
        只看待复核{{ pendingCount ? `(${pendingCount})` : '' }}
      </button>
      <button class="btn" :class="{ ghost: !showIgnored }" @click="showIgnored = !showIgnored">显示已忽略</button>
      <button class="btn ghost" @click="resetReview" title="清除本机所有复核标记">重置复核</button>
    </div>

    <div class="meta-line">
      <div>共 <b>{{ rows.length }}</b> 条；自动抓取的条目标记「待复核」，确认后计入正式台账</div>
      <div class="small muted">复核记录保存在本机浏览器（localStorage），换设备不同步</div>
    </div>

    <div class="panel">
      <table>
        <thead>
          <tr>
            <th style="width:100px">日期</th>
            <th style="width:70px">类型</th>
            <th>公告标题 / 采购人</th>
            <th class="m-hide" style="width:112px">地区</th>
            <th class="m-hide" style="width:140px">预算 / 中标额</th>
            <th style="width:150px">状态</th>
            <th class="m-hide" style="width:132px">复核</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in rows" :key="t.id" :class="{ dim: stateOf(t) === 'ignored' }">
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
            <td class="m-hide">{{ t.region }}<span class="hsub" v-if="t.county"> / {{ t.county }}</span></td>
            <td class="m-hide small">{{ t.budget }}</td>
            <td class="small">
              <span v-if="stateOf(t) === 'pending'" class="st plan">待复核</span>
              <span v-else-if="stateOf(t) === 'ignored'" class="st stop">已忽略</span>
              <span v-else class="st win">已确认</span>
              <div class="hsub" style="margin-top:2px">{{ t.status }}</div>
            </td>
            <td class="m-hide">
              <template v-if="stateOf(t) !== 'ok'">
                <button class="btn tiny" @click="mark(t, 'ok')">确认</button>
                <button class="btn tiny ghost" @click="mark(t, 'ignored')">忽略</button>
              </template>
              <button v-else class="btn tiny ghost" @click="mark(t, 'ignored')">撤销</button>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="7" style="padding:26px;text-align:center" class="muted">没有匹配的公告</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="small muted">
        <b>数据来源</b>：河南省政府采购网（无头浏览器）、各地市公共资源交易中心（XHR 拦截）、中国政府采购网（受 IP 限制常不可用）<br />
        <b>监控频率</b>：每天 08:30 / 14:30 自动抓取，命中「医院 + 托管/合同能源管理/能源费用/节能改造/能源审计/节能诊断/综合能源/方案编制/方案设计」即入库并推送邮件；<b>采购意向</b>（合同能源管理采购计划）按省网采购意向列表翻页读正文、内容命中能源关键词后入库<br />
        <b>复核</b>：自动抓取条目默认「待复核」，本页点「确认」计入正式台账、「忽略」后默认隐藏；标记存在本机浏览器<br />
        <b>免责</b>：公告以原始链接为准，本页仅作线索汇总
      </div>
    </div>
  </div>
</template>

<style scoped>
.st.bid{background:#E6EFFA;color:#24548F}
.st.win{background:#E3F3E8;color:#1E6B3A}
.st.stop{background:#FBE9EC;color:#9A1530}
.st.plan{background:#FDF3DC;color:#8A5A05}
.btn.tiny{padding:3px 9px;font-size:12px;border-radius:5px;margin-right:4px}
tr.dim td{opacity:.45}
</style>
