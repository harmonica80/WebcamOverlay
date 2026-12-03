// Renders the real camera window with a still picture as the camera, applies each
// camera effect and AR set, and saves screenshots to release/effects-qa.
// Usage: npx electron scripts/verify-effects-electron.js <portrait.png> [--matte]
// --matte additionally checks AR on a removed background (needs WEBCAM_QA_CPU=1 without a GPU).
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '..'), source = path.join(root, 'src');
const out = path.join(root, 'release/effects-qa');
const picture = process.argv.find(arg => /\.(png|jpe?g|webp)$/i.test(arg));
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', path.join(out, 'electron-profile'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const timeout = setTimeout(() => { console.error('QA timeout'); app.exit(1); }, 420000);

app.whenReady().then(async () => {
  const htmlPath = path.join(source, '.qa-effects.html');
  try {
    if (!picture) throw new Error('Pass a portrait picture.');
    const setup = `<base href="${pathToFileURL(source + path.sep).href}"><script>
      window.MATTE_ALLOW_CPU=${process.env.WEBCAM_QA_CPU === '1'};
      const handlers={};
      const input=document.createElement('canvas');input.width=640;input.height=360;const ictx=input.getContext('2d');
      const img=new Image();img.src=${JSON.stringify(pathToFileURL(path.resolve(picture)).href)};
      const ready=img.decode().then(()=>{const paint=()=>{ictx.fillStyle='#b9c3cf';ictx.fillRect(0,0,640,360);const h=290,w=img.width/img.height*h;ictx.drawImage(img,(640-w)/2,70,w,h);};paint();setInterval(paint,100);});
      window.desktop={onSourceChanged:f=>handlers.source=f,onVisibilityChanged:f=>handlers.visible=f,onOptionsChanged:f=>handlers.options=f,onFxApply:f=>handlers.fx=f,getFxState:async()=>({effects:[],ar:[]}),loadDecoration:async()=>({ok:false}),reportOverlayHealth:()=>{},reportMatting:d=>console.log('matting '+JSON.stringify(d)),
        getState:async()=>{await ready;return {sources:['fixture',''],sourceNames:['fixture',''],displayMode:1,activeSingleSource:0,video:{background:'original'},appearance:{borderWidth:0,shadow:false,shape:'square'}};}};
      navigator.mediaDevices.getUserMedia=async()=>{await ready;return input.captureStream(30);};
    </script>`;
    fs.writeFileSync(htmlPath, fs.readFileSync(path.join(source, 'overlay.html'), 'utf8').replace('<head>', '<head>' + setup));
    const win = new BrowserWindow({ show: true, width: 668, height: 388, frame: false, transparent: false, backgroundColor: '#808080', webPreferences: { backgroundThrottling: false } });
    const log = path.join(out, 'console.txt'); fs.writeFileSync(log, '');
    win.webContents.on('console-message', e => fs.appendFileSync(log, `[${e.level}] ${e.message}\n`));
    await win.loadFile(htmlPath);
    const js = code => win.webContents.executeJavaScript(code);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 100 && !(await js('!!stream && video.readyState>=2')); i++) await wait(100);
    const shot = async name => fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    const results = {};
    const params = { size: 100, offset: 0, bigScale: 1.6 };
    const apply = (effects, ar = []) => js(`handlers.fx(${JSON.stringify({ effects: effects.map(id => ({ id, remaining: 5000 })), ar: ar.map(id => ({ id, remaining: -1 })), params })})`);
    const EFFECTS = await js('CameraEffects.EFFECTS');
    for (const name of (process.env.QA_ONLY_AR ? [] : EFFECTS)) {
      await apply([name]);
      // Storm flashes, the crow, fireworks and question marks come in after a short delay.
      await wait({ crow: 1500, storm: 330, fireworks: 700, question: 1000, countdown: 1300, awkward: 700 }[name] || 900);
      await shot('effect-' + name);
      results[name] = await js(`({active:effectsLayer.has(${JSON.stringify(name)}),filter:video.style.filter,transform:video.style.transform})`);
      await apply([]); await wait(800);
    }
    await js(`handlers.fx({effects:[{id:'rain',remaining:1000}],ar:[],params:${JSON.stringify(params)}})`);
    await wait(1600);
    results.expired = await js('effectsLayer.isActive');
    const items = await js('CameraAR.ITEMS');
    const arSets = items.head.map((head, i) => [`ar-${i + 1}`, [head, items.face[i % items.face.length], items.body.filter(id => id !== 'wings')[i % 6], items.fun.filter(id => id !== 'bighead')[i % 6]]]);
    arSets.push(['ar-bighead', ['party', 'bighead']], ['ar-wings-cutout', ['wings', 'halo']]);
    for (const [name, ar] of (process.env.QA_ONLY_AR ? arSets.slice(-2) : arSets)) {
      await apply([], ar);
      await wait(2200);
      await shot(name);
      results[name] = await js(`({items:[...arLayer.items.keys()],face:arLayer.face&&{score:+arLayer.face.score.toFixed(2),cx:Math.round(arLayer.face.cx),cy:Math.round(arLayer.face.cy),w:Math.round(arLayer.face.w)}})`);
    }
    await apply(['snow'], ['party', 'bighead']);
    await wait(900); await shot('combo-snow-bighead');
    if (process.argv.includes('--matte')) {
      await js(`handlers.options({appearance:{borderWidth:0,shadow:false},video:{background:'virtual',virtualType:'solid',backgroundColor:'#7bb7e8',matteQuality:'quality'}})`);
      for (let i = 0; i < 300 && (await js('canvas.style.display')) !== 'block'; i++) await wait(100);
      await apply([], ['wings', 'halo']); await wait(6000); await shot('matte-wings');
    }
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results));
    const missing = (process.env.QA_ONLY_AR ? arSets.slice(-2) : arSets).filter(([name]) => !results[name].face).map(([name]) => name);
    const inactive = (process.env.QA_ONLY_AR ? [] : EFFECTS).filter(name => !results[name].active);
    if (inactive.length) throw new Error(`effects not running: ${inactive.join(', ')}`);
    if (missing.length || results.expired) throw new Error(`AR face missing: ${missing.join(', ')}; expired effect still active: ${results.expired}`);
    clearTimeout(timeout); fs.unlinkSync(htmlPath); app.exit(0);
  } catch (error) {
    console.error(error); try { fs.unlinkSync(htmlPath); } catch {}
    app.exit(1);
  }
});
