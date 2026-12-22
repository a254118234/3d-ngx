---
name: ngx-inspector-ui-standard
description: Standardizes icon-to-text optical proportions and 2D-SCADA-grade right-side inspector panels, segmented tabs, dark-glass cards, and 38px NgxSelect/input form controls across 3d-ngx, 2D HMI, and twin-visual engines. Use whenever building, refactoring, or styling right-side configuration panels, drawers, modals, form controls, or icon-text pairings in 3d-ngx or related energy visualization apps.
---
# ngx-inspector-ui-standard

Unifies icon-to-Chinese-text optical proportions and replicates the 2D SCADA Visual Designer (`/studio/hmi` `InspectorPanel` + `NgxSelect`) configuration experience across every configurator, drawer, modal, and toolbar in `3d-ngx` (both React `apps/web/src` and embedded `twin-visual-v3.html`).

## When to Use

- Creating or refactoring right-side configuration rails, property/binding panels, drawers, or settings forms in `3d-ngx`
- Styling `<select>`, `<input>`, color pickers, sliders, segmented tabs, or dark-glass section cards so they match the 2D Visual Designer
- Adding or resizing `EnergyGlyph`, `lucide-react`, or SVG sprite icons next to Chinese labels, buttons, tabs, or headers
- Reviewing UI consistency before merging to `main` or deploying `/ngx/`

## Step 1: Apply Optical Icon-to-Text Scaling

### Why Icons Look Too Small by Default

`EnergyGlyph` artwork paths sit inside `[4.3..19.7]` (~64% fill) within a `24x24` canvas, whereas Chinese glyphs (`PingFang SC`, `Noto Sans SC`) fill ~90% of `1em`. Rendering a `24x24` icon at `12px-14px` next to `12.5px-14px` Chinese text produces only `8px-9px` of visible strokes.

### Icon Rules

1. Use `viewBox="1 1 22 22"` on `EnergyGlyph` (`apps/web/src/icons/energy-glyph/EnergyGlyph.tsx`) and `.eg-ico` / `#egSpriteRoot` symbols (`global min=1.80, max=22.20`, so `1..23` preserves full `1.6` stroke width with zero clipping while boosting fill by +9.1%).
2. Pair icon pixel dimensions at **1.35x - 1.45x** of the adjacent Chinese font size, and always set `flex-shrink: 0` (`shrink-0`):

| UI Surface | Chinese Font Size | Icon Size (`px`) | Gap (`px`) |
| --- | --- | --- | --- |
| Micro chip / status pill | `10.5px - 11px` | `15px` | `5px` |
| Inspector label / compact row / bottom utility button | `11.5px - 12px` | `16px - 17px` | `6px` |
| Standard toolbar / `38px` form button / 3-tab switcher | `12.5px - 13px` | `17px - 18px` | `6px - 7px` |
| Console sidebar nav / primary CTA / modal or card title | `14px - 16px` | `19px - 20px` | `8px` |
| Left module rail (`60px`) / standalone icon button (`36px+`) | `12px` stacked or icon-only | `20px - 22px` | `5px` |
| Topbar / login brand emblem (`36px - 44px` box) | `15px - 18px` title | `23px - 26px` | `10px - 12px` |

3. Never render UI icons at `11px - 13px` next to Chinese text, and never mix raw emoji (`📚`, `🏥`) where an `EnergyGlyph` semantic icon exists.

## Step 2: Structure Right-Side Configurators After the 2D Inspector

Reference implementation: `apps/web/src/features/hmi-editor/components/InspectorPanel.tsx` and `apps/web/src/components/ngx-inspector-ui.tsx`.

### Layout Anatomy

1. **Docked Full-Height Right Rail** (not a floating rounded box with outer margins):
   - Width: `368px - 384px` (`312px` compact mode), `background: #0c1626`, `border-left: 1px solid #1f324d`, `padding: 0 14px 24px`, `overflow-y: auto`.
2. **Sticky 48px Header**:
   - Left: `14px` `font-weight: 600` `#ffffff` target name (fallback `"元素配置"`).
   - Right: sky category badge (`border: 1px solid rgba(56,189,248,0.25); background: rgba(14,165,233,0.12); color: #7dd3fc; font-size: 11px; padding: 2px 8px; border-radius: 6px`) + `30x32` collapse icon button (`#162336`, border `#283d59`, `PanelRightClose` `18px`).
3. **Sticky 3-Pill Segmented Tab Bar (`样式` / `数据` / `动作`)**:
   - Container: `display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 4px; border-radius: 10px; border: 1px solid #233752; background: #0a1424`.
   - Tab button: `height: 34px; border-radius: 7px; font-size: 12.5px; font-weight: 600; gap: 6px` with `16px` `EnergyGlyph` (`palette`, `time-series-database`, `zap`).
   - Active tab: `background: linear-gradient(180deg, #0ea5e9 0%, #0284c7 100%); color: #ffffff; box-shadow: 0 2px 8px rgba(14,165,233,0.3)`.
   - Idle tab: `color: #98adca`, hover `background: #132238; color: #ffffff`.

