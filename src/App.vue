<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { META } from './data'

const route = useRoute()
const unlocked = ref(true)
const pwd = ref('')
const err = ref('')

const SITE_HASH = (import.meta.env.VITE_SITE_PASS_HASH || '').trim()

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}

onMounted(() => {
  if (!SITE_HASH) { unlocked.value = true; return }
  unlocked.value = sessionStorage.getItem('hnem_unlocked') === '1'
})

async function tryUnlock() {
  err.value = ''
  const h = await sha256(pwd.value)
  if (h === SITE_HASH) {
    sessionStorage.setItem('hnem_unlocked', '1')
    unlocked.value = true
  } else {
    err.value = '访问码不正确'
  }
}

const navs = [
  { to: '/', label: '总览' },
  { to: '/hospitals', label: '医院库' },
  { to: '/map', label: '地图' },
  { to: '/tenders', label: '招投标' },
  { to: '/cities', label: '地市概览' },
  { to: '/pipeline', label: '窗口雷达' },
  { to: '/expiry', label: '到期日历' },
  { to: '/about', label: '口径与说明' }
]
const isOn = (p: string) => p === '/' ? route.path === '/' : route.path.startsWith(p)
</script>

<template>
  <div v-if="!unlocked" class="gate">
    <div class="box">
      <h2>访问受限</h2>
      <p>本站为内部资料，请输入访问码。</p>
      <input type="password" v-model="pwd" placeholder="访问码" @keyup.enter="tryUnlock" />
      <div class="err">{{ err }}</div>
      <button class="btn" style="width:100%" @click="tryUnlock">进入</button>
    </div>
  </div>

  <template v-else>
    <header class="site-head">
      <div class="wrap">
        <div class="brand">
          <h1>河南省医院能源托管市场地图</h1>
          <div class="sub">
            数据基准日 {{ META.generated }} ｜ 覆盖 {{ META.cities.length }} 个地市 · {{ META.total.n }} 家医院
          </div>
        </div>
        <nav class="nav">
          <RouterLink v-for="n in navs" :key="n.to" :to="n.to" :class="{ on: isOn(n.to) }">{{ n.label }}</RouterLink>
        </nav>
      </div>
    </header>

    <main class="wrap">
      <RouterView />
    </main>

    <footer>
      河南省医院能源托管市场地图（完善版）｜数据来自公开渠道，能源费用与标的额为模型测算值，不等于医院实际账单 ｜
      仅供内部市场研究，不构成投资建议或投标依据
    </footer>
  </template>
</template>
