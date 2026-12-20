import { TbInput } from "@/components/TbFields";
import { Button, Card, Drawer, Input, InputNumber, Modal, Select, Slider, Space, Switch, Tag, message } from "antd";
import { useEffect, useMemo, useState } from "react";
import { SciFiSceneTransition } from "../scene-runtime/SciFiSceneTransition";
import { SmartAssemblyCanvas } from "../scene-runtime/SmartAssemblyCanvas";
import { CityFogCanvas } from "../scene-runtime/CityFogCanvas";
import {
  SX5H_CAMPUS_INSTANCE_ID,
  SX5H_CHILLER_INSTANCE_ID,
} from "../../services/scene/baseline-customer-scenes";
import {
  TRANSITION_CONFIG_EVENT,
  BUILTIN_TRANSITION_ANIMATIONS,
  cloneTransitionAsCustom,
  createBlankCustomTransition,
  fetchRemoteTransitionConfig,
  getAllTransitionAnimations,
  isCityDomain,
  normalizeAnimationSpec,
  readCachedTransitionConfig,
  saveRemoteTransitionConfig,
  type SceneTransitionConfig,
  type TransitionAnimationSpec,
  type TransitionCameraStyle,
  type TransitionDomain,
  type TransitionFxIntensity,
  type TransitionSelectionMode,
} from "../../services/transition/transition-registry";

const PALETTE_PRESETS = [
  {
    label: "森氧流光（环境检测）",
    palette: { bg: "#020c14", primary: "#00f5a0", secondary: "#00d9f5", accent: "#38bdf8", glow: "#6ee7b7" },
  },
  {
    label: "琥珀电弧（工厂节能）",
    palette: { bg: "#050917", primary: "#f59e0b", secondary: "#00e5ff", accent: "#22c55e", glow: "#fde047" },
  },
  {
    label: "冰焰双螺旋（智慧空调）",
    palette: { bg: "#020817", primary: "#38bdf8", secondary: "#818cf8", accent: "#fb923c", glow: "#22d3ee" },
  },
  {
    label: "赛博紫电（AIoT超维）",
    palette: { bg: "#05071a", primary: "#a855f7", secondary: "#00e5ff", accent: "#22c55e", glow: "#e879f9" },
  },
];

