// Camera effects drawn on a transparent layer above the camera picture.
// Black & white and old film also change the picture itself through a CSS filter
// (filterFor), so they work in every background mode without touching the matting.
(() => {
  const EFFECTS = ['bw', 'film', 'storm', 'crow', 'rain', 'snow'];
  const FADE_IN = 300, FADE_OUT = 700;
  const rand = (min, max) => min + Math.random() * (max - min);

  class EffectsLayer {
    constructor(canvas, onFilterChange = () => {}) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.onFilterChange = onFilterChange;
      this.active = new Set(); this.until = 0; this.started = 0; this.frame = 0;
      this.drops = []; this.flakes = []; this.bolt = null; this.nextFlash = 0; this.flashAt = -1e9;
      this.crow = null; this.nextCrow = 0;
    }
    // duration: seconds, or 0 for permanent.
    apply(effects, duration) {
      const list = (effects || []).filter(id => EFFECTS.includes(id));
      if (!list.length) return this.stop();
      const now = performance.now();
      this.active = new Set(list);
      this.started = now;
      this.until = duration > 0 ? now + duration * 1000 : Infinity;
      this.nextFlash = now + 250; this.nextCrow = now + 200; this.crow = null;
      this.drops = []; this.flakes = [];
      this.onFilterChange();
      if (!this.frame) this.frame = requestAnimationFrame(t => this.tick(t));
    }
    stop() {
      this.active.clear(); this.until = 0;
      cancelAnimationFrame(this.frame); this.frame = 0;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.canvas.style.display = 'none';
      this.onFilterChange();
    }
    get isActive() { return this.active.size > 0; }
    remaining() { return this.isActive ? (this.until === Infinity ? Infinity : Math.max(0, this.until - performance.now())) : 0; }
    // Strength 0..1 including fade in/out.
    strength(now = performance.now()) {
      if (!this.isActive) return 0;
      const fadeIn = Math.min(1, (now - this.started) / FADE_IN);
      const fadeOut = this.until === Infinity ? 1 : Math.min(1, Math.max(0, (this.until - now) / FADE_OUT));
      return Math.min(fadeIn, fadeOut);
    }
    // Extra CSS filter for the camera picture.
    filterFor() {
      const k = this.strength();
      if (!k) return '';
      if (this.active.has('film')) return ` sepia(${(0.85 * k).toFixed(2)}) contrast(${(1 + 0.12 * k).toFixed(2)})`;
      if (this.active.has('bw')) return ` grayscale(${k.toFixed(2)})`;
      return '';
    }
    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr)), h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; this.drops = []; this.flakes = []; }
    }
    tick(now) {
      this.frame = 0;
      if (!this.isActive) return;
      if (now >= this.until) { this.stop(); return; }
      this.canvas.style.display = 'block';
      this.resize();
      const { ctx, canvas } = this, w = canvas.width, h = canvas.height, k = this.strength(now);
      ctx.clearRect(0, 0, w, h);
      ctx.save(); ctx.globalAlpha = k;
      if (this.active.has('rain')) this.drawRain(ctx, w, h);
      if (this.active.has('snow')) this.drawSnow(ctx, w, h, now);
      if (this.active.has('crow')) this.drawCrow(ctx, w, h, now);
      if (this.active.has('storm')) this.drawStorm(ctx, w, h, now);
      if (this.active.has('film')) this.drawFilm(ctx, w, h);
      ctx.restore();
      // Filters fade with the effect; update them while fading.
      if ((this.active.has('bw') || this.active.has('film')) && k < 1) this.onFilterChange();
      this.frame = requestAnimationFrame(t => this.tick(t));
    }
    drawRain(ctx, w, h) {
      const count = Math.round(w * h / 9000) + 60;
      while (this.drops.length < count) this.drops.push({ x: rand(-0.2 * w, w), y: rand(-h, h), len: rand(0.04, 0.08) * h, speed: rand(0.035, 0.055) * h });
      ctx.fillStyle = 'rgba(15, 25, 45, 0.18)'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(210, 228, 245, 0.75)'; ctx.lineWidth = Math.max(1, w / 500); ctx.lineCap = 'round';
      ctx.beginPath();
      for (const d of this.drops) {
        d.x += d.speed * 0.25; d.y += d.speed;
        if (d.y > h) { d.y = rand(-0.2 * h, 0); d.x = rand(-0.2 * w, w); }
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.len * 0.25, d.y - d.len);
      }
      ctx.stroke();
    }
    drawSnow(ctx, w, h, now) {
      const count = Math.round(w * h / 14000) + 40;
      while (this.flakes.length < count) this.flakes.push({ x: rand(0, w), y: rand(-h, h), r: rand(0.004, 0.011) * w, speed: rand(0.002, 0.005) * h, phase: rand(0, 6.28) });
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      for (const f of this.flakes) {
        f.y += f.speed; f.x += Math.sin(now / 900 + f.phase) * f.r * 0.15;
        if (f.y > h + f.r) { f.y = -f.r; f.x = rand(0, w); }
        ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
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
    drawStorm(ctx, w, h, now) {
      if (now >= this.nextFlash && now < this.until - 400) {
        this.flashAt = now; this.bolt = this.makeBolt(w, h);
        this.nextFlash = now + rand(1300, 2600);
      }
      ctx.fillStyle = 'rgba(10, 15, 30, 0.22)'; ctx.fillRect(0, 0, w, h);
      const age = now - this.flashAt;
      if (age < 450 && this.bolt) {
        // Two quick pulses, like real lightning.
        const pulse = age < 90 ? 1 - age / 90 : age > 150 && age < 260 ? 0.7 * (1 - (age - 150) / 110) : 0;
        if (pulse > 0) { ctx.fillStyle = `rgba(235, 240, 255, ${0.55 * pulse})`; ctx.fillRect(0, 0, w, h); }
        const alpha = Math.max(0, 1 - age / 450);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 250, 220, ${alpha})`; ctx.shadowColor = '#fff3a8'; ctx.shadowBlur = w / 40;
        ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, w / 160);
        ctx.beginPath(); this.bolt.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.lineWidth = Math.max(1, w / 320);
        for (const [[x1, y1], [x2, y2]] of this.bolt.branches) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
        ctx.restore();
      }
    }
    drawCrow(ctx, w, h, now) {
      if (!this.crow && now >= this.nextCrow) {
        const fromLeft = Math.random() < 0.5;
        this.crow = { start: now, duration: rand(2200, 3000), fromLeft, y: rand(0.08, 0.16) * h, size: rand(0.16, 0.2) * Math.min(w, h * 1.6) };
      }
      const c = this.crow;
      if (!c) return;
      const t = (now - c.start) / c.duration;
      if (t > 1) { this.crow = null; this.nextCrow = now + rand(900, 1800); return; }
      const s = c.size;
      const x = c.fromLeft ? -s + t * (w + 2 * s) : w + s - t * (w + 2 * s);
      const y = c.y + Math.sin(t * Math.PI * 3) * s * 0.12;
      // Wing tips swing from up (+1) to down (-1).
      const flap = Math.sin(now / 85);
      ctx.save(); ctx.translate(x, y); ctx.scale(c.fromLeft ? 1 : -1, 1);
      ctx.fillStyle = '#141418';
      // Far wing (behind body), slightly smaller.
      this.crowWing(ctx, s * 0.85, flap * 0.9, -0.06 * s);
      // Body, head, beak, tail.
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.085, -0.05, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.29, -s * 0.03, s * 0.075, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 0.06); ctx.lineTo(s * 0.47, -s * 0.015); ctx.lineTo(s * 0.34, s * 0.01); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-s * 0.24, -s * 0.03); ctx.lineTo(-s * 0.46, -s * 0.09); ctx.lineTo(-s * 0.5, 0); ctx.lineTo(-s * 0.46, s * 0.08); ctx.lineTo(-s * 0.24, s * 0.04); ctx.closePath(); ctx.fill();
      // Near wing.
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
    drawFilm(ctx, w, h) {
      // Flicker, scratches, dust and a vignette.
      ctx.fillStyle = `rgba(30, 20, 5, ${rand(0, 0.12)})`; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(240, 230, 205, 0.55)'; ctx.lineWidth = Math.max(1, w / 700);
      const scratches = Math.floor(rand(1, 4));
      for (let i = 0; i < scratches; i++) {
        const x = rand(0, w); ctx.beginPath(); ctx.moveTo(x, rand(0, h * 0.3)); ctx.lineTo(x + rand(-3, 3), rand(h * 0.6, h)); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(35, 25, 15, 0.7)';
      for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(rand(0, w), rand(0, h), rand(0.5, 2.2) * w / 640, 0, Math.PI * 2); ctx.fill(); }
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(25,15,5,0.55)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
  }

  window.CameraEffects = { EffectsLayer, EFFECTS };
})();
