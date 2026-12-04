<script setup lang="ts">
import type { Result } from '../core/types'
import PlotPanel from './PlotPanel.vue'
import MetricsStrip from './MetricsStrip.vue'
defineProps<{ result: Result }>()
</script>

<template>
  <div class="result-stack" data-testid="result">
    <section class="panel">
      <h2>{{ result.headline }}</h2>
      <p>{{ result.summary }}</p>
      <MetricsStrip :metrics="result.metrics" />
      <div v-if="result.robust" class="robust-note" :data-robust="result.robust.robust">
        <template v-if="result.robust.robust">
          <strong>通用称法保证</strong>
          <p>已对 {{ result.robust.corners }} 种含水率角点组合逐一核对，下列称量在任意组合下都落在目标窗口；已复测的袋按点值、未复测的袋按区间两端参与计算。</p>
          <ul class="range-chips">
            <li v-for="row in result.robust.ranges" :key="row.itemId">
              <span>{{ row.name }}</span>
              <StatusPill :tone="row.measured ? 'good' : 'neutral'">{{ row.measured ? '已复测' : `${row.low}–${row.high}%` }}</StatusPill>
            </li>
          </ul>
        </template>
        <template v-else>
          <strong>单袋复测指引</strong>
          <p v-if="result.robust.rescue.length">现场只够复测一袋时，按下列顺序选袋；读数落在对应区间才配得成，其余各袋仍按原含水率区间计算。复测其他袋或读数越界都配不成。</p>
          <p v-else>逐袋评估后确认：任何一袋复测为确定值，其余袋仍在原区间内变化时都无法同时满足碳氮比与含水率目标。请放宽目标窗口、提高领料限额或重新备料。</p>
          <ul v-if="result.robust.rescue.length" class="rescue-list">
            <li v-for="(option, index) in result.robust.rescue" :key="option.itemId" :data-primary="index === 0">
              <div>
                <h3>{{ index === 0 ? '首选复测' : '备选复测' }} · {{ option.name }}</h3>
                <p>该袋估计区间 {{ option.bagLow }}–{{ option.bagHigh }}%，复测读数须落在下方区间。</p>
              </div>
              <StatusPill :tone="index === 0 ? 'warn' : 'neutral'">{{ (option.moistureLow * 100).toFixed(1) }}–{{ (option.moistureHigh * 100).toFixed(1) }}%</StatusPill>
            </li>
          </ul>
        </template>
      </div>
    </section>
    <section class="panel"><PlotPanel :plot="result.plot" />
      <ul class="findings"><li v-for="finding in result.findings" :key="finding.id">
        <div><h3>{{ finding.title }}</h3><p>{{ finding.detail }}</p></div><StatusPill :tone="finding.tone">{{ finding.value }}</StatusPill>
      </li></ul>
    </section>
  </div>
</template>
