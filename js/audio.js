/**
 * 星穹智库 - Web Audio API 拟真星铁交互音效引擎
 * 纯代码合成清脆、通透、带金属与水晶空灵感的 UI 反馈声，无外部音频依赖。
 */

const STORAGE_KEY = 'astral_sfx_enabled';

function readInitialEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

class AstralUiAudioEngine {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.enabled = readInitialEnabled();
    this.voicePlaying = false;
    this.lastHoverTs = 0;
    this.lastTabTs = 0;
    this._gestureBound = false;
    this._bindFirstGestureUnlock();
  }

  _bindFirstGestureUnlock() {
    if (this._gestureBound || typeof window === 'undefined') return;
    this._gestureBound = true;
    const unlock = () => {
      try {
        if (!this.enabled) return;
        this._ensureContext();
      } catch {
        // 忽略受限环境解锁异常
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-10, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(12, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.12, this.ctx.currentTime);
      this.compressor.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** 确保 AudioContext 已就绪再播放（修复首次手势异步唤醒期间丢音） */
  _withReadyContext(fn) {
    if (!this.enabled) return;
    try {
      const ctx = this._ensureContext();
      if (!ctx) return;
      if (ctx.state === 'running') {
        fn(ctx);
        return;
      }
      if (ctx.state === 'suspended') {
        ctx.resume()
          .then(() => {
            if (this.enabled && ctx.state === 'running') fn(ctx);
          })
          .catch(() => {});
      }
    } catch {
      // 静默兜底
    }
  }

  _gainScale() {
    return this.voicePlaying ? 0.08 : 1;
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? '1' : '0');
    } catch {
      // 忽略隐私模式存储限制
    }
    if (this.enabled) {
      try {
        this._ensureContext();
      } catch {
        // 忽略激活异常
      }
    }
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  setVoicePlaying(playing) {
    this.voicePlaying = Boolean(playing);
  }

  /** 鼠标轻掠卡片或导航项：清脆晶振触感声（带 75ms 节流） */
  playHover() {
    if (!this.enabled || this.voicePlaying) return;
    const nowMs = performance.now();
    if (nowMs - this.lastHoverTs < 75) return;
    this.lastHoverTs = nowMs;

    this._withReadyContext((ctx) => {
      const t = ctx.currentTime;
      const out = this.compressor || ctx.destination;

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2850, t);
      osc.frequency.exponentialRampToValueAtTime(3400, t + 0.055);

      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1600, t);

      const peak = 0.24 * this._gainScale();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.005);
      gain.gain.setValueAtTime(peak, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(t);
      osc.stop(t + 0.085);
    });
  }

  /** 切换板块、星芒导航轨或翻卷：清冽双音谐振金属声 */
  playTab() {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastTabTs < 40) return;
    this.lastTabTs = nowMs;

    this._withReadyContext((ctx) => {
      const t = ctx.currentTime;
      const out = this.compressor || ctx.destination;
      const scale = this._gainScale();

      const oscBase = ctx.createOscillator();
      const oscOver = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const overGain = ctx.createGain();
      const gain = ctx.createGain();

      oscBase.type = 'triangle';
      oscBase.frequency.setValueAtTime(784, t);

      oscOver.type = 'sine';
      oscOver.frequency.setValueAtTime(1174.66, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3600, t);

      overGain.gain.setValueAtTime(0.58, t);

      const peak = 0.42 * scale;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.006);
      gain.gain.setValueAtTime(peak, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

      oscBase.connect(filter);
      oscOver.connect(overGain);
      overGain.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      oscBase.start(t);
      oscOver.start(t);
      oscBase.stop(t + 0.2);
      oscOver.stop(t + 0.2);
    });
  }

  /** 展开全屏详情舞台：柔和空间展开空气感 */
  playOpen() {
    this._withReadyContext((ctx) => {
      const t = ctx.currentTime;
      const out = this.compressor || ctx.destination;
      const scale = this._gainScale();

      const oscLow = ctx.createOscillator();
      const oscShimmer = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const shimmerGain = ctx.createGain();
      const gain = ctx.createGain();

      oscLow.type = 'sine';
      oscLow.frequency.setValueAtTime(220, t);
      oscLow.frequency.exponentialRampToValueAtTime(330, t + 0.26);

      oscShimmer.type = 'sine';
      oscShimmer.frequency.setValueAtTime(880, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, t);
      filter.frequency.exponentialRampToValueAtTime(2400, t + 0.26);

      shimmerGain.gain.setValueAtTime(0.28, t);

      const peak = 0.45 * scale;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.024);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);

      oscLow.connect(filter);
      oscShimmer.connect(shimmerGain);
      shimmerGain.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      oscLow.start(t);
      oscShimmer.start(t);
      oscLow.stop(t + 0.31);
      oscShimmer.stop(t + 0.31);
    });
  }

  /** 关闭全屏详情舞台：柔和空间收束回落感 */
  playClose() {
    this._withReadyContext((ctx) => {
      const t = ctx.currentTime;
      const out = this.compressor || ctx.destination;
      const scale = this._gainScale();

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(330, t);
      osc.frequency.exponentialRampToValueAtTime(196, t + 0.22);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1800, t);
      filter.frequency.exponentialRampToValueAtTime(380, t + 0.22);

      const peak = 0.38 * scale;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  /** 收藏/取消星标：清灵星芒叮咚共鸣音 */
  playBookmark(added = true) {
    this._withReadyContext((ctx) => {
      const t = ctx.currentTime;
      const out = this.compressor || ctx.destination;
      const scale = this._gainScale();

      const notes = added ? [1046.5, 1567.98] : [987.77, 659.25];
      const offsets = [0, 0.065];

      notes.forEach((freq, idx) => {
        const startAt = t + offsets[idx];
        const dur = idx === 0 ? 0.22 : 0.32;

        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const overGain = ctx.createGain();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startAt);

        over.type = 'sine';
        over.frequency.setValueAtTime(freq * 2, startAt);
        overGain.gain.setValueAtTime(0.2, startAt);

        const peak = (idx === 1 ? 0.45 : 0.36) * scale;
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(peak, startAt + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

        osc.connect(gain);
        over.connect(overGain);
        overGain.connect(gain);
        gain.connect(out);

        osc.start(startAt);
        over.start(startAt);
        osc.stop(startAt + dur + 0.01);
        over.stop(startAt + dur + 0.01);
      });
    });
  }
}

export const uiAudio = new AstralUiAudioEngine();
