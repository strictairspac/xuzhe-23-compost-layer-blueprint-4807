import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {"key": "weight", "label": "基料湿重／补料库存", "type": "number", "unit": "kg", "min": 0, "max": 1000, "step": 0.01},
  {"key": "moistureLow", "label": "雨后含水率下限", "type": "number", "unit": "%", "min": 0, "max": 100, "step": 0.1},
  {"key": "moistureHigh", "label": "雨后含水率上限", "type": "number", "unit": "%", "min": 0, "max": 100, "step": 0.1},
  {"key": "moistureMeasured", "label": "现场复测含水率", "type": "number", "unit": "%", "min": 0, "max": 100, "step": 0.1, "optional": true},
  {"key": "carbon", "label": "干基碳含量", "type": "number", "unit": "%", "min": 0, "max": 100, "step": 0.1},
  {"key": "nitrogen", "label": "干基氮含量", "type": "number", "unit": "%", "min": 0, "max": 100, "step": 0.1},
  {"key": "role", "label": "试配角色", "type": "select", "options": ["固定层", "碳料候选", "氮料候选"]},
]

// 雨后各袋含水率只能估区间，上下限按沥水后经验范围记录；复测前不设点值。
export const seedRecords: Item[] = [
  {"id": "CP01", "name": "叶菜修剪屑", "group": "固定湿层", "values": {"weight": 5, "moistureLow": 82, "moistureHigh": 86, "moistureMeasured": "", "carbon": 43, "nitrogen": 3.8, "role": "固定层"}, "note": "蔬圃清理后的植物叶片，雨后袋壁挂水。"},
  {"id": "CP02", "name": "嫩茎碎段", "group": "固定湿层", "values": {"weight": 3, "moistureLow": 78, "moistureHigh": 82, "moistureMeasured": "", "carbon": 45, "nitrogen": 3.1, "role": "固定层"}, "note": "演练袋先沥去可见水滴后称，含水仍估不准。"},
  {"id": "CP03", "name": "少量成熟叶片", "group": "固定过渡层", "values": {"weight": 2, "moistureLow": 62, "moistureHigh": 66, "moistureMeasured": "", "carbon": 46, "nitrogen": 2.5, "role": "固定层"}, "note": "午前修枝时分开密封，袋内返潮。"},
  {"id": "CP04", "name": "干叶屑", "group": "固定干层", "values": {"weight": 1.5, "moistureLow": 18, "moistureHigh": 22, "moistureMeasured": "", "carbon": 48, "nitrogen": 1.0, "role": "固定层"}, "note": "与碎纸屑分袋，单独计重，干层也吸了潮。"},
  {"id": "CP05", "name": "碎纸屑", "group": "备料仓", "values": {"weight": 10, "moistureLow": 9, "moistureHigh": 11, "moistureMeasured": "", "carbon": 46, "nitrogen": 0.25, "role": "碳料候选"}, "note": "库存量视为本轮允许加料上限。"},
  {"id": "CP06", "name": "嫩草屑", "group": "备料仓", "values": {"weight": 8, "moistureLow": 76, "moistureHigh": 80, "moistureMeasured": "", "carbon": 45, "nitrogen": 4.5, "role": "氮料候选"}, "note": "备选氮料，可在方案内不使用；雨后含水波动最大。"},
]
