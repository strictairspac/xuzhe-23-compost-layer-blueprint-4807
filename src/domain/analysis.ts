import type { Finding, Item, Parameters, RescueOption, Result, RobustReport } from '../core/types'

type Rate = { weight: number; water: number; carbon: number; nitrogen: number }
type Bag = { item: Item; wet: number; low: number; high: number; measured: number | undefined; carbonPct: number; nitrogenPct: number; role: string }
type Bound = { a: number; b: number; d: number }
type Point = [number, number]
type Targets = { ratioLow: number; ratioHigh: number; waterLow: number; waterHigh: number; carbonCap: number; nitrogenCap: number }

const epsilon = 1e-8
const scanSteps = 200

const zeroRate: Rate = { weight: 0, water: 0, carbon: 0, nitrogen: 0 }

// 每 kg 湿料：含水率为分数 m，碳氮按干物质折算
function rateAt(moisture: number, carbonPct: number, nitrogenPct: number): Rate {
  return {
    weight: 1,
    water: moisture,
    carbon: (1 - moisture) * carbonPct / 100,
    nitrogen: (1 - moisture) * nitrogenPct / 100,
  }
}

function apply(sum: Rate, rate: Rate, weight: number): Rate {
  return {
    weight: sum.weight + weight,
    water: sum.water + rate.water * weight,
    carbon: sum.carbon + rate.carbon * weight,
    nitrogen: sum.nitrogen + rate.nitrogen * weight,
  }
}

function amount(value: number): string {
  return `${Number(value.toFixed(3))} kg`
}

// 一袋料参与组合的含水率取值：已复测则只有点值，否则取区间两端
function moistureValues(bag: Bag): number[] {
  if (bag.measured !== undefined) return [bag.measured]
  return bag.low === bag.high ? [bag.low] : [bag.low, bag.high]
}

// 各袋含水率的全部角点组合（复测袋退化为单值）
function moistureCorners(bags: Bag[]): Record<string, number>[] {
  let corners: Record<string, number>[] = [{}]
  for (const bag of bags) {
    const values = moistureValues(bag)
    const grown: Record<string, number>[] = []
    for (const corner of corners) for (const value of values) grown.push({ ...corner, [bag.item.id]: value })
    corners = grown
  }
  return corners
}

function aggregate(bags: Bag[], corner: Record<string, number>, carbonId: string, nitrogenId: string) {
  let base = zeroRate
  let carbonRate: Rate | undefined
  let nitrogenRate: Rate | undefined
  for (const bag of bags) {
    const rate = rateAt(corner[bag.item.id], bag.carbonPct, bag.nitrogenPct)
    if (bag.item.id === carbonId) carbonRate = rate
    else if (bag.item.id === nitrogenId) nitrogenRate = rate
    else base = apply(base, rate, bag.wet)
  }
  return { base, carbonRate: carbonRate!, nitrogenRate: nitrogenRate! }
}

// 半平面统一写成 a*x + b*y >= d，x=碳料湿重、y=氮料湿重
function boundsAt(targets: Targets, base: Rate, carbon: Rate, nitrogen: Rate, carbonLimit: number, nitrogenLimit: number): Bound[] {
  const qLo = targets.waterLow
  const qHi = targets.waterHigh
  const ge = (gb: number, gc: number, gn: number): Bound => ({ a: gc, b: gn, d: -gb })
  return [
    { a: 1, b: 0, d: 0 }, { a: -1, b: 0, d: -carbonLimit },
    { a: 0, b: 1, d: 0 }, { a: 0, b: -1, d: -nitrogenLimit },
    // 碳氮比上界 C/N <= rH  <=>  rH*N - C >= 0
    ge(targets.ratioHigh * base.nitrogen - base.carbon,
      targets.ratioHigh * carbon.nitrogen - carbon.carbon,
      targets.ratioHigh * nitrogen.nitrogen - nitrogen.carbon),
    // 碳氮比下界 C/N >= rL  <=>  C - rL*N >= 0
    ge(base.carbon - targets.ratioLow * base.nitrogen,
      carbon.carbon - targets.ratioLow * carbon.nitrogen,
      nitrogen.carbon - targets.ratioLow * nitrogen.nitrogen),
    // 含水率上界 W/M <= qHi  <=>  qHi*M - W >= 0
    ge(qHi * base.weight - base.water,
      qHi * carbon.weight - carbon.water,
      qHi * nitrogen.weight - nitrogen.water),
    // 含水率下界 W/M >= qLo  <=>  W - qLo*M >= 0
    ge(base.water - qLo * base.weight,
      carbon.water - qLo * carbon.weight,
      nitrogen.water - qLo * nitrogen.weight),
  ]
}

