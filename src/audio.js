export class Sound {
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    let c = (this.ctx = new AudioContext()),
      mix = (this.mix = c.createGain()),
      comp = c.createDynamicsCompressor();
    mix.connect(comp);
    comp.connect(c.destination);
    this.buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    let d = this.buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    let engine = (this.engine = c.createOscillator()),
      gain = (this.drive = c.createGain());
    gain.gain.value = 0;
    engine.type = "triangle";
    engine.connect(gain);
    gain.connect(mix);
    engine.start();
  }
  level(v) {
    if (this.ctx) this.mix.gain.value = v;
  }
  motor(a) {
    if (!this.ctx) return;
    this.drive.gain.setTargetAtTime(
      a?.mode && a.hp ? 0.17 : 0,
      this.ctx.currentTime,
      0.075,
    );
    if (a)
      this.engine.frequency.setTargetAtTime(
        34 + a.mode * 6 + a.moving * 3,
        this.ctx.currentTime,
        0.08,
      );
  }
  play(freq, end, vol, duration, noise = false, delay = 0, pan = 0) {
    let c = this.ctx;
    if (!c || !this.mix.gain.value || vol < 0.002) return;
    let t = c.currentTime + delay,
      g = c.createGain(),
      s,
      src,
      control;
    if (noise) {
      s = c.createBufferSource();
      s.buffer = this.buf;
      src = c.createBiquadFilter();
      src.type = "lowpass";
      control = src.frequency;
      s.connect(src);
    } else {
      s = src = c.createOscillator();
      control = s.frequency;
    }
    control.setValueAtTime(freq, t);
    control.exponentialRampToValueAtTime(end, t + duration);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(g);
    if (pan && c.createStereoPanner) {
      let p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(this.mix);
    } else g.connect(this.mix);
    s.start(t);
    s.stop(t + duration + 0.01);
  }
  pop() {
    this.play(640, 350, 0.16, 0.07);
    this.play(4600, 730, 0.12, 0.08, true);
  }
  shot(a, m, metro) {
    let own = a === m,
      dx = a.x - m.x,
      dz = a.z - m.z,
      len = Math.hypot(dx, dz, a.y - m.y);
    let v = own ? 0.84 : 0.37 / (1 + len * 0.136),
      pan = own
        ? 0
        : (dx * Math.cos(m.yaw) + dz * Math.sin(m.yaw)) / (len + 0.01);
    if (a.knife) {
      this.play(330, 3300, v, 0.24, true);
      return;
    }
    let k =
      a.mode === 1 ? 2.45 : a.weapon === 2 ? 1.42 : a.weapon === 1 ? 0.7 : 1;
    this.play(own ? 7300 : 2700, 230, v, 0.18 * k, true, 0, pan);
    this.play(167 / k, 38, v * 0.69, 0.21 * k, false, 0, pan);
    if (own || len < 14)
      this.play(
        950,
        124,
        v * 0.48,
        (metro ? 0.63 : 0.36) * k,
        true,
        metro ? 0.065 : 0.104,
        -pan,
      );
    if (own) this.play(3880, 1200, 0.22, 0.065, true, 0.069);
  }
}
