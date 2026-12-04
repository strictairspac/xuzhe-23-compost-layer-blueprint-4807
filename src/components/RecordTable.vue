<script setup lang="ts">
import type { Field, Item } from '../core/types'
defineProps<{ items: Item[]; fields: Field[]; editable: boolean }>()
defineEmits<{ edit: [item: Item] }>()

function moistureCell(item: Item) {
  const low = item.values.moistureLow
  const high = item.values.moistureHigh
  if (typeof low !== 'number' || typeof high !== 'number') return '—'
  return `${low}–${high}%`
}
function measuredCell(item: Item) {
  const value = item.values.moistureMeasured
  return typeof value === 'number' ? `${value}%` : '未复测'
}
</script>

<template>
  <div v-if="!items.length" class="empty">没有符合条件的记录。请调整搜索或分组。</div>
  <div v-else class="table-scroll"><table aria-label="业务记录">
    <thead><tr><th scope="col">记录名称</th><th scope="col">分组</th>
      <th scope="col">基料湿重／补料库存 <small>kg</small></th>
      <th scope="col">雨后含水率区间</th>
      <th scope="col">现场复测</th>
      <th scope="col">干基碳 <small>%</small></th>
      <th scope="col">干基氮 <small>%</small></th>
      <th scope="col">试配角色</th>
      <th scope="col">备注</th><th v-if="editable" scope="col">操作</th>
    </tr></thead>
    <tbody><tr v-for="item in items" :key="item.id">
      <th scope="row">{{ item.name }}</th><td>{{ item.group }}</td>
      <td>{{ item.values.weight }}</td>
      <td>{{ moistureCell(item) }}</td>
      <td><StatusPill :tone="typeof item.values.moistureMeasured === 'number' ? 'good' : 'neutral'">{{ measuredCell(item) }}</StatusPill></td>
      <td>{{ item.values.carbon }}</td><td>{{ item.values.nitrogen }}</td>
      <td>{{ item.values.role }}</td><td>{{ item.note || '—' }}</td>
      <td v-if="editable"><AppButton class="small-button" :aria-label="'编辑 ' + item.name" @click="$emit('edit', item)">编辑</AppButton></td>
    </tr></tbody>
  </table></div>
</template>
