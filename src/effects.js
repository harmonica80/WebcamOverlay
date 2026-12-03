// Camera effects drawn on a transparent layer above the camera picture.
// Each effect runs on its own timer: main sends the full list of active effects with
// the time left, and the layer fades effects in and out as the list changes.
// Colour effects (black & white, sepia, old film, VHS, night vision, thermal) change
// the picture itself through a CSS filter (filterFor); "shake" moves the picture
// (transformFor). Everything else is drawn on the canvas.
(() => {
  const EFFECTS = [
    'bw', 'sepia', 'film', 'vhs', 'night', 'thermal', 'pixel', 'spot',
    'rain', 'snow', 'storm', 'fog', 'sakura', 'leaves',
    'crow', 'hearts', 'confetti', 'fireworks', 'bubbles', 'stars',
    'speed', 'awkward', 'shake', 'countdown', 'question'
  ];
  // Effects that end by themselves: main gives them this many seconds at most.
  const ONE_SHOT = { countdown: 4 };
  const FADE_IN = 300, FADE_OUT = 700;
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const TAU = Math.PI * 2;

  function heartPath(ctx, x, y, s) {
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x - s * 0.1, y + s * 0.2, x - s * 0.55, y, x - s * 0.5, y - s * 0.28);
    ctx.bezierCurveTo(x - s * 0.45, y - s * 0.55, x - s * 0.08, y - s * 0.55, x, y - s * 0.25);
    ctx.bezierCurveTo(x + s * 0.08, y - s * 0.55, x + s * 0.45, y - s * 0.55, x + s * 0.5, y - s * 0.28);
    ctx.bezierCurveTo(x + s * 0.55, y, x + s * 0.1, y + s * 0.2, x, y + s * 0.35);
  }
  function sparklePath(ctx, x, y, s) {
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x + s * 0.12, y - s * 0.12, x + s, y);
    ctx.quadraticCurveTo(x + s * 0.12, y + s * 0.12, x, y + s);
    ctx.quadraticCurveTo(x - s * 0.12, y + s * 0.12, x - s, y);
    ctx.quadraticCurveTo(x - s * 0.12, y - s * 0.12, x, y - s);
  }

  class EffectsLayer {
    // hooks: onFilterChange() when the CSS filter or transform must be refreshed,
    // getSource() → { source } picture as shown (for pixelation), isMirrored() → boolean.
    constructor(canvas, hooks = {}) {
      if (typeof hooks === 'function') hooks = { onFilterChange: hooks };
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.onFilterChange = hooks.onFilterChange || (() => {});
      this.getSource = hooks.getSource || (() => ({ source: null }));
      this.isMirrored = hooks.isMirrored || (() => false);
      // Moments a sound can follow: storm flash, crow, firework, countdown step, question mark.
      this.onEvent = hooks.onEvent || (() => {});
      this.items = new Map(); // id -> { start, until, leaving, st }
      this.frame = 0;
      this.small = document.createElement('canvas'); this.smallCtx = this.small.getContext('2d');
    }
    // list: [{ id, remaining }] with remaining in ms, or -1 for permanent.
    set(list) {
      const now = performance.now(), wanted = new Map();
      for (const entry of list || []) if (EFFECTS.includes(entry?.id)) wanted.set(entry.id, Number(entry.remaining));
      for (const [id, item] of this.items) {
        if (wanted.has(id)) continue;
        // Removed early (clicked off): fade out from now. Already fading: keep going.
        if (!item.leaving) { item.leaving = true; item.until = Math.min(item.until, now + FADE_OUT); }
      }
      for (const [id, remaining] of wanted) {
        const until = remaining < 0 ? Infinity : now + Math.max(0, remaining);
        const item = this.items.get(id);
        if (item && !item.leaving) { item.until = until; continue; }
        this.items.set(id, { start: now, until, leaving: false, st: {} });
      }
      this.onFilterChange();
      if (this.items.size && !this.frame) this.frame = requestAnimationFrame(t => this.tick(t));
    }
    stop() {
      this.items.clear();
      cancelAnimationFrame(this.frame); this.frame = 0;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.canvas.style.display = 'none';
      this.onFilterChange();
    }
    get isActive() { return this.items.size > 0; }
    has(id) { return this.items.has(id); }
    // Strength 0..1 of one effect including fade in/out.
    strength(id, now = performance.now()) {
      const item = this.items.get(id);
      if (!item) return 0;
      const fadeIn = Math.min(1, (now - item.start) / FADE_IN);
      const fadeOut = item.until === Infinity ? 1 : Math.min(1, Math.max(0, (item.until - now) / FADE_OUT));
      return Math.max(0, Math.min(fadeIn, fadeOut));
    }
    // Extra CSS filter for the camera picture.
    filterFor() {
      const now = performance.now(), parts = [];
      const k = id => this.strength(id, now), f = n => n.toFixed(2);
      if (k('bw')) parts.push(`grayscale(${f(k('bw'))})`);
      if (k('sepia')) parts.push(`sepia(${f(0.9 * k('sepia'))}) saturate(${f(1 + 0.15 * k('sepia'))})`);
      if (k('film')) parts.push(`sepia(${f(0.85 * k('film'))}) contrast(${f(1 + 0.12 * k('film'))})`);
      if (k('vhs')) parts.push(`saturate(${f(1 + 0.5 * k('vhs'))}) contrast(${f(1 + 0.1 * k('vhs'))}) hue-rotate(${f(-8 * k('vhs'))}deg)`);
      if (k('night')) { const n = k('night'); parts.push(`grayscale(${f(n)}) brightness(${f(1 + 0.35 * n)}) contrast(${f(1 + 0.25 * n)}) sepia(${f(n)}) hue-rotate(${f(65 * n)}deg) saturate(${f(1 + 3 * n)})`); }
      if (k('thermal') > 0.35) parts.push('url(#fxThermal)');
      return parts.length ? ' ' + parts.join(' ') : '';
    }
    // Extra CSS transform for the camera picture (screen space, before mirroring).
    transformFor() {
      const k = this.strength('shake');
      if (!k) return '';
      const t = performance.now() / 1000, w = this.canvas.clientWidth || 300;
      const dx = (Math.sin(t * 47) + Math.sin(t * 31) * 0.6) * w * 0.012 * k;
      const dy = (Math.cos(t * 43) + Math.sin(t * 29) * 0.5) * w * 0.008 * k;
      const r = Math.sin(t * 37) * 1.2 * k;
      return `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${(1 + 0.05 * k).toFixed(3)})`;
    }
    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr)), h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
        for (const item of this.items.values()) item.st = {};
      }
    }
    // Draws text the right way round even when the layer is mirrored.
    upright(ctx, w, draw) {
      if (!this.isMirrored()) return draw();
      ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1); draw(); ctx.restore();
    }
    tick(now) {
      this.frame = 0;
      for (const [id, item] of this.items) if (now >= item.until) this.items.delete(id);
      if (!this.items.size) { this.stop(); return; }
      this.canvas.style.display = 'block';
      this.resize();
      const { ctx, canvas } = this, w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      // Back to front: picture changes, weather, animations, overlays and text.
      for (const id of EFFECTS) {
        const item = this.items.get(id), draw = this[`draw_${id}`];
        if (!item || !draw) continue;
        const k = this.strength(id, now);
        if (k <= 0) continue;
        ctx.save(); ctx.globalAlpha = k;
        draw.call(this, ctx, w, h, now, item.st, k, now - item.start, item);
        ctx.restore();
      }
      // Filters and shake follow the fades and the shake motion.
      const filtered = ['bw', 'sepia', 'film', 'vhs', 'night', 'thermal'].some(id => this.items.has(id) && this.strength(id, now) < 1);
      if (filtered || this.items.has('shake')) this.onFilterChange();
      this.frame = requestAnimationFrame(t => this.tick(t));
    }

    // ---- picture changes ----
    draw_film(ctx, w, h) {
      // Flicker, scratches, dust and a vignette.
      ctx.fillStyle = `rgba(30, 20, 5, ${rand(0, 0.12)})`; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(240, 230, 205, 0.55)'; ctx.lineWidth = Math.max(1, w / 700);
      const scratches = Math.floor(rand(1, 4));
      for (let i = 0; i < scratches; i++) {
        const x = rand(0, w); ctx.beginPath(); ctx.moveTo(x, rand(0, h * 0.3)); ctx.lineTo(x + rand(-3, 3), rand(h * 0.6, h)); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(35, 25, 15, 0.7)';
      for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(rand(0, w), rand(0, h), rand(0.5, 2.2) * w / 640, 0, TAU); ctx.fill(); }
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(25,15,5,0.55)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    draw_vhs(ctx, w, h, now, st) {
      // Scan lines, a tracking band that rolls down now and then, snow and the PLAY label.
      const line = Math.max(2, Math.round(h / 180));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      for (let y = 0; y < h; y += line * 2) ctx.fillRect(0, y, w, line);
      st.bandAt ??= now + 600;
      if (now > st.bandAt + 1400) st.bandAt = now + rand(1500, 4000);
      const t = (now - st.bandAt) / 1400;
      if (t >= 0 && t <= 1) {
        const y = t * (h + h * 0.12) - h * 0.06, bh = h * 0.05;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'; ctx.fillRect(0, y, w, bh);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        for (let i = 0; i < 60; i++) ctx.fillRect(rand(0, w), y + rand(0, bh), rand(2, 14) * w / 640, Math.max(1, h / 400));
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      for (let i = 0; i < 40; i++) ctx.fillRect(rand(0, w), rand(0, h), Math.max(1, w / 500), Math.max(1, h / 500));
      st.started ??= now;
      const secs = Math.floor((now - st.started) / 1000);
      const clock = `${String(Math.floor(secs / 3600)).padStart(1, '0')}:${String(Math.floor(secs / 60) % 60).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
      this.upright(ctx, w, () => {
        const size = Math.max(12, h * 0.07);
        ctx.font = `700 ${size}px Consolas, "Courier New", monospace`; ctx.textBaseline = 'top';
        ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = size * 0.2;
        ctx.fillStyle = '#ffffff';
        ctx.fillText('▶ PLAY', w * 0.06, h * 0.07);
        ctx.textBaseline = 'bottom';
        ctx.fillText(`SP ${clock}`, w * 0.06, h * 0.93);
      });
    }
    draw_night(ctx, w, h) {
      ctx.fillStyle = 'rgba(120, 255, 140, 0.18)';
      for (let i = 0; i < 160; i++) ctx.fillRect(rand(0, w), rand(0, h), Math.max(1, w / 420), Math.max(1, w / 420));
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.62);
      g.addColorStop(0, 'rgba(0,20,0,0)'); g.addColorStop(1, 'rgba(0,12,0,0.85)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(140, 255, 150, 0.55)'; ctx.lineWidth = Math.max(1, w / 500);
      const s = Math.min(w, h) * 0.06;
      ctx.beginPath(); ctx.moveTo(w / 2 - s, h / 2); ctx.lineTo(w / 2 + s, h / 2); ctx.moveTo(w / 2, h / 2 - s); ctx.lineTo(w / 2, h / 2 + s); ctx.stroke();
      this.upright(ctx, w, () => {
        const size = Math.max(11, h * 0.05);
        ctx.font = `700 ${size}px Consolas, "Courier New", monospace`; ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(160, 255, 170, 0.9)'; ctx.fillText('NIGHT VISION', w * 0.06, h * 0.06);
      });
    }
    draw_pixel(ctx, w, h) {
      const { source } = this.getSource();
      const sw = source?.videoWidth || source?.width, sh = source?.videoHeight || source?.height;
      if (!sw || !sh) return;
      const cells = 28, bw = cells, bh = Math.max(1, Math.round(cells * h / w));
      if (this.small.width !== bw || this.small.height !== bh) { this.small.width = bw; this.small.height = bh; }
      // Same mapping as object-fit: cover.
      const scale = Math.max(bw / sw, bh / sh), dw = sw * scale, dh = sh * scale;
      this.smallCtx.clearRect(0, 0, bw, bh);
      this.smallCtx.drawImage(source, (bw - dw) / 2, (bh - dh) / 2, dw, dh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.small, 0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
    }
    draw_spot(ctx, w, h) {
      const r = Math.min(w, h) * 0.42;
      const g = ctx.createRadialGradient(w / 2, h * 0.46, r * 0.55, w / 2, h * 0.46, Math.max(r * 1.25, Math.hypot(w, h) * 0.45));
      g.addColorStop(0, 'rgba(255, 240, 200, 0.06)'); g.addColorStop(0.35, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }

    // ---- weather ----
    draw_rain(ctx, w, h, now, st) {
      const drops = st.drops ||= [];
      const count = Math.round(w * h / 9000) + 60;
      while (drops.length < count) drops.push({ x: rand(-0.2 * w, w), y: rand(-h, h), len: rand(0.04, 0.08) * h, speed: rand(0.035, 0.055) * h });
      ctx.fillStyle = 'rgba(15, 25, 45, 0.18)'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(210, 228, 245, 0.75)'; ctx.lineWidth = Math.max(1, w / 500); ctx.lineCap = 'round';
      ctx.beginPath();
      for (const d of drops) {
        d.x += d.speed * 0.25; d.y += d.speed;
        if (d.y > h) { d.y = rand(-0.2 * h, 0); d.x = rand(-0.2 * w, w); }
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.len * 0.25, d.y - d.len);
      }
      ctx.stroke();
    }
    draw_snow(ctx, w, h, now, st) {
      const flakes = st.flakes ||= [];
      const count = Math.round(w * h / 14000) + 40;
      while (flakes.length < count) flakes.push({ x: rand(0, w), y: rand(-h, h), r: rand(0.004, 0.011) * w, speed: rand(0.002, 0.005) * h, phase: rand(0, TAU) });
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      for (const f of flakes) {
        f.y += f.speed; f.x += Math.sin(now / 900 + f.phase) * f.r * 0.15;
        if (f.y > h + f.r) { f.y = -f.r; f.x = rand(0, w); }
        ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, TAU);
      }
      ctx.fill();
    }
    makeBolt(w, h) {
      const points = [[rand(0.25, 0.85) * w, -5]];
      let [x, y] = points[0];
      const branches = [];
      while (y < h * rand(0.6, 0.95)) {
        x += rand(-0.06, 0.06) * w; y += rand(0.05, 0.1) * h;
        points.push([x, y]);
        if (Math.random() < 0.3) branches.push([[x, y], [x + rand(-0.12, 0.12) * w, y + rand(0.08, 0.16) * h]]);
      }
      return { points, branches };
    }
    draw_storm(ctx, w, h, now, st, k, age, item) {
      st.nextFlash ??= now + 250; st.flashAt ??= -1e9;
      if (now >= st.nextFlash && now < item.until - 400) {
        st.flashAt = now; st.bolt = this.makeBolt(w, h); this.onEvent('storm', 'flash');
        st.nextFlash = now + rand(1300, 2600);
      }
      ctx.fillStyle = 'rgba(10, 15, 30, 0.22)'; ctx.fillRect(0, 0, w, h);
      const flashAge = now - st.flashAt;
      if (flashAge < 450 && st.bolt) {
        // Two quick pulses, like real lightning.
        const pulse = flashAge < 90 ? 1 - flashAge / 90 : flashAge > 150 && flashAge < 260 ? 0.7 * (1 - (flashAge - 150) / 110) : 0;
        if (pulse > 0) { ctx.fillStyle = `rgba(235, 240, 255, ${0.55 * pulse})`; ctx.fillRect(0, 0, w, h); }
        const alpha = Math.max(0, 1 - flashAge / 450);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 250, 220, ${alpha})`; ctx.shadowColor = '#fff3a8'; ctx.shadowBlur = w / 40;
        ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, w / 160);
        ctx.beginPath(); st.bolt.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.lineWidth = Math.max(1, w / 320);
        for (const [[x1, y1], [x2, y2]] of st.bolt.branches) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
        ctx.restore();
      }
    }
    draw_fog(ctx, w, h, now, st) {
      const blobs = st.blobs ||= Array.from({ length: 9 }, (_, i) => ({ x: rand(-0.2, 1.2), y: rand(0.35, 1.05), r: rand(0.25, 0.45), speed: rand(0.006, 0.016) * (i % 2 ? 1 : -1), a: rand(0.35, 0.6) }));
      ctx.fillStyle = 'rgba(225, 232, 238, 0.16)'; ctx.fillRect(0, 0, w, h);
      for (const b of blobs) {
        b.x += b.speed / 60;
        if (b.x > 1.5) b.x = -0.5;
        if (b.x < -0.5) b.x = 1.5;
        const x = b.x * w, y = b.y * h, r = b.r * Math.max(w, h);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(236, 241, 245, ${b.a})`); g.addColorStop(1, 'rgba(236, 241, 245, 0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    fallers(st, w, h, count, make) {
      const list = st.list ||= [];
      while (list.length < count) list.push(make(true));
      return list;
    }
    draw_sakura(ctx, w, h, now, st) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: rand(-0.1, 1.1) * w, y: first ? rand(-h, h) : rand(-0.15, -0.02) * h, s: rand(0.03, 0.05) * s0, vx: rand(0.0008, 0.0025) * w, vy: rand(0.0018, 0.004) * h, rot: rand(0, TAU), vr: rand(-0.05, 0.05), phase: rand(0, TAU), c: pick(['#f7b7cc', '#f4a3bd', '#fbd0dc']) });
      const petals = this.fallers(st, w, h, Math.round(w * h / 18000) + 30, make);
      for (let i = 0; i < petals.length; i++) {
        const p = petals[i];
        p.x += p.vx + Math.sin(now / 700 + p.phase) * p.s * 0.08; p.y += p.vy; p.rot += p.vr;
        if (p.y > h + p.s * 2 || p.x > w + p.s * 2) petals[i] = make(false);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, 0.55 + 0.45 * Math.sin(now / 400 + p.phase));
        ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.moveTo(0, -p.s);
        ctx.quadraticCurveTo(p.s * 0.9, -p.s * 0.2, 0, p.s); ctx.quadraticCurveTo(-p.s * 0.9, -p.s * 0.2, 0, -p.s);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-p.s * 0.15, -p.s * 0.2, p.s * 0.15, p.s * 0.35, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    draw_leaves(ctx, w, h, now, st) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: rand(-0.1, 1.1) * w, y: first ? rand(-h, h) : rand(-0.15, -0.02) * h, s: rand(0.03, 0.05) * s0, vx: rand(-0.001, 0.002) * w, vy: rand(0.0025, 0.005) * h, rot: rand(0, TAU), vr: rand(-0.06, 0.06), phase: rand(0, TAU), c: pick(['#d9662b', '#c0392b', '#e9a23b', '#a8642a']) });
      const leaves = this.fallers(st, w, h, Math.round(w * h / 40000) + 14, make);
      for (let i = 0; i < leaves.length; i++) {
        const l = leaves[i];
        l.x += l.vx + Math.sin(now / 600 + l.phase) * l.s * 0.12; l.y += l.vy; l.rot += l.vr;
        if (l.y > h + l.s * 2) leaves[i] = make(false);
        ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot); ctx.scale(0.5 + 0.5 * Math.abs(Math.sin(now / 500 + l.phase)), 1);
        ctx.fillStyle = l.c;
        ctx.beginPath(); ctx.moveTo(0, -l.s);
        ctx.bezierCurveTo(l.s * 0.7, -l.s * 0.6, l.s * 0.6, l.s * 0.5, 0, l.s);
        ctx.bezierCurveTo(-l.s * 0.6, l.s * 0.5, -l.s * 0.7, -l.s * 0.6, 0, -l.s); ctx.fill();
        ctx.strokeStyle = 'rgba(80, 40, 10, 0.55)'; ctx.lineWidth = Math.max(1, l.s * 0.08);
        ctx.beginPath(); ctx.moveTo(0, -l.s * 0.9); ctx.lineTo(0, l.s * 1.25); ctx.stroke();
        ctx.restore();
      }
    }

    // ---- animations ----
    draw_crow(ctx, w, h, now, st) {
      st.nextCrow ??= now + 200;
      if (!st.crow && now >= st.nextCrow) {
        const fromLeft = Math.random() < 0.5;
        st.crow = { start: now, duration: rand(2200, 3000), fromLeft, y: rand(0.08, 0.16) * h, size: rand(0.16, 0.2) * Math.min(w, h * 1.6) };
        this.onEvent('crow', 'start');
      }
      const c = st.crow;
      if (!c) return;
      const t = (now - c.start) / c.duration;
      if (t > 1) { st.crow = null; st.nextCrow = now + rand(900, 1800); return; }
      const s = c.size;
      const x = c.fromLeft ? -s + t * (w + 2 * s) : w + s - t * (w + 2 * s);
      const y = c.y + Math.sin(t * Math.PI * 3) * s * 0.12;
      // Wing tips swing from up (+1) to down (-1).
      const flap = Math.sin(now / 85);
      ctx.save(); ctx.translate(x, y); ctx.scale(c.fromLeft ? 1 : -1, 1);
      ctx.fillStyle = '#141418';
      this.crowWing(ctx, s * 0.85, flap * 0.9, -0.06 * s);
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.085, -0.05, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.29, -s * 0.03, s * 0.075, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 0.06); ctx.lineTo(s * 0.47, -s * 0.015); ctx.lineTo(s * 0.34, s * 0.01); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-s * 0.24, -s * 0.03); ctx.lineTo(-s * 0.46, -s * 0.09); ctx.lineTo(-s * 0.5, 0); ctx.lineTo(-s * 0.46, s * 0.08); ctx.lineTo(-s * 0.24, s * 0.04); ctx.closePath(); ctx.fill();
      this.crowWing(ctx, s, flap, 0);
      ctx.restore();
    }
    crowWing(ctx, s, flap, dy) {
      // Broad wing seen from the side, with fingered primaries at the tip.
      const tipY = dy - flap * s * 0.48, toward = Math.sign(dy - tipY || 1) * s * 0.05;
      ctx.beginPath();
      ctx.moveTo(s * 0.14, dy);
      ctx.quadraticCurveTo(s * 0.12, dy + (tipY - dy) * 0.75, s * 0.03, tipY);
      ctx.lineTo(-s * 0.03, tipY + toward * 0.9);
      ctx.lineTo(-s * 0.07, tipY + toward * 0.1);
      ctx.lineTo(-s * 0.12, tipY + toward);
      ctx.lineTo(-s * 0.16, tipY + toward * 0.35);
      ctx.lineTo(-s * 0.22, tipY + toward * 1.3);
      ctx.quadraticCurveTo(-s * 0.24, dy + (tipY - dy) * 0.35, -s * 0.14, dy);
      ctx.closePath(); ctx.fill();
    }
    draw_hearts(ctx, w, h, now, st, k) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: rand(0.05, 0.95) * w, y: first ? rand(0.3, 1.2) * h : h + rand(0.02, 0.2) * h, s: rand(0.05, 0.1) * s0, vy: rand(0.0025, 0.005) * h, phase: rand(0, TAU), c: pick(['#e5457a', '#ff6b9a', '#ff8fb1', '#d62f63']) });
      const hearts = this.fallers(st, w, h, 14, make);
      for (let i = 0; i < hearts.length; i++) {
        const p = hearts[i];
        p.y -= p.vy;
        const x = p.x + Math.sin(now / 500 + p.phase) * p.s * 0.5;
        if (p.y < -p.s) hearts[i] = make(false);
        const fade = Math.min(1, Math.max(0, (p.y / h - 0.05) / 0.35));
        ctx.globalAlpha = fade * k;
        ctx.fillStyle = p.c; ctx.beginPath(); heartPath(ctx, x, p.y, p.s); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(x - p.s * 0.22, p.y - p.s * 0.22, p.s * 0.1, p.s * 0.06, -0.6, 0, TAU); ctx.fill();
      }
    }
    draw_confetti(ctx, w, h, now, st) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: rand(0, 1) * w, y: first ? rand(-h, 0.2 * h) : rand(-0.2, -0.02) * h, s: rand(0.025, 0.04) * s0, vy: rand(0.003, 0.006) * h, vx: rand(-0.001, 0.001) * w, rot: rand(0, TAU), vr: rand(-0.15, 0.15), phase: rand(0, TAU), c: pick(['#2463dc', '#f28c38', '#e5457a', '#ffd25a', '#2bb673', '#8e5bd8']) });
      const bits = this.fallers(st, w, h, Math.round(w * h / 6000) + 60, make);
      for (let i = 0; i < bits.length; i++) {
        const b = bits[i];
        b.x += b.vx + Math.sin(now / 300 + b.phase) * b.s * 0.15; b.y += b.vy; b.rot += b.vr;
        if (b.y > h + b.s * 2) bits[i] = make(false);
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.scale(1, Math.cos(now / 160 + b.phase));
        ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s * 0.3, b.s, b.s * 0.6);
        ctx.restore();
      }
    }
    draw_fireworks(ctx, w, h, now, st) {
      st.bursts ||= []; st.next ??= now;
      if (now >= st.next) {
        const hue = Math.round(rand(0, 360)), x = rand(0.15, 0.85) * w, y = rand(0.12, 0.45) * h, speed = rand(0.004, 0.007) * Math.min(w, h);
        const parts = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * TAU + rand(-0.05, 0.05), v = speed * rand(0.7, 1.1); return { vx: Math.cos(a) * v, vy: Math.sin(a) * v }; });
        st.bursts.push({ x, y, start: now, hue, parts }); this.onEvent('fireworks', 'burst');
        st.next = now + rand(350, 750);
      }
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      st.bursts = st.bursts.filter(b => now - b.start < 1500);
      for (const b of st.bursts) {
        const t = (now - b.start) / 16.7, life = 1 - (now - b.start) / 1500;
        const r = Math.max(2, Math.min(w, h) / 110);
        ctx.fillStyle = `hsla(${b.hue}, 100%, 68%, ${Math.min(1, life * 1.4)})`;
        for (const p of b.parts) {
          const x = b.x + p.vx * t, y = b.y + p.vy * t + 0.0009 * h * t * t * 0.35;
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        }
        if (now - b.start < 120) { ctx.fillStyle = `hsla(${b.hue}, 100%, 90%, 0.7)`; ctx.beginPath(); ctx.arc(b.x, b.y, r * 6, 0, TAU); ctx.fill(); }
      }
      ctx.restore();
    }
    draw_bubbles(ctx, w, h, now, st) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: rand(0.03, 0.97) * w, y: first ? rand(0.2, 1.2) * h : h + rand(0.02, 0.2) * h, r: rand(0.02, 0.06) * s0, vy: rand(0.002, 0.004) * h, phase: rand(0, TAU) });
      const bubbles = this.fallers(st, w, h, 18, make);
      ctx.lineWidth = Math.max(1, s0 / 300);
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        b.y -= b.vy;
        const x = b.x + Math.sin(now / 700 + b.phase) * b.r * 0.6;
        if (b.y < -b.r * 2) bubbles[i] = make(false);
        const g = ctx.createRadialGradient(x, b.y, b.r * 0.6, x, b.y, b.r);
        g.addColorStop(0, 'rgba(200, 235, 255, 0.05)'); g.addColorStop(1, 'rgba(200, 235, 255, 0.35)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, b.y, b.r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'; ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'; ctx.beginPath(); ctx.ellipse(x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.2, b.r * 0.12, -0.7, 0, TAU); ctx.fill();
      }
    }
    draw_stars(ctx, w, h, now, st) {
      const s0 = Math.min(w, h);
      const make = () => {
        // Keep to the edges so the face stays clear.
        let x, y;
        do { x = rand(0.03, 0.97); y = rand(0.03, 0.97); } while (Math.abs(x - 0.5) < 0.28 && Math.abs(y - 0.5) < 0.35);
        return { x: x * w, y: y * h, s: rand(0.02, 0.045) * s0, born: now, life: rand(1200, 2400) };
      };
      const stars = st.list ||= Array.from({ length: 16 }, () => ({ ...make(), born: now - rand(0, 1500) }));
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i], t = (now - s.born) / s.life;
        if (t >= 1) { stars[i] = make(); continue; }
        const a = Math.sin(t * Math.PI), size = s.s * (0.6 + 0.4 * a);
        ctx.save(); ctx.globalAlpha *= a;
        ctx.shadowColor = '#fff6b0'; ctx.shadowBlur = size;
        ctx.fillStyle = '#ffe27a'; ctx.beginPath(); sparklePath(ctx, s.x, s.y, size); ctx.fill();
        ctx.restore();
      }
    }

    // ---- variety-show effects ----
    draw_speed(ctx, w, h, now, st) {
      if (!st.lines || now - st.at > 90) {
        st.at = now;
        const R = Math.hypot(w, h) / 2;
        st.lines = Array.from({ length: 90 }, () => ({ a: rand(0, TAU), inner: rand(0.42, 0.7) * R * (Math.min(w, h) / Math.max(w, h) + 0.4), width: rand(0.004, 0.012) * Math.min(w, h) }));
        st.R = R;
      }
      ctx.fillStyle = 'rgba(15, 15, 20, 0.85)';
      const cx = w / 2, cy = h * 0.45, R = st.R * 1.1;
      ctx.beginPath();
      for (const l of st.lines) {
        const c = Math.cos(l.a), s = Math.sin(l.a), px = -s * l.width, py = c * l.width;
        ctx.moveTo(cx + c * R + px, cy + s * R + py); ctx.lineTo(cx + c * R - px, cy + s * R - py); ctx.lineTo(cx + c * l.inner, cy + s * l.inner); ctx.closePath();
      }
      ctx.fill();
    }
    draw_awkward(ctx, w, h, now, st, k, age) {
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.45);
      g.addColorStop(0, 'rgba(50, 70, 140, 0.45)'); g.addColorStop(1, 'rgba(50, 70, 140, 0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.45);
      const drop = Math.min(1, age / 450), s = Math.min(w, h);
      ctx.strokeStyle = '#15151c'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, s * 0.014);
      [[-0.07, 0.17], [0, 0.2], [0.07, 0.17]].forEach(([dx, len]) => {
        const x = w / 2 + dx * s, top = h * 0.04;
        ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + len * s * drop); ctx.stroke();
      });
    }
    draw_countdown(ctx, w, h, now, st, k, age) {
      const step = Math.floor(age / 1000), t = (age % 1000) / 1000;
      if (step > 3) return;
      if (st.step !== step) { st.step = step; this.onEvent('countdown', 'step', step); }
      const label = step < 3 ? String(3 - step) : '開始！';
      ctx.fillStyle = `rgba(10, 15, 30, ${step < 3 ? 0.35 : 0.2 * (1 - t)})`; ctx.fillRect(0, 0, w, h);
      const pop = step < 3 ? 1.5 - 0.5 * Math.min(1, t * 3) : 1 + 0.15 * t;
      const alpha = step < 3 ? (t < 0.8 ? 1 : (1 - t) / 0.2) : 1 - t;
      this.upright(ctx, w, () => {
        const size = Math.min(w, h) * (step < 3 ? 0.5 : 0.22) * pop;
        ctx.save(); ctx.globalAlpha *= Math.max(0, alpha);
        ctx.font = `900 ${size}px "Microsoft JhengHei", "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.08; ctx.strokeStyle = '#162447'; ctx.strokeText(label, w / 2, h / 2);
        ctx.fillStyle = '#ffffff'; ctx.fillText(label, w / 2, h / 2);
        ctx.restore();
      });
    }
    draw_question(ctx, w, h, now, st) {
      st.marks ||= []; st.next ??= now;
      if (now >= st.next) {
        st.marks.push({ x: rand(0.12, 0.88), y: rand(0.1, 0.4), s: rand(0.16, 0.24), born: now, tilt: rand(-0.35, 0.35) }); this.onEvent('question', 'pop');
        st.next = now + rand(380, 650);
      }
      st.marks = st.marks.filter(m => now - m.born < 1700);
      this.upright(ctx, w, () => {
        for (const m of st.marks) {
          const t = (now - m.born) / 1700;
          const grow = t < 0.15 ? t / 0.15 * 1.2 : t < 0.25 ? 1.2 - (t - 0.15) * 2 : 1;
          const size = m.s * Math.min(w, h) * grow;
          ctx.save(); ctx.globalAlpha *= t > 0.7 ? (1 - t) / 0.3 : 1;
          ctx.translate(m.x * w, m.y * h - t * h * 0.08); ctx.rotate(m.tilt);
          ctx.font = `900 ${size}px "Segoe UI", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.12; ctx.strokeStyle = '#ffffff'; ctx.strokeText('?', 0, 0);
          ctx.fillStyle = '#ff8a00'; ctx.fillText('?', 0, 0);
          ctx.restore();
        }
      });
    }
  }

  window.CameraEffects = { EffectsLayer, EFFECTS, ONE_SHOT };
})();
