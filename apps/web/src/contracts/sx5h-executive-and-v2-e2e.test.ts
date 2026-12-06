import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const publicDir = path.resolve(__dirname, "../../public");

function sha256File(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

describe("WP4.0 & WP5 · 五院院领导总览重构、机房模型瘦身与双引擎同步验收", () => {
  it("五院院区大屏（7eb44bf0）严格采用医院领导只读经营与后勤保障 6 卡，彻底剔除机房运维参数卡与楼栋负荷分摊", () => {
    const seed = JSON.parse(
      fs.readFileSync(path.join(publicDir, "seed/tb-visual-seed.json"), "utf8"),
    );
    const campusDash = seed.dashboards["7eb44bf0-ef85-11f1-ab10-4ba0b32640cd"];
    expect(campusDash).toBeDefined();
    expect(campusDash.readonly).toBe(true);
    expect(campusDash.configuration.meta.readonly).toBe(true);
    expect(campusDash.configuration.meta.defaultViewProfile).toBe("leader");

    const widgetTypes = (campusDash.configuration.widgets as Array<{ type: string }>).map(
      (w) => w.type,
    );
    expect(widgetTypes).toEqual([
      "hospital-energy-overview-card",
      "hospital-zone-breakdown-card",
      "hospital-energy-trend-card",
      "hospital-assurance-posture-card",
      "hospital-safety-brief-card",
      "hospital-patrol-nav-card",
    ]);

    // 严禁残留分摊系数 loadShare
    const bindings = campusDash.configuration.objectBindings as Array<Record<string, unknown>>;
    expect(bindings.some((b) => "loadShare" in b)).toBe(false);

    // 模板包同步一致
    const tpl = JSON.parse(
      fs.readFileSync(
        path.join(publicDir, "template-packs/tpl-sx5h-campus/template.json"),
        "utf8",
      ),
    );
    const tplCfg = tpl.configuration || tpl;
    expect(tplCfg.meta.readonly).toBe(true);
    expect(
      (tplCfg.widgets as Array<{ type: string }>).map((w) => w.type),
    ).toEqual(widgetTypes);
  });

  it("五院地下冷热源机房 GLB 模型体积严格 <= 5 MB，且配套 2D 组态使用纯语义别名槽位并支持互跳", () => {
    const glbPath = path.join(publicDir, "models/sx5h_basement_plant.glb");
    const stat = fs.statSync(glbPath);
    expect(stat.size).toBeGreaterThan(500 * 1024);
    expect(stat.size).toBeLessThanOrEqual(5 * 1024 * 1024);

    const sx2dBindings = JSON.parse(
      fs.readFileSync(path.join(publicDir, "seed/sx5h-basement-2d-bindings.json"), "utf8"),
    );
    const aliasKeys = Object.keys(sx2dBindings.entityAliases || {});
    expect(aliasKeys.length).toBeGreaterThanOrEqual(10);
    // 语义槽位禁止使用裸 UUID 作为键名
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;
    expect(aliasKeys.some((k) => uuidRe.test(k))).toBe(false);
    expect(
      sx2dBindings.symbolBindings["btn-jump-3d-basement"]?.interactions?.onClick?.targetScreenId,
    ).toBe("7b24b900-ef37-11f1-ab10-4ba0b32640cd");
  });

  it("3D 主引擎与镜像包 SHA-256 完全一致，且内嵌院领导 6 卡渲染器、隐藏默认帧率角标、接入受控启停四态回执", () => {
    const v3Html = path.join(publicDir, "twin-visual-v3.html");
    const engineHtml = path.join(publicDir, "twin-engine.html");
    expect(sha256File(v3Html)).toBe(sha256File(engineHtml));

    const v3Bridge = path.join(publicDir, "twin-api-bridge-v3.js");
    const engineBridge = path.join(publicDir, "twin-api-bridge.js");
    expect(sha256File(v3Bridge)).toBe(sha256File(engineBridge));

    const htmlText = fs.readFileSync(v3Html, "utf8");
    expect(htmlText).toContain("hospital-energy-overview-card");
    expect(htmlText).toContain("hospital-zone-breakdown-card");
    expect(htmlText).toContain("hospital-energy-trend-card");
    expect(htmlText).toContain("hospital-assurance-posture-card");
    expect(htmlText).toContain("hospital-safety-brief-card");
    expect(htmlText).toContain("hospital-patrol-nav-card");
    expect(htmlText).toContain("/api/energy/control/switch");
    expect(htmlText).toContain("/api/energy/control/receipt");
    expect(htmlText).not.toContain("分摊冷热电负荷");
  });

  it("3D 顶栏具备与 2D 一致的「别名」入口，全系统右侧大抽屉统一、控件字号放大，且具备极简别名与能力点选所见即所得配置", () => {
    const htmlText = fs.readFileSync(path.join(publicDir, "twin-visual-v3.html"), "utf8");
    // 1. 3D 顶部标题栏具备与 2D 对齐的别名按钮与计数徽标
    expect(htmlText).toContain('id="btnTopHeaderAliasModal"');
    expect(htmlText).toContain('id="topHeaderAliasCount"');
    // 2. 3D 别名抽屉具备左侧条目点击回显与 enhanceSelect .value 拦截同步
    expect(htmlText).toContain("data-edit-3d-alias");
    expect(htmlText).toContain("apply3dAliasToEditorForm");
    expect(htmlText).toContain('Object.defineProperty(sel, "value"');
    // 3. 3D 数据测点与动作映射均为 select 下拉，剔除自由文本 input 与英文 RPC 标签
    expect(htmlText).not.toContain("下发远程 RPC 指令");
    expect(htmlText).toContain("下发远程控制指令");
    expect(htmlText).toContain('<select id="objBindRpcMethod"');
    expect(htmlText).toContain('<select id="objBindRpcParams"');
    expect(htmlText).toContain('<select id="objBindAttrKey"');
    expect(htmlText).toContain('<select id="objBindAttrVal"');

    // 4. 2D 种子绑定全部绑定具体单台设备（singleEntity），消除未绑定具体设备错觉
    const sx2dBindings = JSON.parse(
      fs.readFileSync(path.join(publicDir, "seed/sx5h-basement-2d-bindings.json"), "utf8"),
    );
    for (const al of Object.values(sx2dBindings.entityAliases) as Array<{
      filter: { type: string; singleEntity?: { id?: string } };
    }>) {
      expect(al.filter.type).toBe("singleEntity");
      expect(Boolean(al.filter.singleEntity?.id)).toBe(true);
    }

    // 5. 2D 数据与动作映射组件零自由文本 input，全量使用 NgxSelect 中文下拉与所见即所得能力卡片
    const elemTabsPath = path.resolve(
      __dirname,
      "../features/hmi-editor/components/ElementDataAndActionTabs.tsx",
    );
    const elemTabsCode = fs.readFileSync(elemTabsPath, "utf8");
    expect(elemTabsCode).not.toContain('placeholder=\'{"run": 1}\'');
    expect(elemTabsCode).not.toContain('placeholder="请输入属性键名"');
    expect(elemTabsCode).not.toContain('placeholder="状态映射（如：0=停机');
    expect(elemTabsCode).toContain("所见即所得预览");
    expect(elemTabsCode).toContain("1. 选择关联设备");
    expect(elemTabsCode).toContain("2. 显示实时数据");
    expect(elemTabsCode).toContain("guard-server 后台变量");
    expect(elemTabsCode).toContain("保留小数位");

    // 6. 全系统抽屉统一右侧滑出（对齐 ThingsBoard），放大表单字号与控件，别名去啰嗦且 2D/3D 支持点击预览槽位直接绑别名数据
    expect(htmlText).toContain(
      'id="twinAliasModal" class="modal-mask" style="display:none;z-index:98;justify-content:flex-end;',
    );
    expect(htmlText).not.toContain("点击左侧任意别名即可在右侧精准回显");
    expect(htmlText).not.toContain("尚未绑定当前场站具体设备，点击在右侧下拉选择");
    expect(htmlText).toContain('id="objBindWysiwygCard"');
    expect(htmlText).toContain("data-pick-3d-slot");
    expect(htmlText).toContain("guard-server 后台变量");
    expect(htmlText).toContain("保留小数位");
    expect(htmlText).toContain("QUICK_3D_CAPABILITY_METRICS");
    expect(htmlText).toContain("QUICK_3D_ACTION_CARDS");
    expect(htmlText).toContain("width: min(88vw, 500px) !important;");

    const aliasModal2dCode = fs.readFileSync(
      path.resolve(__dirname, "../features/hmi-editor/components/EntityAliasManagerModal.tsx"),
      "utf8",
    );
    expect(aliasModal2dCode).toContain("justify-end");
    expect(aliasModal2dCode).toContain("min(88vw,920px)");
    expect(aliasModal2dCode).not.toContain("点击左侧任意别名即可在右侧查看");

    // 7. 解除 2D/3D 可视化平台对文字选中与 Cmd/Ctrl+C 复制的拦截，并在设备选择处提供轻巧的「实体 | 别名」选项卡
    expect(elemTabsCode).toContain('aria-label="切换实体或别名"');
    expect(htmlText).toContain('data-3d-target-mode="entity"');
    expect(htmlText).toContain('data-3d-target-mode="alias"');
    expect(htmlText).not.toMatch(/\.viewport-wrap\s*\{[^}]*user-select:\s*none/);
  });
});
