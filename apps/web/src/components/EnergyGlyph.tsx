/* EnergyGlyph v1.7.0 — 统一从 /Users/cuijinlong/Downloads/图标库 导入的 React 图标库及工业设备自动匹配工具 */
import {
  EnergyGlyph,
  PATHS as ENERGY_GLYPH_PATHS,
  iconNames,
  type EnergyGlyphComponent,
  type EnergyGlyphIconProps,
  type EnergyGlyphName,
  type EnergyGlyphProps,
} from "@/icons/energy-glyph";

export {
  EnergyGlyph,
  ENERGY_GLYPH_PATHS,
  iconNames,
  type EnergyGlyphComponent,
  type EnergyGlyphIconProps,
  type EnergyGlyphName,
  type EnergyGlyphProps,
};
export * from "@/icons/energy-glyph/icons";

export function resolveEquipmentGlyphName(rawSig: string): EnergyGlyphName {
  const sig = String(rawSig || "");
  if (/磁悬浮|magnetic/i.test(sig)) return "magnetic-chiller";
  if (/吸收式|溴化锂|absorption/i.test(sig)) return "absorption-chiller";
  if (/螺杆机|螺杆冷|screw.?chiller/i.test(sig)) return "screw-chiller";
  if (/模块冷|modular.?chiller/i.test(sig)) return "modular-chiller";
  if (/风冷冷机|air.?cooled.?chiller/i.test(sig)) return "air-cooled-chiller";
  if (/地源热泵|ground.?source/i.test(sig)) return "ground-source-heat-pump";
  if (/水源热泵|water.?source/i.test(sig)) return "water-source-heat-pump";
  if (/30RQ|30RB|空气源|风冷涡旋|风冷热泵|air.?source/i.test(sig)) return "air-source-heat-pump";
  if (/热泵|heat.?pump/i.test(sig)) return "heat-pump";
  if (/电锅炉|electric.?boiler/i.test(sig)) return "electric-boiler";
  if (/燃气锅炉|gas.?boiler/i.test(sig)) return "gas-boiler";
  if (/生物质锅炉|biomass/i.test(sig)) return "biomass-boiler";
  if (/锅炉|boiler/i.test(sig)) return "boiler";
  if (/闭式.*塔|closed.*tower/i.test(sig)) return "closed-cooling-tower";
  if (/冷却塔|cooling.?tower/i.test(sig)) return "cooling-tower";
  if (/冷冻泵|冷冻水泵|chilled.*pump/i.test(sig)) return "chilled-water-pump";
  if (/冷却泵|冷却水泵|cooling.*pump/i.test(sig)) return "cooling-water-pump";
  if (/一次泵|primary.?pump/i.test(sig)) return "primary-pump";
  if (/二次泵|secondary.?pump/i.test(sig)) return "secondary-pump";
  if (/稳压泵|jockey/i.test(sig)) return "jockey-pump";
  if (/凝结水泵|condensate.?pump/i.test(sig)) return "condensate-pump";
  if (/计量泵|加药泵|metering.?pump/i.test(sig)) return "metering-pump";
  if (/排污泵|污水泵|sewage/i.test(sig)) return "sewage-pump";
  if (/消防泵|fire.?pump/i.test(sig)) return "fire-pump";
  if (/潜水泵|submersible/i.test(sig)) return "submersible-pump";
  if (/增压泵|补水泵|定压泵|booster/i.test(sig)) return "booster-pump";
  if (/双吸泵|split.?case/i.test(sig)) return "split-case-pump";
  if (/多级泵|multistage/i.test(sig)) return "multistage-pump";
  if (/管道泵|inline.?pump/i.test(sig)) return "inline-pump";
  if (/泵|pump/i.test(sig)) return "pump";
  if (/组合式空调|空调箱|\bahu\b/i.test(sig)) return "ahu";
  if (/风机盘管|\bfcu\b/i.test(sig)) return "fcu";
  if (/新风机|fresh.?air|\bpau\b/i.test(sig)) return "fresh-air-unit";
  if (/排烟风机|smoke.?exhaust/i.test(sig)) return "smoke-exhaust-fan";
  if (/排风机|exhaust.?fan/i.test(sig)) return "exhaust-fan";
  if (/离心风机|centrifugal.?fan/i.test(sig)) return "centrifugal-fan";
  if (/风机|axial.?fan/i.test(sig)) return "axial-fan";
  if (/换热机组|板换机组|packaged.?heat/i.test(sig)) return "packaged-heat-exchanger";
  if (/换热站|热力站|heat.?station/i.test(sig)) return "heat-station";
  if (/钎焊板换|brazed/i.test(sig)) return "brazed-plate-heat-exchanger";
  if (/板换|板式换热|plate.?heat/i.test(sig)) return "plate-heat-exchanger";
  if (/壳管|管壳|shell.?tube/i.test(sig)) return "shell-tube-heat-exchanger";
  if (/分汽缸|steam.?header/i.test(sig)) return "steam-header";
  if (/分集水|分水器|集水器|\bheader\b/i.test(sig)) return "header";
  if (/软水|软化水|softener/i.test(sig)) return "softener";
  if (/加药|dosing/i.test(sig)) return "dosing-unit";
  if (/反渗透|\bro\b/i.test(sig)) return "ro-unit";
  if (/定压|pressure.?maintaining/i.test(sig)) return "pressure-maintaining-unit";
  if (/膨胀水箱|expansion.?tank/i.test(sig)) return "expansion-tank";
  if (/水箱|water.?tank/i.test(sig)) return "water-tank";
  if (/水处理|water.?treatment/i.test(sig)) return "water-treatment";
  if (/电动阀|电动水阀|motorized.?valve/i.test(sig)) return "motorized-valve";
  if (/电磁阀|solenoid/i.test(sig)) return "solenoid-valve";
  if (/动态平衡阀|dynamic.?balanc/i.test(sig)) return "dynamic-balancing-valve";
  if (/平衡阀|static.?balanc/i.test(sig)) return "static-balancing-valve";
  if (/蝶阀|butterfly/i.test(sig)) return "butterfly-valve";
  if (/闸阀|gate.?valve/i.test(sig)) return "gate-valve";
  if (/止回阀|check.?valve/i.test(sig)) return "check-valve";
  if (/安全阀|safety.?valve/i.test(sig)) return "safety-valve";
  if (/减压阀|pressure.?reducing/i.test(sig)) return "pressure-reducing-valve";
  if (/过滤器|除污器|strainer/i.test(sig)) return "y-strainer";
  if (/调节阀|阀|valve/i.test(sig)) return "control-valve";
  if (/YDPQ|电能质量|谐波表|power.?quality/i.test(sig)) return "power-quality-analyzer";
  if (/热量表|冷量表|冷热量|heat.?meter/i.test(sig)) return "heat-meter";
  if (/超声波流量|ultrasonic.?flow/i.test(sig)) return "ultrasonic-flow-meter";
  if (/电磁流量|electromagnetic.?flow/i.test(sig)) return "electromagnetic-flow-meter";
  if (/流量计|flow.?meter/i.test(sig)) return "flow-meter";
  if (/电表|电能表|meter/i.test(sig)) return "energy-meter";
  if (/压差|差压|dp.?transmitter|differential.?pressure/i.test(sig)) return "dp-transmitter";
  if (/压力变送|pressure.?transmitter/i.test(sig)) return "pressure-transmitter";
  if (/压力|pressure/i.test(sig)) return "pressure-gauge";
  if (/铂电阻|\brtd\b|pt100/i.test(sig)) return "rtd-sensor";
  if (/温度|温感|temp|thermometer/i.test(sig)) return "thermometer";
  if (/湿度|humidity/i.test(sig)) return "humidity-sensor";
  if (/液位|水位|level/i.test(sig)) return "level-sensor";
  if (/变频|\bvfd\b|inverter/i.test(sig)) return "vfd";
  if (/\bplc\b/i.test(sig)) return "plc";
  if (/网关|gateway/i.test(sig)) return "protocol-gateway";
  if (/变压器|transformer/i.test(sig)) return "transformer";
  if (/断路器|circuit.?breaker/i.test(sig)) return "circuit-breaker";
  if (/开关柜|switchgear/i.test(sig)) return "switchgear";
  if (/控制柜|配电箱|配电柜|cabinet/i.test(sig)) return "control-cabinet";
  if (/储能|battery/i.test(sig)) return "battery-storage";
  if (/光伏|solar.?pv/i.test(sig)) return "solar-pv";
  if (/充电桩|ev.?charger/i.test(sig)) return "ev-charger";
  if (/资产|园区|场站|区域|分组|asset|campus/i.test(sig)) return "asset-model";
  if (/冷机|冷水机|chiller/i.test(sig)) return "centrifugal-chiller";
  return "centrifugal-chiller";
}

export function buildHmiDeviceGlyphDataUri(rawSig: string, label?: string): string {
  const glyphName = resolveEquipmentGlyphName(rawSig);
  const body = ENERGY_GLYPH_PATHS[glyphName] || ENERGY_GLYPH_PATHS["centrifugal-chiller"] || "";
  const safeLabel = String(label || "")
    .slice(0, 14)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="0 0 160 100">
    <defs>
      <filter id="g" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <rect x="6" y="6" width="148" height="88" rx="9" fill="rgba(10,30,50,0.72)" stroke="#20d7ff" stroke-width="2.2" filter="url(#g)"/>
    <path d="M6 30h148" stroke="#1e4976" stroke-width="1.4"/>
    <circle cx="18" cy="18" r="4" fill="#22c55e"/>
    <text x="28" y="22" fill="#bae6fd" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="600">${safeLabel}</text>
    <g transform="translate(56, 33) scale(2.05)" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" color="#38bdf8">
      ${body}
    </g>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