function dedupBounds(bounds: Bound[]): Bound[] {
  const seen = new Set<string>()
  const out: Bound[] = []
  for (const bound of bounds) {
    const key = `${bound.a.toFixed(7)},${bound.b.toFixed(7)},${bound.d.toFixed(7)}`
    if (!seen.has(key)) { seen.add(key); out.push(bound) }
  }
  return out
}

// Sutherland–Hodgman 多边形裁剪，初始矩形按逆时针给出
function clipPolygon(bounds: Bound[], carbonLimit: number, nitrogenLimit: number): Point[] {
  let polygon: Point[] = [[0, 0], [0, nitrogenLimit], [carbonLimit, nitrogenLimit], [carbonLimit, 0]]
  for (const bound of bounds) {
    if (!polygon.length) break
    const next: Point[] = []
    for (let index = 0; index < polygon.length; index++) {
      const A = polygon[index]
      const B = polygon[(index + 1) % polygon.length]
      const fA = bound.a * A[0] + bound.b * A[1] - bound.d
      const fB = bound.a * B[0] + bound.b * B[1] - bound.d
      const insideA = fA >= -epsilon
      const insideB = fB >= -epsilon
      if (insideA && insideB) {
        next.push(B)
      } else if (insideA || insideB) {
        const t = fA / (fA - fB)
        const P: Point = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]
        if (insideB) next.push(P, B)
        else next.push(P)
      }
    }
    polygon = next.filter((point, i, array) => {
      const previous = array[(i + array.length - 1) % array.length]
      return Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 1e-7
    })
  }
  return polygon
}

function robustBounds(effective: Bag[], targets: Targets, carbonLimit: number, nitrogenLimit: number, carbonId: string, nitrogenId: string): Bound[] {
  const all: Bound[] = []
  for (const corner of moistureCorners(effective)) {
    const { base, carbonRate, nitrogenRate } = aggregate(effective, corner, carbonId, nitrogenId)
    all.push(...boundsAt(targets, base, carbonRate, nitrogenRate, carbonLimit, nitrogenLimit))
  }
  return dedupBounds(all)
}

function bagsWithPins(bags: Bag[], pinned: Record<string, number>): Bag[] {
  if (!Object.keys(pinned).length) return bags
  return bags.map(bag => pinned[bag.item.id] === undefined ? bag
    : { ...bag, measured: pinned[bag.item.id], low: pinned[bag.item.id], high: pinned[bag.item.id] })
}

type Solution = { feasible: boolean; polygon: Point[]; x: number; y: number }

function solve(bags: Bag[], targets: Targets, carbonLimit: number, nitrogenLimit: number, carbonId: string, nitrogenId: string,
  pinned: Record<string, number> = {}): Solution {
  const effective = bagsWithPins(bags, pinned)
  const polygon = clipPolygon(robustBounds(effective, targets, carbonLimit, nitrogenLimit, carbonId, nitrogenId), carbonLimit, nitrogenLimit)
  if (!polygon.length) return { feasible: false, polygon, x: 0, y: 0 }
  let best = polygon[0]
  let bestWeight = Infinity
  for (const point of polygon) {
    const weight = point[0] + point[1]
    if (weight < bestWeight - epsilon) { bestWeight = weight; best = point }
  }
  return { feasible: true, polygon, x: clampZero(best[0]), y: clampZero(best[1]) }
}

function clampZero(value: number): number {
  return Math.abs(value) < 1e-7 ? 0 : value
}

