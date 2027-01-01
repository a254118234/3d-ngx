import styles from "./DesignerGettingStarted.module.css";

export interface DesignerGettingStartedProps {
  visualReady: boolean;
  onChooseVisual: () => void;
  onChooseKit: () => void;
  onOpenAi: () => void;
}

/** 面向第一次使用者的三步入口，避免空画布让用户猜下一步。 */
export function DesignerGettingStarted({
  visualReady,
  onChooseVisual,
  onChooseKit,
  onOpenAi,
}: DesignerGettingStartedProps) {
  return (
    <section className={styles.panel} data-testid="designer-getting-started" aria-label="开始搭建大屏">
      <div className={styles.eyebrow}>大屏设计器</div>
      <h2>三步搭建你的大屏</h2>
      <p className={styles.lead}>不用写代码，先选中央画面，再套用一组常用的外围卡片布局。</p>
      <div className={styles.steps}>
        <div className={`${styles.step} ${visualReady ? styles.done : styles.active}`}>
          <span className={styles.number}>{visualReady ? "✓" : "1"}</span>
          <div>
            <strong>选择中央画面</strong>
            <small>{visualReady ? "已选择，可以继续选择场景套件" : "选择 3D 模型或高斯泼溅模型"}</small>
          </div>
          {!visualReady ? <button type="button" onClick={onChooseVisual}>选择画面</button> : null}
        </div>
        <div className={`${styles.step} ${styles.active}`}>
          <span className={styles.number}>2</span>
          <div>
            <strong>选择场景套件</strong>
            <small>一键加入园区、机房或设备运维布局</small>
          </div>
          <button type="button" onClick={onChooseKit}>选择套件</button>
        </div>
        <div className={`${styles.step} ${styles.active}`}>
          <span className={styles.number}>3</span>
          <div>
            <strong>预览并保存</strong>
            <small>确认效果后保存草稿，再发布大屏</small>
          </div>
          <button type="button" onClick={onOpenAi}>让 AI 帮我搭建</button>
        </div>
      </div>
    </section>
  );
}
