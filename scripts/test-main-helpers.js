// Source swapping must keep each device's resolution with the device.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const {test}=require('node:test');
const source=fs.readFileSync(path.join(__dirname,'../src/main.js'),'utf8');
function load(displayMode){
  const c={config:{sources:['cam-a','cam-b'],sourceNames:['A','B'],sourceResolutions:['1920x1080','auto']},displayMode,activeSingleSource:0,refreshed:0};
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function swapSources()'),source.indexOf('function sendToOverlays(')),c);
  vm.runInContext('refreshOverlays=()=>refreshed++',c);
  return c;
}
test('dual view swaps device, name and resolution together',()=>{
  const c=load(2);vm.runInContext('swapSources()',c);
  assert.deepEqual(c.config.sources,['cam-b','cam-a']);assert.deepEqual(c.config.sourceNames,['B','A']);
  assert.deepEqual(c.config.sourceResolutions,['auto','1920x1080']);assert.equal(c.refreshed,1);
});
test('single view toggles the visible source without touching saved slots',()=>{
  const c=load(1);vm.runInContext('swapSources()',c);
  assert.equal(c.activeSingleSource,1);assert.deepEqual(c.config.sources,['cam-a','cam-b']);
});
test('hidden mode does not reorder sources',()=>{
  const c=load(0);vm.runInContext('swapSources()',c);assert.deepEqual(c.config.sources,['cam-a','cam-b']);
});
test('settings are written through a temporary file',()=>{
  const writes=[],renames=[];const c={fs:{writeFileSync:(p,t)=>writes.push(p),renameSync:(a,b)=>renames.push([a,b])}};vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('function writeFileAtomic('),source.indexOf('function loadConfig(')),c);
  vm.runInContext("writeFileAtomic('/d/settings.json','{}')",c);
  assert.deepEqual(writes,['/d/settings.json.tmp']);assert.deepEqual(renames,[['/d/settings.json.tmp','/d/settings.json']]);
});
test('model output check detects invalid values that would blank the matte',()=>{
  const c={window:{},document:{baseURI:'file:///app/'},URL,Float32Array,Uint16Array,Uint32Array,Math,Number};vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/matte-engines.js'),'utf8'),c);
  const {outputStats}=c.window.Matting;
  const good=new Float32Array(1300).fill(.5);const ok=outputStats(good,good);assert.equal(ok.nonFinite,0);assert.equal(ok.alphaMean,.5);
  const bad=new Float32Array(1300).fill(NaN);assert.ok(outputStats(good,bad).nonFinite>0);assert.ok(outputStats(bad).nonFinite>0);
});