// 在角点组合上汇总混合后的实际碳氮比与含水率，给出最坏区间
function worstCase(bags: Bag[], x: number, y: number, carbonId: string, nitrogenId: string, pinned: Record<string, number> = {}) {
  let ratioLow = Infinity
  let ratioHigh = -Infinity
  let moistureLow = Infinity
  let moistureHigh = -Infinity
  for (const corner of moistureCorners(bagsWithPins(bags, pinned))) {
    let total = zeroRate
    for (const bag of bagsWithPins(bags, pinned)) {
      const rate = rateAt(corner[bag.item.id], bag.carbonPct, bag.nitrogenPct)
      const weight = bag.item.id === carbonId ? x : bag.item.id === nitrogenId ? y : bag.wet
      total = apply(total, rate, weight)
    }
    const ratio = total.nitrogen > 0 ? total.carbon / total.nitrogen : NaN
    const moisture = total.weight > 0 ? total.water / total.weight * 100 : NaN
    if (Number.isFinite(ratio)) { ratioLow = Math.min(ratioLow, ratio); ratioHigh = Math.max(ratioHigh, ratio) }
    if (Number.isFinite(moisture)) { moistureLow = Math.min(moistureLow, moisture); moistureHigh = Math.max(moistureHigh, moisture) }
  }
  return { ratioLow, ratioHigh, moistureLow, moistureHigh }
}

// 无通用称法时逐袋扫描：固定该袋读数，其余袋仍取原区间，求可配成的读数段
function rescueScan(bag: Bag, bags: Bag[], targets: Targets, carbonLimit: number, nitrogenLimit: number,
  carbonId: string, nitrogenId: string): RescueOption | undefined {
  const segments: [number, number][] = []
  let segmentStart: number | undefined
  for (let index = 0; index <= scanSteps; index++) {
    const reading = bag.low + (bag.high - bag.low) * index / scanSteps
    const result = solve(bags, targets, carbonLimit, nitrogenLimit, carbonId, nitrogenId, { [bag.item.id]: reading })
    if (result.feasible && segmentStart === undefined) segmentStart = reading
    if (!result.feasible && segmentStart !== undefined) {
      segments.push([segmentStart, bag.low + (bag.high - bag.low) * (index - 1) / scanSteps])
      segmentStart = undefined
    }
  }
  if (segmentStart !== undefined) segments.push([segmentStart, bag.high])
  if (!segments.length) return undefined
  // 多段时合并呈现，保留最长的连续可读区间
  segments.sort((left, right) => (right[1] - right[0]) - (left[1] - left[0]))
  const [low, high] = segments[0]
  return {
    itemId: bag.item.id,
    name: bag.item.name,
    moistureLow: low,
    moistureHigh: high,
    bagLow: bag.low * 100,
    bagHigh: bag.high * 100,
  }
}

function toBags(items: Item[]): { bags: Bag[]; invalid: string } {
  const bags: Bag[] = []
  for (const item of items) {
    const wet = Number(item.values.weight)
    const low = Number(item.values.moistureLow) / 100
    const high = Number(item.values.moistureHigh) / 100
    const measuredRaw = item.values.moistureMeasured
    const measured = typeof measuredRaw === 'number' && Number.isFinite(measuredRaw) ? measuredRaw / 100 : undefined
    const carbonPct = Number(item.values.carbon)
    const nitrogenPct = Number(item.values.nitrogen)
    if (!(wet >= 0) || !(low >= 0) || !(high <= 1) || low > high + epsilon
      || !(carbonPct >= 0) || !(nitrogenPct >= 0) || carbonPct + nitrogenPct > 100 + 1e-6
      || (measured !== undefined && (measured < 0 || measured > 1))) {
      return { bags: [], invalid: item.name }
    }
    bags.push({ item, wet, low, high, measured, carbonPct, nitrogenPct, role: String(item.values.role) })
  }
  return { bags, invalid: '' }
}