## Step 3: Use Standard Section Cards & 38px Form Controls

Import shared React primitives from `@/components/ngx-inspector-ui` (or apply the matching `.ngx-insp-*` classes in `ngx-inspector.css` / `twin-visual-v3.html`):

- **Section Card (`NGX_CARD_CLS` / `.ngx-insp-card`)**:
  - `border-radius: 11px; border: 1px solid #21354f; background: linear-gradient(180deg, rgba(17,31,51,0.95) 0%, rgba(12,23,39,0.95) 100%); padding: 14px; margin-bottom: 14px; box-shadow: 0 6px 18px rgba(2,6,23,0.32)`.
  - Card title: `13px`, `font-weight: 600`, `#eaf2fd`, `margin-bottom: 10px`, optional right-aligned monospace or sky pill counter.
- **Field Label (`NGX_LABEL_CLS` / `.ngx-insp-label`)**:
  - Vertical stack `display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; font-size: 12px; font-weight: 500; color: #9fb5d1` (never `10px` cramped labels).
  - Pair two related short fields in a `2-column` grid (`gap: 10px`).
- **Text / Number Input (`NGX_INPUT_CLS` / `.ngx-insp-input`)**:
  - `height: 38px; border-radius: 9px; border: 1px solid #283d59; background: linear-gradient(180deg, #0e1a2c 0%, #0a1322 100%); padding: 0 12px; font-size: 12.5px; color: #e6f0fc; box-shadow: inset 0 1px 2px rgba(2,6,23,0.45)`.
  - Hover: `border-color: #3b5a82`. Focus: `border-color: #38bdf8; box-shadow: 0 0 0 2px rgba(56,189,248,0.20)`.
  - Use `32px` (`NGX_INPUT_SM_CLS`) only inside multi-column repeatable sub-rows (such as dynamic telemetry key mapping rows).
- **Custom Select (`NgxSelect` / `.ngx-select-trigger`)**:
  - Always use portal-rendered `NgxSelect` (React) or the `enhanceSelect` custom dark-glass dropdown (`twin-visual-v3.html`) at **full `38px` height** inside configurators and modals - do not downgrade inspector selects to `.ngx-sm` (`32px`) or raw OS `<select>`.
  - Populate `badge` (such as `"推荐"`, `"设备"`, `"资产"`, `"控制"`) on options to aid scanning.
- **Color Input & Range Slider**:
  - Color input: `height: 38px; width: 100%; border-radius: 9px; border: 1px solid #283d59; background: #0b1525; padding: 4px`.
  - Range slider: label row with `justify-content: space-between` + monospace sky value readout (`font-mono text-sky-300`), `accent-color: #38bdf8`.

## Gotchas

- **Tailwind `@source` boundary in `hmi.css`**: `apps/web/src/features/hmi-editor/hmi.css` restricts Tailwind scanning via `@source`. Any shared React component outside `features/hmi-editor` that uses Tailwind classes must either be registered via `@source` in `hmi.css` or backed by plain CSS rules in `apps/web/src/styles/ngx-inspector.css` so styles never silently vanish outside `/studio/hmi`.
- **Embedded 3D engine `engineRev` dual-lock**: `apps/web/public/twin-visual-v3.html` (paired with `apps/web/public/twin-api-bridge-v3.js`) is the single authoritative 3D runtime bundle (`twin-engine.html` has been retired). Whenever updating styles, icons, or `#studioRightCol` markup in `twin-visual-v3.html`, increment both `engineRev` in `Original3dVisualHost.tsx` and `twin-api-bridge-v3.js?_v=` in `twin-visual-v3.html` so browser iframe caches refresh atomically.
- **Preserve tab & test contracts**: Keep the three inspector tab labels as `样式`, `数据`, `动作` (`hmi-route-and-design.test.ts` asserts these exact Chinese strings).

## Verification

1. Run TypeScript & unit tests from `3d-ngx/apps/web`:
   ```bash
   ../../node_modules/.bin/tsc -b --pretty false
   ../../node_modules/.bin/vitest run
   ```
2. Audit icon sizes and `engineRev` parity:
   - Confirm zero `<EnergyGlyph` or `.eg-ico` call sites use `size <= 13` next to `>= 12px` Chinese text.
   - Confirm `engineRev` in `apps/web/src/features/scene-runtime/Original3dVisualHost.tsx` matches `twin-api-bridge-v3.js?_v=` in `apps/web/public/twin-visual-v3.html`.
