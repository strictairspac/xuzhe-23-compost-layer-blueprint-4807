import type { Field, InputValue, Item, Parameters } from './types'

export function validateFields(fields: Field[], values: Parameters) {
  for (const field of fields) {
    const value = values[field.key]
    if (field.type === 'number') {
      const optional = field.optional === true && (value === '' || value === undefined || value === null)
      if (optional) continue
      if (typeof value !== 'number' || !Number.isFinite(value)) return field.label + '需要填写有效数值。'
      if (field.min !== undefined && value < field.min) return field.label + '应至少为 ' + field.min + '。'
      if (field.max !== undefined && value > field.max) return field.label + '应至多为 ' + field.max + '。'
    } else if (typeof value !== 'string' || !value.trim()) {
      return '请填写' + field.label + '。'
    } else if (field.type === 'select' && !field.options?.includes(value)) {
      return '请重新选择' + field.label + '。'
    }
  }
  const low = values.moistureLow
  const high = values.moistureHigh
  if (typeof low === 'number' && typeof high === 'number' && low > high) {
    return '雨后含水率下限不能高于上限。'
  }
  const measured = values.moistureMeasured
  if (typeof measured === 'number' && typeof low === 'number' && typeof high === 'number' && (measured < low || measured > high)) {
    return '现场复测含水率应落在雨后估计区间内；区间判断有误请先调整上下限。'
  }
  return ''
}

export function emptyRecord(fields: Field[]): Item {
  const values: Record<string, InputValue> = {}
  for (const field of fields) {
    values[field.key] = field.type === 'select' ? (field.options?.[0] ?? '') : ''
  }
  return { id: '', name: '', group: '', values, note: '' }
}

export function fieldValue(raw: string, field: Field): InputValue {
  return field.type === 'number' && raw.trim() !== '' ? Number(raw) : raw
}