export function evaluate(items: Item[], p: Parameters): Result {
  const targets: Targets = {
    ratioLow: Number(p.ratioLow),
    ratioHigh: Number(p.ratioHigh),
    waterLow: Number(p.waterLow) / 100,
    waterHigh: Number(p.waterHigh) / 100,
    carbonCap: Number(p.carbonCap),
    nitrogenCap: Number(p.nitrogenCap),
  }
  const blank = (headline: string, summary: string): Result => ({
    headline, summary, metrics: [], findings: [],
    plot: { title: '固定层与添加料称量', unit: 'kg', variant: 'stack', marks: [] },
  })
  if (!(targets.ratioLow > 0 && targets.ratioHigh >= targets.ratioLow
    && targets.waterLow >= 0 && targets.waterHigh <= 1 && targets.waterHigh >= targets.waterLow
    && targets.carbonCap >= 0 && targets.nitrogenCap >= 0)) {
    return blank('请核对试配上下限', '碳氮比与含水率的下限须小于或等于上限，领料限额不得为负。')
  }
  const { bags, invalid } = toBags(items)
  if (invalid) {
    return blank('请核对材料成分', `${invalid} 的湿重、雨后含水率区间或干基比例无效；复测值须落在 0–100%，区间下限不得高于上限。`)
  }
  const fixed = bags.filter(bag => bag.role === '固定层')
  const carbonCandidates = bags.filter(bag => bag.role === '碳料候选')
  const nitrogenCandidates = bags.filter(bag => bag.role === '氮料候选')
  const baseWeight = fixed.reduce((sum, bag) => sum + bag.wet, 0)
  const baseHasNitrogen = fixed.some(bag => bag.nitrogenPct > 0)
  if (!(baseWeight > 0 && baseHasNitrogen)) {
    return blank('请补录有氮的固定层', '当前基料无法计算干基碳氮比，需要至少一笔有湿重和氮含量的固定层。')
  }
  if (carbonCandidates.length !== 1 || nitrogenCandidates.length !== 1) {
    return blank('请选择两种备选料', '各保留一种碳料和氮料候选，以便明确两个称量变量。')
  }
  const carbonBag = carbonCandidates[0]
  const nitrogenBag = nitrogenCandidates[0]
  const carbonId = carbonBag.item.id
  const nitrogenId = nitrogenBag.item.id
  const carbonLimit = Math.min(carbonBag.wet, targets.carbonCap)
  const nitrogenLimit = Math.min(nitrogenBag.wet, targets.nitrogenCap)

  const solution = solve(bags, targets, carbonLimit, nitrogenLimit, carbonId, nitrogenId)
  const corners = moistureCorners(bags).length
  const ranges = bags.map(bag => ({
    itemId: bag.item.id,
    name: bag.item.name,
    low: bag.low * 100,
    high: bag.high * 100,
    measured: bag.measured !== undefined,
  }))

  const fixedFindings: Finding[] = fixed.map(bag => ({
    id: bag.item.id,
    title: bag.item.name,
    value: amount(bag.wet),
    detail: bag.measured !== undefined
      ? `固定层，复测含水率 ${(bag.measured * 100).toFixed(1)}%（已按点值参与试配）。`
      : `固定层，雨后含水率估为 ${(bag.low * 100).toFixed(1)}–${(bag.high * 100).toFixed(1)}%，两端都参与核对。`,
    tone: bag.measured !== undefined ? 'good' : 'neutral',
  }))

  if (solution.feasible) {
    const worst = worstCase(bags, solution.x, solution.y, carbonId, nitrogenId)
    const totalWet = baseWeight + solution.x + solution.y
    const report: RobustReport = {
      robust: true,
      corners,
      ranges,
      worstRatio: { low: worst.ratioLow, high: worst.ratioHigh },
      worstMoisture: { low: worst.moistureLow, high: worst.moistureHigh },
      rescue: [],
    }
    const stockFindings: Finding[] = [
      {
        id: carbonId, title: carbonBag.item.name, value: amount(solution.x), tone: 'good',
        detail: `碳料称量，本轮上限 ${amount(carbonLimit)}，雨后含水率 ${(carbonBag.low * 100).toFixed(1)}–${(carbonBag.high * 100).toFixed(1)}%。`,
      },
      {
        id: nitrogenId, title: nitrogenBag.item.name, value: amount(solution.y), tone: 'good',
        detail: `氮料称量，本轮上限 ${amount(nitrogenLimit)}，雨后含水率 ${(nitrogenBag.low * 100).toFixed(1)}–${(nitrogenBag.high * 100).toFixed(1)}%。`,
      },
    ]
    return {
      headline: '各袋含水率任意组合下均可达标',
      summary: `按下列称量领料，无论各袋实际含水率落在估计区间何处，碳氮比与含水率都在目标窗口内。共核对 ${corners} 种区间角点组合，需增称 ${amount(solution.x + solution.y)}，添加后总湿重 ${amount(totalWet)}。`,
      metrics: [
        { label: '碳氮比最坏区间', value: `${worst.ratioLow.toFixed(2)}–${worst.ratioHigh.toFixed(2)} : 1`, detail: `目标 ${targets.ratioLow}–${targets.ratioHigh} : 1` },
        { label: '含水率最坏区间', value: `${worst.moistureLow.toFixed(1)}–${worst.moistureHigh.toFixed(1)}%`, detail: `目标 ${Number(p.waterLow)}–${Number(p.waterHigh)}%` },
        { label: '总湿重', value: amount(totalWet), detail: `固定层 ${amount(baseWeight)}` },
      ],
      findings: [...stockFindings, ...fixedFindings],
      plot: {
        title: '固定层与添加料称量', unit: 'kg', variant: 'stack',
        marks: [
          ...fixed.map(bag => ({ label: bag.item.name, value: bag.wet, group: '固定层' })),
          { label: carbonBag.item.name, value: solution.x, limit: carbonLimit, group: '补料' },
          { label: nitrogenBag.item.name, value: solution.y, limit: nitrogenLimit, group: '补料' },
        ],
      },
      robust: report,
    }
  }

  // 无通用称法：逐袋评估复测补救
  const rescue: RescueOption[] = []
  for (const bag of bags) {
    if (bag.measured !== undefined) continue
    const option = rescueScan(bag, bags, targets, carbonLimit, nitrogenLimit, carbonId, nitrogenId)
    if (option) rescue.push(option)
  }
  rescue.sort((left, right) => (right.moistureHigh - right.moistureLow) - (left.moistureHigh - left.moistureLow))
  const report: RobustReport = {
    robust: false,
    corners,
    ranges,
    worstRatio: { low: NaN, high: NaN },
    worstMoisture: { low: NaN, high: NaN },
    rescue,
  }
  const baseWorst = worstCase(bags, 0, 0, carbonId, nitrogenId)
  const rescueFindings: Finding[] = rescue.map((option, index) => ({
    id: option.itemId,
    title: `${index === 0 ? '建议复测' : '亦可复测'} · ${option.name}`,
    value: `${option.moistureLow.toFixed(1)}–${option.moistureHigh.toFixed(1)}%`,
    detail: `现场只够复测一袋：该袋读数落在此段时配得成（其估计区间为 ${option.bagLow.toFixed(1)}–${option.bagHigh.toFixed(1)}%），其余各袋仍按原含水率区间计算。`,
    tone: index === 0 ? 'warn' : 'neutral',
  }))
  return {
    headline: rescue.length ? '无通用称法，复测指定一袋并按读数段配料' : '领料限额下无可行组合，复测任何一袋都无法补救',
    summary: rescue.length
      ? `当前含水率区间的 ${corners} 种角点组合无法同时满足目标。现场只复测下列料中的一袋，读数落在指定区间即可配成；复测其他袋或读数越界均配不成。`
      : `即使把任意一袋的含水率复测为确定值，其余各袋仍按原区间变化时也找不到满足碳氮比与含水率窗口的称量。请放宽目标、提高领料限额或重新备料。`,
    metrics: [
      { label: '未加料碳氮比', value: `${baseWorst.ratioLow.toFixed(2)}–${baseWorst.ratioHigh.toFixed(2)} : 1`, detail: `目标 ${targets.ratioLow}–${targets.ratioHigh} : 1` },
      { label: '未加料含水率', value: `${baseWorst.moistureLow.toFixed(1)}–${baseWorst.moistureHigh.toFixed(1)}%`, detail: `目标 ${Number(p.waterLow)}–${Number(p.waterHigh)}%` },
      { label: '区间角点组合', value: `${corners} 种`, detail: '全部核对后仍无可行称量' },
    ],
    findings: [...rescueFindings, ...fixedFindings],
    plot: {
      title: '固定层与添加料称量', unit: 'kg', variant: 'stack',
      marks: [
        ...fixed.map(bag => ({ label: bag.item.name, value: bag.wet, group: '固定层' })),
        { label: carbonBag.item.name, value: 0, limit: carbonLimit, group: '补料' },
        { label: nitrogenBag.item.name, value: 0, limit: nitrogenLimit, group: '补料' },
      ],
    },
    robust: report,
  }
}
