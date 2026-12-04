<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const selected = ref('')
const note = ref('')
const error = ref('')
const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed(() => app.state.handoffs.find(item => item.runId === run.value?.id))
function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
}
function recompute() {
  if (!run.value) return
  error.value = workspace.recompute(run.value.id)
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="失效且未复算的称量单不能签发领料；恢复页面后状态与读数仍按已保存内容呈现。" />
    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <span class="run-choice-head">
              <strong>{{ row.scenario }}</strong>
              <StatusPill :tone="row.status === 'invalid' ? 'warn' : 'good'">{{ row.status === 'invalid' ? '已失效' : '可领料' }}</StatusPill>
            </span>
            <small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
            <small v-if="row.status === 'invalid'" class="feedback">{{ row.invalidReason }}</small>
          </button>
        </div></section>
        <section class="panel">
          <div class="actions"><h2>交接凭证</h2><StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill></div>
          <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }}</small></p>
          <template v-else>
            <div v-if="run.status === 'invalid'" class="invalid-banner compact">
              <p>本单已失效，复算通过前不能签发、不能领料。</p>
              <AppButton primary :disabled="app.state.role === 'reader'" @click="recompute">复算本单</AppButton>
            </div>
            <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
          </template>
          <div class="actions action-row">
            <AppButton v-if="!signed && run.status !== 'invalid'" primary :disabled="app.state.role !== 'reviewer'" @click="error = workspace.sign(run.id, note)">{{ meta.handoff }}</AppButton>
            <AppButton :disabled="!signed || app.state.role === 'reader'" @click="exportHandoff(run, signed)">导出凭证</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-if="!signed && run.status !== 'invalid' && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
        </section>
      </div>
      <ResultPanel :result="run.result" />
    </div>
    <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
  </main>
</template>
