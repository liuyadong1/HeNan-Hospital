<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { HOSPITALS, PIPE_LABEL, PIPE_DESC, fmt, stClass } from '../data'

const router = useRouter()
const groups = computed(() => {
  const keys = ['P0', 'P1', 'P2', 'P3', 'P4']
  return keys.map(k => ({
    key: k,
    label: PIPE_LABEL[k],
    desc: PIPE_DESC[k],
    items: HOSPITALS.filter(h => h.pipeline === k).sort((a, b) => b.fee - a.fee)
  }))
})
const total = (k: string) => HOSPITALS.filter(h => h.pipeline === k).reduce((s, h) => s + h.fee, 0)
function open(id: number) { router.push(`/hospital/${id}`) }
</script>

<template>
  <div class="page">
    <div class="card" style="margin-bottom:14px">
      <h2 class="sec" style="margin-top:0">窗口雷达：按「可介入时点」分层</h2>
      <div class="small muted">
        P0 = 标前可塑 / 正在招标 / 招标终止待重启；P1 = 无排他且评级 A；P2 = 评级 B 或部分系统在位、可平行切入；
        P3 = 评级 C/D 或存量合同 2032 年前到期；P4 = 长周期锁定或在建。每层按年能源费用降序。
      </div>
    </div>

    <div class="pgroup" v-for="g in groups" :key="g.key">
      <h3>
        <span class="pill" :class="g.key.toLowerCase()">{{ g.label }}</span>
        <span class="small muted">{{ g.items.length }} 家 · 年能源费用合计 {{ fmt(total(g.key)) }} 万元</span>
      </h3>
      <div class="small muted" style="margin-bottom:8px">{{ g.desc }}</div>
      <div class="panel">
        <table v-if="g.items.length">
          <thead>
            <tr>
              <th>医院</th><th class="m-hide">地市 / 县区</th>
              <th class="num">年能源费(万元)</th><th class="m-hide">托管状态</th>
              <th class="m-hide">评级</th><th>建议动作时点</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in g.items" :key="h.id" @click="open(h.id)">
              <td><div class="hname">{{ h.name }}</div><div class="hsub">{{ h.level }} · {{ h.kind }}医院</div></td>
              <td class="m-hide">{{ h.city }}<span class="hsub"> / {{ h.county }}</span></td>
              <td class="num"><b>{{ fmt(h.fee) }}</b></td>
              <td class="m-hide"><span class="st" :class="stClass(h.emc)">{{ h.emc }}</span></td>
              <td class="m-hide"><span class="tag" :class="'g-' + h.grade">{{ h.grade }}</span></td>
              <td class="small">{{ h.window || '—' }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else class="muted" style="padding:14px 16px">暂无</div>
      </div>
    </div>
  </div>
</template>
