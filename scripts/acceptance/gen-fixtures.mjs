#!/usr/bin/env node
/**
 * 陌生行业 2d-ngx 工程夹具生成器（真实 hmi-core 协议校准版）
 *
 * 目标：产出「结构 100% 合法、业务完全陌生」的 industrial-config-editor v1 工程，
 *      以及结构破坏变异样本，用来证明导入/渲染/绑定/导出链路不依赖特定客户或场景。
 *
 * 用法：
 *   node gen-fixtures.mjs --out fixtures/synthetic --seed 20261208
 *   node gen-fixtures.mjs --out fixtures/synthetic --seed 20261208 --mutate 200
 *   node gen-fixtures.mjs --out fixtures/synthetic --industries 污水,蒸汽
 *   node gen-fixtures.mjs --out fixtures/synthetic --only mutation-007
 *
 * 协议对齐：
 *   - 管线介质 8 项对齐 packages/hmi-core/src/model.ts SGUE_PIPE_PRESET_TABLE
 *   - 管线样式 11 项对齐 packages/hmi-core/src/model.ts SGUE_PIPE_STYLE_IDS
 *   - 46 种动画（4 种液位驱动 + 42 种启停驱动）对齐 packages/hmi-core/src/animations.ts SGUE_ANIMATIONS
 *   - wire 键名对齐 packages/hmi-core/src/project-json.ts（w/h、kind/style/flowState、layerOrder 对象格式）
 */

import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const OUT = arg('out', 'fixtures/synthetic');
const SEED = Number(arg('seed', 20261208));
const MUTATE = Number(arg('mutate', 0));
const ONLY = arg('only', '').trim();
const INDUSTRIES_FILTER = arg('industries', '').split(',').filter(Boolean);

// ---- 确定性随机（同一 seed 永远产出同一份夹具）----
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));

// ---- 6 个陌生行业画像：单位、设备名、状态词均不重叠，专门揪硬编码 ----
const INDUSTRIES = {
  污水: { units: ['m³/h', 'mg/L', 'pH', 'kPa', '%'], devices: ['格栅', '提升泵', '曝气池', '刮泥机', '脱水机'], status: '格栅状态' },
  蒸汽: { units: ['MPa', 't/h', '℃', 'kg/h'], devices: ['锅炉', '减温减压器', '疏水阀', '汽轮机'], status: '疏水状态' },
  光伏: { units: ['kW', 'kWh', 'W/m²', 'V', 'A'], devices: ['组串逆变器', '汇流箱', '辐照仪', '并网点'], status: '并网状态' },
  空压: { units: ['MPa', 'Nm³/h', 'kW', '℃'], devices: ['螺杆空压机', '冷干机', '储气罐', '过滤器'], status: '加卸载状态' },
  冷热源: { units: ['℃', 'kW', 'RT', 'kPa', 'm³/h'], devices: ['模块机', '冷冻水泵', '冷却塔', '板换'], status: '机组状态' },
  变配电: { units: ['kV', 'A', 'kW', 'kWh', 'Hz'], devices: ['进线柜', '变压器', '馈线柜', '电容柜'], status: '开关状态' },
};

// ---- 与 hmi-core 100% 对齐的真实枚举 ----
const UI_KINDS = ['background', 'panel', 'label', 'text', 'button', 'image', 'animation', 'svg'];
const PIPE_PRESETS = ['liquid', 'gas', 'steam', 'supply', 'return', 'chilled', 'sludge', 'chemical'];
const PIPE_STYLES = [
  'classic', 'glass', 'metal', 'realMetal', 'lightMetal',
  'neon', 'bubble', 'whiteArrow', 'blueArrow', 'arrowline', 'flat',
];
const FLOW_STATES = ['running', 'starting', 'stopping', 'paused'];
// SGUE_ANIMATIONS family === "level" 的全部 4 种液位驱动动画
const LEVEL_ANIMS = ['liquid', 'level', 'tankFill', 'overflow'];
// SGUE_ANIMATIONS 其余各族代表性启停驱动动画
const RUN_ANIMS = [
  'compressorRotor', 'coolingFan', 'ahuWheel', 'cloverFan', 'fan', 'scraper', 'stirrer',
  'liquidDraw', 'ductAir', 'chilledWater', 'hvacAir', 'screenLoop', 'airflow', 'material',
  'aeration', 'bubbles', 'steam', 'condenserHeat', 'spray', 'smoke',
  'pressure', 'coilTemp', 'uvDisinfection', 'heat', 'damper', 'filterPress',
  'vortex', 'mixing', 'boiling', 'filterMix', 'membraneFilter', 'fire', 'arrow',
];

// 四种文本形态：实测值 / 占位符 / 无数字纯状态 / 模板槽位 / 静态编号（不得误识别为槽位）
function textSamples(unit, statusWord) {
  return [
    `12.1${unit}`,
    `-- ${unit}`,
    statusWord,
    `出水 18.5${unit} | 回水 12.0${unit}`,
    'DN250',
    '1#',
    'L-111',
    '2D/3D',
  ];
}