function loadEffects(displayMode,activeSingleSource=0){
  const sent=[[],[]],settings=[],timers=[];
  const c={defaults:{sound:{enabled:true,volume:60}},config:{},displayMode,activeSingleSource,Date,Math,Number,Array,Object,String,Infinity,
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout:()=>{},
    overlays:[0,1].map(i=>({isDestroyed:()=>false,webContents:{send:(ch,data)=>sent[i].push(data)}})),
    settingsWindow:{isDestroyed:()=>false,webContents:{send:(ch,data)=>settings.push(data)}},effectsPanelWindow:null};
  c.sendToOverlays=(channel,dataForIndex)=>c.overlays.forEach((win,index)=>win.webContents.send(channel,dataForIndex(index)));
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('const EFFECT_IDS ='),source.indexOf('function overlayIndexForSource(')),c);
  const run=code=>vm.runInContext(code,c);
  return {c,run,sent,settings,timers};
}
const ids=list=>Array.from(list,e=>e.id);const J=x=>JSON.parse(JSON.stringify(x));
test('an effect toggled on one camera reaches only the window showing that camera',()=>{
  const {run,sent,settings,timers}=loadEffects(2);
  run("toggleFx({kind:'effects',id:'rain',target:'2',duration:9999})");
  assert.deepEqual(ids(sent[0].at(-1).effects),[]);assert.deepEqual(ids(sent[1].at(-1).effects),['rain']);
  assert.equal(timers.at(-1).ms,600000);
  assert.equal(settings.at(-1).active[0].id,'rain');assert.ok(settings.at(-1).active[0].remaining>0);
  run("toggleFx({kind:'effects',id:'<script>',target:'both',duration:5})");run("toggleFx({kind:'other',id:'rain'})");
  assert.equal(settings.at(-1).active.length,1);
  run("toggleFx({kind:'effects',id:'rain'})");
  assert.deepEqual(ids(sent[1].at(-1).effects),[]);assert.equal(settings.at(-1).active.length,0);
});
test('AR keeps one object per body area while variety effects stack',()=>{
  const {run,sent}=loadEffects(2);
  for(const id of ['party','crown','mask','bighead','fire'])run(`toggleFx({kind:'ar',id:'${id}',target:'both',duration:0})`);
  assert.deepEqual(ids(sent[0].at(-1).ar).sort(),['bighead','crown','fire','mask']);
  assert.equal(sent[0].at(-1).ar.find(e=>e.id==='crown').remaining,-1);
  run("stopFx('ar')");assert.deepEqual(J(sent[0].at(-1).ar),[]);
});
test('a camera that is not shown gets a notice instead of an effect',()=>{
  const {run,sent,settings}=loadEffects(1,1);
  run("toggleFx({kind:'ar',id:'party',target:'2',duration:0})");
  assert.deepEqual(ids(sent[0].at(-1).ar),['party']);assert.deepEqual(J(sent[1].at(-1).ar),[]);
  run("toggleFx({kind:'effects',id:'snow',target:'1',duration:5})");
  assert.match(settings.at(-1).notice.text,/沒有顯示/);assert.deepEqual(J(sent[0].at(-1).effects),[]);
});
test('timed effects end by themselves and the countdown is always short',()=>{
  const {run,sent,timers}=loadEffects(2);
  run("toggleFx({kind:'effects',id:'countdown',target:'both',duration:0})");
  assert.equal(timers.at(-1).ms,4000);
  timers.at(-1).fn();assert.deepEqual(J(sent[0].at(-1).effects),[]);
  run("setFxParams({size:999,offset:-80,bigScale:'x'})");
  assert.deepEqual({...sent[0].at(-1).params},{size:200,offset:-50,bigScale:1.6});
});

test('studio reactions stop once, sound goes to one window and shoulder pets replace each other',()=>{
  const {run,sent,timers}=loadEffects(2);
  for(const [id,ms] of [['clap',4100],['like',2600],['crow',3600],['breeze',8000]]){
    run("toggleFx({kind:'effects',id:'"+id+"',target:'both',duration:-1})");
    assert.equal(timers.at(-1).ms,ms);
    assert.deepEqual(sent.map(x=>x.at(-1).effects[0].sound),[true,false]);
    timers.at(-1).fn();
  }
  for(const id of ['bird','loading','dragon'])run("toggleFx({kind:'ar',id:'"+id+"',target:'1',duration:0})");
  assert.deepEqual(ids(sent[0].at(-1).ar),['loading','dragon']);
});

test('0.3.7 single-play reactions keep enough time for the audio and paper reveal',()=>{
  const {run,timers,sent}=loadEffects(2);
  for(const [id,ms] of [['clap',4100],['tear',3500],['koi',4600]]){
    run("toggleFx({kind:'effects',id:'"+id+"',target:'both',duration:0})");
    assert.equal(timers.at(-1).ms,ms);
    timers.at(-1).fn();
    assert.deepEqual(ids(sent[0].at(-1).effects),[]);
  }
});
test('wig swaps leave face accessories in place',()=>{
  const {run,sent}=loadEffects(1);
  for(const id of ['afro','shades','longhair']){
    run("toggleFx({kind:'ar',id:'"+id+"',target:'1',duration:0})");
  }
  assert.deepEqual(ids(sent[0].at(-1).ar).sort(),['longhair','shades']);
});
