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
    'speed', 'awkward', 'shake', 'countdown', 'question', 'clap', 'like', 'koi', 'sun', 'breeze', 'guest', 'ghost', 'tear', 'rainbow'
  ];
  // Effects that end by themselves: main gives them this many seconds at most.
  const ONE_SHOT = { countdown: 4, crow: 3.6, clap: 4.1, like: 2.6, koi: 4.6, guest: 4.5, ghost: 3.5, tear: 3.5 };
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
      if (k('bw')) parts.push(`grayscale(${f(k('bw'))}) contrast(${f(1+.13*k('bw'))})`);
      if (k('sepia')) parts.push(`sepia(${f(0.82 * k('sepia'))}) saturate(${f(1 + 0.15 * k('sepia'))})`);
      if (k('film')) parts.push(`sepia(${f(0.85 * k('film'))}) contrast(${f(1 + 0.12 * k('film'))})`);
      if (k('vhs')) parts.push(`saturate(${f(1 + 0.5 * k('vhs'))}) contrast(${f(1 + 0.1 * k('vhs'))}) hue-rotate(${f(-8 * k('vhs'))}deg)`);
      if (k('night')) { const n = k('night'); parts.push(`grayscale(${f(n)}) brightness(${f(1 - 0.25 * n)}) contrast(${f(1 + 0.36 * n)}) sepia(${f(n)}) hue-rotate(${f(77 * n)}deg) saturate(${f(1 + 2.45 * n)}) brightness(${f(1-.34*n)})`); }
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
    draw_film(ctx, w, h, now) {
      const gap=h*.12;
      for (const x of [0,w*.956]) {
        ctx.fillStyle='#271912ab';ctx.fillRect(x,0,w*.044,h);
        ctx.fillStyle='#fff4c8c0';
        for(let y=now*.03%gap-gap;y<h;y+=gap){
          ctx.beginPath();ctx.roundRect(x+w*.009,y,w*.026,gap*.5,2);ctx.fill();
        }
      }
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
    draw_night(ctx, w, h, now, st) {
      // Render the soft, overlapping binocular vignette only on resize.
      if (!st.mask) {
        const mask = st.mask = document.createElement('canvas');
        mask.width = Math.min(640,w); mask.height = Math.min(360,h);
        const m = mask.getContext('2d'), data=m.createImageData(mask.width,mask.height);
        for(let j=0;j<mask.height;j++) for(let i=0;i<mask.width;i++){
          const x=Math.abs((i+.5)/mask.width-.5), y=(j+.5)/mask.height-.5;
          const r=Math.hypot((x-.199)/.307,y/.53);
          const a=Math.max(0,Math.min(1,(r-.82)/.20)), p=(j*mask.width+i)*4;
          data.data[p+1]=9; data.data[p+3]=Math.round(255*(.12*r*r+.92*a*a*(3-2*a)));
        }
        m.putImageData(data,0,0);
        const noise=st.noise=document.createElement('canvas');
        noise.width=noise.height=128;
        const nc=noise.getContext('2d'), grain=nc.createImageData(128,128);
        for(let p=0;p<grain.data.length;p+=4){
          grain.data[p+1]=Math.random()>.48?255:0;grain.data[p+3]=Math.random()*37;
        }
        nc.putImageData(grain,0,0);
        st.pattern=ctx.createPattern(noise,'repeat');
      }
      ctx.save();ctx.translate(-Math.floor(now/55)*17%128,-Math.floor(now/55)*31%128);
      ctx.fillStyle=st.pattern;ctx.fillRect(0,0,w+128,h+128);ctx.restore();
      ctx.drawImage(st.mask,0,0,w,h);
      const unit=Math.min(w,h);
      ctx.strokeStyle='#bcffb08c';ctx.lineWidth=Math.max(.7,unit/420);ctx.beginPath();
      for(const d of [-1,1]){
        const x=w*(.5+d*.475);
        ctx.moveTo(x,.34*h);ctx.lineTo(x,.66*h);
        for(let n=0;n<=16;n++){
          const y=h*(.34+.02*n);ctx.moveTo(x,y);ctx.lineTo(x-d*unit*(n%4?.017:.041),y);
        }
      }
      ctx.moveTo(w*.4,h*.96);ctx.lineTo(w*.6,h*.96);
      for(let n=0;n<=20;n++){
        const x=w*(.4+.01*n);ctx.moveTo(x,h*.96);ctx.lineTo(x,h*.96-unit*(n%5?.018:.05));
      }
      ctx.stroke();
    }
    draw_pixel(ctx, w, h, now, st, k) {
      const { source } = this.getSource();
      const sw = source?.videoWidth || source?.width, sh = source?.videoHeight || source?.height;
      if (!sw || !sh) return;
      const unit = Math.min(w,h) / (25+46*(1-k));
      const bw = Math.max(1,Math.round(w/unit)), bh = Math.max(1,Math.round(h/unit));
      if (this.small.width !== bw || this.small.height !== bh) { this.small.width = bw; this.small.height = bh; }
      // Same mapping as object-fit: cover.
      const scale = Math.max(bw / sw, bh / sh), dw = sw * scale, dh = sh * scale;
      this.smallCtx.clearRect(0, 0, bw, bh);
      this.smallCtx.drawImage(source, (bw - dw) / 2, (bh - dh) / 2, dw, dh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.small, 0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
    }
    draw_spot(ctx, w, h, now, st) {
      if(!st.beam){
        const sheet=st.beam=document.createElement('canvas');
        sheet.width=420;sheet.height=240;
        const m=sheet.getContext('2d'), data=m.createImageData(420,240);
        for(let j=0;j<240;j++)for(let i=0;i<420;i++){
          const x=(i-210)/420, y=j/240, slope=x/(.36+y), d=Math.abs(slope);
          const edge=Math.min(1,Math.max(0,(d-.22)/.21));
          const outside=edge*edge*(3-2*edge);
          const shaft=.66+.15*Math.sin(slope*89)+.12*Math.sin(slope*212)+.07*Math.sin(slope*357);
          const mid=Math.exp(-x*x*55-(y-.43)**2*12);
          const amber=(1-outside)*(.16+.52*shaft)*(1-y*.88)*(1-.89*mid);
          const shade=outside*(.74-.21*y), opacity=amber+shade;
          const p=(j*420+i)*4;
          data.data[p]=(255*amber+17*shade)/opacity;
          data.data[p+1]=(196*amber+12*shade)/opacity;
          data.data[p+2]=(101*amber+15*shade)/opacity;
          data.data[p+3]=255*opacity;
        }
        m.putImageData(data,0,0);
        st.dust=Array.from({length:86},()=>({a:rand(-.32,.32),f:Math.random(),v:rand(.014,.086),r:rand(.0016,.006)}));
      }
      ctx.drawImage(st.beam,0,0,w,h);
      const light=ctx.createRadialGradient(w*.5,-h*.1,0,w*.5,-h*.1,h*.46);
      light.addColorStop(0,'#fffadce0');light.addColorStop(1,'#ffe4a000');
      ctx.fillStyle=light;ctx.fillRect(0,0,w,h*.4);
      for(const p of st.dust){
        const y=(p.f+now*.001*p.v)%1, x=.5+p.a*(.36+y)+Math.sin(now*.001+p.f*30)*.014;
        if(Math.abs(x-.5)<.118 && y>.21 && y<.75) continue;
        const a=.56+.4*Math.sin(p.a*49+now*.002);
        ctx.fillStyle='rgba(255,234,162,'+a+')';
        ctx.beginPath();ctx.arc(x*w,y*h,p.r*h,0,TAU);ctx.fill();
      }
    }
    // ---- weather ----
    draw_rain(ctx, w, h, now, st) {
      for(let i=0;i<24;i++){
        const x=w*(.5+.47*Math.cos(i*3.182)), y=h*((now*.00006*(i%4+1)+.617*i)%1);
        const r=Math.min(w,h)*(.005+.003*(i%4));
        ctx.fillStyle='#6ba7d742';ctx.strokeStyle='#defaff7a';ctx.lineWidth=r*.18;
        ctx.beginPath();ctx.ellipse(x,y,r,r*1.55,0,0,TAU);ctx.fill();ctx.stroke();
        ctx.fillStyle='#ffffffcc';ctx.beginPath();ctx.arc(x-r*.35,y-r*.72,r*.31,0,TAU);ctx.fill();
      }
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
      for(let i=0;i<16;i++){
        const x=w*(.5+.48*Math.cos(i*3.6+now/3300)),y=h*((now*.00026+i*.618)%1),r=Math.min(w,h)*.045;
        const g=ctx.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,'#fffefdba');g.addColorStop(1,'#f2faff00');
        ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
      }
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
    makeBolt(w,h) {
      // Generate a continuous leader and thinner branches in the upper left.
      const layer=document.createElement('canvas');
      layer.width=Math.min(w,1200);layer.height=Math.min(h,720);
      const c=layer.getContext('2d'), W=layer.width, H=layer.height;
      const start=rand(.178,.26);
      const flash=c.createRadialGradient(start*W,0,0,start*W,0,.58*H);
      flash.addColorStop(0,'#e0ecff');flash.addColorStop(.22,'#709dffd0');
      flash.addColorStop(.65,'#446aff5a');flash.addColorStop(1,'#2b46fb00');
      c.fillStyle=flash;c.fillRect(0,0,W,H);
      const branch=(x,y,ex,ey,depth)=>{
        const path=new Path2D();path.moveTo(x*W,y*H);
        const count=depth===2?58:depth===1?20:9;
        let drift=0;
        for(let i=1;i<=count;i++){
          const f=i/count;
          drift=drift*.84+rand(-.01,.01)*(depth===2?1:.56);
          const px=x+(ex-x)*f+drift,py=y+(ey-y)*f+rand(-.007,.007);
          path.lineTo(px*W,py*H);
          if(depth>0 && i%(depth===2?9:11)===0){
            const side=Math.random()>.5?-1:1;
            branch(px,py,Math.min(.365,px+side*rand(.035,.083)*depth),py+rand(.048,.16)*depth,depth-1);
          }
        }
        c.lineJoin=c.lineCap='round';
        const width=(depth===2?.007:depth===1?.0029:.0012)*H;
        for(const [scale,color] of [[7,'#386fff20'],[3,'#649bff70'],[1,'#eaf6ff']]){
          c.shadowColor='#5a8cff';c.shadowBlur=scale*width;c.strokeStyle=color;
          c.lineWidth=Math.max(.45,width*scale);c.stroke(path);
        }
      };
      branch(start,-.01,rand(.07,.16),rand(.58,.78),2);
      return layer;
    }
    draw_storm(ctx,w,h,now,st,k,age,item){
      st.nextFlash??=now+180;
      if(now>=st.nextFlash && now<item.until-350){
        st.flashAt=now;st.bolt=this.makeBolt(w,h);this.onEvent('storm','flash');
        st.nextFlash=now+rand(2100,3200);
      }
      const fog=ctx.createRadialGradient(w*.51,h*.44,h*.08,w*.51,h*.44,Math.max(w,h)*.69);
      fog.addColorStop(0,'#0a215323');fog.addColorStop(.5,'#071d578c');fog.addColorStop(1,'#041338df');
      ctx.fillStyle=fog;ctx.fillRect(0,0,w,h);
      const rain=st.streaks??=Array.from({length:96},()=>[Math.random(),Math.random(),rand(.42,1.35)]);
      ctx.lineWidth=Math.max(.55,h/730);ctx.strokeStyle='#a9cfff4a';ctx.beginPath();
      for(const [x,y,v] of rain){
        const f=(y+age*.001*v)%1.15,X=(x-.08)*w+f*.17*h,Y=f*h;
        if(Math.abs(X/w-.5)<.16&&Y<h*.72)continue;
        ctx.moveTo(X,Y);ctx.lineTo(X-h*.013*v,Y-h*.075*v);
      }
      ctx.stroke();
      if(st.bolt){
        const elapsed=now-st.flashAt;
        if(elapsed<990){
          ctx.save();ctx.globalAlpha*=Math.min(1,(990-elapsed)/600);
          ctx.drawImage(st.bolt,0,0,w,h);ctx.restore();
        }
      }
    }
    draw_fog(ctx, w, h, now, st) {
      const blobs = st.blobs ||= Array.from({ length: 9 }, (_, i) => ({ x: rand(-0.2, 1.2), y: rand(0.65, 1.12), r: rand(0.25, 0.45), speed: rand(0.006, 0.016) * (i % 2 ? 1 : -1), a: rand(0.35, 0.6) }));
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
        ctx.fillStyle = ctx.createLinearGradient(0,-p.s,0,p.s); ctx.fillStyle.addColorStop(0,"#fff7fa");ctx.fillStyle.addColorStop(1,p.c);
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
        ctx.fillStyle = ctx.createLinearGradient(0,-l.s,0,l.s);ctx.fillStyle.addColorStop(0,"#ffcd54");ctx.fillStyle.addColorStop(1,l.c);
        ctx.beginPath(); ctx.moveTo(0, -l.s);
        ctx.bezierCurveTo(l.s * 0.7, -l.s * 0.6, l.s * 0.6, l.s * 0.5, 0, l.s);
        ctx.bezierCurveTo(-l.s * 0.6, l.s * 0.5, -l.s * 0.7, -l.s * 0.6, 0, -l.s); ctx.fill();
        ctx.strokeStyle = 'rgba(80, 40, 10, 0.55)'; ctx.lineWidth = Math.max(1, l.s * 0.08);
        ctx.beginPath(); ctx.moveTo(0, -l.s * 0.9); ctx.lineTo(0, l.s * 1.25); ctx.stroke();
        ctx.restore();
      }
    }

    // ---- animations ----
    draw_hearts(ctx, w, h, now, st, k) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: (Math.random()<.5?rand(.08,.31):rand(.69,.92)) * w, y: first ? rand(0.16, 1.1) * h : h + rand(0.02, 0.2) * h, s: rand(0.07, 0.18) * s0, vy: rand(0.0025, 0.005) * h, phase: rand(0, TAU), c: pick(['#e5457a', '#ff6b9a', '#ff8fb1', '#d62f63']) });
      const hearts = this.fallers(st, w, h, 14, make);
      for (let i = 0; i < hearts.length; i++) {
        const p = hearts[i];
        p.y -= p.vy;
        const x = p.x + Math.sin(now / 500 + p.phase) * p.s * 0.5;
        if (p.y < -p.s) hearts[i] = make(false);
        const fade = Math.min(1, Math.max(0, (p.y / h - 0.05) / 0.35));
        ctx.globalAlpha = fade * k;
        const jelly=ctx.createRadialGradient(x,p.y,0,x,p.y,p.s*.55);
        jelly.addColorStop(0,p.c+'50'); jelly.addColorStop(.8,p.c); jelly.addColorStop(1,'#ffe2ee');
        ctx.fillStyle = jelly;ctx.save();ctx.shadowColor=p.c;ctx.shadowBlur=p.s*.21;
        ctx.beginPath();heartPath(ctx,x,p.y,p.s);ctx.fill();ctx.strokeStyle='#ffcedccc';ctx.lineWidth=p.s*.025;ctx.stroke();ctx.restore();
        ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(x - p.s * 0.22, p.y - p.s * 0.22, p.s * 0.1, p.s * 0.06, -0.6, 0, TAU); ctx.fill();
      }
    }
    draw_confetti(ctx, w, h, now, st) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: rand(0, 1) * w, y: first ? rand(-h, 0.2 * h) : rand(-0.2, -0.02) * h, s: rand(0.025, 0.04) * s0, vy: rand(0.003, 0.006) * h, vx: rand(-0.001, 0.001) * w, rot: rand(0, TAU), vr: rand(-0.15, 0.15), phase: rand(0, TAU), c: pick(['#2463dc', '#f28c38', '#e5457a', '#ffd25a', '#2bb673', '#8e5bd8']) });
      for(let i=0;i<5;i++){
        const y=h*((now/3500+i*.37)%1.6-.57), x=w*[.08,.24,.73,.91,.8][i];
        const ribbon=ctx.createLinearGradient(x-.06*s0,0,x+.06*s0,0);
        const hue=['#cc3b56','#f8a409','#2d74ed','#e53d66','#ebb026'][i];
        [hue,'#fffbd8',hue,'#fff6ca',hue].forEach((color,j)=>ribbon.addColorStop(j/4,color));
        ctx.strokeStyle=ribbon;ctx.lineWidth=.026*s0;ctx.beginPath();
        for(let j=0;j<56;j++){
          const a=j*.27+now*.003+i;
          ctx.lineTo(x+.052*s0*Math.cos(a),y+s0*(j*.009+.028*Math.sin(a)));
        }
        ctx.stroke();
      }
      const bits = this.fallers(st, w, h, Math.round(w * h / 6000) + 60, make);
      for (let i = 0; i < bits.length; i++) {
        const b = bits[i];
        b.x += b.vx + Math.sin(now / 300 + b.phase) * b.s * 0.15; b.y += b.vy; b.rot += b.vr;
        if (b.y > h + b.s * 2) bits[i] = make(false);
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.scale(1, Math.cos(now / 160 + b.phase));
        ctx.fillStyle = Math.cos(now/160 + b.phase)>.88 ? '#ffe683' : b.c; ctx.fillRect(-b.s / 2, -b.s * 0.3, b.s, b.s * 0.6);
        ctx.restore();
      }
    }
    draw_fireworks(ctx, w, h, now, st) {
      st.bursts ||= []; st.next ??= now;
      if (now >= st.next) {
        const hue = Math.round(rand(0, 360)), x = (Math.random()<.5?rand(.1,.32):rand(.68,.90)) * w, y = rand(0.12, 0.45) * h, speed = rand(0.004, 0.007) * Math.min(w, h);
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
          const x = b.x + p.vx * t, y = b.y + p.vy * t + 0.000057 * h * t * t;
          ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=r*.58;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-p.vx*6,y-p.vy*6-h*.00068*t);ctx.stroke();
          ctx.beginPath(); ctx.arc(x, y, r*.72, 0, TAU); ctx.fill();
        }
        if (now - b.start < 120) { ctx.fillStyle = `hsla(${b.hue}, 100%, 90%, 0.7)`; ctx.beginPath(); ctx.arc(b.x, b.y, r * 6, 0, TAU); ctx.fill(); }
      }
      ctx.restore();
    }
    draw_bubbles(ctx, w, h, now, st) {
      const s0 = Math.min(w, h);
      const make = first => ({ x: (Math.random()<.5?rand(.04,.31):rand(.69,.96))*w, y: first ? rand(0.12, 1.2) * h : h + rand(0.02, 0.2) * h, r: rand(0.02, 0.107) * s0, vy: rand(0.002, 0.004) * h, phase: rand(0, TAU) });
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
        const rim=ctx.createLinearGradient(x-b.r,b.y-b.r,x+b.r,b.y+b.r);
        ['#fefeff','#ffacf4','#8fffff','#ffeeb0'].forEach((v,i)=>rim.addColorStop(i/3,v));
        ctx.strokeStyle=rim; ctx.stroke();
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
      // Clusters of white tapered strokes. The hairline shadow keeps them
      // readable on a white wall without turning the points into black lines.
      const s=Math.min(w,h);
      if(!st.lines)st.lines=Array.from({length:35},(_,i)=>({
        a:(i+Math.random()*.85)*TAU/35, phase:rand(0,TAU), len:rand(.18,.52),
        strokes:Array.from({length:Math.floor(rand(2,6))},()=>[rand(-.048,.048),rand(.54,1.2),rand(.002,.01)])
      }));
      ctx.save();ctx.translate(w*.5,h*.48);
      ctx.fillStyle='rgba(255,255,255,.96)';ctx.strokeStyle='rgba(12,21,43,.40)';
      ctx.lineWidth=Math.max(.65,s*.0024);ctx.lineJoin='round';
      ctx.beginPath();
      for(const group of st.lines){
        const reach=group.len*(.88+.12*Math.sin(now/72+group.phase));
        for(const [offset,scale,width] of group.strokes){
          const a=group.a+offset, x=Math.cos(a)*w*.53, y=Math.sin(a)*h*.56;
          const r=1/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
          const dx=Math.sin(a)*width*s, dy=Math.cos(a)*width*s;
          ctx.moveTo(x*r-dx,y*r+dy);ctx.lineTo(x*r+dx,y*r-dy);
          ctx.lineTo(x*r*(1-reach*scale),y*r*(1-reach*scale));ctx.closePath();
        }
      }
      ctx.stroke();ctx.fill();ctx.restore();
    }
    draw_awkward(ctx, w, h, now, st, k, age) {
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.45);
      g.addColorStop(0, 'rgba(78, 36, 143, 0.64)'); g.addColorStop(1, 'rgba(50, 70, 140, 0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.45);
      const drop = Math.min(1, age / 450), s = Math.min(w, h);
      ctx.save();ctx.translate(w*.68,h*(.14+.26*Math.min(1,age/1800)));ctx.scale(s*.034,s*.034);
      ctx.beginPath();ctx.moveTo(0,-1.7);ctx.bezierCurveTo(-3,2,3,2,0,-1.7);
      ctx.lineWidth=.18;ctx.strokeStyle='white';ctx.stroke();ctx.fillStyle='#4fc3ff';ctx.fill();ctx.restore();
      for(let i=0;i<42;i++){
        const x=w*(i+.4)/42, length=h*drop*(.12+.28*Math.abs(Math.sin(i*1.29)));
        const shade=ctx.createLinearGradient(0,0,0,length);
        shade.addColorStop(0,'#160b31f0');shade.addColorStop(1,'#38144c00');
        ctx.fillStyle=shade;ctx.fillRect(x,0,s*(.004+.018*Math.cos(i*8)**2),length);
      }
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
      const label = step < 3 ? String(3 - step) : (self.I18n ? I18n.t('開始！') : '開始！');
      ctx.fillStyle = `rgba(10, 15, 30, ${step < 3 ? 0.12 : 0.2 * (1 - t)})`; ctx.fillRect(0, 0, w, h);
      const pop = step < 3 ? 1.18 - 0.18 * Math.min(1, t * 3) : 1 + 0.15 * t;
      const alpha = step < 3 ? (t < 0.8 ? 1 : (1 - t) / 0.2) : 1 - t;
      this.upright(ctx, w, () => {
        const size = Math.min(w, h) * (step < 3 ? Math.min(.44,w/h*.265) : 0.15) * pop;
        ctx.save(); ctx.globalAlpha *= Math.max(0, alpha);
        ctx.font = `900 ${size}px ${self.I18n?.fontFamily || '"Microsoft JhengHei", "Segoe UI", sans-serif'}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.08; ctx.strokeStyle = '#162447'; const x=step<3?w*.215:w*.5, y=step<3?h*.43:h*.75;
        if (step<3) {
          ctx.save(); ctx.translate(x,y);
          for(let i=0;i<36;i++){
            ctx.rotate(TAU/36);ctx.fillStyle=i/36<t?'#ffffff52':'#ffdc58';
            ctx.fillRect(-size*.022,-size*.66,size*.044,size*.085);
          }
          ctx.restore();
        }
        ctx.shadowColor='#152455';ctx.shadowOffsetY=size*.052;ctx.strokeText(label,x,y);
        const gold=ctx.createLinearGradient(0,y-size*.38,0,y+size*.38);
        gold.addColorStop(0,'#fffbd1');gold.addColorStop(.55,'#ffe655');gold.addColorStop(1,'#ff9316');
        ctx.fillStyle=gold;ctx.fillText(label,x,y);
        ctx.restore();
      });
    }
    draw_question(ctx, w, h, now, st) {
      st.marks ||= []; st.next ??= now;
      if (now >= st.next) {
        st.marks.push({ x: Math.random()<.5 ? rand(.11,.28) : rand(.72,.89), y: rand(.2,.46), s: rand(0.16, 0.24), born: now, tilt: rand(-0.35, 0.35) }); this.onEvent('question', 'pop');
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
          ctx.shadowColor='#9f4007'; ctx.shadowOffsetY=size*.048; ctx.fillStyle = '#ffab12'; ctx.fillText('?', 0, 0);
          ctx.restore();
        }
      });
    }
  }

  window.CameraEffects = { EffectsLayer, EFFECTS, ONE_SHOT };
})();
