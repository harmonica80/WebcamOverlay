// AR objects that follow the face. YuNet (OpenCV, MIT) finds the face box plus eyes,
// nose tip and mouth corners; objects are drawn on a transparent layer above the
// camera picture, rotated with the eye line. "Big head" redraws the head area of the
// current picture enlarged, anchored at the chin.
(() => {
  const abs = file => new URL(file, document.baseURI).href;
  const FADE_IN = 250, FADE_OUT = 600, LOST_AFTER = 600, DETECT_EVERY = 80;
  const ITEMS = { head: ['party', 'tophat', 'afro', 'longhair'], face: ['mask', 'shades', 'mustache', 'clown'], body: ['bowtie', 'scarf', 'medal'] };
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  class FaceTracker {
    constructor() { this.work = document.createElement('canvas'); this.ctx = this.work.getContext('2d', { willReadFrequently: true }); }
    initialize() {
      this.ready ||= (async () => {
        window.Matting.configureOrt();
        // Small model, runs on the CPU (WASM) so it never competes with the matting model's GPU.
        this.session = await ort.InferenceSession.create(abs('vendor/yunet/face_detection_yunet_2023mar.onnx'), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      })();
      return this.ready;
    }
    // Returns the best face in source pixels, or null.
    async detect(source, sw, sh) {
      await this.initialize();
      const scale = 320 / Math.max(sw, sh);
      const dw = Math.round(sw * scale), dh = Math.round(sh * scale);
      const W = Math.ceil(dw / 32) * 32, H = Math.ceil(dh / 32) * 32;
      if (this.work.width !== W || this.work.height !== H) { this.work.width = W; this.work.height = H; this.input = new Float32Array(3 * W * H); }
      const ctx = this.ctx;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(source, 0, 0, dw, dh);
      const rgba = ctx.getImageData(0, 0, W, H).data, n = W * H, input = this.input;
      // YuNet expects BGR, 0-255.
      for (let i = 0, p = 0; i < n; i++, p += 4) { input[i] = rgba[p + 2]; input[n + i] = rgba[p + 1]; input[2 * n + i] = rgba[p]; }
      const tensor = new ort.Tensor('float32', input, [1, 3, H, W]);
      let out;
      try { out = await window.Matting.exclusive(() => this.session.run({ input: tensor })); }
      finally { tensor.dispose(); }
      let best = null;
      for (const stride of [8, 16, 32]) {
        const cols = W / stride, cls = out[`cls_${stride}`].data, obj = out[`obj_${stride}`].data, bbox = out[`bbox_${stride}`].data, kps = out[`kps_${stride}`].data;
        for (let i = 0; i < cls.length; i++) {
          const score = Math.sqrt(clamp(cls[i], 0, 1) * clamp(obj[i], 0, 1));
          if (score < 0.6 || (best && score <= best.score)) continue;
          const r = Math.floor(i / cols), c = i % cols, b = i * 4, k = i * 10;
          const points = [];
          for (let j = 0; j < 5; j++) points.push([(kps[k + 2 * j] + c) * stride / scale, (kps[k + 2 * j + 1] + r) * stride / scale]);
          best = { score, cx: (c + bbox[b]) * stride / scale, cy: (r + bbox[b + 1]) * stride / scale, w: Math.exp(bbox[b + 2]) * stride / scale, h: Math.exp(bbox[b + 3]) * stride / scale, points };
        }
      }
      for (const t of Object.values(out)) t.dispose?.();
      return best;
    }
    async close() { try { await this.ready; } catch {} if (this.session) await this.session.release(); this.session = null; this.ready = null; }
  }

  class ARLayer {
    constructor(canvas, { getVideo, getMatte }) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.getVideo = getVideo; this.getMatte = getMatte;
      this.tracker = new FaceTracker();
      this.config = null; this.until = 0; this.started = 0; this.frame = 0;
      this.face = null; this.lastSeen = -1e9; this.presence = 0; this.detecting = false; this.lastDetect = 0;
      this.head = document.createElement('canvas'); this.headCtx = this.head.getContext('2d');
      this.onError = () => {};
    }
    get isActive() { return !!this.config; }
    remaining() { return this.isActive ? (this.until === Infinity ? Infinity : Math.max(0, this.until - performance.now())) : 0; }
    // config: { head, face, body, bigHead, size, offset, bigScale }; duration in seconds, 0 = permanent.
    apply(config, duration) {
      const c = config || {};
      const pick = (group, id) => ITEMS[group].includes(id) ? id : '';
      this.config = {
        head: pick('head', c.head), face: pick('face', c.face), body: pick('body', c.body), bigHead: !!c.bigHead,
        size: clamp(Number(c.size) || 100, 50, 200) / 100, offset: clamp(Number(c.offset) || 0, -50, 50) / 100,
        bigScale: clamp(Number(c.bigScale) || 1.6, 1.2, 2.5)
      };
      if (!this.config.head && !this.config.face && !this.config.body && !this.config.bigHead) return this.stop();
      const now = performance.now();
      this.started = now; this.until = duration > 0 ? now + duration * 1000 : Infinity;
      this.tracker.initialize().catch(error => { this.onError(error); this.stop(); });
      if (!this.frame) this.frame = requestAnimationFrame(t => this.tick(t));
    }
    stop() {
      this.config = null; this.until = 0; this.face = null; this.presence = 0;
      cancelAnimationFrame(this.frame); this.frame = 0;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.canvas.style.display = 'none';
    }
    strength(now) {
      const fadeIn = Math.min(1, (now - this.started) / FADE_IN);
      const fadeOut = this.until === Infinity ? 1 : clamp((this.until - now) / FADE_OUT, 0, 1);
      return Math.min(fadeIn, fadeOut);
    }
    track(now) {
      const video = this.getVideo();
      if (this.detecting || now - this.lastDetect < DETECT_EVERY || !video || video.readyState < 2 || !video.videoWidth) return;
      this.detecting = true; this.lastDetect = now;
      this.tracker.detect(video, video.videoWidth, video.videoHeight).then(found => {
        if (!found || !this.config) return;
        const [e0, e1] = found.points;
        found.angle = Math.atan2(e1[1] - e0[1], e1[0] - e0[0]);
        const prev = this.face;
        if (!prev || Math.hypot(found.cx - prev.cx, found.cy - prev.cy) > prev.w) this.face = found;
        else {
          // Smooth jitter between detections.
          const a = 0.5, mix = (p, q) => p + (q - p) * a;
          this.face = { score: found.score, cx: mix(prev.cx, found.cx), cy: mix(prev.cy, found.cy), w: mix(prev.w, found.w), h: mix(prev.h, found.h), angle: mix(prev.angle, found.angle), points: prev.points.map((p, i) => [mix(p[0], found.points[i][0]), mix(p[1], found.points[i][1])]) };
        }
        this.lastSeen = performance.now();
      }).catch(error => { this.onError(error); }).finally(() => { this.detecting = false; });
    }
    tick(now) {
      this.frame = 0;
      if (!this.config) return;
      if (now >= this.until) { this.stop(); return; }
      this.track(now);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(this.canvas.clientWidth * dpr)), ch = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
      const ctx = this.ctx;
      ctx.clearRect(0, 0, cw, ch);
      const target = now - this.lastSeen < LOST_AFTER ? 1 : 0;
      this.presence += (target - this.presence) * 0.2;
      const video = this.getVideo();
      if (this.face && this.presence > 0.02 && video?.videoWidth) {
        this.canvas.style.display = 'block';
        // Same mapping as object-fit: cover.
        const vw = video.videoWidth, vh = video.videoHeight, scale = Math.max(cw / vw, ch / vh);
        const ox = (cw - vw * scale) / 2, oy = (ch - vh * scale) / 2;
        const map = ([x, y]) => [ox + x * scale, oy + y * scale];
        let f = this.face;
        let geo = { cx: ox + f.cx * scale, cy: oy + f.cy * scale, w: f.w * scale, h: f.h * scale, angle: f.angle, points: f.points.map(map) };
        ctx.save(); ctx.globalAlpha = this.strength(now) * this.presence;
        if (this.config.bigHead) geo = this.drawBigHead(ctx, geo, { vw, vh, scale, ox, oy });
        this.drawItems(ctx, geo);
        ctx.restore();
      }
      this.frame = requestAnimationFrame(t => this.tick(t));
    }
    // Enlarges the head area of the current picture, anchored at the chin, and
    // returns the face geometry moved to the enlarged head.
    drawBigHead(ctx, geo, { vw, scale, ox, oy }) {
      const { source, transparent } = this.getMatte();
      if (!source) return geo;
      const k = this.config.bigScale;
      const ax = geo.cx, ay = geo.cy + geo.h * 0.75;
      const rx = geo.cx - geo.w * 1.05, ry = geo.cy - geo.h * 1.3, rw = geo.w * 2.1, rh = ay - ry + geo.h * 0.1;
      const srcScale = (source.videoWidth || source.width) / vw;
      const sx = (rx - ox) / scale * srcScale, sy = (ry - oy) / scale * srcScale, sw = rw / scale * srcScale, sh = rh / scale * srcScale;
      const hw = Math.max(1, Math.round(rw)), hh = Math.max(1, Math.round(rh));
      if (this.head.width !== hw || this.head.height !== hh) { this.head.width = hw; this.head.height = hh; }
      const hc = this.headCtx;
      hc.globalCompositeOperation = 'copy'; hc.drawImage(source, sx, sy, sw, sh, 0, 0, hw, hh);
      // Soft oval edge so the enlarged area blends into the picture.
      hc.globalCompositeOperation = 'destination-in';
      // Elliptical gradient: draw a unit-circle gradient through a scaled transform.
      hc.save(); hc.translate(hw / 2, hh * 0.47); hc.scale(hw / 2, hh * 0.53);
      const g = hc.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(transparent ? 0.9 : 0.7, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      hc.fillStyle = g; hc.fillRect(-1, -1, 2, 2); hc.restore();
      hc.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.head, ax + (rx - ax) * k, ay + (ry - ay) * k, rw * k, rh * k);
      const move = ([x, y]) => [ax + (x - ax) * k, ay + (y - ay) * k];
      const [cx, cy] = move([geo.cx, geo.cy]);
      return { cx, cy, w: geo.w * k, h: geo.h * k, angle: geo.angle, points: geo.points.map(move) };
    }
    drawItems(ctx, geo) {
      const { head, face, body, size, offset } = this.config;
      if (!head && !face && !body) return;
      const { cx, cy, w, h, angle } = geo, cos = Math.cos(-angle), sin = Math.sin(-angle);
      // Keypoints in face-local coordinates (origin face centre, x along the eye line).
      const local = geo.points.map(([x, y]) => [(x - cx) * cos - (y - cy) * sin, (x - cx) * sin + (y - cy) * cos]);
      const [e0, e1, nose, m0, m1] = local, eyeGap = Math.max(1, Math.hypot(e1[0] - e0[0], e1[1] - e0[1]));
      const u = w * size, off = offset * h;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (body) this.drawBody(ctx, body, { w, h, u, off });
      if (head) this.drawHead(ctx, head, { w, h, u, off });
      if (face) this.drawFace(ctx, face, { w, h, u, off, e0, e1, nose, m0, m1, eyeGap, size });
      ctx.restore();
    }
    drawHead(ctx, id, { w, h, u, off }) {
      const top = -h * 0.55 + off;
      if (id === 'party') {
        ctx.fillStyle = '#f28c38';
        ctx.beginPath(); ctx.moveTo(-0.4 * u, top); ctx.lineTo(0.4 * u, top); ctx.lineTo(0, top - 1.05 * u); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u * 0.07;
        ctx.beginPath(); ctx.moveTo(-0.27 * u, top - 0.35 * u); ctx.lineTo(0.27 * u, top - 0.35 * u); ctx.moveTo(-0.14 * u, top - 0.68 * u); ctx.lineTo(0.14 * u, top - 0.68 * u); ctx.stroke();
        ctx.fillStyle = '#2463dc'; ctx.beginPath(); ctx.arc(0, top - 1.07 * u, u * 0.11, 0, Math.PI * 2); ctx.fill();
      } else if (id === 'tophat') {
        ctx.fillStyle = '#23262e';
        ctx.fillRect(-0.4 * u, top - 0.86 * u, 0.8 * u, 0.82 * u);
        ctx.beginPath(); ctx.ellipse(0, top - 0.02 * u, 0.66 * u, 0.1 * u, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c0392b'; ctx.fillRect(-0.4 * u, top - 0.24 * u, 0.8 * u, 0.13 * u);
      } else if (id === 'afro') {
        ctx.fillStyle = '#6e4226';
        const ccx = 0, ccy = -h * 0.2 + off, R = 0.62 * u;
        for (let a = 160; a <= 380; a += 22) {
          const rad = a * Math.PI / 180;
          ctx.beginPath(); ctx.arc(ccx + Math.cos(rad) * R, ccy + Math.sin(rad) * R * 0.95, u * 0.3, 0, Math.PI * 2); ctx.fill();
        }
        ctx.beginPath(); ctx.ellipse(0, ccy - R * 0.55, R * 0.9, R * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      } else if (id === 'longhair') {
        ctx.save();
        // Hair everywhere around the face, never over it.
        ctx.beginPath(); ctx.rect(-3 * u, -3 * u, 6 * u, 6 * u); ctx.ellipse(0, h * 0.04, w * 0.47, h * 0.56, 0, 0, Math.PI * 2); ctx.clip('evenodd');
        const top = -h * 0.95 + off, side = 0.62 * u, bottom = h * 1.45;
        ctx.fillStyle = '#e0b13a';
        ctx.beginPath();
        ctx.moveTo(-side * 0.55, bottom);
        ctx.bezierCurveTo(-side * 1.15, h * 0.9, -side * 1.2, h * 0.1, -side * 1.05, -h * 0.25 + off);
        ctx.bezierCurveTo(-side * 0.95, top, side * 0.95, top, side * 1.05, -h * 0.25 + off);
        ctx.bezierCurveTo(side * 1.2, h * 0.1, side * 1.15, h * 0.9, side * 0.55, bottom);
        ctx.quadraticCurveTo(side * 0.45, h * 0.95, side * 0.62, h * 0.45);
        ctx.lineTo(-side * 0.62, h * 0.45);
        ctx.quadraticCurveTo(-side * 0.45, h * 0.95, -side * 0.55, bottom);
        ctx.closePath(); ctx.fill();
        // A few darker strands for texture.
        ctx.strokeStyle = '#b98a1f'; ctx.lineWidth = Math.max(1, u * 0.025);
        for (const x of [-0.85, -0.7, 0.7, 0.85]) { ctx.beginPath(); ctx.moveTo(side * x, -h * 0.2 + off); ctx.quadraticCurveTo(side * x * 1.1, h * 0.5, side * x * 0.8, h * 1.2); ctx.stroke(); }
        ctx.restore();
      }
    }
    drawFace(ctx, id, { w, h, u, off, e0, e1, nose, m0, m1, eyeGap, size }) {
      const mouth = [(m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2 + off];
      if (id === 'mask') {
        const top = nose[1] - h * 0.08 + off, bottom = h * 0.56 + off, mw = w * 0.9 * size;
        ctx.strokeStyle = '#7aa6c8'; ctx.lineWidth = Math.max(2, w * 0.025);
        ctx.beginPath(); ctx.moveTo(-mw / 2, top + (bottom - top) * 0.25); ctx.lineTo(-w * 0.55, e0[1] + off); ctx.moveTo(mw / 2, top + (bottom - top) * 0.25); ctx.lineTo(w * 0.55, e1[1] + off); ctx.stroke();
        ctx.fillStyle = '#dbeefa';
        ctx.beginPath(); ctx.roundRect(-mw / 2, top, mw, bottom - top, (bottom - top) * 0.35); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#a7cbe4'; ctx.lineWidth = Math.max(1, w * 0.015);
        for (const t of [0.38, 0.62]) { ctx.beginPath(); ctx.moveTo(-mw * 0.38, top + (bottom - top) * t); ctx.lineTo(mw * 0.38, top + (bottom - top) * t); ctx.stroke(); }
      } else if (id === 'shades') {
        const lw = eyeGap * 0.72 * size, lh = eyeGap * 0.48 * size;
        ctx.fillStyle = '#1d2027'; ctx.strokeStyle = '#1d2027'; ctx.lineWidth = Math.max(2, eyeGap * 0.07);
        for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.roundRect(x - lw / 2, y + off - lh * 0.45, lw, lh, lh * 0.35); ctx.fill(); }
        ctx.beginPath(); ctx.moveTo(e0[0] + lw / 2, e0[1] + off - lh * 0.2); ctx.lineTo(e1[0] - lw / 2, e1[1] + off - lh * 0.2);
        ctx.moveTo(e0[0] - lw / 2, e0[1] + off - lh * 0.25); ctx.lineTo(-w * 0.5, e0[1] + off - lh * 0.3);
        ctx.moveTo(e1[0] + lw / 2, e1[1] + off - lh * 0.25); ctx.lineTo(w * 0.5, e1[1] + off - lh * 0.3); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.ellipse(x - lw * 0.18, y + off - lh * 0.15, lw * 0.12, lh * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
      } else if (id === 'mustache') {
        const x = (nose[0] + mouth[0]) / 2, y = nose[1] + (mouth[1] - nose[1]) * 0.55 + off * 0, s = eyeGap * 0.9 * size;
        ctx.fillStyle = '#3b2a1f';
        ctx.beginPath(); ctx.moveTo(x, y - s * 0.08);
        ctx.bezierCurveTo(x - s * 0.25, y - s * 0.3, x - s * 0.7, y - s * 0.25, x - s * 0.85, y + s * 0.1);
        ctx.bezierCurveTo(x - s * 0.6, y, x - s * 0.3, y + s * 0.12, x, y + s * 0.02);
        ctx.bezierCurveTo(x + s * 0.3, y + s * 0.12, x + s * 0.6, y, x + s * 0.85, y + s * 0.1);
        ctx.bezierCurveTo(x + s * 0.7, y - s * 0.25, x + s * 0.25, y - s * 0.3, x, y - s * 0.08);
        ctx.fill();
      } else if (id === 'clown') {
        const r = eyeGap * 0.26 * size;
        ctx.fillStyle = '#e0433a'; ctx.beginPath(); ctx.arc(nose[0], nose[1] + off, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(nose[0] - r * 0.35, nose[1] + off - r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
      }
    }
    drawBody(ctx, id, { w, h, u, off }) {
      const neck = h * 0.88 + off;
      if (id === 'bowtie') {
        const s = u * 0.75;
        ctx.fillStyle = '#c0392b';
        ctx.beginPath(); ctx.moveTo(-s * 0.08, neck); ctx.lineTo(-s * 0.5, neck - s * 0.22); ctx.lineTo(-s * 0.5, neck + s * 0.22); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(s * 0.08, neck); ctx.lineTo(s * 0.5, neck - s * 0.22); ctx.lineTo(s * 0.5, neck + s * 0.22); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#922b21'; ctx.beginPath(); ctx.roundRect(-s * 0.1, neck - s * 0.1, s * 0.2, s * 0.2, s * 0.05); ctx.fill();
      } else if (id === 'scarf') {
        // Striped scarf round the neck with one hanging end.
        const band = u * 0.24;
        ctx.fillStyle = '#c0392b';
        ctx.beginPath(); ctx.roundRect(-u * 0.55, neck - band * 0.6, u * 1.1, band, band * 0.45); ctx.fill();
        ctx.beginPath(); ctx.moveTo(u * 0.12, neck); ctx.lineTo(u * 0.42, neck); ctx.lineTo(u * 0.5, neck + h * 1.05); ctx.lineTo(u * 0.22, neck + h * 1.08); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#f5f0e6'; ctx.lineWidth = Math.max(1.5, u * 0.045);
        for (const x of [-0.3, 0, 0.3]) { ctx.beginPath(); ctx.moveTo(u * x, neck - band * 0.6); ctx.lineTo(u * x, neck + band * 0.4); ctx.stroke(); }
        for (const t of [0.35, 0.7]) { ctx.beginPath(); ctx.moveTo(u * (0.12 + 0.03 * t * 3), neck + h * 1.05 * t); ctx.lineTo(u * (0.42 + 0.025 * t * 3), neck + h * 1.05 * t); ctx.stroke(); }
        ctx.strokeStyle = '#922b21'; ctx.lineWidth = Math.max(1, u * 0.02);
        for (let i = 0; i < 5; i++) { const x = u * (0.23 + i * 0.065); ctx.beginPath(); ctx.moveTo(x, neck + h * 1.07); ctx.lineTo(x, neck + h * 1.2); ctx.stroke(); }
      } else if (id === 'medal') {
        ctx.strokeStyle = '#2463dc'; ctx.lineWidth = u * 0.1;
        ctx.beginPath(); ctx.moveTo(-u * 0.32, neck - h * 0.1); ctx.lineTo(0, neck + h * 0.75); ctx.lineTo(u * 0.32, neck - h * 0.1); ctx.stroke();
        ctx.fillStyle = '#e9b52f'; ctx.strokeStyle = '#b8860b'; ctx.lineWidth = u * 0.035;
        ctx.beginPath(); ctx.arc(0, neck + h * 0.95, u * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    async close() { this.stop(); await this.tracker.close(); }
  }

  window.CameraAR = { ARLayer, FaceTracker, ITEMS };
})();
