<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { byId, HOSPITALS, GRADE_LABEL, PIPE_LABEL, fmt, stClass } from '../data'
import tendersRaw from '../data/tenders.json'

interface Tender { id: string; date: string; type: string; title: string; buyer: string; region: string; county: string; url: string; note: string }
const TENDERS = tendersRaw as Tender[]

const props = defineProps<{ id: string }>()
const router = useRouter()
const h = computed(() => byId(Number(props.id)))

/* 招投标记录：严格全名匹配（避免「人民医院」这类泛名误配） */
const myTenders = computed(() => {
  if (!h.value) return [] as Tender[]
  const key = (h.value.name || '').replace(/[（）()\s·、，,。.]/g, '')
  if (key.length < 4) return []
  return TENDERS
    .filter(t => {
      const s = (t.title + ' ' + (t.buyer || '')).replace(/[（）()\s·、，,。.]/g, '')
      return s.includes(key)
    })
    .sort((a, b) => b.date.localeCompare(a.date))
})
const hasWin = computed(() => myTenders.value.some(t => t.type === '中标' || t.type === '合同'))
const hasStop = computed(() => myTenders.value.some(t => t.type === '终止' || /暂停|终止/.test(t.title)))
const typeCls = (t: string) => t === '招标' ? 'bid' : t === '中标' || t === '合同' ? 'win' : t === '终止' ? 'stop' : 'plan'

const dims = computed(() => {
  if (!h.value) return []
  const s = h.value.s
  return [
    ['规模（计费面积）', 25, s[0]],
    ['能源费用体量', 20, s[1]],
    ['可介入性', 20, s[2]],
    ['付费能力', 15, s[3]],
    ['系统可节能性', 10, s[4]],
    ['政策与决策环境', 10, s[5]]
  ] as [string, number, number][]
})

const idx = computed(() => HOSPITALS.findIndex(x => x.id === Number(props.id)))
const prev = computed(() => HOSPITALS[idx.value - 1])
const next = computed(() => HOSPITALS[idx.value + 1])

/* 报告下载（访问码） */
const REPORT_HASH = (import.meta.env.VITE_REPORT_CODE_HASH || '').trim()
const showCode = ref(false)
const code = ref('')
const codeErr = ref('')
const reportUrl = computed(() => `${import.meta.env.BASE_URL}reports/${String(props.id).padStart(3, '0')}.docx`)

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}
function openReport() {
  if (!REPORT_HASH) { window.open(reportUrl.value, '_blank'); return }
  if (sessionStorage.getItem('hnem_report_ok') === '1') { window.open(reportUrl.value, '_blank'); return }
  showCode.value = true
}
async function confirmCode() {
  codeErr.value = ''
  if (await sha256(code.value) === REPORT_HASH) {
    sessionStorage.setItem('hnem_report_ok', '1')
    showCode.value = false
    window.open(reportUrl.value, '_blank')
  } else {
    codeErr.value = '下载码不正确'
  }
}
</script>

