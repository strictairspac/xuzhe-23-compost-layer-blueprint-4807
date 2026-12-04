<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { fields } from '../domain/records'
import type { Field, Item } from '../core/types'
import FieldInput from './FieldInput.vue'

const props = defineProps<{ source: Item; onSave: (item: Item) => string; onRemove: (id: string) => string }>()
const emit = defineEmits<{ close: [] }>()
const item = ref({ ...props.source, values: { ...props.source.values } })
const confirm = ref(false)
const error = ref('')
const dialog = ref<HTMLElement>()
let previous: HTMLElement | null
onMounted(() => {
  previous = document.activeElement as HTMLElement | null
  dialog.value?.querySelector('input')?.focus()
})
onBeforeUnmount(() => { previous?.focus() })
function finish(message: string) {
  if (message) error.value = message
  else emit('close')
}
const formFields = fields.filter(field => field.key !== 'moistureMeasured')
const measuredField = computed<Field>(() => fields.find(field => field.key === 'moistureMeasured')!)
const rangeText = computed(() => {
  const low = item.value.values.moistureLow
  const high = item.value.values.moistureHigh
  return typeof low === 'number' && typeof high === 'number' ? `${low}–${high}%` : '先填写区间上下限'
})
const hasMeasured = computed(() => typeof item.value.values.moistureMeasured === 'number')
function clearMeasured() {
  item.value.values.moistureMeasured = ''
}
</script>

<template>
  <div class="edit-layer" @keydown.esc="$emit('close')">
    <section ref="dialog" class="edit-sheet" role="dialog" aria-modal="true" aria-labelledby="editor-heading">
      <div class="editor-title"><h2 id="editor-heading">{{ source.id ? '编辑记录' : '新增记录' }}</h2><AppButton @click="$emit('close')">关闭</AppButton></div>
      <form class="form-grid" novalidate @submit.prevent="finish(onSave(item))">
        <label class="field"><span>记录名称</span><input v-model="item.name" /></label>
        <label class="field"><span>记录分组</span><input v-model="item.group" /></label>
        <div class="form-grid compact"><FieldInput v-for="field in formFields" :key="field.key" :field="field"
          :value="item.values[field.key] ?? ''" @change="item.values[field.key] = $event" /></div>
        <fieldset class="moisture-box">
          <legend>雨后复测（现场只够复测一袋时填写）</legend>
          <p class="moisture-hint">当前估计区间 <strong>{{ rangeText }}</strong>。补录复测值后，用到本袋的待领称量单会立即失效，须复算后才能领料。</p>
          <div class="moisture-row">
            <FieldInput :field="measuredField" :value="item.values.moistureMeasured ?? ''"
              @change="item.values.moistureMeasured = $event" />
            <AppButton v-if="hasMeasured" type="button" @click="clearMeasured">清除复测值</AppButton>
          </div>
        </fieldset>
        <label class="field"><span>备注</span><textarea v-model="item.note" rows="2" /></label>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
        <div class="actions action-row"><AppButton primary type="submit">保存记录</AppButton>
          <AppButton v-if="source.id" @click="confirm ? finish(onRemove(item.id)) : (confirm = true)">{{ confirm ? '确认删除' : '删除记录' }}</AppButton>
        </div>
      </form>
    </section>
  </div>
</template>
