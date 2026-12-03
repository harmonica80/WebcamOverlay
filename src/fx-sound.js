// Sounds and music for the camera effects and AR objects, played from recordings in
// src/sounds (all CC0, see src/sounds/SOURCES.md). sync() starts the sound of each item
// that just appeared and fades out the ones that went away; event() plays sounds tied
// to what the picture shows (lightning, the crow, a firework, a countdown step).
(() => {
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  class FxSound {
    // base: folder of the sound files; ext: '.ogg' in the app, '.mp3' in the preview page.
    constructor({ base = 'sounds/', ext = '.ogg' } = {}) {
      this.base = base; this.ext = ext;
      this.ctx = null; this.master = null; this.buffers = new Map();
      this.enabled = true; this.volume = 0.6 ** 1.5;
      this.playing = new Map(); // "kind:id" -> { out, timers, stops }
    }
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      // Gentle limiter so several sounds at once never clip.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
      this.master = this.ctx.createGain(); this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      return true;
    }
    buffer(name) {
      if (!this.buffers.has(name)) {
        this.buffers.set(name, fetch(this.base + name + this.ext)
          .then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.arrayBuffer(); })
          .then(data => this.ctx.decodeAudioData(data))
          .catch(error => { console.warn('sound', error); this.buffers.delete(name); return null; }));
      }
      return this.buffers.get(name);
    }
    // Loads files ahead of time so the first click plays at once.
    preload(names = FxSound.FILES) { if (this.ensure()) for (const name of names) this.buffer(name); }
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
      const item = this.playing.get(`${kind}:${id}`), handler = SOUNDS[kind]?.[id]?.on?.[name];
      if (!this.enabled || !item || !handler) return;
      try { handler.call(this, item, data); } catch (error) { console.warn('sound', kind, id, name, error); }
    }
    stopAll() { for (const key of [...this.playing.keys()]) this.stop(key); }
    item(key, level) {
      const out = this.ctx.createGain(); out.gain.value = level; out.connect(this.master);
      const item = { key, out, timers: [], stops: [] };
      this.playing.set(key, item);
      return item;
    }
    stop(key) {
      const item = this.playing.get(key);
      if (!item) return;
      this.playing.delete(key);
      item.timers.forEach(t => { clearInterval(t); clearTimeout(t); });
      const t = this.ctx.currentTime;
      item.out.gain.cancelScheduledValues(t); item.out.gain.setValueAtTime(item.out.gain.value, t); item.out.gain.linearRampToValueAtTime(0, t + 0.7);
      setTimeout(() => { item.stops.forEach(fn => { try { fn(); } catch { /* already stopped */ } }); item.out.disconnect(); }, 800);
    }
    alive(item) { return this.playing.get(item.key) === item; }
    // Plays a recording once. name may be a list to pick from at random.
    shot(item, name, { gain = 1, rate = 1, delay = 0 } = {}) {
      const file = Array.isArray(name) ? pick(name) : name;
      this.buffer(file).then(buffer => {
        if (!buffer || !this.alive(item)) return;
        const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
        src.buffer = buffer; src.playbackRate.value = rate; g.gain.value = gain;
        src.connect(g); g.connect(item.out);
        src.start(this.ctx.currentTime + delay);
        item.stops.push(() => src.stop());
      });
    }
    // Plays a seamless loop until the item stops, fading in.
    loop(item, name, { gain = 1, rate = 1, fade = 1, delay = 0, fromStart = false } = {}) {
      this.buffer(name).then(buffer => {
        if (!buffer || !this.alive(item)) return;
        const src = this.ctx.createBufferSource(), g = this.ctx.createGain(), t = this.ctx.currentTime + delay;
        src.buffer = buffer; src.loop = true; src.playbackRate.value = rate;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + fade);
        src.connect(g); g.connect(item.out);
        src.start(t, fromStart ? 0 : Math.random() * buffer.duration * 0.5);
        item.stops.push(() => src.stop());
      });
    }
    // Music starts from the beginning and loops.
    music(item, name, gain = 0.55) { this.loop(item, name, { gain, fade: 0.4, fromStart: true }); }
    // Calls fn at random intervals (seconds) while the item plays.
    every(item, min, max, fn, first = 0) {
      const next = delay => item.timers.push(setTimeout(() => { if (!this.alive(item)) return; fn(); next(rand(min, max) * 1000); }, delay));
      next(first * 1000);
    }
  }

  const THUNDER = ['thunder1', 'thunder2', 'thunder3'];
  const SOUNDS = {
    effects: {
      bw: { start(i) { this.shot(i, 'shutter', { gain: 0.6 }); } },
      sepia: { start(i) { this.shot(i, 'shutter', { gain: 0.7 }); this.loop(i, 'recordfuzz', { gain: 0.9 }); } },
      film: { start(i) { this.loop(i, 'recordfuzz'); this.music(i, 'vintage', 0.5); } },
      vhs: { start(i) { this.shot(i, 'vhs', { gain: 0.7 }); this.loop(i, 'vhshiss', { gain: 0.8, delay: 1.5 }); } },
      night: { start(i) { this.shot(i, 'computer', { gain: 0.5 }); this.loop(i, 'monitor', { gain: 0.9 }); } },
      thermal: { start(i) { this.loop(i, 'computer', { gain: 0.45, rate: 0.8 }); this.every(i, 2, 2, () => this.shot(i, 'beep', { gain: 0.35, rate: 1.2 }), 0.6); } },
      pixel: { start(i) { this.music(i, 'chiptune', 0.65); } },
      spot: { start(i) { this.shot(i, 'switch', { gain: 0.6 }); this.shot(i, 'drumroll', { gain: 0.8, delay: 0.25 }); } },
      rain: { start(i) { this.loop(i, 'rain', { fade: 1.5 }); } },
      snow: { start(i) { this.music(i, 'firstsnow', 0.5); this.loop(i, 'wind', { gain: 0.25, fade: 2 }); } },
      storm: {
        start(i) { this.loop(i, 'rain', { gain: 1.1 }); this.loop(i, 'wind', { gain: 0.35, rate: 0.85 }); },
        on: { flash(i) { this.shot(i, THUNDER, { gain: 0.9, delay: rand(0.05, 0.4) }); } }
      },
      fog: { start(i) { this.loop(i, 'wind', { gain: 0.7, rate: 0.75, fade: 2 }); } },
      sakura: { start(i) { this.music(i, 'hotspring', 0.5); } },
      leaves: { start(i) { this.loop(i, 'wind', { gain: 1, fade: 1.5 }); } },
      crow: { on: { start(i) { this.shot(i, ['raven1', 'raven2'], { gain: 0.7, delay: 0.1 }); } } },
      hearts: { start(i) { this.music(i, 'love', 0.5); } },
      confetti: { start(i) { this.shot(i, 'popper'); this.shot(i, 'fanfare', { gain: 0.8, delay: 0.25 }); } },
      fireworks: { on: { burst(i) { this.shot(i, ['fw1', 'fw2', 'fw3', 'fw4'], { gain: 0.8, rate: rand(0.9, 1.1) }); } } },
      bubbles: { start(i) { this.every(i, 0.25, 0.8, () => this.shot(i, ['bubble1', 'bubble2', 'bubble3'], { gain: 0.7, rate: rand(0.85, 1.3) })); } },
      stars: { start(i) { this.every(i, 0.7, 1.6, () => this.shot(i, ['starsparkle', 'glock'], { gain: 0.6, rate: pick([1, 1.122, 1.335, 1.498]) }), 0.1); } },
      speed: { start(i) { this.shot(i, 'impact'); } },
      awkward: { start(i) { this.shot(i, 'wahwah'); this.loop(i, 'crickets', { gain: 0.9, delay: 3.6, fade: 1.5 }); } },
      shake: { start(i) { this.loop(i, 'quake', { fade: 0.3 }); } },
      countdown: { on: { step(i, n) { this.shot(i, n < 3 ? 'beep' : 'beephi', { gain: n < 3 ? 0.9 : 1, rate: n < 3 ? 1 : 1.5 }); } } },
      question: { on: { pop(i) { this.shot(i, ['q1', 'q2', 'q3'], { gain: 0.9, rate: rand(0.9, 1.15) }); } } }
    },
    ar: {
      // Any object put on: a pop and a little sparkle.
      _default: { start(i) { this.shot(i, 'pop', { gain: 0.8 }); this.shot(i, 'wink', { gain: 0.5, delay: 0.08 }); } },
      party: { start(i) { this.shot(i, 'cracker', { gain: 0.8 }); } },
      crown: { start(i) { this.shot(i, 'brass', { gain: 0.8 }); } },
      halo: { start(i) { this.shot(i, 'harp', { gain: 0.9 }); } },
      wings: { start(i) { this.shot(i, 'swoosh'); this.shot(i, 'harp', { gain: 0.7, rate: 1.2, delay: 0.15 }); } },
      santa: { start(i) { [[1, 0.8, 0], [1.26, 0.6, 0.18], [1.5, 0.5, 0.36]].forEach(([rate, gain, delay]) => this.shot(i, 'bell1', { rate, gain, delay })); } },
      wizard: { start(i) { this.shot(i, 'magic', { gain: 0.6 }); } },
      clown: { start(i) { this.shot(i, 'squeak'); } },
      catears: { start(i) { this.shot(i, 'meow', { gain: 0.6 }); } },
      bunny: { start(i) { this.shot(i, 'spring', { rate: 1.2 }); } },
      bighead: { start(i) { this.shot(i, 'slideup'); } },
      fire: { start(i) { this.loop(i, 'fire', { fade: 0.6 }); } },
      cloud: { start(i) { this.loop(i, 'rain', { gain: 0.6 }); this.every(i, 4, 7, () => this.shot(i, THUNDER, { gain: 0.35 }), 1.5); } },
      dizzy: { start(i) { this.shot(i, 'flutter', { gain: 0.6 }); this.every(i, 4.2, 4.2, () => this.shot(i, 'flutter', { gain: 0.45, rate: rand(0.9, 1.1) }), 4.2); } },
      heartring: { start(i) { this.loop(i, 'heartbeat', { gain: 0.8, fade: 0.2, fromStart: true }); } },
      bulb: { start(i) { this.shot(i, 'ding'); } },
      steam: { start(i) { this.loop(i, 'kettle', { fade: 1 }); } }
    }
  };
  // Every file used above, for preloading.
  FxSound.FILES = ['shutter', 'recordfuzz', 'vintage', 'vhs', 'vhshiss', 'computer', 'monitor', 'beep', 'beephi', 'chiptune', 'switch', 'drumroll', 'rain', 'firstsnow', 'wind', ...THUNDER, 'hotspring', 'raven1', 'raven2', 'love', 'popper', 'fanfare', 'fw1', 'fw2', 'fw3', 'fw4', 'bubble1', 'bubble2', 'bubble3', 'starsparkle', 'glock', 'impact', 'wahwah', 'crickets', 'quake', 'q1', 'q2', 'q3', 'pop', 'wink', 'cracker', 'brass', 'harp', 'swoosh', 'bell1', 'magic', 'squeak', 'meow', 'spring', 'slideup', 'fire', 'flutter', 'heartbeat', 'ding', 'kettle'];
  // Adds or replaces the sound of one item (used to audition alternatives).
  FxSound.define = (kind, id, def) => { (SOUNDS[kind] ||= {})[id] = def; };
  window.FxSound = FxSound;
})();
