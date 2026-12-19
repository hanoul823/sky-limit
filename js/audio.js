// @ts-check
/** Sound effects synthesized with Web Audio. No audio files, so nothing to license. */
export class Sfx {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    this.enabled = true;
    /** @type {AudioBuffer | null} one second of white noise, made once and reused */
    this.noiseBuf = null;
  }

  /** Must be called from a user gesture (browser autoplay rules). */
  unlock() {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext();
    } catch {
      this.enabled = false;
    }
  }

  /**
   * @param {number} freq
   * @param {number} dur seconds
   * @param {OscillatorType} type
   * @param {number} vol
   * @param {number} [slideTo]
   */
  tone(freq, dur, type = "sine", vol = 0.15, slideTo) {
    if (!this.enabled || !this.ctx) return;
    const c = this.ctx;
    const o = c.createOscillator();
    const gain = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
    gain.gain.setValueAtTime(vol, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(gain).connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur);
    o.onended = () => { o.disconnect(); gain.disconnect(); };
  }

  /**
   * A burst of filtered noise: crunch, splat or hiss depending on the filter.
   * @param {number} dur seconds
   * @param {number} vol
   * @param {BiquadFilterType} filter
   * @param {number} freq filter frequency in Hz
   * @param {number} [at] seconds from now, timed on the audio clock rather than a timer
   */
  noise(dur, vol, filter, freq, at = 0) {
    if (!this.enabled || !this.ctx) return;
    const c = this.ctx;
    if (!this.noiseBuf) {
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    const gain = c.createGain();
    const t0 = c.currentTime + at;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(gain).connect(c.destination);
    src.start(t0);
    src.stop(t0 + dur);
    src.onended = () => { src.disconnect(); f.disconnect(); gain.disconnect(); };
  }

  hit() { this.tone(880, 0.09, "triangle", 0.18, 1320); }
  /**
   * A drone breaking up. The loudest, sharpest part (a snap and a metal crunch) lands on the
   * click itself; the propellers' clatter after it stays quiet, or the ear takes it for the hit
   * and the sound feels late.
   */
  droneBreak() {
    this.noise(0.025, 0.25, "highpass", 3000);
    this.hit();
    this.noise(0.12, 0.28, "bandpass", 1800);
    this.tone(1760, 0.04, "square", 0.05);
    [0.04, 0.075].forEach((at, i) => this.noise(0.02, 0.03, "highpass", 5000 + i * 900, at));
  }
  /**
   * A monster popping: the streak chime over a wet, falling splat.
   * @param {number} streak
   */
  monsterPop(streak) {
    this.streakHit(streak);
    this.tone(320, 0.13, "sine", 0.2, 80);
    this.noise(0.09, 0.16, "lowpass", 900);
  }
  /** Hitting an ally: a two-note alarm over a low buzz. */
  ally() {
    this.tone(110, 0.32, "sawtooth", 0.08, 90);
    this.tone(523, 0.11, "square", 0.09);
    setTimeout(() => this.tone(392, 0.16, "square", 0.09), 120);
  }
  /** A drone getting away: a short falling whistle, quieter than a miss. */
  escape() { this.tone(900, 0.22, "sine", 0.06, 300); }
  miss() { this.tone(180, 0.12, "sawtooth", 0.08, 120); }
  /** A shot that hit cover: a dull clank and a short metal ring on top of the miss. */
  clank() {
    this.noise(0.03, 0.12, "bandpass", 2600);
    this.tone(1900, 0.09, "triangle", 0.035, 1500);
  }
  go() { this.tone(660, 0.07, "square", 0.12); }
  stage() { this.tone(440, 0.12, "triangle", 0.15, 880); }
  /**
   * Hit sound that climbs with the streak.
   * @param {number} streak
   */
  streakHit(streak) {
    const f = 880 * Math.pow(2, Math.min(streak, 12) / 24);
    this.tone(f, 0.09, "triangle", 0.18, f * 1.5);
  }
  tick() { this.tone(520, 0.06, "sine", 0.12); }
  lock() { this.tone(700, 0.05, "sine", 0.06, 900); }
  /** Losing the lock: the lock blip turned over, low and soft. */
  slip() { this.tone(420, 0.12, "sine", 0.06, 260); }
  /**
   * One of the last three seconds of a stage: a quiet tick, a little higher on the last.
   * @param {number} sec seconds left, 3..1
   */
  endTick(sec) { this.tone(sec <= 1 ? 880 : 660, 0.045, "sine", 0.06); }
  count() { this.tone(1200 + Math.random() * 200, 0.025, "square", 0.04); }
  /**
   * A streak milestone: a rising chime that starts higher with every five in a row.
   * @param {number} [level] 1 at five in a row, 2 at ten, ...
   */
  milestone(level = 1) {
    const up = Math.pow(2, (Math.min(level, 4) - 1) * 2 / 12);
    [784, 988, 1175].slice(0, level >= 2 ? 3 : 2).forEach((f, i) =>
      setTimeout(() => this.tone(f * up, i ? 0.16 : 0.1, "triangle", 0.15), i * 80));
  }
  record() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, i === 5 ? 0.5 : 0.14, "square", 0.12), i * 110));
  }
  finish() {
    this.tone(523, 0.15, "triangle", 0.16);
    setTimeout(() => this.tone(659, 0.15, "triangle", 0.16), 140);
    setTimeout(() => this.tone(784, 0.3, "triangle", 0.18), 280);
  }
}
