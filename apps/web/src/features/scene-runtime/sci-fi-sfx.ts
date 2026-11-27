/**
 * 零外部音频资源依赖的 WebAudio 科技感智能装配音效合成器：
 * 在 3 秒过渡期内合成立体低频反应堆嗡鸣、涡轮风机加速升频、机械臂等离子焊装脉冲与最终并网和弦提示音。
 * 若浏览器尚未解锁自动播放策略则静默跳过，绝不抛错阻塞动画。
 */
export function startSciFiAssemblySfx(durationMs = 3000): () => void {
  if (typeof window === "undefined") return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  let pulseTimer: ReturnType<typeof setInterval> | null = null;
  let chimeTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (pulseTimer) clearInterval(pulseTimer);
    if (chimeTimer) clearTimeout(chimeTimer);
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
  };

  try {
    ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const durSec = Math.max(1.5, Math.min(8.0, durationMs / 1000));

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.11, now + 0.18);
    master.gain.setValueAtTime(0.11, now + durSec * 0.82);
    master.gain.exponentialRampToValueAtTime(0.0008, now + durSec);
    master.connect(ctx.destination);

    // 1. Sub-bass turbine & reactor spin-up sweep
    const subOsc = ctx.createOscillator();
    const subFilter = ctx.createBiquadFilter();
    subOsc.type = "sawtooth";
    subOsc.frequency.setValueAtTime(58, now);
    subOsc.frequency.exponentialRampToValueAtTime(196, now + durSec * 0.88);
    subOsc.frequency.exponentialRampToValueAtTime(320, now + durSec);

    subFilter.type = "lowpass";
    subFilter.frequency.setValueAtTime(180, now);
    subFilter.frequency.exponentialRampToValueAtTime(1150, now + durSec * 0.9);
    subFilter.Q.value = 3.5;

    subOsc.connect(subFilter);
    subFilter.connect(master);
    subOsc.start(now);
    subOsc.stop(now + durSec);

    // 2. Crisp servo / data-packet telemetry pings during assembly
    let step = 0;
    const scaleHz = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
    pulseTimer = setInterval(() => {
      if (!ctx || closed || ctx.state !== "running") return;
      const t = ctx.currentTime;
      const ping = ctx.createOscillator();
      const g = ctx.createGain();
      ping.type = "triangle";
      ping.frequency.setValueAtTime(scaleHz[step % scaleHz.length]!, t);
      ping.frequency.exponentialRampToValueAtTime(scaleHz[(step + 2) % scaleHz.length]!, t + 0.09);
      g.gain.setValueAtTime(0.035, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.11);
      ping.connect(g);
      g.connect(master);
      ping.start(t);
      ping.stop(t + 0.12);
      step += 1;
    }, 240);

    // 3. Final AIoT Neural Core Lock-in Harmonic Chord at 82%
    chimeTimer = setTimeout(() => {
      if (!ctx || closed || ctx.state !== "running") return;
      const t = ctx.currentTime;
      for (const freq of [523.25, 783.99, 1046.5, 1567.98]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.04, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.55);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.56);
      }
    }, Math.floor(durationMs * 0.8));
  } catch {
    cleanup();
  }

  return cleanup;
}
