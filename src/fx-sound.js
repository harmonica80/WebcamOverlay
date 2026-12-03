// Sounds and short music for the camera effects and AR objects, synthesised with Web
// Audio: no sound files, nothing to license. sync() starts the sound of each item that
// just appeared and fades out the ones that went away; event() plays sounds tied to
// what the picture shows (lightning, the crow, a firework, a countdown step).
(() => {
  const MIDI = n => 440 * Math.pow(2, (n - 69) / 12);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  class FxSound {
    constructor() {
      this.ctx = null; this.master = null;
      this.enabled = true; this.volume = 0.6;
      this.playing = new Map(); // "kind:id" -> { gain, timers, nodes }
    }
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      // Gentle limiter so several sounds at once never clip.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
      this.master = this.ctx.createGain(); this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2, buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
      return true;
    }
    // volume 0..100
    setVolume(volume, enabled = true) {
      this.volume = Math.max(0, Math.min(1, Number(volume) / 100)) ** 1.5;
      this.enabled = !!enabled;
      if (!this.enabled) this.stopAll();
      if (this.master) this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.05);
    }
    // list: [{ kind: 'effects' | 'ar', id }] this window should be heard for.
    sync(list) {
      const wanted = new Set((list || []).map(e => `${e.kind}:${e.id}`));
      for (const key of [...this.playing.keys()]) if (!wanted.has(key)) this.stop(key);
      if (!this.enabled) return;
      for (const key of wanted) {
        if (this.playing.has(key)) continue;
        const [kind, id] = key.split(':'), def = SOUNDS[kind]?.[id] || (kind === 'ar' ? SOUNDS.ar._default : null);
        if (!def || !this.ensure()) continue;
        const item = this.item(key, def.level ?? 1);
        try { def.start?.call(this, item); } catch (error) { console.warn('sound', key, error); }
      }
    }
    event(kind, id, name, data) {
      const key = `${kind}:${id}`, item = this.playing.get(key), handler = SOUNDS[kind]?.[id]?.on?.[name];
      if (!this.enabled || !item || !handler) return;
      try { handler.call(this, item, data); } catch (error) { console.warn('sound', key, name, error); }
    }
    stopAll() { for (const key of [...this.playing.keys()]) this.stop(key); }
    item(key, level) {
      const gain = this.ctx.createGain(); gain.gain.value = level; gain.connect(this.master);
      const item = { key, out: gain, timers: [], stops: [] };
      this.playing.set(key, item);
      return item;
    }
    stop(key) {
      const item = this.playing.get(key);
      if (!item) return;
      this.playing.delete(key);
      item.timers.forEach(t => { clearInterval(t); clearTimeout(t); });
      item.stops.forEach(fn => { try { fn(); } catch { /* already stopped */ } });
      const t = this.ctx.currentTime;
      item.out.gain.cancelScheduledValues(t); item.out.gain.setValueAtTime(item.out.gain.value, t); item.out.gain.linearRampToValueAtTime(0, t + 0.6);
      setTimeout(() => item.out.disconnect(), 900);
    }

    // ---- building blocks ----
    now() { return this.ctx.currentTime; }
    env(param, t, attack, peak, decay, sustain = 0, hold = 0, release = 0.05) {
      param.cancelScheduledValues(t); param.setValueAtTime(0.0001, t);
      param.linearRampToValueAtTime(peak, t + attack);
      if (hold) { param.setTargetAtTime(Math.max(sustain, 0.0001), t + attack, decay / 3); param.setTargetAtTime(0.0001, t + attack + hold, release / 3); }
      else param.setTargetAtTime(Math.max(sustain, 0.0001), t + attack, decay / 3);
    }
    tone(dest, { f = 440, type = 'sine', t = this.now(), dur = 0.3, gain = 0.3, attack = 0.005, f2, glide = dur, detune = 0, filter, q = 1 }) {
      const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(f, t); osc.detune.value = detune;
      if (f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + glide);
      let node = osc;
      if (filter) { const bq = this.ctx.createBiquadFilter(); bq.type = 'lowpass'; bq.frequency.value = filter; bq.Q.value = q; osc.connect(bq); node = bq; }
      node.connect(g); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.start(t); osc.stop(t + dur + 0.05);
      return osc;
    }
    noise(dest, { t = this.now(), dur = 0.3, gain = 0.3, attack = 0.005, type = 'bandpass', f = 1000, f2, q = 1, curve = 'exp' }) {
      const src = this.ctx.createBufferSource(), bq = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      src.buffer = this.noiseBuffer; src.loop = true; src.playbackRate.value = rand(0.9, 1.1);
      bq.type = type; bq.frequency.setValueAtTime(f, t); bq.Q.value = q;
      if (f2) bq.frequency.exponentialRampToValueAtTime(f2, t + dur);
      src.connect(bq); bq.connect(g); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack);
      if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur); else g.gain.linearRampToValueAtTime(0, t + dur);
      src.start(t, rand(0, 1.5)); src.stop(t + dur + 0.05);
    }
    // A continuous noise bed (rain, wind, hiss) with optional slow wobble; stops with the item.
    bed(item, { type = 'lowpass', f = 1000, q = 0.7, gain = 0.2, wobble = 0, wobbleRate = 0.2, wobbleFreq = 0, fade = 1.2, rate = 1 }) {
      const src = this.ctx.createBufferSource(), bq = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), t = this.now();
      src.buffer = this.noiseBuffer; src.loop = true; src.playbackRate.value = rate;
      bq.type = type; bq.frequency.value = f; bq.Q.value = q;
      src.connect(bq); bq.connect(g); g.connect(item.out);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + fade);
      const stops = [() => src.stop(this.now() + 0.7)];
      if (wobble || wobbleFreq) {
        const lfo = this.ctx.createOscillator(), depth = this.ctx.createGain(), fdepth = this.ctx.createGain();
        lfo.frequency.value = wobbleRate; depth.gain.value = gain * wobble; fdepth.gain.value = wobbleFreq;
        lfo.connect(depth); depth.connect(g.gain); lfo.connect(fdepth); fdepth.connect(bq.frequency);
        lfo.start(); stops.push(() => lfo.stop(this.now() + 0.7));
      }
      src.start(); item.stops.push(...stops);
    }
    hum(item, { f = 60, type = 'sine', gain = 0.05 }) {
      const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
      osc.type = type; osc.frequency.value = f; g.gain.value = 0;
      g.gain.linearRampToValueAtTime(gain, this.now() + 0.8);
      osc.connect(g); g.connect(item.out); osc.start();
      item.stops.push(() => osc.stop(this.now() + 0.7));
    }
    // Calls fn at random intervals while the item plays.
    every(item, min, max, fn, first = 0) {
      const next = delay => { item.timers.push(setTimeout(() => { if (!this.playing.has(item.key)) return; fn(); next(rand(min, max) * 1000); }, delay)); };
      next(first * 1000);
    }
    // Plays a melody: notes = [[midi or null, beats], ...]. Loops while the item plays.
    melody(item, notes, { bpm = 100, voice = 'bell', gain = 0.2, loop = true, delay = 0, transpose = 0 } = {}) {
      const beat = 60 / bpm, total = notes.reduce((s, n) => s + n[1], 0) * beat;
      let start = this.now() + 0.05 + delay;
      const schedule = () => {
        if (!this.playing.has(item.key)) return;
        let t = start;
        for (const [note, beats] of notes) {
          const list = Array.isArray(note) ? note : [note];
          for (const n of list) if (n != null) VOICES[voice].call(this, item.out, MIDI(n + transpose), t, beats * beat, gain / Math.sqrt(list.length));
          t += beats * beat;
        }
        start += total;
      };
      schedule();
      if (loop) item.timers.push(setInterval(() => { if (start - this.now() < 1) schedule(); }, 250));
    }
  }

  // Instruments: (dest, frequency, time, length, gain)
  const VOICES = {
    bell(d, f, t, len, g) { this.tone(d, { f, t, dur: Math.max(0.8, len * 2), gain: g, attack: 0.004 }); this.tone(d, { f: f * 2.01, t, dur: 0.5, gain: g * 0.35 }); this.tone(d, { f: f * 3.98, t, dur: 0.25, gain: g * 0.12 }); },
    musicbox(d, f, t, len, g) { this.tone(d, { f: f * 2, t, dur: 1.2, gain: g, attack: 0.002 }); this.tone(d, { f: f * 4.02, t, dur: 0.35, gain: g * 0.25, attack: 0.002 }); },
    pluck(d, f, t, len, g) { this.tone(d, { f, type: 'triangle', t, dur: Math.min(1.4, len * 2.2), gain: g, attack: 0.003, filter: f * 4 }); this.tone(d, { f: f * 2, type: 'sine', t, dur: 0.25, gain: g * 0.4, attack: 0.002 }); },
    piano(d, f, t, len, g) { this.tone(d, { f, type: 'triangle', t, dur: Math.max(0.35, len * 1.3), gain: g, attack: 0.004, filter: 2400 }); this.tone(d, { f: f * 2, t, dur: 0.3, gain: g * 0.3, attack: 0.003 }); },
    square(d, f, t, len, g) { this.tone(d, { f, type: 'square', t, dur: len * 0.9, gain: g * 0.5, attack: 0.003, filter: 3500 }); },
    bass8(d, f, t, len, g) { this.tone(d, { f, type: 'triangle', t, dur: len * 0.9, gain: g, attack: 0.003 }); },
    brass(d, f, t, len, g) { this.tone(d, { f, type: 'sawtooth', t, dur: len * 0.95 + 0.08, gain: g * 0.6, attack: 0.04, filter: 1800, q: 2 }); this.tone(d, { f: f * 1.003, type: 'sawtooth', t, dur: len * 0.95 + 0.08, gain: g * 0.4, attack: 0.05, filter: 1400 }); },
    trombone(d, f, t, len, g) { const o = this.tone(d, { f, type: 'sawtooth', t, dur: len + 0.1, gain: g * 0.7, attack: 0.05, filter: 900, q: 3 }); o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.94, t + len); },
    pad(d, f, t, len, g) { for (const det of [-6, 0, 7]) this.tone(d, { f, type: 'triangle', t, dur: len + 0.6, gain: g * 0.4, attack: Math.min(0.5, len / 2), detune: det, filter: 2000 }); }
  };

  // ---- shared one-shots ----
  const fx = {
    whoosh(item, { f = 600, f2 = 3000, dur = 0.5, gain = 0.25 } = {}) { this.noise(item.out, { dur, gain, attack: dur * 0.6, type: 'bandpass', f, f2, q: 1.2, curve: 'lin' }); },
    clunk(item, gain = 0.5) { const t = this.now(); this.tone(item.out, { f: 120, f2: 45, t, dur: 0.25, gain }); this.noise(item.out, { t, dur: 0.06, gain: gain * 0.6, f: 2500, q: 0.8 }); },
    pop(item, gain = 0.4) { const t = this.now(); this.tone(item.out, { f: 400, f2: 900, glide: 0.05, t, dur: 0.12, gain }); this.noise(item.out, { t, dur: 0.05, gain: gain * 0.5, f: 3000 }); },
    sparkle(item, gain = 0.15, base = 84) { const t = this.now(); [0, 4, 7, 12].forEach((n, i) => VOICES.bell.call(this, item.out, MIDI(base + n), t + 0.06 + i * 0.06, 0.2, gain)); },
    thunder(item, gain = 0.8, distance = 0) {
      const t = this.now() + distance;
      this.noise(item.out, { t, dur: 0.25, gain: gain * 0.5, type: 'highpass', f: 1500, q: 0.5 });
      this.noise(item.out, { t: t + 0.02, dur: rand(2.5, 3.5), gain, attack: 0.08, type: 'lowpass', f: 400, f2: 60, q: 0.7 });
      this.noise(item.out, { t: t + rand(0.2, 0.5), dur: 2, gain: gain * 0.6, attack: 0.3, type: 'lowpass', f: 180, q: 0.5 });
    },
    caw(item, t, gain = 0.4) {
      const osc = this.ctx.createOscillator(), osc2 = this.ctx.createOscillator(), bq = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      osc.type = 'sawtooth'; osc2.type = 'square'; bq.type = 'bandpass'; bq.frequency.value = 1300; bq.Q.value = 3;
      osc.frequency.setValueAtTime(520, t); osc.frequency.linearRampToValueAtTime(610, t + 0.07); osc.frequency.exponentialRampToValueAtTime(380, t + 0.35);
      osc2.frequency.setValueAtTime(523, t); osc2.frequency.exponentialRampToValueAtTime(370, t + 0.35);
      osc.connect(bq); osc2.connect(bq); bq.connect(g); g.connect(item.out);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.03); g.gain.setValueAtTime(gain, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      osc.start(t); osc2.start(t); osc.stop(t + 0.4); osc2.stop(t + 0.4);
      this.noise(item.out, { t, dur: 0.35, gain: gain * 0.25, f: 2200, q: 2 });
    },
    boing(item, gain = 0.35) {
      const t = this.now(), osc = this.ctx.createOscillator(), g = this.ctx.createGain(), lfo = this.ctx.createOscillator(), depth = this.ctx.createGain();
      osc.frequency.setValueAtTime(180, t); osc.frequency.exponentialRampToValueAtTime(420, t + 0.5);
      lfo.frequency.setValueAtTime(18, t); lfo.frequency.linearRampToValueAtTime(6, t + 0.6); depth.gain.setValueAtTime(60, t); depth.gain.linearRampToValueAtTime(5, t + 0.6);
      lfo.connect(depth); depth.connect(osc.frequency); osc.connect(g); g.connect(item.out);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      osc.start(t); lfo.start(t); osc.stop(t + 0.75); lfo.stop(t + 0.75);
    },
    crackles(item, rate = [0.03, 0.25], gain = 0.12, f = 3000) {
      this.every(item, rate[0], rate[1], () => this.noise(item.out, { dur: rand(0.01, 0.04), gain: gain * rand(0.3, 1), type: 'bandpass', f: rand(f * 0.5, f * 1.5), q: 2 }));
    }
  };

  // Pentatonic / scale helpers for generative melodies.
  const SAKURA = [69, 71, 72, 76, 77, 81, 83, 84];
  const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];

  const SOUNDS = {
    effects: {
      bw: { level: 2.2, start(i) { fx.whoosh.call(this, i, { f: 300, f2: 1500, gain: 0.18 }); } },
      sepia: { level: 3, start(i) { fx.whoosh.call(this, i, { f: 250, f2: 1200, gain: 0.15 }); this.bed(i, { type: 'bandpass', f: 3500, q: 0.6, gain: 0.025 }); fx.crackles.call(this, i, [0.05, 0.4], 0.08, 2500); } },
      film: {
        level: 0.7,
        start(i) {
          // Projector clatter plus a silent-film piano tune.
          this.hum(i, { f: 55, type: 'triangle', gain: 0.04 });
          i.timers.push(setInterval(() => this.noise(i.out, { dur: 0.025, gain: 0.05, f: 1800, q: 2 }), 1000 / 18));
          this.melody(i, [[[60, 72], 0.5], [76, 0.5], [79, 0.5], [76, 0.5], [[65, 77], 0.5], [81, 0.5], [79, 1], [[67, 79], 0.5], [77, 0.5], [76, 0.5], [74, 0.5], [[60, 72], 1], [null, 1]], { bpm: 132, voice: 'piano', gain: 0.18 });
        }
      },
      vhs: { start(i) { fx.clunk.call(this, i, 0.45); this.bed(i, { type: 'highpass', f: 5000, q: 0.5, gain: 0.04 }); this.hum(i, { f: 60, gain: 0.025 }); } },
      night: {
        level: 1.8, start(i) {
          const t = this.now(); this.tone(i.out, { f: 300, f2: 4000, glide: 0.8, t, dur: 0.9, gain: 0.08, attack: 0.3 });
          this.bed(i, { type: 'highpass', f: 6000, gain: 0.02 });
          this.every(i, 2, 3, () => this.tone(i.out, { f: 1400, dur: 0.08, gain: 0.05 }), 1.2);
        }
      },
      thermal: { level: 1.4, start(i) { this.tone(i.out, { f: 200, f2: 1200, dur: 0.6, gain: 0.12, attack: 0.2, type: 'triangle' }); this.every(i, 1.8, 1.8, () => { this.tone(i.out, { f: 880, dur: 0.35, gain: 0.07 }); this.tone(i.out, { f: 660, t: this.now() + 0.12, dur: 0.4, gain: 0.05 }); }, 0.8); } },
      pixel: {
        level: 0.8,
        start(i) {
          const lead = [[76, 0.5], [79, 0.5], [84, 0.5], [79, 0.5], [81, 0.5], [84, 0.5], [88, 1], [86, 0.5], [84, 0.5], [81, 0.5], [79, 0.5], [76, 0.5], [79, 0.5], [77, 1]];
          const bass = [[48, 1], [48, 1], [53, 1], [53, 1], [55, 1], [55, 1], [48, 1], [48, 1]];
          this.melody(i, lead, { bpm: 150, voice: 'square', gain: 0.2 });
          this.melody(i, bass, { bpm: 150, voice: 'bass8', gain: 0.18 });
        }
      },
      spot: { level: 0.7, start(i) { fx.clunk.call(this, i, 0.6); this.hum(i, { f: 110, type: 'sine', gain: 0.03 }); this.noise(i.out, { t: this.now() + 0.4, dur: 2.5, gain: 0.08, attack: 1.5, type: 'bandpass', f: 220, q: 6, curve: 'lin' }); } },
      rain: { start(i) { this.bed(i, { type: 'lowpass', f: 2200, q: 0.4, gain: 0.22, wobble: 0.15, wobbleRate: 0.15 }); this.bed(i, { type: 'highpass', f: 5000, gain: 0.05 }); fx.crackles.call(this, i, [0.02, 0.12], 0.06, 4500); } },
      snow: {
        start(i) {
          this.bed(i, { type: 'bandpass', f: 500, q: 0.8, gain: 0.05, wobble: 0.5, wobbleRate: 0.1, wobbleFreq: 200 });
          this.melody(i, [[84, 1], [81, 1], [79, 1], [76, 1], [79, 1.5], [81, 0.5], [79, 2], [76, 1], [79, 1], [81, 1], [84, 1], [83, 1.5], [79, 0.5], [76, 2]], { bpm: 84, voice: 'musicbox', gain: 0.16 });
        }
      },
      storm: {
        start(i) { this.bed(i, { type: 'lowpass', f: 1800, q: 0.4, gain: 0.26, wobble: 0.25, wobbleRate: 0.2 }); this.bed(i, { type: 'lowpass', f: 300, gain: 0.08, wobble: 0.5, wobbleRate: 0.07 }); },
        on: { flash(i) { fx.thunder.call(this, i, 0.8, rand(0.05, 0.4)); } }
      },
      fog: { level: 2, start(i) { this.bed(i, { type: 'bandpass', f: 350, q: 1.2, gain: 0.12, wobble: 0.6, wobbleRate: 0.08, wobbleFreq: 150 }); this.hum(i, { f: 82, type: 'triangle', gain: 0.025 }); } },
      sakura: {
        start(i) {
          this.bed(i, { type: 'bandpass', f: 700, q: 0.7, gain: 0.03, wobble: 0.6, wobbleRate: 0.12 });
          const phrase = () => Array.from({ length: 8 }, (_, k) => [k % 4 === 3 ? null : pick(SAKURA), k % 4 === 3 ? 1 : pick([0.5, 0.5, 1])]);
          this.melody(i, [...phrase(), ...phrase()], { bpm: 76, voice: 'pluck', gain: 0.2 });
        }
      },
      leaves: { level: 1.8, start(i) { this.bed(i, { type: 'bandpass', f: 600, q: 0.9, gain: 0.08, wobble: 0.7, wobbleRate: 0.15, wobbleFreq: 300 }); this.every(i, 0.8, 2.2, () => this.noise(i.out, { dur: rand(0.3, 0.7), gain: 0.06, attack: 0.15, f: rand(3000, 6000), q: 1, curve: 'lin' })); } },
      crow: { on: { start(i) { const t = this.now(); const n = pick([2, 3]); for (let k = 0; k < n; k++) fx.caw.call(this, i, t + 0.15 + k * rand(0.42, 0.55), 0.35); } } },
      hearts: {
        start(i) {
          this.melody(i, [[[60, 64, 67], 2], [[57, 60, 64], 2], [[53, 57, 60], 2], [[55, 59, 62], 2]], { bpm: 70, voice: 'pad', gain: 0.12 });
          this.melody(i, [[79, 1], [76, 0.5], [77, 0.5], [79, 1], [84, 1], [81, 1.5], [79, 0.5], [77, 2], [76, 1], [77, 0.5], [79, 0.5], [76, 1], [74, 1], [72, 4]], { bpm: 70, voice: 'bell', gain: 0.1 });
        }
      },
      confetti: {
        start(i) {
          fx.pop.call(this, i, 0.5); this.noise(i.out, { dur: 0.5, gain: 0.25, f: 4000, q: 0.5, curve: 'lin' });
          // Short fanfare, once.
          this.melody(i, [[[67, 72], 0.33], [[67, 72], 0.33], [[67, 72], 0.33], [[72, 76], 1], [[69, 74], 0.5], [[72, 76], 0.5], [[74, 79], 2]], { bpm: 140, voice: 'brass', gain: 0.22, loop: false, delay: 0.15 });
        }
      },
      fireworks: { level: 0.75, on: { burst(i) { const t = this.now(); this.tone(i.out, { f: 90, f2: 35, t, dur: 0.6, gain: 0.5 }); this.noise(i.out, { t, dur: 0.5, gain: 0.35, type: 'lowpass', f: 1200, f2: 200 }); for (let k = 0; k < 14; k++) this.noise(i.out, { t: t + 0.25 + rand(0, 0.9), dur: 0.03, gain: rand(0.03, 0.1), f: rand(3000, 7000), q: 2 }); } } },
      bubbles: { level: 1.4, start(i) { this.every(i, 0.15, 0.6, () => { const f = rand(300, 700), t = this.now(); this.tone(i.out, { f, f2: f * 2.2, glide: 0.08, t, dur: 0.12, gain: 0.12 }); }); } },
      stars: { level: 2, start(i) { this.every(i, 0.25, 0.9, () => VOICES.bell.call(this, i.out, MIDI(pick(PENTA) + 12), this.now(), 0.3, 0.06)); } },
      speed: { level: 0.7, start(i) { const t = this.now(); this.tone(i.out, { f: 70, f2: 40, t, dur: 1.2, gain: 0.6 }); this.noise(i.out, { t, dur: 0.6, gain: 0.35, type: 'lowpass', f: 2500, f2: 300 }); this.noise(i.out, { t: t + 0.05, dur: 0.9, gain: 0.15, attack: 0.05, f: 800, f2: 6000, q: 1.5 }); } },
      awkward: {
        start(i) {
          // Sad trombone, then crickets.
          this.melody(i, [[67, 0.6], [66, 0.6], [65, 0.6], [64, 1.8]], { bpm: 100, voice: 'trombone', gain: 0.3, loop: false });
          i.timers.push(setTimeout(() => this.every(i, 0.9, 1.6, () => { const t = this.now(); for (let k = 0; k < 3; k++) this.tone(i.out, { f: 4400, t: t + k * 0.07, dur: 0.05, gain: 0.04, attack: 0.005 }); }), 2400));
        }
      },
      shake: { level: 1.4, start(i) { this.bed(i, { type: 'lowpass', f: 120, q: 0.8, gain: 0.35, wobble: 0.6, wobbleRate: 6, rate: 0.5 }); this.noise(i.out, { dur: 0.6, gain: 0.3, type: 'lowpass', f: 300 }); } },
      countdown: { on: { step(i, n) { const t = this.now(); if (n < 3) { this.tone(i.out, { f: 880, t, dur: 0.25, gain: 0.25, type: 'square', filter: 3000 }); } else { this.tone(i.out, { f: 1320, t, dur: 0.9, gain: 0.28, type: 'square', filter: 3500 }); this.tone(i.out, { f: 660, t, dur: 0.9, gain: 0.15, type: 'square', filter: 2000 }); } } } },
      question: { on: { pop(i) { const t = this.now(), f = rand(260, 340); this.tone(i.out, { f, f2: f * 2.1, glide: 0.18, t, dur: 0.25, gain: 0.22, type: 'triangle' }); } } }
    },
    ar: {
      // Any object put on: a pop and a little sparkle.
      _default: { start(i) { fx.pop.call(this, i, 0.3); fx.sparkle.call(this, i, 0.08); } },
      party: { start(i) { const t = this.now(); this.tone(i.out, { f: 300, f2: 700, glide: 0.25, t, dur: 0.5, gain: 0.2, type: 'sawtooth', filter: 2000, attack: 0.03 }); fx.sparkle.call(this, i, 0.06); } },
      crown: { start(i) { this.melody(i, [[[72, 76, 79], 0.5], [[72, 76, 79], 0.25], [[74, 77, 81], 0.25], [[76, 79, 84], 1.5]], { bpm: 120, voice: 'brass', gain: 0.22, loop: false }); } },
      halo: { start(i) { this.melody(i, [[[72, 76, 79, 84], 3]], { bpm: 60, voice: 'pad', gain: 0.18, loop: false }); fx.sparkle.call(this, i, 0.06, 96); } },
      wings: { start(i) { const t = this.now(); [60, 64, 67, 72, 76, 79, 84, 88].forEach((n, k) => VOICES.pluck.call(this, i.out, MIDI(n), t + k * 0.05, 0.4, 0.12)); } },
      santa: { level: 2.8, start(i) { const t = this.now(); for (let k = 0; k < 8; k++) this.noise(i.out, { t: t + k * 0.12 + (k % 2) * 0.03, dur: 0.12, gain: 0.12, f: 7000, q: 4 }); } },
      wizard: { start(i) { const t = this.now(); this.tone(i.out, { f: 400, f2: 2400, glide: 0.6, t, dur: 0.7, gain: 0.1, type: 'triangle' }); fx.sparkle.call(this, i, 0.08, 91); } },
      clown: { start(i) { const t = this.now(); for (const k of [0, 0.22]) { this.tone(i.out, { f: 340, t: t + k, dur: 0.18, gain: 0.2, type: 'square', filter: 1500 }); this.tone(i.out, { f: 430, t: t + k, dur: 0.18, gain: 0.15, type: 'square', filter: 1500 }); } } },
      pig: { start(i) { const t = this.now(); for (const k of [0, 0.25]) { this.tone(i.out, { f: 220, f2: 140, glide: 0.15, t: t + k, dur: 0.17, gain: 0.25, type: 'sawtooth', filter: 700, q: 4 }); this.noise(i.out, { t: t + k, dur: 0.15, gain: 0.08, f: 500, q: 3 }); } } },
      catears: { start(i) { const t = this.now(), o = this.tone(i.out, { f: 600, t, dur: 0.6, gain: 0.15, type: 'sawtooth', filter: 1400, q: 5, attack: 0.05 }); o.frequency.setValueAtTime(600, t); o.frequency.linearRampToValueAtTime(900, t + 0.2); o.frequency.linearRampToValueAtTime(520, t + 0.55); } },
      bunny: { start(i) { fx.boing.call(this, i, 0.2); } },
      bighead: { start(i) { fx.boing.call(this, i, 0.35); } },
      fire: { level: 1.6, start(i) { this.noise(i.out, { dur: 0.6, gain: 0.3, type: 'lowpass', f: 300, f2: 2000, attack: 0.2, curve: 'lin' }); this.bed(i, { type: 'lowpass', f: 500, gain: 0.1, wobble: 0.4, wobbleRate: 3 }); fx.crackles.call(this, i, [0.03, 0.18], 0.12, 2500); } },
      cloud: { level: 1.4, start(i) { this.bed(i, { type: 'lowpass', f: 1600, q: 0.4, gain: 0.1 }); this.every(i, 3, 6, () => fx.thunder.call(this, i, 0.25, 0), 1.5); } },
      dizzy: { level: 2.4, start(i) { this.every(i, 0.12, 0.35, () => { const t = this.now(), f = rand(2500, 3800); this.tone(i.out, { f, f2: f * 1.25, glide: 0.06, t, dur: 0.08, gain: 0.06 }); }); } },
      heartring: { level: 0.6, start(i) { const beat = () => { const t = this.now(); this.tone(i.out, { f: 60, f2: 40, t, dur: 0.18, gain: 0.45 }); this.tone(i.out, { f: 55, f2: 38, t: t + 0.24, dur: 0.18, gain: 0.35 }); }; beat(); i.timers.push(setInterval(beat, 900)); } },
      bulb: { start(i) { const t = this.now(); VOICES.bell.call(this, i.out, MIDI(88), t, 0.6, 0.25); VOICES.bell.call(this, i.out, MIDI(95), t + 0.09, 0.6, 0.15); } },
      steam: { level: 1.3, start(i) { const t = this.now(); this.tone(i.out, { f: 2000, f2: 2600, glide: 0.8, t, dur: 1.4, gain: 0.08, attack: 0.3 }); this.bed(i, { type: 'highpass', f: 3000, gain: 0.05, wobble: 0.6, wobbleRate: 1.3 }); } }
    }
  };

  window.FxSound = FxSound;
})();
