<script setup lang="ts">
import type { TrendPoint } from '#shared/trends'
const props = defineProps<{
  points: TrendPoint[]
  bars?: boolean
  label: (point: TrendPoint) => string
  description: (point: TrendPoint) => string
  opensMonth: boolean
}>()
defineEmits<{ activate: [point: TrendPoint], hover: [point: TrendPoint], leave: [] }>()
function position(index: number) {
  return props.bars ? 50 + (index + .5) * 900 / Math.max(1, props.points.length) : 50 + index * 900 / Math.max(1, props.points.length - 1)
}
function hitWidth() { return 900 / Math.max(1, props.bars ? props.points.length : props.points.length - 1) }
</script>

<template>
  <g v-for="(point, index) in points" :key="point.startDate" class="interval" role="button" tabindex="0" :aria-label="`${description(point)}. ${opensMonth ? 'Open daily month view' : 'Open supporting transactions'}.`" @click="$emit('activate', point)" @keydown.enter.prevent="$emit('activate', point)" @keydown.space.prevent="$emit('activate', point)" @mouseenter="$emit('hover', point)" @focus="$emit('hover', point)" @blur="$emit('leave')">
    <rect :x="Math.max(40, position(index) - hitWidth() / 2)" y="30" :width="Math.min(hitWidth(), 960 - Math.max(40, position(index) - hitWidth() / 2))" height="270" fill="transparent" />
    <line :x1="position(index)" y1="250" :x2="position(index)" y2="258" stroke="#94a3b8" />
    <text :x="position(index)" y="282" text-anchor="middle" font-size="12">{{ label(point) }}</text>
  </g>
</template>

<style scoped>
.interval { cursor: pointer; }
.interval:hover rect, .interval:focus rect { fill: #047857; fill-opacity: .06; }
.interval:focus { outline: none; }
.interval:focus text { text-decoration: underline; font-weight: bold; }
</style>
