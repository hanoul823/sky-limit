// @ts-check
/** Sound effects synthesized with Web Audio. No audio files, so nothing to license. */
export class Sfx {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    this.enabled = true;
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

  hit() { this.tone(880, 0.09, "triangle", 0.18, 1320); }
  miss() { this.tone(180, 0.12, "sawtooth", 0.08, 120); }
  ally() { this.tone(240, 0.25, "square", 0.1, 140); }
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
  count() { this.tone(1200 + Math.random() * 200, 0.025, "square", 0.04); }
  milestone() {
    this.tone(784, 0.1, "triangle", 0.16);
    setTimeout(() => this.tone(1046, 0.16, "triangle", 0.16), 90);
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