<template>
  <div class="page" v-if="h">
    <div class="detail-head">
      <div style="display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div>
          <h2>{{ h.name }}</h2>
          <div>
            <span class="badge">{{ h.level }}</span>
            <span class="badge">{{ h.nature }}</span>
            <span class="badge">{{ h.city }} {{ h.county }}</span>
            <span class="badge">{{ h.kind }}医院 · {{ h.climate }}</span>
            <span class="st" :class="stClass(h.emc)">{{ h.emc }}</span>
            <span class="tag" :class="'g-' + h.grade">{{ GRADE_LABEL[h.grade] }} · {{ h.score }}分</span>
          </div>
          <div class="hsub" v-if="h.alias">{{ h.alias }}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap">
          <button class="btn ghost" @click="router.push('/hospitals')">返回医院库</button>
          <button class="btn" @click="openReport">下载评估报告</button>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="kv">
        <div class="k">床位规模</div>
        <div>{{ fmt(h.beds) }} 张　<span class="hsub">{{ h.bedsNote }}</span></div>
        <div class="k">建筑面积</div>
        <div>{{ fmt(h.area, 1) }} 万㎡　<span class="hsub">{{ h.areaNote }}</span></div>
        <div class="k">计费面积</div>
        <div>{{ fmt(h.areaEff, 2) }} 万㎡</div>
        <div class="k">职工人数</div>
        <div>{{ h.staff ? fmt(h.staff) + ' 人' : '未公开' }}</div>
        <div class="k">预算收入</div>
        <div>{{ fmt(h.revenue, 1) }} 亿元　<span class="hsub">{{ h.revNote }}</span></div>
        <div class="k">年能源费用</div>
        <div><b>{{ fmt(h.fee) }}</b> 万元（{{ fmt(h.intensity) }} 元/㎡·a）</div>
        <div class="k">托管标的额</div>
        <div>{{ fmt(h.feeContract) }} 万元/年（含运行人员 10%—15%）</div>
        <div class="k">能耗占收入</div>
        <div>{{ fmt(h.feeShare, 2) }} %（{{ fmt(h.wanyuan) }} 元/万元）</div>
        <div class="k">数据可信度</div>
        <div>{{ h.conf }}</div>
        <div class="k">窗口分层</div>
        <div>{{ PIPE_LABEL[h.pipeline] }}</div>
        <template v-if="h.buildNote">
          <div class="k">在建 / 新院区</div>
          <div><span class="badge" style="background:#FDF3DC;color:#8A5A05">在建</span> {{ h.buildNote }}</div>
        </template>
      </div>
    </div>

    <div class="card" v-if="myTenders.length">
      <div class="sect" style="margin-top:0">
        招投标与合同记录
        <span class="badge" style="margin-left:6px">{{ myTenders.length }} 条</span>
        <span v-if="hasWin" class="st win" style="margin-left:6px">已查到中标/合同</span>
        <span v-if="hasStop" class="st stop" style="margin-left:6px">有终止/暂停</span>
      </div>
      <div class="hsub" style="margin-bottom:8px">
        来自河南省政府采购网等公开渠道自动抓取，与本院档案名称严格匹配；点击可查看原始公告。
      </div>
      <table>
        <thead><tr><th style="width:96px">日期</th><th style="width:76px">类型</th><th>公告标题</th><th style="width:110px">采购人</th></tr></thead>
        <tbody>
          <tr v-for="t in myTenders" :key="t.id">
            <td class="small">{{ t.date }}</td>
            <td><span class="st" :class="typeCls(t.type)">{{ t.type }}</span></td>
            <td><a :href="t.url" target="_blank" rel="noopener">{{ t.title }}</a></td>
            <td class="small">{{ t.buyer || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <div class="hsub" style="margin-top:8px" v-if="hasWin">
        提示：出现中标/合同记录通常意味着该院已进入托管执行期，评估时应核对在位单位与到期时间。
      </div>
    </div>

    <div class="card">
      <div class="sect" style="margin-top:0">能源系统构成</div>
      <div>{{ h.energy }}</div>

      <div class="sect">已实施节能改造</div>
      <div>{{ h.retrofit }}</div>

      <div class="sect">能源审计</div>
      <div>{{ h.audit }}</div>

      <div class="sect">托管现状与合同</div>
      <div class="kv">
        <div class="k">托管现状</div><div>{{ h.emc }}</div>
        <div class="k">在位单位</div><div>{{ h.vendor }}</div>
        <div class="k">合作方式</div><div>{{ h.mode }}</div>
        <div class="k">合同期限</div><div>{{ h.term }}</div>
        <div class="k">再招标窗口</div><div>{{ h.window || '—' }}</div>
      </div>

      <div class="sect">可托管边界</div>
      <table class="mini">
        <thead><tr><th style="width:110px">用能系统</th><th style="width:150px">现状</th><th style="width:110px">可否纳入</th><th>说明</th></tr></thead>
        <tbody>
          <tr v-for="r in h.systems" :key="r[0]">
            <td>{{ r[0] }}</td><td>{{ r[1] }}</td><td>{{ r[2] }}</td><td class="hsub">{{ r[3] }}</td>
          </tr>
        </tbody>
      </table>
      <div class="note">结论：{{ h.boundary }}</div>

      <div class="sect">可行性评分（{{ h.score }}/100）</div>
      <div class="bars">
        <div class="bar" v-for="d in dims" :key="d[0]">
          <div>{{ d[0] }}</div>
          <div class="t"><i :style="{ width: Math.round(d[2] / d[1] * 100) + '%' }"></i></div>
          <div class="num">{{ d[2] }}/{{ d[1] }}</div>
        </div>
      </div>

      <div class="sect">节能潜力</div>
      <div>按节能率 {{ Math.round(h.potRate * 100) }}% 测算，年可节能收益约 <b>{{ fmt(h.potFee) }}</b> 万元。</div>
      <div class="note" v-if="h.flag">测算说明：{{ h.flag }}</div>

      <div class="sect">市场开发建议</div>
      <div>{{ h.note }}</div>

      <div class="sect">数据来源</div>
      <div class="hsub">{{ h.src }}</div>
    </div>

    <div style="display:flex;justify-content:space-between;margin-top:14px">
      <button class="btn ghost" v-if="prev" @click="router.push('/hospital/' + prev.id)">← {{ prev.name }}</button>
      <span v-else></span>
      <button class="btn ghost" v-if="next" @click="router.push('/hospital/' + next.id)">{{ next.name }} →</button>
    </div>

    <div v-if="showCode" class="gate" style="background:rgba(18,26,38,.5)">
      <div class="box">
        <h2>下载评估报告</h2>
        <p>请输入报告下载码。</p>
        <input type="password" v-model="code" placeholder="下载码" @keyup.enter="confirmCode" />
        <div class="err">{{ codeErr }}</div>
        <div style="display:flex;gap:8px">
          <button class="btn ghost" style="flex:1" @click="showCode = false">取消</button>
          <button class="btn" style="flex:1" @click="confirmCode">确认</button>
        </div>
      </div>
    </div>
  </div>

  <div class="page" v-else>
    <div class="card">未找到该医院。<RouterLink to="/hospitals">返回医院库</RouterLink></div>
  </div>
</template>
