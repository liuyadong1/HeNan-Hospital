<script setup lang="ts">
import { calib } from '../caliber'

defineProps<{ compact?: boolean }>()
</script>

<template>
  <div class="caliber-bar" :class="{ compact }">
    <div class="txt">
      <b>口径</b>
      <span class="hsub">
        {{ calib === 'model' ? '行业均值（保守）' : '龙头实测校准（接近真实）' }}
      </span>
    </div>
    <div class="btns">
      <button class="btn" :class="{ ghost: calib !== 'model' }" @click="calib = 'model'">行业均值</button>
      <button class="btn" :class="{ ghost: calib !== 'calibrated' }" @click="calib = 'calibrated'">龙头实测校准</button>
    </div>
  </div>
</template>

<style scoped>
.caliber-bar {
  display: flex; justify-content: space-between; align-items: center; gap: 12px;
  flex-wrap: wrap; background: #fff; border: 1px solid #E3E8EF; border-radius: 10px;
  padding: 10px 14px; margin-bottom: 12px;
}
.caliber-bar.compact { padding: 8px 12px; margin-bottom: 10px; }
.caliber-bar .txt { display: flex; align-items: center; gap: 8px; }
.caliber-bar .txt b { color: #1F3864; font-size: 13px; }
.caliber-bar .btns { display: flex; gap: 8px; }
.caliber-bar .btn { font-size: 12.5px; padding: 5px 12px; }
</style>
