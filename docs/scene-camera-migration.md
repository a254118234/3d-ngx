# 场景默认相机迁移（3d-api `scene3d.camera` → 3d-ngx `settings.cameraView`）

> 2026-12-04。记录的是**实测事实**与**为什么这一步不能由脚本直写平台**。
> 复验方法见文末。
>
> 📌 **相机专题细节在此；整体迁移交接以
> [`交接-2d到3d大屏迁移-2026-12-04.md`](./交接-2d到3d大屏迁移-2026-12-04.md) 为准。**
> 两处若有冲突，以主文档为准。

---

## 一、要迁什么

3d-api 大屏 `dashboard.configuration.scene3d.scenes[]` 每项带一个相机机位：

```json
"camera": { "position": [x, y, z], "target": [x, y, z], "fov": 45.0 }
```

这是**场景作者调好的默认视角**（第一次打开应该看到的样子），不是用户此刻的视角。
在 3d-ngx 里落成场景文档的 `SceneSettings.cameraView`（`packages/shared-types/src/scene.ts`）：

```ts
export interface SceneCameraView {
  position: [number, number, number]; // 相机世界坐标
  target: [number, number, number];   // 注视点（OrbitCamera 的 pivot）
  fov?: number;                       // 垂直视场角（度），当前运行时用引擎 fov，保留字段
}
```

## 二、这三个场景的实测值

值已经随模板包进了仓库（`apps/web/public/template-packs/<id>/template.json` 的 `scene3d.scenes[].camera`），不用再去 3d-api 取：

| 模板包 / 场景 | 拓扑 id | 模型 | position | target | fov |
|---|---|---|---|---|---|
| `tpl-sx5h-campus` / `scene-sx5h-campus` | `7a46dc20-ef37-11f1-ab10-4ba0b32640cd`（天骄 · 园区冷热源总览） | `shanxi_5th_hospital.glb` | `[0, 28, 52]` | `[0, 1, 0]` | 45 |
| `tpl-chiller-unit` / `scene-chiller-unit` | `7ab70310-ef37-11f1-ab10-4ba0b32640cd`（天骄 · 风冷热泵冷热机柜组） | `tianjiao.glb` | `[0, 12, 24]` | `[0, 1.2, 0]` | 45 |
| `tpl-sx5h-campus` / `scene-sx5h-campus` | `7b24b900-ef37-11f1-ab10-4ba0b32640cd`（五院 · 院区冷热源总览） | `shanxi_5th_hospital.glb` | `[0, 28, 52]` | `[0, 1, 0]` | 45 |

> 五院那屏复用 campus 模板，所以机位与天骄总览相同。

生成这份清单（只读，不联网）：

```bash
node scripts/migrate-scene-camera.mjs
```

## 三、为什么脚本不能直接写进平台（结论）

**平台侧没有保存 `SceneDocument.settings` 的端点。** 逐条核对过的读写链路：

- `packages/data-adapter/src/scene-storage.ts` 的 `SceneStorageApi` 只有：
  - `GET/PUT /api/energy/topologies/{id}/scene-bindings` —— 只存 `bindings`
  - `GET/PUT /api/energy/topologies/{id}/scene-widgets` —— 只存 `widgets` / `dataSources`
  - `GET/PUT /api/energy/topologies/{id}/scene-jumps` —— 只存跳转
  - 另有 `default-scene`（客户默认打开哪个拓扑）
- `apps/web/src/services/scene/sceneService.ts` 的 `saveScene()` 把整份 `SceneDocument`
  （含 `settings`）写进**浏览器 IndexedDB**（`db.scenes`，Dexie）。
- `apps/web/src/services/scene/publish-scene-to-platform.ts` 的「发布到平台」也只
  写 bindings / widgets / jumps / glb / publishState，**不含 settings**。

所以 `cameraView` 目前唯一的落库位置是 IndexedDB 中的场景文档。**不要为了迁移硬造
一个平台端点** —— 那会是一条没人维护、且和真实存储不一致的旁路。

`scenes[]` 与 `settings` 的对照见 `docs/交接-2d到3d大屏迁移-2026-12-04.md`
「三、guard-server 的四个存储端点」一节。

## 四、运行时怎么用它

`apps/web/src/features/scene-runtime/RuntimeShell.tsx` 的相机恢复 effect 优先级：

1. **用户导航记录**（`takeSceneNavRestore(topologyId).view`）—— 从下级返回上级时
   恢复用户上次视角。行为与迁移前一致，**优先级最高**。
2. **场景默认视角**（`document.settings.cameraView`）—— 首次打开、没有导航记录时，
   由 `orbitFromSceneCamera()` 转成 OrbitCamera 的 `{yaw,pitch,distance,pivot}` 落位。
3. **都没有** —— 不设置，交给 `EngineManager.fitCameraToModel()` 按模型 AABB 自动取景。

转换函数在 `apps/web/src/features/scene-runtime/camera-view.ts`：

- `pivot = target`
- `distance = |position - target|`
- `yaw = atan2(d.x, d.z)`（**度**）
- `pitch = asin(-d.y / distance)`（**度**；相机在目标上方时为负）

### 符号约定推导（不是猜的）

读 `node_modules/playcanvas/scripts/camera/orbit-camera.js`：

- `_updatePosition`：`cameraPos = pivot - forward * distance`，`forward` 是相机 -Z 轴。
  令 `d = position - target`，则 `forward = -d / |d|`。
- `_calcYaw`：`yaw = atan2(-forward.x, -forward.z) * RAD_TO_DEG`，代入得
  `yaw = atan2(d.x, d.z)`。
- `_calcPitch`：去掉 yaw 后 `pitch = atan2(forward.y, -forward.z)`；对单位向量即
  `asin(forward.y) = asin(-d.y / |d|)`。脚本里 `_clampPitchAngle` 的注释
  「Negative due as the pitch is inverted since the camera is orbiting the entity」
  也印证了「相机在上方 → pitch 为负」。
- 该脚本的 `yaw/pitch` 全部是**度**（`* pc.math.RAD_TO_DEG`），`reset(yaw,pitch,distance)`
  同样按度，所以 `EngineManager.restoreCameraView()` 整条链路都用度，不需要再换算。

`lookAtFromOrbit()` 是上述的严格反函数，单测里用它做 round-trip 校验。

## 五、要把值真正落库，走这两条路之一

1. **场景编辑器保存一次**（推荐的日常路径）：打开对应场景，把第三节脚本打印的
   `settings.cameraView` 写进场景设置，保存 → `sceneService.saveScene()` 写入 IndexedDB，
   运行时下次无导航记录打开时即生效。
2. **写进初始场景种子 / 模板**：若希望新环境开箱即有默认视角，把 `cameraView` 加到
   初始 `SceneDocument.settings`（如 `baseline-customer-scenes.ts` 的种子文档）或模板
   导入流程里。这是代码改动，不属于本脚本范围。

`--apply` 只做**只读**校验（登录 + `GET /api/energy/topologies/{id}` 确认拓扑存在），
**不会写平台**，也不会假装成功。

## 六、复验

```bash
# 1) 脚本能读到三个场景的机位并打印 cameraView JSON
node scripts/migrate-scene-camera.mjs

# 2) 转换约定有单测
pnpm --filter @idt/web exec vitest run src/features/scene-runtime/camera-view.test.ts

# 3) 类型与全量测试
pnpm --filter @idt/web typecheck
pnpm -r test --run
```
