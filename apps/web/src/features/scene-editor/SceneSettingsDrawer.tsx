import type { ReactNode } from "react";
import { Drawer } from "antd";
import styles from "./SceneSettingsDrawer.module.css";

/**
 * 场景设置抽屉（2026-11-23）。
 *
 * <h2>为什么要有这个</h2>
 *
 * <p>客户要求顶栏只保留 11 个入口。而原来顶栏挤了 **18 个**按钮
 * （撤销、重做、查找对象、绑定、数据源、模型管理等）——
 * 1920 屏上根本排不下，窄屏直接换行成两三层。
 *
 * <p>通用编辑器把低频配置收进这里。天骄 3D 设计器使用精简模式，只保留模型、空间和数据绑定。判断标准：
 * <ul>
 *   <li>顶栏留下的是**频繁操作**（保存、运行、发布、导出）；</li>
 *   <li>收进来的是**低频配置**（绑定、模板、数据源、告警、编程）。</li>
 * </ul>
 *
 * <h2>为什么用分组而不是一长列</h2>
 *
 * <p>13 个按钮平铺和原来顶栏一样难找。按「改什么」分组后，
 * 用户先想「我要改绑定」再找位置，比逐个扫按钮快。
 */
export function SceneSettingsDrawer({
  open,
  onClose,
  compact = false,
  history,
  object,
  wiring,
  panels,
  templates,
  templateFiles,
  appearance,
  assets,
}: {
  open: boolean;
  onClose: () => void;
  /** 天骄 3D 设计器只展示模型、绑定和画面对象相关设置。 */
  compact?: boolean;
  /** 撤销 / 重做 */
  history?: ReactNode;
  /** 查找画面对象 */
  object?: ReactNode;
  /** 应用对接结果 */
  wiring?: ReactNode;
  /** 核对绑定 / 模板配置 / 数据源 / 告警 / 在线编程 */
  panels?: ReactNode;
  /** 选择画面模板 */
  templates?: ReactNode;
  /**
   * 模板文件资源管理器入口（2026-11-24）。
   *
   * <p>与上面的「画面模板」是**两件事**：
   *   · 画面模板 = 内置的大屏布局底稿（前端常量，改当前场景的排布）；
   *   · 模板文件 = 平台上的场景模板资产（服务端文件，改模板本身）。
   * 客户要的是后者 —— 能编辑模板的 css/json。
   */
  templateFiles?: ReactNode;
  /** 主题切换 */
  appearance?: ReactNode;
  /** 导入模型 / 导入示例 */
  assets?: ReactNode;
}) {
  const groups: Array<{ key: string; title: string; hint: string; body?: ReactNode }> = [
    { key: "history", title: "编辑历史", hint: "撤销 / 重做最近的操作", body: history },
    { key: "object", title: "画面对象", hint: "按名称查找并定位到某个对象", body: object },
    { key: "wiring", title: "对接结果", hint: "把画面接线文件应用到当前场景", body: compact ? undefined : wiring },
    {
      key: "panels",
      title: compact ? "数据与空间" : "配置面板",
      hint: compact ? "卡片数据绑定、项目空间和数据源" : "绑定核对、模板配置、数据源、告警、在线编程",
      body: panels,
    },
    { key: "templates", title: "画面模板", hint: "为这个场景选用预置大屏模板", body: compact ? undefined : templates },
    {
      key: "template-files",
      title: "模板文件",
      hint: "编辑场景模板的样式与配置（css / js / json）",
      body: compact ? undefined : templateFiles,
    },
    { key: "appearance", title: "外观", hint: "编辑器主题", body: compact ? undefined : appearance },
    { key: "assets", title: compact ? "模型管理" : "模型与示例", hint: compact ? "上传模型并保存到腾讯云 COS" : "导入自己的 GLB，或加载演示模型", body: assets },
  ];

  return (
    <Drawer
      title="场景设置"
      open={open}
      onClose={onClose}
      placement="right"
      size={420}
      data-testid="scene-settings-drawer"
      /*
       * 不挂 mask：设置面板常常要「一边看画布一边改」，
       * 遮罩会让画布变灰、也挡住点击。
       */
      mask={false}
      rootClassName={styles.root}
    >
      {groups.map((group) =>
        group.body ? (
          <section key={group.key} className={styles.group} data-testid={`settings-group-${group.key}`}>
            <header className={styles.head}>
              <span className={styles.title}>{group.title}</span>
              <span className={styles.hint}>{group.hint}</span>
            </header>
            <div className={styles.body}>{group.body}</div>
          </section>
        ) : null,
      )}
    </Drawer>
  );
}
