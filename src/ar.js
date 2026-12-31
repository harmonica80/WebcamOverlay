// AR objects that follow the face. YuNet (OpenCV, MIT) finds the face box plus eyes,
// nose tip and mouth corners; objects are drawn on a transparent layer above the
// camera picture, rotated with the eye line. Each object has its own timer: main sends
// the list of objects being worn with the time left. "Big head" redraws the head area
// of the current picture enlarged, anchored at the chin; wings are drawn behind the
// person (inside the matted picture when the background is changed).
(() => {
  const abs = file => new URL(file, document.baseURI).href;
  const FADE_IN = 250, FADE_OUT = 600, LOST_AFTER = 600, DETECT_EVERY = 80;
  // Items by body area. One item per area at a time is enforced by main; "fun" items stack.
  const ITEMS = {
    head: ['party', 'tophat', 'afro', 'longhair', 'crown', 'catears', 'bunny', 'santa', 'chef', 'halo', 'wizard', 'grad', 'sprout'],
    face: ['mask', 'shades', 'mustache', 'clown', 'heartglasses', 'round', 'pirate', 'blush', 'whiskers', 'pig', 'groucho', 'starframes'],
    body: ['bowtie', 'scarf', 'medal', 'tie', 'lei', 'sash', 'wings', 'bird', 'dragon'],
    fun: ['bighead', 'fire', 'cloud', 'dizzy', 'heartring', 'bulb', 'steam', 'loading', 'galaxy', 'power']
  };
  const AREA_OF = Object.fromEntries(Object.entries(ITEMS).flatMap(([area, ids]) => ids.map(id => [id, area])));
  const TAU = Math.PI * 2;
  // How far each head item reaches above the head, in face widths.
  const HAT_HEIGHT = { sprout: .47, party: 1.05, tophat: 0.9, afro: 0.55, longhair: 0.3, crown: 0.65, catears: 0.5, bunny: 1.15, santa: 1.12, chef: 1.14, halo: 0.35, wizard: 1.25, grad: 0.45 };
  function star(ctx, x, y, s) {
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.45 : s; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.closePath();
  }
  function heart(ctx, x, y, s) {
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x - s * 0.1, y + s * 0.2, x - s * 0.55, y, x - s * 0.5, y - s * 0.28);
    ctx.bezierCurveTo(x - s * 0.45, y - s * 0.55, x - s * 0.08, y - s * 0.55, x, y - s * 0.25);
    ctx.bezierCurveTo(x + s * 0.08, y - s * 0.55, x + s * 0.45, y - s * 0.55, x + s * 0.5, y - s * 0.28);
    ctx.bezierCurveTo(x + s * 0.55, y, x + s * 0.1, y + s * 0.2, x, y + s * 0.35);
  }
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

  // The origin is the tracked face centre. Place the hairline relative to
  // the eye line rather than the top of a moving face detection rectangle.
  const wigs={};
  for(const id of ['afro','longhair']){
    const image=wigs[id]=new Image();
    image.src='assets/'+id+'.png';
  }
  function wig(ctx,g,id){
    const img=wigs[id];
    if(!img.naturalWidth)return;
    const afro=id==='afro';
    const mid=(g.e0[0]+g.e1[0])/2;
    const eyeY=(g.e0[1]+g.e1[1])/2;
    const line=eyeY-g.h*(afro?.265:.305)+g.off;
    const span=(g.u*.65+g.eyeGap*2.34*g.size*.35)*(afro?2.94:3.28);
    const origin=afro?.467:.164;
    const drop=afro?span*.417:span*.716;
    const top=Math.min(span*(afro?.349:.164),Math.max(g.u*.356,g.cy+line-2));
    const height=top+drop;
    const x=mid*.58-span*(afro?.493:.51);
    // Keep the opening aligned to the temples when headroom is limited.
    const split=Math.round(img.naturalHeight*origin);
    ctx.drawImage(img,0,0,img.naturalWidth,split,x,line-top,span,top+.6);
    ctx.shadowColor='transparent';
    ctx.drawImage(img,0,split,img.naturalWidth,img.naturalHeight-split,x,line,span,height-top);
  }
  const props=new Image();
  let wardrobe;
  props.onload=()=>{
    const sheet=document.createElement('canvas');
    sheet.width=props.naturalWidth;sheet.height=props.naturalHeight;
    const c=sheet.getContext('2d');c.drawImage(props,0,0);
    // Suppress the semitransparent studio backdrop in the atlas at load time.
    const data=c.getImageData(0,0,sheet.width,sheet.height);
    for(let i=3;i<data.data.length;i+=4)data.data[i]=(data.data[i]-206)*6.4;
    c.putImageData(data,0,0);wardrobe=sheet;
  };
  props.src='assets/props.png';
  // Source rectangle, target width (face units), height and base (face units).
  const garments={
    party:[39,14,238,289,.88,1.05,-.44],tophat:[327,60,287,218,1.45,.99,-.43],
    crown:[642,84,283,152,1.17,.62,-.43],catears:[948,83,300,166,1.31,.69,-.36],
    bunny:[9,324,298,286,1.27,1.15,-.48],santa:[320,334,304,260,1.5,1.12,-.39],
    chef:[631,344,305,249,1.66,1.14,-.44],wizard:[946,327,301,268,1.78,1.34,-.39],
    shades:[11,725,294,115],heartglasses:[324,712,294,144],
    mustache:[635,726,298,103],clown:[1001,688,188,187],
    bowtie:[14,1006,287,178,.81,.45,.91],medal:[377,945,182,295,.62,.94,1.39],
    scarf:[636,944,286,298,1.65,1.49,1.91],lei:[954,954,287,279,1.72,1.4,1.84]
  };
  function accessory(ctx,g,id,area){
    const spec=garments[id];
    if(!spec || !wardrobe)return false;
    const [sx,sy,sw,sh,width,height,base]=spec;
    const {h,u,e0,e1,nose,m0,m1,eyeGap,size,off,now}=g;
    let x=0,y=h*base+off,w=u*width,dh=u*height;
    if(area==='face'){
      const lens=id==='shades'||id==='heartglasses';
      if(lens){
        if(id==='heartglasses')ctx.globalAlpha*=.83;
        w=eyeGap*2.16*size;x=(e0[0]+e1[0])/2;
        y=(e0[1]+e1[1])/2+off;
      }else if(id==='clown'){
        x=nose[0];y=nose[1]+off;w=.57*eyeGap*size;
      }else{
        x=(nose[0]+(m0[0]+m1[0])/2)/2;
        y=nose[1]+((m0[1]+m1[1])/2-nose[1])*.68+off;
        w=eyeGap*1.59*size;
      }
      dh=w*sh/sw;y+=dh*.5;
    }
    if(area==='body')y=(base-height)*h+off+dh;
    if(id==='medal'){
      dh=Math.min(dh,Math.max(.48*u,ctx.canvas.height-g.cy-h*.55));
      w=dh*.63;y=h*.55+off+dh;
    }
    if(id==='catears'||id==='bunny'){
      for(const side of [-1,1]){
        ctx.save();ctx.translate(side*w*.25,y);
        ctx.rotate(side*(id==='bunny'?.06*Math.sin(now/420):.1*Math.max(0,Math.sin(now/470+side))**16));
        ctx.drawImage(wardrobe,sx+(side===1?sw/2:0),sy,sw/2,sh,-w/4,-dh,w/2,dh);ctx.restore();
      }
    }else{
      ctx.drawImage(wardrobe,sx,sy,sw,sh,x-w/2,y-dh,w,dh);
    }
    if(id==='crown'||id==='medal'||id==='wizard'){
      const phase=(now%2400)/2400;
      ctx.fillStyle='white';ctx.shadowColor='#fff6ad';ctx.shadowBlur=6;
      ctx.beginPath();star(ctx,w*.31,y-dh*.32,u*.10*Math.max(0,Math.sin(phase*TAU))**6);ctx.fill();
    }
    return true;
  }
  class ARLayer {
    // hooks: getVideo() → camera <video>; getMatte() → { source, transparent, matted };
    // isMirrored() → boolean, so text can be drawn the right way round.
    constructor(canvas, { getVideo, getMatte, isMirrored = () => false }) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.getVideo = getVideo; this.getMatte = getMatte; this.isMirrored = isMirrored;
      this.tracker = new FaceTracker();
      this.items = new Map(); // id -> { start, until, leaving, area }
      this.params = { size: 1, offset: 0, bigScale: 1.6 };
      this.frame = 0;
      this.face = null; this.lastSeen = -1e9; this.presence = 0; this.detecting = false; this.lastDetect = 0;
      this.head = document.createElement('canvas'); this.headCtx = this.head.getContext('2d');
      this.onError = () => {};
    }
    get isActive() { return this.items.size > 0; }
    has(id) { return this.items.has(id); }
    setParams(params = {}) {
      this.params = {
        size: clamp(Number(params.size) || 100, 50, 200) / 100,
        offset: clamp(Number(params.offset) || 0, -50, 50) / 100,
        bigScale: clamp(Number(params.bigScale) || 1.6, 1.2, 2.5)
      };
    }
    // list: [{ id, remaining }] with remaining in ms, or -1 for permanent.
    set(list, params) {
      if (params) this.setParams(params);
      const now = performance.now(), wanted = new Map();
      for (const entry of list || []) if (AREA_OF[entry?.id]) wanted.set(entry.id, Number(entry.remaining));
      for (const [id, item] of this.items) {
        if (wanted.has(id)) continue;
        if (!item.leaving) { item.leaving = true; item.until = Math.min(item.until, now + FADE_OUT); }
      }
      for (const [id, remaining] of wanted) {
        const until = remaining < 0 ? Infinity : now + Math.max(0, remaining);
        const item = this.items.get(id);
        if (item && !item.leaving) { item.until = until; continue; }
        this.items.set(id, { start: now, until, leaving: false, area: AREA_OF[id] });
      }
      if (!this.items.size) return;
      this.tracker.initialize().catch(error => { this.onError(error); this.stop(); });
      if (!this.frame) this.frame = requestAnimationFrame(t => this.tick(t));
    }
    stop() {
      this.items.clear(); this.face = null; this.presence = 0;
      cancelAnimationFrame(this.frame); this.frame = 0;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.canvas.style.display = 'none';
    }
    strength(id, now = performance.now()) {
      const item = this.items.get(id);
      if (!item) return 0;
      const fadeIn = Math.min(1, (now - item.start) / FADE_IN);
      const fadeOut = item.until === Infinity ? 1 : clamp((item.until - now) / FADE_OUT, 0, 1);
      return Math.max(0, Math.min(fadeIn, fadeOut));
    }
    track(now) {
      const video = this.getVideo();
      if (this.detecting || now - this.lastDetect < DETECT_EVERY || !video || video.readyState < 2 || !video.videoWidth) return;
      this.detecting = true; this.lastDetect = now;
      this.tracker.detect(video, video.videoWidth, video.videoHeight).then(found => {
        if (!found || !this.items.size) return;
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
      for (const [id, item] of this.items) if (now >= item.until) this.items.delete(id);
      if (!this.items.size) { this.stop(); return; }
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
        let geo = this.geometry(scale, ox, oy);
        // Wings go behind the person: drawn into the matted picture (drawBehind) when
        // the background is changed, else here with the person's outline cut out.
        if (this.items.has('wings') && !this.getMatte().matted) {
          ctx.save(); ctx.globalAlpha = this.presence * this.strength('wings', now);
          this.drawWings(ctx, geo, now, true);
          ctx.restore();
        }
        if (this.items.has('bighead')) {
          ctx.save(); ctx.globalAlpha = this.presence * this.strength('bighead', now);
          geo = this.drawBigHead(ctx, geo, { vw, scale, ox, oy },now);
          ctx.restore();
        }
        this.drawItems(ctx, geo, now);
      }
      this.frame = requestAnimationFrame(t => this.tick(t));
    }
    // Face geometry in layer pixels for a picture drawn at scale, offset ox/oy.
    geometry(scale, ox, oy) {
      const f = this.face, map = ([x, y]) => [ox + x * scale, oy + y * scale];
      return { cx: ox + f.cx * scale, cy: oy + f.cy * scale, w: f.w * scale, h: f.h * scale, angle: f.angle, points: f.points.map(map) };
    }
    // Called by the camera window while it composes the matted picture, after the
    // person and before the background ('destination-over'), so wings sit behind.
    drawBehind(ctx, width, height, videoWidth) {
      if (!this.items.has('wings') || !this.face || this.presence < 0.02 || !videoWidth) return;
      const now = performance.now();
      ctx.save(); ctx.globalAlpha = this.presence * this.strength('wings', now);
      this.drawWings(ctx, this.geometry(width / videoWidth, 0, 0), now, false);
      ctx.restore();
    }
    // Enlarges the head area of the current picture, anchored at the chin, and
    // returns the face geometry moved to the enlarged head.
    drawBigHead(ctx, geo, { vw, scale, ox, oy }, now=performance.now()) {
      const doll=window.CameraLook?.bobble(this,ctx,geo,{vw,scale,ox,oy},now);
      if(doll)return doll;
      const { source, transparent } = this.getMatte();
      if (!source) return geo;
      const k = this.params.bigScale;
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
    drawItems(ctx, geo, now) {
      const { size, offset } = this.params;
      const { cx, cy, w, h, angle } = geo, cos = Math.cos(-angle), sin = Math.sin(-angle);
      // Keypoints in face-local coordinates (origin face centre, x along the eye line).
      const local = geo.points.map(([x, y]) => [(x - cx) * cos - (y - cy) * sin, (x - cx) * sin + (y - cy) * cos]);
      const [e0, e1, nose, m0, m1] = local, eyeGap = Math.max(1, Math.hypot(e1[0] - e0[0], e1[1] - e0[1]));
      // Things above the head (fire, cloud, bulb, steam) rise above a hat when one is worn.
      const hat = [...this.items.keys()].find(id => AREA_OF[id] === 'head');
      const g = { cx, cy, angle, w, h, u: w * size, off: offset * h, e0, e1, nose, m0, m1, eyeGap, size, now, lift: (HAT_HEIGHT[hat] || 0) * w * size };
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (const area of ['body', 'head', 'face', 'fun']) {
        for (const [id, item] of this.items) {
          if (item.area !== area || id === 'bighead' || id === 'wings') continue;
          const k = this.strength(id, now) * this.presence;
          if (k <= 0) continue;
          ctx.save(); ctx.globalAlpha = k;
          const draw = this[`${area}_${id}`];
          g.age = Math.max(0, now - item.start);
          g.remaining = item.until - now;
          const ratio = Math.min(1, g.age / 420);
          const bounce = 1 + 0.09 * Math.sin(ratio * Math.PI * 2) * (1 - ratio);
          const anchor = area === 'head' ? -h * .5 + g.off : area === 'body' ? h * .84 + g.off : 0;
          const tall = area === 'head' && !['longhair','afro'].includes(id);
          const room = Math.max(0, cy + anchor - Math.abs(Math.sin(angle)) * w * .36);
          const fit = tall ? clamp(room / (HAT_HEIGHT[id]*g.u + 1), .34, 1) : 1;
          if (tall) g.lift = HAT_HEIGHT[id] * g.u * fit;
          ctx.translate(0, anchor);
          ctx.scale(bounce, bounce * fit);
          ctx.translate(0, -anchor);
          ctx.shadowColor = 'rgba(9,18,41,.25)';
          ctx.shadowBlur = Math.min(5, w * .023);
          ctx.shadowOffsetY = Math.min(3, w * .013);
          if (!window.CameraLook?.draw(this,ctx,g,id,area) && !accessory(ctx,g,id,area) && draw) draw.call(this, ctx, g);
          ctx.restore();
        }
      }
      ctx.restore();
    }
    // Text that reads the right way round on a mirrored layer.
    label(ctx, text, x, y) {
      ctx.save(); ctx.translate(x, y);
      if (this.isMirrored()) ctx.scale(-1, 1);
      ctx.fillText(text, 0, 0); ctx.restore();
    }

    material(ctx, width, ...colors) {
      const gradient = ctx.createLinearGradient(-width/2,0,width/2,0);
      colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
      return gradient;
    }
    // ---- head ----
    head_party(ctx, { h, u, off }) {
      const top = -h * 0.55 + off;
      ctx.fillStyle = this.material(ctx, u, '#bd440b','#ffb33f','#ffdf63','#f47527');
      ctx.beginPath(); ctx.moveTo(-0.4 * u, top); ctx.lineTo(0.4 * u, top); ctx.lineTo(0, top - 1.05 * u); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u * 0.07;
      ctx.beginPath(); ctx.moveTo(-0.27 * u, top - 0.35 * u); ctx.lineTo(0.27 * u, top - 0.35 * u); ctx.moveTo(-0.14 * u, top - 0.68 * u); ctx.lineTo(0.14 * u, top - 0.68 * u); ctx.stroke();
      ctx.fillStyle = this.material(ctx, u, '#102d68','#438ae9','#2559b6','#0e2757'); ctx.beginPath(); ctx.arc(0, top - 1.07 * u, u * 0.11, 0, TAU); ctx.fill();
    }
    head_tophat(ctx, { h, u, off }) {
      const top = -h * 0.55 + off;
      ctx.fillStyle = '#23262e';
      ctx.fillRect(-0.4 * u, top - 0.86 * u, 0.8 * u, 0.82 * u);
      ctx.beginPath(); ctx.ellipse(0, top - 0.02 * u, 0.66 * u, 0.1 * u, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = this.material(ctx, u, '#71132a','#e34055','#9c123a','#ea5160','#79102e'); ctx.fillRect(-0.4 * u, top - 0.24 * u, 0.8 * u, 0.13 * u);
    }
    head_afro(ctx,g){ wig(ctx,g,'afro'); }
    head_longhair(ctx,g){ wig(ctx,g,'longhair'); }
    head_crown(ctx, { h, u, off }) {
      const top = -h * 0.5 + off, cw = 0.5 * u, ch = 0.5 * u;
      ctx.fillStyle = this.material(ctx, u, '#a95a0c','#ffdc55','#fff9c1','#e59b16','#ffef8f','#bc6d07'); ctx.strokeStyle = '#a87a12'; ctx.lineWidth = Math.max(1, u * 0.02);
      ctx.beginPath(); ctx.moveTo(-cw, top);
      ctx.lineTo(-cw * 1.08, top - ch); ctx.lineTo(-cw * 0.5, top - ch * 0.5); ctx.lineTo(0, top - ch * 1.2); ctx.lineTo(cw * 0.5, top - ch * 0.5); ctx.lineTo(cw * 1.08, top - ch); ctx.lineTo(cw, top);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillRect(-cw, top - ch * 0.2, cw * 2, ch * 0.22); ctx.strokeRect(-cw, top - ch * 0.2, cw * 2, ch * 0.22);
      [[-cw * 1.08, top - ch, '#e0433a'], [0, top - ch * 1.2, '#2463dc'], [cw * 1.08, top - ch, '#e0433a']].forEach(([x, y, c]) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, u * 0.06, 0, TAU); ctx.fill(); });
      ctx.fillStyle = '#2bb673'; ctx.beginPath(); ctx.arc(0, top - ch * 0.09, u * 0.055, 0, TAU); ctx.fill();
    }
    head_catears(ctx, { h, u, off, now }) {
      const top = -h * 0.42 + off;
      for (const side of [-1, 1]) {
        const x = side * 0.36 * u + u*.05*Math.max(0,Math.sin(now/430+side))**18*Math.cos(now/48);
        ctx.fillStyle = this.material(ctx, u, '#181a2a','#4d5061','#212137');
        ctx.beginPath(); ctx.moveTo(x - side * 0.2 * u, top); ctx.lineTo(x + side * 0.05 * u, top - 0.55 * u); ctx.lineTo(x + side * 0.24 * u, top - 0.02 * u); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f4a6b8';
        ctx.beginPath(); ctx.moveTo(x - side * 0.1 * u, top - 0.05 * u); ctx.lineTo(x + side * 0.05 * u, top - 0.38 * u); ctx.lineTo(x + side * 0.15 * u, top - 0.06 * u); ctx.closePath(); ctx.fill();
      }
    }
    head_bunny(ctx, { h, u, off, now }) {
      const top = -h * 0.45 + off, wiggle = Math.sin(now / 400) * 0.05;
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(side * 0.2 * u, top); ctx.rotate(side * (0.18 + wiggle));
        ctx.fillStyle = this.material(ctx, u, '#c7c9d8','#ffffff','#fff8fa','#d4d4de'); ctx.strokeStyle = '#c9d1dc'; ctx.lineWidth = Math.max(1, u * 0.02);
        ctx.beginPath(); ctx.ellipse(0, -0.55 * u, 0.15 * u, 0.6 * u, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f4a6b8'; ctx.beginPath(); ctx.ellipse(0, -0.55 * u, 0.07 * u, 0.45 * u, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    head_santa(ctx, { h, u, off }) {
      const top = -h * 0.5 + off;
      ctx.fillStyle = this.material(ctx, u, '#9b102c','#e02346','#ff6861','#b01727');
      ctx.beginPath(); ctx.moveTo(-0.5 * u, top);
      ctx.bezierCurveTo(-0.4 * u, top - 0.75 * u, 0.3 * u, top - 1.0 * u, 0.75 * u, top - 0.45 * u);
      ctx.quadraticCurveTo(0.35 * u, top - 0.55 * u, 0.5 * u, top);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(-0.58 * u, top - 0.12 * u, 1.16 * u, 0.22 * u, 0.11 * u); ctx.fill();
      ctx.beginPath(); ctx.arc(0.75 * u, top - 0.45 * u, 0.12 * u, 0, TAU); ctx.fill();
    }
    head_chef(ctx, { h, u, off }) {
      const top = -h * 0.5 + off;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#b9c4d4'; ctx.lineWidth = Math.max(1, u * 0.02);
      ctx.beginPath();
      ctx.arc(-0.28 * u, top - 0.55 * u, 0.25 * u, 0, TAU); ctx.arc(0.28 * u, top - 0.55 * u, 0.25 * u, 0, TAU); ctx.arc(0, top - 0.72 * u, 0.3 * u, 0, TAU);
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(-0.42 * u, top - 0.55 * u, 0.84 * u, 0.55 * u); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.42 * u, top - 0.45 * u); ctx.lineTo(-0.42 * u, top); ctx.lineTo(0.42 * u, top); ctx.lineTo(0.42 * u, top - 0.45 * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.42 * u, top - 0.15 * u); ctx.lineTo(0.42 * u, top - 0.15 * u); ctx.stroke();
    }
    head_halo(ctx, { h, u, off, now }) {
      const y = -h * 0.72 + off + Math.sin(now / 500) * u * 0.03;
      ctx.save(); ctx.shadowColor = '#fff3b0'; ctx.shadowBlur = u * 0.25;
      ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = u * 0.07;
      ctx.beginPath(); ctx.ellipse(0, y, 0.48 * u, 0.13 * u, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    head_wizard(ctx, { h, u, off }) {
      const top = -h * 0.5 + off;
      ctx.fillStyle = '#4b3aa8';
      ctx.beginPath(); ctx.moveTo(-0.42 * u, top); ctx.quadraticCurveTo(-0.1 * u, top - 0.7 * u, 0.15 * u, top - 1.25 * u); ctx.quadraticCurveTo(0.12 * u, top - 0.6 * u, 0.42 * u, top); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, top, 0.7 * u, 0.12 * u, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd25a';
      for (const [x, y, s] of [[-0.12, -0.45, 0.09], [0.08, -0.8, 0.06], [0.15, -0.25, 0.05]]) { ctx.beginPath(); star(ctx, x * u, top + y * u, s * u); ctx.fill(); }
    }
    head_grad(ctx, { h, u, off }) {
      const top = -h * 0.52 + off;
      ctx.fillStyle = '#23262e';
      ctx.beginPath(); ctx.moveTo(-0.38 * u, top - 0.1 * u); ctx.lineTo(-0.38 * u, top + 0.08 * u); ctx.quadraticCurveTo(0, top + 0.18 * u, 0.38 * u, top + 0.08 * u); ctx.lineTo(0.38 * u, top - 0.1 * u); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, top - 0.42 * u); ctx.lineTo(0.8 * u, top - 0.2 * u); ctx.lineTo(0, top + 0.02 * u); ctx.lineTo(-0.8 * u, top - 0.2 * u); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e9b52f'; ctx.lineWidth = u * 0.03;
      ctx.beginPath(); ctx.moveTo(0, top - 0.2 * u); ctx.lineTo(0.55 * u, top - 0.15 * u); ctx.lineTo(0.6 * u, top + 0.3 * u); ctx.stroke();
      ctx.fillStyle = this.material(ctx, u, '#a95a0c','#ffdc55','#fff9c1','#e59b16','#ffef8f','#bc6d07'); ctx.fillRect(0.55 * u, top + 0.28 * u, 0.1 * u, 0.15 * u);
    }

    // ---- face ----
    face_mask(ctx, { w, h, off, e0, e1, nose, size }) {
      const top = nose[1] - h * 0.08 + off, bottom = h * 0.56 + off, mw = w * 0.9 * size;
      ctx.strokeStyle = '#7aa6c8'; ctx.lineWidth = Math.max(2, w * 0.025);
      ctx.beginPath(); ctx.moveTo(-mw / 2, top + (bottom - top) * 0.25); ctx.lineTo(-w * 0.55, e0[1] + off); ctx.moveTo(mw / 2, top + (bottom - top) * 0.25); ctx.lineTo(w * 0.55, e1[1] + off); ctx.stroke();
      ctx.fillStyle = this.material(ctx,mw,'#94c2e8','#e1f4ff','#a2c5de');
      ctx.beginPath(); ctx.roundRect(-mw / 2, top, mw, bottom - top, (bottom - top) * 0.35); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#a7cbe4'; ctx.lineWidth = Math.max(1, w * 0.015);
      for (const t of [0.38, 0.62]) { ctx.beginPath(); ctx.moveTo(-mw * 0.38, top + (bottom - top) * t); ctx.lineTo(mw * 0.38, top + (bottom - top) * t); ctx.stroke(); }
    }
    face_shades(ctx, { w, off, e0, e1, eyeGap, size }) {
      const lw = eyeGap * 0.72 * size, lh = eyeGap * 0.48 * size;
      ctx.fillStyle = this.material(ctx,w,'#101528','#4e708f','#15213a','#0f1527','#7087af','#161626'); ctx.strokeStyle = '#1d2027'; ctx.lineWidth = Math.max(2, eyeGap * 0.07);
      for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.roundRect(x - lw / 2, y + off - lh * 0.45, lw, lh, lh * 0.35); ctx.fill(); }
      ctx.beginPath(); ctx.moveTo(e0[0] + lw / 2, e0[1] + off - lh * 0.2); ctx.lineTo(e1[0] - lw / 2, e1[1] + off - lh * 0.2);
      ctx.moveTo(e0[0] - lw / 2, e0[1] + off - lh * 0.25); ctx.lineTo(-w * 0.5, e0[1] + off - lh * 0.3);
      ctx.moveTo(e1[0] + lw / 2, e1[1] + off - lh * 0.25); ctx.lineTo(w * 0.5, e1[1] + off - lh * 0.3); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.ellipse(x - lw * 0.18, y + off - lh * 0.15, lw * 0.12, lh * 0.12, 0, 0, TAU); ctx.fill(); }
    }
    mustachePath(ctx, x, y, s) {
      ctx.beginPath(); ctx.moveTo(x, y - s * 0.08);
      ctx.bezierCurveTo(x - s * 0.25, y - s * 0.3, x - s * 0.7, y - s * 0.25, x - s * 0.85, y + s * 0.1);
      ctx.bezierCurveTo(x - s * 0.6, y, x - s * 0.3, y + s * 0.12, x, y + s * 0.02);
      ctx.bezierCurveTo(x + s * 0.3, y + s * 0.12, x + s * 0.6, y, x + s * 0.85, y + s * 0.1);
      ctx.bezierCurveTo(x + s * 0.7, y - s * 0.25, x + s * 0.25, y - s * 0.3, x, y - s * 0.08);
    }
    face_mustache(ctx, { nose, m0, m1, eyeGap, size }) {
      const mouth = [(m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2];
      ctx.fillStyle = '#3b2a1f';
      this.mustachePath(ctx, (nose[0] + mouth[0]) / 2, nose[1] + (mouth[1] - nose[1]) * 0.55, eyeGap * 0.9 * size); ctx.fill();
    }
    face_clown(ctx, { off, nose, eyeGap, size }) {
      const r = eyeGap * 0.26 * size;
      ctx.fillStyle = this.material(ctx, r*2, '#a0101c','#ff5050','#c4182c'); ctx.beginPath(); ctx.arc(nose[0], nose[1] + off, r, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(nose[0] - r * 0.35, nose[1] + off - r * 0.35, r * 0.28, 0, TAU); ctx.fill();
    }
    face_heartglasses(ctx, { w, off, e0, e1, eyeGap, size }) {
      const s = eyeGap * 0.95 * size;
      ctx.fillStyle = '#fa306d9a'; ctx.strokeStyle = '#a3264f'; ctx.lineWidth = Math.max(2, eyeGap * 0.06);
      for (const [x, y] of [e0, e1]) { ctx.beginPath(); heart(ctx, x, y + off + s * 0.05, s); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(e0[0] + s * 0.35, e0[1] + off - s * 0.15); ctx.lineTo(e1[0] - s * 0.35, e1[1] + off - s * 0.15);
      ctx.moveTo(e0[0] - s * 0.48, e0[1] + off - s * 0.2); ctx.lineTo(-w * 0.5, e0[1] + off - s * 0.25);
      ctx.moveTo(e1[0] + s * 0.48, e1[1] + off - s * 0.2); ctx.lineTo(w * 0.5, e1[1] + off - s * 0.25); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.ellipse(x - s * 0.18, y + off - s * 0.12, s * 0.08, s * 0.05, -0.6, 0, TAU); ctx.fill(); }
    }
    face_round(ctx, { w, off, e0, e1, eyeGap, size }) {
      const r = eyeGap * 0.36 * size;
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(2, eyeGap * 0.06);
      ctx.fillStyle = 'rgba(200, 225, 255, 0.12)';
      for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.arc(x, y + off, r, 0, TAU); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(e0[0] + r, e0[1] + off - r * 0.2); ctx.quadraticCurveTo((e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2 + off - r * 0.55, e1[0] - r, e1[1] + off - r * 0.2);
      ctx.moveTo(e0[0] - r, e0[1] + off - r * 0.1); ctx.lineTo(-w * 0.5, e0[1] + off - r * 0.25);
      ctx.moveTo(e1[0] + r, e1[1] + off - r * 0.1); ctx.lineTo(w * 0.5, e1[1] + off - r * 0.25); ctx.stroke();
    }
    face_pirate(ctx, { w, h, off, e1, eyeGap, size }) {
      const r = eyeGap * 0.38 * size;
      ctx.strokeStyle = '#1d2027'; ctx.lineWidth = Math.max(2, eyeGap * 0.06);
      ctx.beginPath(); ctx.moveTo(-w * 0.5, -h * 0.35 + off); ctx.lineTo(e1[0], e1[1] + off); ctx.lineTo(w * 0.5, e1[1] + off + h * 0.12); ctx.stroke();
      ctx.fillStyle = '#1d2027';
      ctx.beginPath(); ctx.ellipse(e1[0], e1[1] + off, r * 1.1, r * 0.9, 0, 0, TAU); ctx.fill();
    }
    face_blush(ctx, { off, e0, e1, eyeGap, size }) {
      const rx = eyeGap * 0.28 * size, ry = eyeGap * 0.17 * size;
      for (const [x, y, side] of [[e0[0], e0[1], -1], [e1[0], e1[1], 1]]) {
        const cx = x + side * eyeGap * 0.12, cy = y + off + eyeGap * 0.55;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
        g.addColorStop(0, 'rgba(244, 120, 150, 0.65)'); g.addColorStop(1, 'rgba(244, 120, 150, 0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry * 1.4, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(220, 90, 120, 0.7)'; ctx.lineWidth = Math.max(1, eyeGap * 0.03);
        for (const dx of [-0.35, 0, 0.35]) { ctx.beginPath(); ctx.moveTo(cx + dx * rx - rx * 0.1, cy - ry * 0.3); ctx.lineTo(cx + dx * rx + rx * 0.1, cy + ry * 0.3); ctx.stroke(); }
      }
    }
    face_whiskers(ctx, { off, nose, eyeGap, size }) {
      const s = eyeGap * size, [nx, ny] = [nose[0], nose[1] + off];
      ctx.fillStyle = '#f4a6b8';
      ctx.beginPath(); ctx.moveTo(nx - s * 0.13, ny - s * 0.05); ctx.lineTo(nx + s * 0.13, ny - s * 0.05); ctx.lineTo(nx, ny + s * 0.1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2f2f36'; ctx.lineWidth = Math.max(1.5, s * 0.035);
      for (const side of [-1, 1]) for (const dy of [-0.12, 0.05, 0.22]) {
        ctx.beginPath(); ctx.moveTo(nx + side * s * 0.3, ny + s * 0.12); ctx.lineTo(nx + side * s * 1.05, ny + s * 0.12 + dy * s * 1.6); ctx.stroke();
      }
    }
    face_pig(ctx, { off, nose, eyeGap, size }) {
      const rx = eyeGap * 0.36 * size, ry = eyeGap * 0.27 * size, [x, y] = [nose[0], nose[1] + off];
      ctx.fillStyle = '#f6a5b5'; ctx.strokeStyle = '#d97a8f'; ctx.lineWidth = Math.max(1.5, eyeGap * 0.035);
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#9c4458';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + side * rx * 0.38, y, rx * 0.13, ry * 0.32, 0, 0, TAU); ctx.fill(); }
    }
    face_groucho(ctx, { w, off, e0, e1, nose, m0, m1, eyeGap, size }) {
      const r = eyeGap * 0.3 * size;
      ctx.fillStyle = '#2b1f17';
      for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.ellipse(x, y + off - r * 1.35, r * 1.1, r * 0.3, 0, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = '#1d2027'; ctx.lineWidth = Math.max(2, eyeGap * 0.06);
      for (const [x, y] of [e0, e1]) { ctx.beginPath(); ctx.arc(x, y + off, r, 0, TAU); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(e0[0] + r, e0[1] + off); ctx.lineTo(e1[0] - r, e1[1] + off);
      ctx.moveTo(e0[0] - r, e0[1] + off); ctx.lineTo(-w * 0.5, e0[1] + off - r * 0.2); ctx.moveTo(e1[0] + r, e1[1] + off); ctx.lineTo(w * 0.5, e1[1] + off - r * 0.2); ctx.stroke();
      const [nx, ny] = [nose[0], nose[1] + off];
      ctx.fillStyle = '#f2b48c'; ctx.strokeStyle = '#c98559'; ctx.lineWidth = Math.max(1, eyeGap * 0.03);
      ctx.beginPath(); ctx.moveTo(nx - r * 0.35, (e0[1] + e1[1]) / 2 + off);
      ctx.bezierCurveTo(nx - r * 0.9, ny, nx - r * 1.1, ny + r * 0.9, nx, ny + r * 0.75);
      ctx.bezierCurveTo(nx + r * 1.1, ny + r * 0.9, nx + r * 0.9, ny, nx + r * 0.35, (e0[1] + e1[1]) / 2 + off);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      const mouth = [(m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2];
      ctx.fillStyle = '#2b1f17';
      this.mustachePath(ctx, mouth[0], ny + (mouth[1] - ny) * 0.75, eyeGap * 0.85 * size); ctx.fill();
    }

    // ---- body ----
    body_bowtie(ctx, { h, u, off }) {
      const neck = h * 0.88 + off, s = u * 0.75;
      ctx.fillStyle = this.material(ctx, u, '#71132a','#e34055','#9c123a','#ea5160','#79102e');
      ctx.beginPath(); ctx.moveTo(-s * 0.08, neck); ctx.lineTo(-s * 0.5, neck - s * 0.22); ctx.lineTo(-s * 0.5, neck + s * 0.22); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s * 0.08, neck); ctx.lineTo(s * 0.5, neck - s * 0.22); ctx.lineTo(s * 0.5, neck + s * 0.22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#922b21'; ctx.beginPath(); ctx.roundRect(-s * 0.1, neck - s * 0.1, s * 0.2, s * 0.2, s * 0.05); ctx.fill();
    }
    body_scarf(ctx, { h, u, off }) {
      // Striped scarf round the neck with one hanging end.
      const neck = h * 0.88 + off, band = u * 0.24;
      ctx.fillStyle = this.material(ctx, u, '#71132a','#e34055','#9c123a','#ea5160','#79102e');
      ctx.beginPath(); ctx.roundRect(-u * 0.55, neck - band * 0.6, u * 1.1, band, band * 0.45); ctx.fill();
      ctx.beginPath(); ctx.moveTo(u * 0.12, neck); ctx.lineTo(u * 0.42, neck); ctx.lineTo(u * 0.5, neck + h * 1.05); ctx.lineTo(u * 0.22, neck + h * 1.08); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#f5f0e6'; ctx.lineWidth = Math.max(1.5, u * 0.045);
      for (const x of [-0.3, 0, 0.3]) { ctx.beginPath(); ctx.moveTo(u * x, neck - band * 0.6); ctx.lineTo(u * x, neck + band * 0.4); ctx.stroke(); }
      for (const t of [0.35, 0.7]) { ctx.beginPath(); ctx.moveTo(u * (0.12 + 0.03 * t * 3), neck + h * 1.05 * t); ctx.lineTo(u * (0.42 + 0.025 * t * 3), neck + h * 1.05 * t); ctx.stroke(); }
      ctx.strokeStyle = '#922b21'; ctx.lineWidth = Math.max(1, u * 0.02);
      for (let i = 0; i < 5; i++) { const x = u * (0.23 + i * 0.065); ctx.beginPath(); ctx.moveTo(x, neck + h * 1.07); ctx.lineTo(x, neck + h * 1.2); ctx.stroke(); }
    }
    body_medal(ctx, { h, u, off }) {
      const neck = h * 0.72 + off;
      ctx.strokeStyle = '#2463dc'; ctx.lineWidth = u * 0.1;
      ctx.beginPath(); ctx.moveTo(-u * 0.32, neck - h * 0.1); ctx.lineTo(0, neck + h * 0.38); ctx.lineTo(u * 0.32, neck - h * 0.1); ctx.stroke();
      ctx.fillStyle = this.material(ctx, u, '#a95a0c','#ffdc55','#fff9c1','#e59b16','#ffef8f','#bc6d07'); ctx.strokeStyle = '#b8860b'; ctx.lineWidth = u * 0.035;
      ctx.beginPath(); ctx.arc(0, neck + h * 0.56, u * 0.2, 0, TAU); ctx.fill(); ctx.stroke();
    }
    body_tie(ctx, { h, u, off }) {
      const neck = h * 0.9 + off;
      ctx.fillStyle = this.material(ctx, u, '#102d68','#438ae9','#2559b6','#0e2757');
      ctx.beginPath(); ctx.moveTo(-u * 0.1, neck); ctx.lineTo(u * 0.1, neck); ctx.lineTo(u * 0.07, neck + u * 0.18); ctx.lineTo(-u * 0.07, neck + u * 0.18); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-u * 0.07, neck + u * 0.18); ctx.lineTo(u * 0.07, neck + u * 0.18); ctx.lineTo(u * 0.17, neck + h * 1.05); ctx.lineTo(0, neck + h * 1.2); ctx.lineTo(-u * 0.17, neck + h * 1.05); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#174ea6'; ctx.lineWidth = Math.max(1.5, u * 0.04);
      for (const t of [0.35, 0.6, 0.85]) { ctx.beginPath(); ctx.moveTo(-u * 0.12, neck + h * t); ctx.lineTo(u * 0.1, neck + h * (t - 0.12)); ctx.stroke(); }
    }
    body_lei(ctx, { h, u, off }) {
      const neck = h * 0.85 + off, colors = ['#f28bb0', '#ffd25a', '#f26b5b', '#ffffff', '#c86dd7'];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12, a = Math.PI * (1 - t);
        const x = Math.cos(a) * u * 0.6, y = neck + Math.sin(a) * h * 0.55;
        const r = u * 0.11;
        ctx.fillStyle = colors[i % colors.length];
        for (let p = 0; p < 5; p++) { const pa = p / 5 * TAU; ctx.beginPath(); ctx.arc(x + Math.cos(pa) * r * 0.55, y + Math.sin(pa) * r * 0.55, r * 0.5, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#f2b705'; ctx.beginPath(); ctx.arc(x, y, r * 0.25, 0, TAU); ctx.fill();
      }
    }
    body_sash(ctx, { h, u, off }) {
      const neck = h * 0.85 + off;
      const x0 = -u * 0.65, y0 = neck - h * 0.05, x1 = u * 0.75, y1 = neck + h * 1.6, bw = u * 0.32;
      const angle = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0);
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(angle);
      ctx.fillStyle = this.material(ctx, u, '#9b102c','#e02346','#ff6861','#b01727'); ctx.fillRect(0, -bw / 2, len, bw);
      ctx.strokeStyle = '#f5d76e'; ctx.lineWidth = Math.max(1.5, bw * 0.08);
      ctx.beginPath(); ctx.moveTo(0, -bw * 0.38); ctx.lineTo(len, -bw * 0.38); ctx.moveTo(0, bw * 0.38); ctx.lineTo(len, bw * 0.38); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = `900 ${bw * 0.55}px ${self.I18n?.fontFamily || '"Microsoft JhengHei", sans-serif'}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      this.label(ctx, self.I18n ? I18n.t('今日主角') : '今日主角', len * 0.42, bw * 0.03);
      ctx.restore();
      ctx.fillStyle = this.material(ctx, u, '#a95a0c','#ffdc55','#fff9c1','#e59b16','#ffef8f','#bc6d07'); ctx.strokeStyle = '#b8860b'; ctx.lineWidth = Math.max(1, u * 0.02);
      ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = i % 2 ? u * 0.1 : u * 0.15; ctx.lineTo(x0 + u * 0.12 + Math.cos(a) * r, y0 + h * 0.15 + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // Feathered wings spreading from the shoulders. With cutout, the head and torso
    // area is left clear so the wings look like they come from behind.
    drawWings(ctx, geo, now, cutout) {
      if (window.CameraLook?.wings(this,ctx,geo,now,cutout)) return;
      const { cx, cy, w, h, angle } = geo, u = w * this.params.size, flap = Math.sin(now / 380) * 0.07;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
      if (cutout) {
        // Keep the head and the upper body clear.
        ctx.beginPath(); ctx.rect(-8 * u, -8 * u, 16 * u, 16 * u);
        ctx.ellipse(0, h * 0.02, w * 0.58, h * 0.68, 0, 0, TAU);
        ctx.ellipse(0, h * 2.45, w * 1.6, h * 1.95, 0, 0, TAU);
        ctx.clip('evenodd');
      }
      const L = u * 1.9;
      ctx.lineWidth = Math.max(1, u * 0.018); ctx.strokeStyle = '#b8c2cf';
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(side * w * 0.45, h * 1.05); ctx.scale(side, 1); ctx.rotate(-flap);
        // Long flight feathers fanning out, then two rows of shorter ones over them.
        for (const [count, len, from, to, fill] of [[7, 1, -1.25, -0.05, '#ffffff'], [6, 0.68, -1.15, -0.15, '#f7f9fc'], [5, 0.42, -1.05, -0.25, '#eef2f7']]) {
          for (let i = 0; i < count; i++) {
            const a = from + (to - from) * i / (count - 1), l = L * len * (1 - Math.abs(i - (count - 1) * 0.35) / count * 0.35);
            ctx.save(); ctx.rotate(a); ctx.translate(l * 0.5, 0);
            ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(0, 0, l * 0.52, l * 0.12, 0, 0, TAU); ctx.fill(); ctx.stroke();
            ctx.restore();
          }
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // ---- variety-show effects (around the head) ----
    fun_fire(ctx, { h, u, off, now, lift }) {
      const top = -h * 0.55 + off - lift;
      for (const [x, s, c] of [[-0.3, 0.75, '#f26b1d'], [0.3, 0.75, '#f26b1d'], [0, 1, '#f28c38'], [0, 0.6, '#ffd25a']]) {
        const flick = 1 + Math.sin(now / 90 + x * 10 + s * 5) * 0.08, fh = u * 0.9 * s * flick, fw = u * 0.32 * s;
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.moveTo(x * u - fw, top);
        ctx.quadraticCurveTo(x * u - fw * 1.1, top - fh * 0.5, x * u + Math.sin(now / 120 + x) * fw * 0.3, top - fh);
        ctx.quadraticCurveTo(x * u + fw * 1.1, top - fh * 0.5, x * u + fw, top);
        ctx.closePath(); ctx.fill();
      }
    }
    fun_cloud(ctx, { h, u, off, now, lift }) {
      const y = -h * 0.55 + off - u * 0.75 - lift;
      ctx.strokeStyle = 'rgba(120, 170, 230, 0.9)'; ctx.lineWidth = Math.max(1.5, u * 0.025);
      for (let i = 0; i < 7; i++) {
        const x = (-0.45 + i * 0.15) * u, t = ((now / 500 + i * 0.37) % 1);
        const yy = y + u * 0.15 + t * u * 0.55;
        ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x - u * 0.03, yy + u * 0.1); ctx.stroke();
      }
      ctx.fillStyle = this.material(ctx, u, '#3a435c','#8694b2','#454960');
      ctx.beginPath();
      ctx.arc(-0.32 * u, y, 0.22 * u, 0, TAU); ctx.arc(0, y - 0.1 * u, 0.3 * u, 0, TAU); ctx.arc(0.32 * u, y, 0.22 * u, 0, TAU);
      ctx.rect(-0.32 * u, y, 0.64 * u, 0.2 * u); ctx.fill();
      ctx.fillStyle=ctx.strokeStyle='#1c2237';ctx.lineWidth=u*.027;
      for(const side of [-1,1]){
        ctx.beginPath();ctx.arc(side*u*.105,y-u*.027,u*.026,0,TAU);ctx.fill();
        ctx.beginPath();ctx.moveTo(side*u*.18,y-u*.14);ctx.lineTo(side*u*.059,y-u*.068);ctx.stroke();
      }
      ctx.beginPath();ctx.moveTo(-u*.1,y+u*.1);ctx.quadraticCurveTo(0,y-u*.015,u*.1,y+u*.1);ctx.stroke();
    }
    orbit(ctx, { h, u, off, now }, draw) {
      const y = -h * 0.5 + off, n = 4;
      for (let i = 0; i < n; i++) {
        const a = now / 600 + i / n * TAU;
        ctx.save(); ctx.globalAlpha *= Math.sin(a)<0 ? .45 : 1; draw(Math.cos(a) * u * 0.7, y + Math.sin(a) * u * 0.16, 0.75 + 0.25 * Math.sin(a)); ctx.restore();
      }
    }
    fun_dizzy(ctx, g) {
      ctx.fillStyle = '#f2c94c'; ctx.strokeStyle = '#b8860b'; ctx.lineWidth = Math.max(1, g.u * 0.015);
      this.orbit(ctx, g, (x, y, s) => { ctx.beginPath(); star(ctx, x, y, g.u * 0.13 * s); ctx.fill(); ctx.stroke(); });
    }
    fun_heartring(ctx, g) {
      ctx.fillStyle = '#e5457a';
      this.orbit(ctx, g, (x, y, s) => { ctx.beginPath(); heart(ctx, x, y, g.u * 0.25 * s); ctx.fill(); });
    }
    fun_bulb(ctx, { h, u, off, now, lift }) {
      const y = -h * 0.55 + off - u * 0.7 - lift, glow = 0.6 + 0.4 * Math.abs(Math.sin(now / 300));
      ctx.save(); ctx.shadowColor = '#fff3a0'; ctx.shadowBlur = u * 0.4 * glow;
      ctx.fillStyle = '#ffd94a';
      ctx.beginPath(); ctx.arc(0, y, u * 0.25, Math.PI * 0.8, Math.PI * 2.2); ctx.lineTo(u * 0.12, y + u * 0.33); ctx.lineTo(-u * 0.12, y + u * 0.33); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#8a96a8'; ctx.fillRect(-u * 0.12, y + u * 0.33, u * 0.24, u * 0.12);
      ctx.strokeStyle = `rgba(242, 183, 5, ${glow})`; ctx.lineWidth = Math.max(2, u * 0.035);
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (1.05 + i * 0.15);
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * u * 0.36, y + Math.sin(a) * u * 0.36); ctx.lineTo(Math.cos(a) * u * 0.5, y + Math.sin(a) * u * 0.5); ctx.stroke();
      }
    }
    fun_steam(ctx, { h, u, off, now, lift }) {
      const top = -h * 0.45 + off - lift * 0.5;
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const t = ((now / 900) + i / 3) % 1;
        const x = side * (0.35 + t * 0.25) * u, y = top - t * u * 0.9, r = u * (0.1 + t * 0.15);
        ctx.fillStyle = `rgba(225, 230, 236, ${0.85 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.arc(x + r * 0.7, y + r * 0.2, r * 0.7, 0, TAU); ctx.fill();
      }
      // Anger mark.
      ctx.strokeStyle = '#d8342c'; ctx.lineWidth = Math.max(2, u * 0.05);
      const ax = u * 0.45, ay = top + u * 0.15, s = u * 0.09;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath(); ctx.moveTo(ax + dx * s * 0.4, ay + dy * s * 1.4); ctx.quadraticCurveTo(ax + dx * s * 0.4, ay + dy * s * 0.4, ax + dx * s * 1.4, ay + dy * s * 0.4); ctx.stroke();
      }
    }
    async close() { this.stop(); await this.tracker.close(); }
  }

  window.CameraAR = { ARLayer, FaceTracker, ITEMS, AREA_OF };
})();