function buildProject(industry, variant) {
  const cfg = INDUSTRIES[industry];
  const wid = 1920, hei = 1080;
  const devices = [];
  const pipes = [];
  const effects = [];
  const texts = [];
  const layerOrder = [];

  const nDev = int(8, 14);
  for (let i = 0; i < nDev; i++) {
    const id = `dev-${industry}-${variant}-${i}`;
    const name = `${cfg.devices[i % cfg.devices.length]} ${i + 1}#`;
    const x = int(60, wid - 260);
    const y = int(80, hei - 220);
    const w = int(72, 160);
    const h = int(64, 150);

    if (i % 2 === 1) {
      const uiKind = UI_KINDS[(variant * 3 + i) % UI_KINDS.length];
      const ui = {
        kind: uiKind,
        text: uiKind === 'button' ? '启停' : `12.1${pick(cfg.units)}`,
        textColor: '#e5edf5',
        stroke: '#1f324d',
        opacity: 1,
      };
      let src = null;
      if (uiKind === 'svg') {
        ui.src = '/workbench/sites/common/icons/pump.svg';
        src = '/workbench/sites/common/icons/pump.svg';
      } else if (uiKind === 'image') {
        ui.src = './ui-assets/device.png';
        src = './ui-assets/device.png';
      }
      devices.push({ name, x, y, w, h, ui, id, rotation: 0, src });
    } else {
      devices.push({ id, name, src: null, x, y, w, h, rotation: 0 });
    }
    layerOrder.push({ kind: 'device', id });
  }

  // 管线：使用真实 wire 字段（kind / style / flowState），混合 from/to 自动寻路与显式 points
  const nPipe = int(4, 10);
  for (let i = 0; i < nPipe; i++) {
    const fromIdx = i % devices.length;
    const toIdx = (i + 1) % devices.length;
    const from = devices[fromIdx].id;
    const to = devices[toIdx].id;
    const isManual = i % 3 === 0;
    const p = {
      id: `pipe-${industry}-${variant}-${i}`,
      from: isManual ? '' : from,
      to: isManual ? '' : to,
      kind: PIPE_PRESETS[(variant * 2 + i) % PIPE_PRESETS.length],
      style: PIPE_STYLES[(variant * 3 + i) % PIPE_STYLES.length],
      flowState: FLOW_STATES[i % FLOW_STATES.length],
      flowDirection: i % 2 === 0 ? 'forward' : 'reverse',
      width: 9,
      opacity: 1,
      speed: 1,
      fillRatio: 1,
      animated: true,
      points: isManual
        ? [
            { x: int(80, 600), y: int(80, 600) },
            { x: int(700, 1200), y: int(80, 600) },
            { x: int(700, 1200), y: int(620, 900) },
          ]
        : [],
    };
    pipes.push(p);
    layerOrder.push({ kind: 'pipe', id: p.id });
  }

  // 动画：4 种液位驱动全覆盖 + 启停驱动抽样，严格对齐 SgueEffectWire
  for (let i = 0; i < LEVEL_ANIMS.length; i++) {
    const e = {
      id: `effect-level-${industry}-${variant}-${i}`,
      kind: LEVEL_ANIMS[i],
      x: int(100, wid - 300),
      y: int(100, hei - 300),
      w: 140,
      h: 120,
      speed: 1,
      color: '#20cfff',
      opacity: 0.9,
      density: 5,
      amplitude: 10,
      liquidLevel: int(20, 90),
      effectDirection: 'up',
      loop: true,
      rotation: 0,
    };
    effects.push(e);
    layerOrder.push({ kind: 'effect', id: e.id });
  }
  const nRun = int(3, 6);
  for (let i = 0; i < nRun; i++) {
    const e = {
      id: `effect-run-${industry}-${variant}-${i}`,
      kind: RUN_ANIMS[(variant * 7 + i) % RUN_ANIMS.length],
      x: int(100, wid - 300),
      y: int(100, hei - 300),
      w: 120,
      h: 120,
      speed: 1.1,
      color: '#50dcff',
      opacity: 1,
      density: 6,
      amplitude: 10,
      liquidLevel: 65,
      effectDirection: ['up', 'down', 'left', 'right'][i % 4],
      loop: true,
      rotation: 0,
    };
    effects.push(e);
    layerOrder.push({ kind: 'effect', id: e.id });
  }

  // 文本：按 SgueTextWire 写入 texts[]（不写入 layerOrder，与活站保持一致）
  const samples = textSamples(cfg.units[0], cfg.status);
  for (let i = 0; i < samples.length; i++) {
    texts.push({
      id: `txt-${industry}-${variant}-${i}`,
      text: samples[i],
      x: int(60, wid - 200),
      y: int(60, hei - 100),
      fontSize: 16,
      color: '#e1f2ff',
      opacity: 1,
      rotation: 0,
    });
  }

  // 编组：仅存在于 layerOrder，使用真实 wire 字段 members
  const groupId = `grp-${industry}-${variant}-0`;
  layerOrder.push({ kind: 'group', id: groupId, members: devices.slice(0, 3).map((d) => d.id) });

  return {
    app: 'industrial-config-editor',
    version: 1,
    savedAt: '2026-12-08T00:00:00.000Z',
    synthetic: true,
    industry,
    canvasSize: { width: wid, height: hei },
    backgroundSrc: variant === 0 ? '/sites/backgrounds/bg.png' : null,
    devices,
    pipes,
    effects,
    texts,
    layerOrder,
  };
}

