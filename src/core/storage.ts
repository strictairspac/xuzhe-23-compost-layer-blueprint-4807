import { meta } from './workspace'
import type { Item, Snapshot, State } from './types'

const key = meta.slug + ':workspace:v2'
const legacyKey = meta.slug + ':workspace:v1'

function migrateItem(raw: Item): Item {
  const values = { ...raw.values }
  // 旧版只有点值含水率 water，雨后改为区间：以点值同时作为上下限，复测值留空。
  if (values.moistureLow === undefined && values.water !== undefined) {
    values.moistureLow = values.water
    values.moistureHigh = values.water
    delete values.water
  }
  if (values.moistureMeasured === undefined) values.moistureMeasured = ''
  return { ...raw, values }
}

function migrateRun(raw: Snapshot): Snapshot {
  // 旧版称量单没有输入材料快照，雨后区间口径下无法判断引用了哪些袋，须复算后才能领料
  if (!Array.isArray(raw.inputItems)) {
    return { ...raw, status: 'invalid', invalidReason: '该单建于含水率区间改造前，须按最新雨后区间复算后才能领料。' }
  }
  if (raw.status === 'invalid' || raw.status === 'active') return raw
  return { ...raw, status: 'active' }
}

function normalize(data: unknown): State | undefined {
  if (!data || typeof data !== 'object') return
  const candidate = data as Partial<State>
  if (!Array.isArray(candidate.items) || !Array.isArray(candidate.runs) || !Array.isArray(candidate.handoffs)) return
  if (!['operator', 'reviewer', 'reader'].includes(candidate.role as string)) return
  return {
    items: candidate.items.map(migrateItem),
    runs: candidate.runs.map(migrateRun),
    handoffs: candidate.handoffs,
    role: candidate.role as State['role'],
  }
}

export function readState(): State | undefined {
  try {
    const current = normalize(JSON.parse(localStorage.getItem(key) ?? 'null'))
    if (current) return current
    // 首次升级：读取 v1 快照并迁移含水率字段
    const legacy = normalize(JSON.parse(localStorage.getItem(legacyKey) ?? 'null'))
    return legacy
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
