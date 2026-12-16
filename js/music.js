// @ts-check
/**
 * Background loop synthesized live with Web Audio: a bass line and an arpeggio at 124 BPM.
 * Original, generated in code, so there is nothing to license.
 * Notes are scheduled a little ahead of time (standard Web Audio look-ahead pattern).
 */
const BPM = 124;
const STEP = 60 / BPM / 4; // sixteenth note, seconds
// A minor → F → C → G, one bar each
const CHORDS = [
  [57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62],
];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2];

/** @param {number} m MIDI note */
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Music {
  /** @param {() => AudioContext | null} getCtx */
  constructor(getCtx) {
    this.getCtx = getCtx;
    this.enabled = true;
    this.playing = false;
    this.step = 0;
    this.nextTime = 0;
    /** @type {ReturnType<typeof setInterval> | null} */
    this.timer = null;
    /** @type {GainNode | null} */
    this.master = null;
    /** @type {AudioBuffer | null} */
    this.noiseBuf = null;
    this.intensity = 0; // 0..1, raises the arpeggio brightness as the run goes on
  }

  start() {
    const c = this.getCtx();
    if (!c || !this.enabled || this.playing) return;
    this.playing = true;
    this.master = c.createGain();
    this.master.gain.value = 0.05;
    this.master.connect(c.destination);
    this.step = 0;
    this.nextTime = c.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), 50);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.playing = false;
    const c = this.getCtx();
    if (this.master && c) {
      const m = this.master;
      m.gain.setTargetAtTime(0, c.currentTime, 0.15);
      setTimeout(() => m.disconnect(), 800);
    }
    this.master = null;
  }

  schedule() {
    const c = this.getCtx();
    if (!c || !this.master) return;
    while (this.nextTime < c.currentTime + 0.15) {
      const bar = Math.floor(this.step / 16) % CHORDS.length;
      const s = this.step % 16;
      const chord = CHORDS[bar];
      if (s % 4 === 0) this.note(hz(chord[0] - 24), this.nextTime, STEP * 3.5, "triangle", 0.9);
      this.note(hz(chord[ARP[s]] + 12), this.nextTime, STEP * 0.9, "square", 0.18 + 0.12 * this.intensity);
      if (s % 8 === 4) this.noise(this.nextTime);
      this.nextTime += STEP;
      this.step++;
    }
  }

  /**
   * @param {number} f
   * @param {number} t
   * @param {number} d
   * @param {OscillatorType} type
   * @param {number} v
   */
  note(f, t, d, type, v) {
    const c = /** @type {AudioContext} */ (this.getCtx());
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(/** @type {GainNode} */ (this.master));
    o.start(t);
    o.stop(t + d + 0.02);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  /**
   * Short noise hit for the backbeat.
   * @param {number} t
   */
  noise(t) {
    const c = /** @type {AudioContext} */ (this.getCtx());
    if (!this.noiseBuf) { // built once, reused for every hit
      const len = Math.floor(c.sampleRate * 0.08);
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const buf = this.noiseBuf;
    const src = c.createBufferSource();
    const g = c.createGain();
    g.gain.value = 0.35;
    src.buffer = buf;
    src.connect(g).connect(/** @type {GainNode} */ (this.master));
    src.start(t);
    src.onended = () => { src.disconnect(); g.disconnect(); };
  }
}