// ---- 变异：结构破坏，解析层必须优雅自愈并留 ImportRepairCode，绝不崩溃或静默丢数据 ----
const MUTATION_KINDS = [
  'drop-devices',
  'wrong-canvas-type',
  'dup-device-id',
  'orphan-layer-entry',
  'missing-group-member',
  'empty-group',
  'non-finite-coords',
  'element-not-object',
  'reorder-layer',
  'no-texts',
  'empty-pipe-points',
  'cjk-space-name',
  'null-background',
  'unknown-anim-kind',
  'unknown-pipe-preset',
  'invalid-status-key',
];

function mutate(proj, i) {
  const copy = JSON.parse(JSON.stringify(proj));
  const kind = MUTATION_KINDS[i % MUTATION_KINDS.length];
  switch (kind) {
    case 'drop-devices':
      delete copy.devices;
      break;
    case 'wrong-canvas-type':
      copy.canvasSize = { width: '1920', height: null };
      break;
    case 'dup-device-id':
      if (copy.devices[1]) copy.devices[1].id = copy.devices[0].id;
      break;
    case 'orphan-layer-entry':
      copy.layerOrder.push({ kind: 'device', id: 'ghost-device-404' });
      break;
    case 'missing-group-member': {
      const grp = copy.layerOrder.find((e) => e.kind === 'group');
      if (grp) grp.members.push('non-existent-member-999');
      break;
    }
    case 'empty-group':
      copy.layerOrder.push({ kind: 'group', id: 'grp-empty-only', members: ['missing-a', 'missing-b'] });
      break;
    case 'non-finite-coords':
      if (copy.devices[0]) { copy.devices[0].x = 'NaN'; copy.devices[0].w = -50; }
      break;
    case 'element-not-object':
      copy.devices.splice(1, 0, null, 'bad-string-entry');
      break;
    case 'reorder-layer':
      copy.layerOrder = [...copy.layerOrder].reverse();
      break;
    case 'no-texts':
      copy.texts = [];
      break;
    case 'empty-pipe-points':
      if (copy.pipes[0]) { copy.pipes[0].points = []; copy.pipes[0].from = ''; copy.pipes[0].to = ''; }
      break;
    case 'cjk-space-name':
      if (copy.devices[0]) copy.devices[0].name = ' 1# 出水 温度 ';
      break;
    case 'null-background':
      copy.backgroundSrc = null;
      break;
    case 'unknown-anim-kind':
      if (copy.effects[0]) copy.effects[0].kind = 'mysteryCustomFx2099';
      break;
    case 'unknown-pipe-preset':
      if (copy.pipes[0]) { copy.pipes[0].kind = 'plasma_unknown'; copy.pipes[0].style = 'hologram_unknown'; }
      break;
    case 'invalid-status-key':
      if (copy.devices[0]) copy.devices[0].status = 12345;
      break;
  }
  copy.mutation = kind;
  copy.mutationIndex = i;
  return copy;
}

function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const targets = INDUSTRIES_FILTER.length ? INDUSTRIES_FILTER : Object.keys(INDUSTRIES);
  const manifest = { generatedAt: new Date().toISOString(), seed: SEED, synthetic: true, files: [] };

  let written = 0;
  const maybeWrite = (id, payload, meta) => {
    if (ONLY && ONLY !== id) return;
    const file = path.join(OUT, `${id}.json`);
    fs.writeFileSync(file, JSON.stringify(payload, null, 2));
    manifest.files.push({ id, file, ...meta });
    written++;
  };

  for (const industry of targets) {
    if (!INDUSTRIES[industry]) {
      console.warn(`跳过未知行业：${industry}`);
      continue;
    }
    for (let v = 0; v < 4; v++) {
      const p = buildProject(industry, v);
      maybeWrite(`${industry}-${v}`, p, {
        industry,
        variant: v,
        devices: p.devices.length,
        pipes: p.pipes.length,
        effects: p.effects.length,
        mutation: null,
      });
    }
  }

  if (MUTATE > 0) {
    const industryNames = Object.keys(INDUSTRIES);
    for (let i = 0; i < MUTATE; i++) {
      const ind = industryNames[i % industryNames.length];
      const base = buildProject(ind, i % 4);
      const m = mutate(base, i);
      const id = `mutation-${String(i).padStart(3, '0')}`;
      maybeWrite(id, m, { industry: ind, variant: i % 4, mutation: m.mutation });
    }
  }

  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`生成 ${written} 个真实协议夹具 → ${OUT}（seed=${SEED}${ONLY ? `, only=${ONLY}` : ''}）`);
}

main();
