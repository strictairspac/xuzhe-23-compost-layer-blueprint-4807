import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { Item, Parameters, Role, Snapshot, State } from './types'

type MoistureFingerprint = { low: number; high: number; measured: number | '' }

function moistureFingerprint(item: Item): MoistureFingerprint {
  const values = item.values
  const measured = typeof values.moistureMeasured === 'number' ? values.moistureMeasured : ''
  return {
    low: Number(values.moistureLow),
    high: Number(values.moistureHigh),
    measured,
  }
}

function sameFingerprint(left: MoistureFingerprint, right: MoistureFingerprint): boolean {
  return left.low === right.low && left.high === right.high && left.measured === right.measured
}

function runUsesItem(run: Snapshot, itemId: string): boolean {
  return run.inputItems.some(input => input.id === itemId)
}

// 依据最新材料记录重算一份称量单；输入选择、方案参数沿用原单
function recomputeRun(run: Snapshot, items: Item[]): Snapshot {
  const selected = items.filter(item => run.inputItems.some(input => input.id === item.id))
  if (selected.length !== run.inputItems.length) {
    return { ...run, status: 'invalid', invalidReason: '引用材料已删除，需重新选择输入后再试配。' }
  }
  try {
    const result = evaluate(selected, run.parameters)
    return {
      ...run,
      result,
      status: 'active',
      invalidReason: undefined,
      inputItems: selected.map(item => ({
        id: item.id,
        name: item.name,
        moistureLow: Number(item.values.moistureLow),
        moistureHigh: Number(item.values.moistureHigh),
        measured: typeof item.values.moistureMeasured === 'number',
      })),
    }
  } catch {
    return { ...run, status: 'invalid', invalidReason: '复算未完成，请检查材料成分与试配参数。' }
  }
}

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  // 保存材料后，把含水率发生变化、且用到该材料的待领称量单作废
  function withInvalidation(nextItems: Item[], previousItems: Item[], state: State): State {
    const changed = new Map<string, MoistureFingerprint>()
    for (const item of nextItems) {
      const previous = previousItems.find(old => old.id === item.id)
      if (previous && !sameFingerprint(moistureFingerprint(previous), moistureFingerprint(item))) {
        changed.set(item.id, moistureFingerprint(item))
      }
    }
    if (!changed.size) return { ...state, items: nextItems }
    const runs = state.runs.map(run => {
      if (run.status !== 'active') return run
      const hit = [...changed.keys()].find(itemId => runUsesItem(run, itemId))
      if (!hit) return run
      const fingerprint = changed.get(hit)
      const name = nextItems.find(item => item.id === hit)?.name ?? hit
      const measured = fingerprint?.measured
      return {
        ...run,
        status: 'invalid' as const,
        invalidReason: measured !== undefined && measured !== ''
          ? `${name} 的雨后含水率已补录复测值，本单按旧区间算出，已失效，须复算后才能领料。`
          : `${name} 的雨后含水率估计区间已调整，本单按旧区间算出，已失效，须复算后才能领料。`,
      }
    })
    return { ...state, items: nextItems, runs }
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) {
        const created = { ...item, id: crypto.randomUUID() }
        return commit({ ...current, items: [...current.items, created] })
      }
      const nextItems = current.items.map(existing => existing.id === item.id ? item : existing)
      return commit(withInvalidation(nextItems, current.items, current))
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const nextItems = current.items.filter(item => item.id !== id)
      return commit(withInvalidation(nextItems, current.items, current))
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          inputItems: items.map(item => ({
            id: item.id,
            name: item.name,
            moistureLow: Number(item.values.moistureLow),
            moistureHigh: Number(item.values.moistureHigh),
            measured: typeof item.values.moistureMeasured === 'number',
          })),
          result: evaluate(items, parameters),
          status: 'active',
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    // 复算已失效的称量单；成功后原单就地恢复为有效，失败则保持失效、不可领料
    recompute(runId: string) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const target = current.runs.find(run => run.id === runId)
      if (!target) return '这份称量单已经不存在。'
      const recomputed = recomputeRun(target, current.items)
      return commit({ ...current, runs: current.runs.map(run => run.id === runId ? recomputed : run) })
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const target = current.runs.find(run => run.id === runId)
      if (!target) return '这份演算记录已经不存在。'
      if (target.status === 'invalid') return '该称量单已失效且尚未复算完成，不能签发领料。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