export function SceneTransitionSettingsPanel(props: {
  extraAuthHeaders?: Record<string, string>;
  darkMode?: boolean;
}) {
  const [config, setConfig] = useState<SceneTransitionConfig>(() => readCachedTransitionConfig());
  const [saving, setSaving] = useState(false);
  const [previewSpec, setPreviewSpec] = useState<TransitionAnimationSpec | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftSpec, setDraftSpec] = useState<TransitionAnimationSpec>(() => createBlankCustomTransition());
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [jsonImportOpen, setJsonImportOpen] = useState(false);
  const [jsonRawText, setJsonRawText] = useState("");

  useEffect(() => {
    void fetchRemoteTransitionConfig(props.extraAuthHeaders).then((remote) => setConfig(remote));
    const onSync = (ev: Event) => {
      const custom = ev as CustomEvent<SceneTransitionConfig>;
      if (custom.detail) setConfig(custom.detail);
    };
    window.addEventListener(TRANSITION_CONFIG_EVENT, onSync);
    return () => window.removeEventListener(TRANSITION_CONFIG_EVENT, onSync);
  }, [props.extraAuthHeaders]);

  const allAnimations = useMemo(() => getAllTransitionAnimations(config), [config]);

  const persistConfig = async (next: SceneTransitionConfig, toastText?: string) => {
    setConfig(next);
    setSaving(true);
    try {
      const saved = await saveRemoteTransitionConfig(next, props.extraAuthHeaders);
      setConfig(saved);
      if (toastText) message.success(toastText);
    } finally {
      setSaving(false);
    }
  };

  const openCreateCustom = () => {
    setDraftSpec(createBlankCustomTransition());
    setIsEditingExisting(false);
    setEditorOpen(true);
  };

  const openCloneAnimation = (src: TransitionAnimationSpec) => {
    setDraftSpec(cloneTransitionAsCustom(src));
    setIsEditingExisting(false);
    setEditorOpen(true);
  };

  const openEditCustom = (spec: TransitionAnimationSpec) => {
    setDraftSpec(normalizeAnimationSpec(spec));
    setIsEditingExisting(true);
    setEditorOpen(true);
  };

  const deleteCustomAnimation = (id: string) => {
    const nextCustom = config.customAnimations.filter((c) => c.id !== id);
    const nextActive = config.activeAnimationId === id ? "hvac-system" : config.activeAnimationId;
    const nextBindings = { ...config.sceneBindings };
    for (const [k, v] of Object.entries(nextBindings)) {
      if (v === id) nextBindings[k] = "hvac-system";
    }
    void persistConfig(
      {
        ...config,
        activeAnimationId: nextActive,
        sceneBindings: nextBindings,
        customAnimations: nextCustom,
      },
      "已移除自定义过场动画",
    );
  };

  const saveDraftAnimation = async () => {
    if (!draftSpec.name.trim()) {
      message.warning("请填写过场动画名称");
      return;
    }
    const normalized = normalizeAnimationSpec({ ...draftSpec, builtin: false });
    const existsIdx = config.customAnimations.findIndex((c) => c.id === normalized.id);
    const nextCustom = [...config.customAnimations];
    if (existsIdx >= 0) nextCustom[existsIdx] = normalized;
    else nextCustom.push(normalized);

    await persistConfig(
      {
        ...config,
        activeAnimationId: normalized.id,
        customAnimations: nextCustom,
      },
      isEditingExisting ? `已更新过场动画「${normalized.name}」` : `已新增并启用过场动画「${normalized.name}」`,
    );
    setEditorOpen(false);
  };

  const handleImportJson = async () => {
    try {
      const parsed = JSON.parse(jsonRawText) as Partial<TransitionAnimationSpec>;
      const normalized = normalizeAnimationSpec({
        ...parsed,
        id:
          parsed.id &&
          !BUILTIN_TRANSITION_ANIMATIONS.some((b) => b.id === parsed.id)
            ? parsed.id
            : `custom-import-${Date.now().toString(36)}`,
        builtin: false,
      });
      const nextCustom = [...config.customAnimations.filter((c) => c.id !== normalized.id), normalized];
      await persistConfig(
        {
          ...config,
          activeAnimationId: normalized.id,
          customAnimations: nextCustom,
        },
        `已成功导入过场动画「${normalized.name}」`,
      );
      setJsonImportOpen(false);
      setJsonRawText("");
    } catch (err) {
      message.error(`JSON 格式解析失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <Card
      style={{ marginTop: 18 }}
      data-testid="scene-transition-settings-card"
      title={
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span>🚀 电影级 3D 智能装配过场动画统一配置（WebGL2 体积辉光 · 3 套行业主题 + 无限新增）</span>
          <Space wrap>
            <Button size="small" onClick={() => setJsonImportOpen(true)}>
              导入动画 JSON
            </Button>
            <Button type="primary" size="small" onClick={openCreateCustom} data-testid="btn-add-transition-anim">
              ＋ 新增过场动画
            </Button>
          </Space>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* 1. 全局参数控制栏 */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 14,
            padding: "14px 16px",
            borderRadius: 10,
            border: "1px solid rgba(56, 189, 248, 0.28)",
            background: props.darkMode ? "rgba(15, 23, 42, 0.65)" : "rgba(14, 165, 233, 0.04)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>启用 3D 智能装配过场</span>
              <Switch
                checked={config.enabled}
                onChange={(checked) => void persistConfig({ ...config, enabled: checked }, checked ? "已开启过场动画" : "已关闭过场动画")}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span>首次进入场景时触发</span>
              <Switch
                size="small"
                checked={config.triggerOnInitialEnter}
                onChange={(checked) => void persistConfig({ ...config, triggerOnInitialEnter: checked })}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span>场景间切换下钻时触发</span>
              <Switch
                size="small"
                checked={config.triggerOnSceneSwitch}
                onChange={(checked) => void persistConfig({ ...config, triggerOnSceneSwitch: checked })}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span>科幻合成音效（涡轮/脉冲）</span>
              <Switch
                size="small"
                checked={config.soundEnabled !== false}
                onChange={(checked) => void persistConfig({ ...config, soundEnabled: checked })}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>过渡动画时长（标准 3.0 秒）</span>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <Slider
                  min={1500}
                  max={6000}
                  step={250}
                  value={config.durationMs}
                  onChange={(v) => setConfig({ ...config, durationMs: v })}
                  onChangeComplete={(v) => void persistConfig({ ...config, durationMs: v }, `过渡时长已设为 ${(v / 1000).toFixed(1)} 秒`)}
                />
              </div>
              <InputNumber
                size="small"
                min={1500}
                max={8000}
                step={250}
                value={config.durationMs}
                addonAfter="ms"
                style={{ width: 112 }}
                onChange={(v) => {
                  if (typeof v === "number") void persistConfig({ ...config, durationMs: v });
                }}
              />
            </div>
            <span style={{ fontSize: 11, color: "#64748b" }}>
              当前：<strong>{(config.durationMs / 1000).toFixed(2)} 秒</strong>（高空俯冲 → 150°环幕焊装 → 核心冲刺揭幕）
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>过场动画切换策略</span>
            <Select<TransitionSelectionMode>
              value={config.selectionMode}
              onChange={(mode) => void persistConfig({ ...config, selectionMode: mode }, "已更新过场动画切换策略")}
              options={[
                { value: "cycle", label: "🔄 轮播切换（依次播放 环境检测 / 工厂节能 / 空调系统 等）" },
                { value: "fixed", label: "🎯 全局固定（统一播放下方选中的当前激活过场）" },
                { value: "scene-map", label: "🗺 按场景独立绑定（不同大屏指定专属行业过场）" },
              ]}
            />
            <span style={{ fontSize: 11, color: "#64748b" }}>
              主选动画：
              <strong>{allAnimations.find((a) => a.id === config.activeAnimationId)?.name ?? config.activeAnimationId}</strong>
            </span>
          </div>
        </div>

        {/* 2. 按场景绑定配置栏 */}
        {config.selectionMode === "scene-map" ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 12,
              padding: "12px 16px",
              borderRadius: 10,
              border: "1px dashed rgba(56, 189, 248, 0.35)",
            }}
          >
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>🏥 医院 · 院区冷热源总览</div>
              <Select
                style={{ width: "100%" }}
                value={config.sceneBindings[SX5H_CAMPUS_INSTANCE_ID] || "env-monitoring"}
                onChange={(val) =>
                  void persistConfig(
                    {
                      ...config,
                      sceneBindings: { ...config.sceneBindings, [SX5H_CAMPUS_INSTANCE_ID]: val },
                    },
                    "已更新医院院区总览专属过场动画",
                  )
                }
                options={allAnimations.map((a) => ({ value: a.id, label: a.name }))}
              />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>🧊 医院 · 风冷热泵冷热机柜组</div>
              <Select
                style={{ width: "100%" }}
                value={config.sceneBindings[SX5H_CHILLER_INSTANCE_ID] || "hvac-system"}
                onChange={(val) =>
                  void persistConfig(
                    {
                      ...config,
                      sceneBindings: { ...config.sceneBindings, [SX5H_CHILLER_INSTANCE_ID]: val },
                    },
                    "已更新冷热机柜组专属过场动画",
                  )
                }
                options={allAnimations.map((a) => ({ value: a.id, label: a.name }))}
              />
            </div>
          </div>
        ) : null}

        {/* 3. WebGL2 3D 实时微缩画廊与操作卡片 */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
            gap: 16,
          }}
        >
          {allAnimations.map((anim) => {
            const isActive = config.activeAnimationId === anim.id;
            return (
              <div
                key={anim.id}
                data-testid={`transition-card-${anim.id}`}
                style={{
                  borderRadius: 12,
                  overflow: "hidden",
                  border: isActive
                    ? `2px solid ${anim.palette.primary}`
                    : "1px solid rgba(148, 163, 184, 0.28)",
                  background: "#050b1a",
                  color: "#f8fafc",
                  display: "flex",
                  flexDirection: "column",
                  boxShadow: isActive ? `0 10px 32px ${anim.palette.primary}3d` : undefined,
                }}
              >
                <div style={{ position: "relative", height: 196, width: "100%", overflow: "hidden" }}>
                  {isCityDomain(anim.domain) ? (
                    <CityFogCanvas spec={anim} progress={0.68} loopPreview />
                  ) : (
                    <SmartAssemblyCanvas spec={anim} progress={0.68} loopPreview />
                  )}
                  <div
                    style={{
                      position: "absolute",
                      top: 8,
                      left: 10,
                      display: "flex",
                      gap: 6,
                      alignItems: "center",
                    }}
                  >
                    <Tag color={anim.builtin ? "cyan" : "purple"} style={{ margin: 0, fontSize: 10 }}>
                      {anim.builtin ? "内置 WebGL2 主题" : "自定义扩展"}
                    </Tag>
                    {isActive ? (
                      <Tag color="green" style={{ margin: 0, fontSize: 10 }}>
                        ★ 当前主选
                      </Tag>
                    ) : null}
                  </div>
                  <Button
                    type="primary"
                    size="small"
                    data-testid={`preview-transition-${anim.id}`}
                    onClick={() => setPreviewSpec(anim)}
                    style={{
                      position: "absolute",
                      right: 10,
                      bottom: 10,
                      background: "rgba(2, 6, 23, 0.85)",
                      borderColor: anim.palette.primary,
                      color: anim.palette.glow,
                      fontWeight: 700,
                      boxShadow: `0 0 14px ${anim.palette.primary}55`,
                    }}
                  >
                    ▶ 全屏 {(config.durationMs / 1000).toFixed(1)}s 实机预览
                  </Button>
                </div>

                <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: "#f8fafc" }}>{anim.name}</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.5, flex: 1 }}>{anim.description}</div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {anim.actors.gantryCrane !== false ? (
                      <Tag style={{ margin: 0, fontSize: 10, background: "#0f172a", color: "#fde047", borderColor: "#1e293b" }}>
                        龙门天车
                      </Tag>
                    ) : null}
                    <Tag style={{ margin: 0, fontSize: 10, background: "#0f172a", color: "#bae6fd", borderColor: "#1e293b" }}>
                      机械臂×{anim.actors.roboticArms}
                    </Tag>
                    <Tag style={{ margin: 0, fontSize: 10, background: "#0f172a", color: "#bae6fd", borderColor: "#1e293b" }}>
                      产线×{anim.actors.conveyorLines}
                    </Tag>
                    <Tag style={{ margin: 0, fontSize: 10, background: "#0f172a", color: "#bae6fd", borderColor: "#1e293b" }}>
                      叉车×{anim.actors.forklifts}
                    </Tag>
                    <Tag style={{ margin: 0, fontSize: 10, background: "#0f172a", color: "#bae6fd", borderColor: "#1e293b" }}>
                      AGV×{anim.actors.agvCarts}
                    </Tag>
                    <Tag style={{ margin: 0, fontSize: 10, background: "#0f172a", color: "#bae6fd", borderColor: "#1e293b" }}>
                      外骨骼工程师×{anim.actors.engineers}
                    </Tag>
                    <Tag style={{ margin: 0, fontSize: 10, background: "#0f172a", color: "#bae6fd", borderColor: "#1e293b" }}>
                      导流风机×{anim.actors.axialFans}
                    </Tag>
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    <Button
                      size="small"
                      type={isActive && config.selectionMode === "fixed" ? "primary" : "default"}
                      loading={saving}
                      onClick={() =>
                        void persistConfig(
                          { ...config, selectionMode: "fixed", activeAnimationId: anim.id },
                          `已将「${anim.name}」设为全局默认过场动画`,
                        )
                      }
                    >
                      {isActive && config.selectionMode === "fixed" ? "✓ 已全局启用" : "设为全局过场"}
                    </Button>
                    <Button size="small" onClick={() => openCloneAnimation(anim)}>
                      克隆定制
                    </Button>
                    {!anim.builtin ? (
                      <>
                        <Button size="small" onClick={() => openEditCustom(anim)}>
                          编辑
                        </Button>
                        <Button size="small" danger onClick={() => deleteCustomAnimation(anim.id)}>
                          删除
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. 全屏沉浸式 3 秒实机预览遮罩 */}
      {previewSpec ? (
        <SciFiSceneTransition
          phase="dive"
          targetName={`预览效果 · ${previewSpec.name}`}
          direction="drilldown"
          animationSpec={previewSpec}
          durationMs={config.durationMs}
          onComplete={() => setPreviewSpec(null)}
          skippable
        />
      ) : null}

      {/* 5. 新增 / 编辑自定义智能装配过场动画工坊抽屉 */}
      <Drawer
        title={isEditingExisting ? `编辑过场动画 · ${draftSpec.name}` : "✨ 新增电影级 3D 智能装配过场动画"}
        placement="right"
        size={660}   /* antd 6：width 已废弃，size 接受 number/string */
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        extra={
          <Space>
            <Button onClick={() => setPreviewSpec(draftSpec)}>▶ 全屏试播</Button>
            <Button type="primary" loading={saving} onClick={() => void saveDraftAnimation()}>
              保存并加入动画库
            </Button>
          </Space>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              height: 230,
              borderRadius: 12,
              overflow: "hidden",
              border: `1px solid ${draftSpec.palette.primary}`,
              position: "relative",
            }}
          >
            {isCityDomain(draftSpec.domain) ? (
              <CityFogCanvas spec={draftSpec} progress={0.72} loopPreview />
            ) : (
              <SmartAssemblyCanvas spec={draftSpec} progress={0.72} loopPreview />
            )}
            <div
              style={{
                position: "absolute",
                left: 12,
                bottom: 10,
                padding: "3px 10px",
                borderRadius: 6,
                background: "rgba(2, 6, 23, 0.82)",
                color: "#e2e8f0",
                fontSize: 11,
              }}
            >
              {isCityDomain(draftSpec.domain)
                ? `城市破雾激光实时编排预览 · ${draftSpec.name}`
                : `WebGL2 60FPS 实时编排预览 · ${draftSpec.name}`}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>动画名称</div>
              <Input
                value={draftSpec.name}
                onChange={(e) => setDraftSpec({ ...draftSpec, name: e.target.value })}
                placeholder="例如：智慧冷链物流 AIoT 智能装配"
              />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>3D 核心孪生机群底座</div>
              <Select<TransitionDomain>
                style={{ width: "100%" }}
                value={draftSpec.domain}
                onChange={(domain) => setDraftSpec({ ...draftSpec, domain })}
                options={[
                  { value: "env", label: "环境检测（激光雷达高塔 + 4 座洁净采样舱）" },
                  { value: "factory", label: "工厂节能（柔性智造单元 + 液冷储能电池舱）" },
                  { value: "hvac", label: "空调系统（蓝橙冷热干管 + 6 台涡旋热泵矩阵）" },
                  { value: "city-rift", label: "城市破雾（S 型曲率激光裂隙）" },
                  { value: "city-arc", label: "城市破雾（双股蛇形电弧）" },
                  { value: "city-vortex", label: "城市破雾（中心波瓣扩散）" },
                  { value: "custom", label: "通用 AIoT 模块化孪生集群" },
                ]}
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>电影级 3D 运镜轨迹</div>
              <Select<TransitionCameraStyle>
                style={{ width: "100%" }}
                value={draftSpec.cameraStyle || "cinematic-flythrough"}
                onChange={(cameraStyle) => setDraftSpec({ ...draftSpec, cameraStyle })}
                options={[
                  { value: "cinematic-flythrough", label: "🎬 三幕式高空俯冲 + 低空环幕 + 核心冲刺" },
                  { value: "orbital-sweep", label: "🌀 150° 全景环绕推镜" },
                  { value: "hyper-dive", label: "⚡ 超空间星轨极速俯冲" },
                ]}
              />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>粒子与电弧辉光档位</div>
              <Select<TransitionFxIntensity>
                style={{ width: "100%" }}
                value={draftSpec.fxIntensity || "ultra"}
                onChange={(fxIntensity) => setDraftSpec({ ...draftSpec, fxIntensity })}
                options={[
                  { value: "ultra", label: "🔥 超燃全开（高密焊花 + 双螺旋涡流 + 星轨）" },
                  { value: "standard", label: "✨ 标准流畅" },
                ]}
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>顶部科技徽标（Badge）</div>
              <Input
                value={draftSpec.badge}
                onChange={(e) => setDraftSpec({ ...draftSpec, badge: e.target.value })}
              />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>副标题说明</div>
              <Input
                value={draftSpec.subtitle}
                onChange={(e) => setDraftSpec({ ...draftSpec, subtitle: e.target.value })}
              />
            </div>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>科技体积光配色方案</span>
              <Space size={4} wrap>
                {PALETTE_PRESETS.map((preset) => (
                  <Button
                    key={preset.label}
                    size="small"
                    style={{ fontSize: 11 }}
                    onClick={() => setDraftSpec({ ...draftSpec, palette: { ...preset.palette } })}
                  >
                    {preset.label}
                  </Button>
                ))}
              </Space>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
              {(
                [
                  ["bg", "太空底色"],
                  ["primary", "主色"],
                  ["secondary", "辅色"],
                  ["accent", "强调色"],
                  ["glow", "电弧辉光"],
                ] as const
              ).map(([k, lbl]) => (
                <label key={k} style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span>{lbl}</span>
                  <TbInput
                    type="color"
                    value={draftSpec.palette[k]}
                    onChange={(e) =>
                      setDraftSpec({
                        ...draftSpec,
                        palette: { ...draftSpec.palette, [k]: e.target.value },
                      })
                    }
                    style={{ width: "100%", height: 30, border: "1px solid #cbd5e1", borderRadius: 6, cursor: "pointer" }}
                  />
                </label>
              ))}
            </div>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid rgba(56, 189, 248, 0.28)",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "8px 18px",
            }}
          >
            <div style={{ gridColumn: "1 / -1", fontWeight: 700, fontSize: 12 }}>
              🤖 3D 智能装配工业单元编排（实时反映在上方 WebGL2 预览窗）
            </div>
            <div>
              <div style={{ fontSize: 11 }}>重型六轴机械臂：{draftSpec.actors.roboticArms} 台</div>
              <Slider
                min={0}
                max={4}
                value={draftSpec.actors.roboticArms}
                onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, roboticArms: v } })}
              />
            </div>
            <div>
              <div style={{ fontSize: 11 }}>流光自动化产线：{draftSpec.actors.conveyorLines} 条</div>
              <Slider
                min={0}
                max={2}
                value={draftSpec.actors.conveyorLines}
                onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, conveyorLines: v } })}
              />
            </div>
            <div>
              <div style={{ fontSize: 11 }}>液压升降智能叉车：{draftSpec.actors.forklifts} 台</div>
              <Slider
                min={0}
                max={2}
                value={draftSpec.actors.forklifts}
                onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, forklifts: v } })}
              />
            </div>
            <div>
              <div style={{ fontSize: 11 }}>激光 SLAM AGV 小车：{draftSpec.actors.agvCarts} 台</div>
              <Slider
                min={0}
                max={4}
                value={draftSpec.actors.agvCarts}
                onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, agvCarts: v } })}
              />
            </div>
            <div>
              <div style={{ fontSize: 11 }}>外骨骼 AR 巡检工程师：{draftSpec.actors.engineers} 名</div>
              <Slider
                min={0}
                max={4}
                value={draftSpec.actors.engineers}
                onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, engineers: v } })}
              />
            </div>
            <div>
              <div style={{ fontSize: 11 }}>导流筒 8 叶涡轮风机：{draftSpec.actors.axialFans} 台</div>
              <Slider
                min={0}
                max={6}
                value={draftSpec.actors.axialFans}
                onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, axialFans: v } })}
              />
            </div>
            <div>
              <div style={{ fontSize: 11 }}>四旋翼巡检无人机：{draftSpec.actors.drones} 架</div>
              <Slider
                min={0}
                max={3}
                value={draftSpec.actors.drones}
                onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, drones: v } })}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, justifyContent: "center" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 11 }}>跨跨度智能龙门天车</span>
                <Switch
                  size="small"
                  checked={draftSpec.actors.gantryCrane !== false}
                  onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, gantryCrane: v } })}
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 11 }}>三环陀螺仪 AIoT 核心</span>
                <Switch
                  size="small"
                  checked={draftSpec.actors.aiNeuralHub}
                  onChange={(v) => setDraftSpec({ ...draftSpec, actors: { ...draftSpec.actors, aiNeuralHub: v } })}
                />
              </div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>物联网与 AI 标签（逗号分隔）</div>
            <Input
              value={draftSpec.iotTags.join("，")}
              onChange={(e) =>
                setDraftSpec({
                  ...draftSpec,
                  iotTags: e.target.value
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>三阶段智能装配步骤文案</div>
            <Space direction="vertical" style={{ width: "100%" }} size={6}>
              {[0, 1, 2].map((idx) => (
                <Input
                  key={idx}
                  value={draftSpec.stages[idx as 0 | 1 | 2]}
                  onChange={(e) => {
                    const nextStages = [...draftSpec.stages] as [string, string, string];
                    nextStages[idx as 0 | 1 | 2] = e.target.value;
                    setDraftSpec({ ...draftSpec, stages: nextStages });
                  }}
                />
              ))}
            </Space>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              可选：附加自定义 Canvas 粒子/HUD 脚本（参数 <code>ctx, state</code>）
            </div>
            <Input.TextArea
              rows={3}
              placeholder="// 例如：ctx.fillStyle = state.palette.glow; ctx.fillText('5G-TSN LINK OK', 24, state.height - 16);"
              value={draftSpec.customEffectCode ?? ""}
              onChange={(e) => setDraftSpec({ ...draftSpec, customEffectCode: e.target.value })}
              style={{ fontFamily: "monospace", fontSize: 11 }}
            />
          </div>
        </div>
      </Drawer>

      {/* 6. JSON 导入弹窗 */}
      <Modal
        title="导入自定义过场动画 JSON 配置"
        open={jsonImportOpen}
        onCancel={() => setJsonImportOpen(false)}
        onOk={() => void handleImportJson()}
        okText="导入并启用"
      >
        <Input.TextArea
          rows={8}
          value={jsonRawText}
          onChange={(e) => setJsonRawText(e.target.value)}
          placeholder='粘贴包含 name, domain, palette, actors, stages, iotTags 的 JSON 对象...'
          style={{ fontFamily: "monospace", fontSize: 12 }}
        />
      </Modal>
    </Card>
  );
}
