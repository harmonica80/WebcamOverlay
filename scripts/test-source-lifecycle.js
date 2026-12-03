const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const code = fs.readFileSync(require('node:path').join(__dirname, '../src/overlay.js'), 'utf8');
const flush = () => new Promise(setImmediate);
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function camera() {
  const track = { readyState: 'live', stop() { this.readyState = 'ended'; },
    addEventListener(_name, callback) { this.ended = callback; } };
  return { active: true, getTracks: () => [track], getVideoTracks: () => [track], track };
}
function setup() {
  const elements = {}, requests = [], timers = [], events = {}, models = [], advanced = [];
  const sandbox = {
    URLSearchParams, location: { search: '' }, addEventListener() {},
    document: { getElementById: id => elements[id] ??= { style: {}, getContext: () => ({}), play: async () => {}, readyState: 4, videoWidth: 640, videoHeight: 360 } },
    navigator: { mediaDevices: { getUserMedia: constraints => {
      const request = { ...deferred(), id: constraints.video.deviceId.exact };
      requests.push(request); return request.promise;
    } } },
    window: { desktop: {
      onSourceChanged: fn => events.source = fn,
      onVisibilityChanged: fn => events.visible = fn,
      onOptionsChanged: fn => events.options = fn, getState: () => new Promise(() => {}),
      onFxApply: fn => events.effects = fn, getFxState: () => new Promise(() => {})
    } },
    clearTimeout: id => { if (timers[id]) timers[id].cancelled = true; },
    setTimeout: fn => { timers.push({ fn }); return timers.length - 1; },
    requestAnimationFrame() {},
    console: { warn() {} },
    performance: { now: () => Date.now() },
    MatteCompositor: { create: () => ({ reset() {}, render: () => ({}) }), CpuMatte: class {} },
  };
  // Fake engines: every infer() call returns a promise the test resolves or rejects.
  const engine = kind => class {
    constructor(){this.kind=kind;this.jobs=[];this.resets=0;models.push(this);if(kind!=='tasks')advanced.push(this);}
    infer(){const job=deferred();this.jobs.push(job);return job.promise;}
    reset(){this.resets++;}
    async close(){this.closed=true;}
  };
  sandbox.window.Matting = { RVMMatting: engine('rvm'), PPMatting: engine('pp'), TasksSegmenter: engine('tasks') };
  // Effects and AR layers: record commands only.
  sandbox.layerCalls = [];
  const layer = kind => class { constructor() { this.kind = kind; } set(...args) { sandbox.layerCalls.push([kind, 'set', ...args]); } stop() { sandbox.layerCalls.push([kind, 'stop']); } filterFor() { return ''; } transformFor() { return ''; } drawBehind() {} };
  sandbox.CameraEffects = { EffectsLayer: layer('effects') };
  sandbox.FxSound = class { setVolume() {} sync(list) { sandbox.soundCalls = (sandbox.soundCalls || []).concat([JSON.parse(JSON.stringify(list))]); } event() {} };
  sandbox.CameraAR = { ARLayer: layer('ar') };
  sandbox.document.createElement = () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }) });
  vm.runInNewContext(code, sandbox);
  const select = id => events.source({ deviceId: id, name: id });
  select('old'); events.visible(true);
  return { elements, requests, timers, events, select, models, advanced, sandbox };
}

test('matting result cannot draw after source replacement', async () => {
  const h=setup();let draws=0;h.sandbox.capture=()=>draws++;
  vm.runInNewContext('drawResult = capture',h.sandbox);
  h.requests[0].resolve(camera());await flush();
  h.events.options({video:{background:'remove',matteQuality:'rvm'}});await flush();
  h.select('new');h.requests[1].resolve(camera());await flush();
  h.advanced[0].jobs[0].resolve({matting:true});await flush();
  assert.equal(draws,0);
  assert.equal(h.advanced.length,1);
  h.timers.filter(t=>!t.cancelled).at(-1).fn();await flush();
  h.advanced[0].jobs[1].resolve({matting:true});await flush();
  assert.equal(draws,1);
});

test('GPU engine failure falls back once and a settings change permits retry', async () => {
  const h=setup();h.requests[0].resolve(camera());await flush();
  h.events.options({video:{background:'remove',matteQuality:'rvm'}});await flush();
  h.advanced[0].jobs[0].reject(Error('GPU lost'));await flush();
  assert.equal(h.advanced[0].closed,true);
  assert.equal(vm.runInNewContext('activeMode()',h.sandbox),'quality');
  assert.match(vm.runInNewContext('fallbackNotice',h.sandbox),/品質模式/);
  h.timers.filter(t=>!t.cancelled).at(-1).fn();await flush();
  const quality=h.models.find(m=>m.kind==='tasks');assert.equal(quality.jobs.length,1);
  quality.jobs[0].resolve({matting:false});await flush();
  h.events.options({video:{background:'original',matteQuality:'rvm'}});
  h.events.options({video:{background:'remove',matteQuality:'rvm'}});await flush();
  assert.equal(h.advanced.length,2);
  assert.equal(quality.closed,true);
});
test('late failure from removed device cannot stop replacement or retry old device', async () => {
  const h = setup(); h.select('new'); const current = camera();
  h.requests[1].resolve(current); await flush();
  h.requests[0].reject(new Error('removed')); await flush();
  assert.equal(h.timers.length, 0);
  assert.equal(current.track.readyState, 'live');
  assert.equal(h.elements.video.srcObject, current);
  assert.equal(h.elements.message.style.display, 'none');
});
test('late successful old request releases only its own stream', async () => {
  const h = setup(); h.select('new'); const current = camera(), old = camera();
  h.requests[1].resolve(current); await flush();
  h.requests[0].resolve(old); await flush();
  assert.equal(old.track.readyState, 'ended');
  assert.equal(current.track.readyState, 'live');
  assert.equal(h.elements.video.srcObject, current);
});
test('hiding while connection is pending releases late stream and can reopen', async () => {
  const h = setup(); h.events.visible(false); const old = camera();
  h.requests[0].resolve(old); await flush();
  assert.equal(old.track.readyState, 'ended');
  assert.equal(h.elements.video.srcObject, null);
  h.select('new'); h.events.visible(true);
  assert.equal(h.requests[1].id, 'new');
});
test('even an already queued retry cannot restore superseded source', async () => {
  const h = setup(); h.requests[0].reject(new Error('removed')); await flush();
  assert.equal(h.timers.length, 1);
  h.select('new'); h.timers[0].fn();
  assert.deepEqual(h.requests.map(r => r.id), ['old', 'new']);
});
test('late play rejection cannot clear replacement stream', async () => {
  const h = setup(), playback = deferred();
  h.elements.video.play = () => playback.promise;
  h.requests[0].resolve(camera()); await flush();
  h.select('new'); h.elements.video.play = async () => {};
  const current = camera(); h.requests[1].resolve(current); await flush();
  playback.reject(new Error('interrupted')); await flush();
  assert.equal(h.elements.video.srcObject, current);
  assert.equal(h.timers.length, 0);
});
test('unplugged live camera reconnects and current failures still retry', async () => {
  const h = setup(), old = camera(); h.requests[0].resolve(old); await flush();
  old.track.readyState = 'ended'; old.track.ended();
  assert.equal(h.requests[1].id, 'old');
  h.requests[1].reject(new Error('unplugged')); await flush();
  assert.equal(h.elements.message.style.display, 'grid');
  h.timers[0].fn(); assert.equal(h.requests[2].id, 'old');
  const reconnected = camera(); h.requests[2].resolve(reconnected); await flush();
  assert.equal(h.elements.video.srcObject, reconnected);
  assert.equal(h.elements.message.style.display, 'none');
});
test('model changes wait for in-flight inference and discard its obsolete result', async()=>{
  const h=setup();h.requests[0].resolve(camera());await flush();
  vm.runInNewContext('drawResult = () => { globalThis.drawCount = (globalThis.drawCount || 0) + 1; };',h.sandbox);
  h.events.options({video:{background:'remove',matteQuality:'fast'}});await flush();
  const fast=h.models[0];assert.equal(fast.jobs.length,1);
  h.events.options({video:{background:'remove',matteQuality:'quality'}});await flush();
  assert.equal(h.models.length,1);
  fast.jobs[0].resolve({});await flush();assert.equal(h.sandbox.drawCount,undefined);
  h.timers.filter(t=>!t.cancelled).at(-1).fn();await flush();
  assert.equal(fast.closed,true);
  const quality=h.models[1];assert.equal(quality.jobs.length,1);
  quality.jobs[0].resolve({});await flush();assert.equal(h.sandbox.drawCount,1);
  h.events.visible(false);
});
test('hide/reopen during inference never starts concurrent inference',async()=>{
  const h=setup();h.requests[0].resolve(camera());await flush();
  h.events.options({video:{background:'remove',matteQuality:'quality'}});await flush();
  const model=h.models[0];h.events.visible(false);h.events.visible(true);
  h.requests[1].resolve(camera());await flush();assert.equal(model.jobs.length,1);
  model.jobs[0].resolve({});await flush();h.timers.filter(t=>!t.cancelled).at(-1).fn();await flush();assert.equal(model.jobs.length,2);
  h.events.visible(false);model.jobs[1].resolve({});await flush();
});
test('original background recovers from segmentation failure without covering the video',async()=>{
  const h=setup();h.requests[0].resolve(camera());await flush();
  h.events.options({video:{background:'remove',matteQuality:'fast'}});await flush();
  h.models[0].jobs[0].reject(Error('model failed'));await flush();
  assert.equal(h.elements.message.style.display,'grid');
  h.events.options({video:{background:'original'}});
  assert.equal(h.elements.message.style.display,'none');assert.equal(h.elements.video.style.display,'block');
});

test('image adjustments apply to video and segmented canvas without changing frame styling',()=>{
 const h=setup();
 for(const background of ['original','blur','remove']){
  h.events.options({appearance:{borderColor:'#123456'},video:{background,brightness:135,contrast:120,saturation:80,hue:-20}});
  assert.equal(h.elements.video.style.filter,'brightness(135%) contrast(120%) saturate(80%) hue-rotate(-20deg)');
  assert.equal(h.elements.canvas.style.filter,h.elements.video.style.filter);
  assert.equal(h.elements.frame.style.borderColor,'#123456');
 }
 h.events.options({video:{background:'original'}});
 assert.equal(h.elements.video.style.filter,'brightness(100%) contrast(100%) saturate(100%) hue-rotate(0deg)');
});

test('effect and AR lists reach their layers only while the camera window is shown',async()=>{
  const h=setup();h.requests[0].resolve(camera());await flush();
  const params={size:100,offset:0,bigScale:1.6};
  h.events.effects({effects:[{id:'rain',remaining:5000,sound:true},{id:'snow',remaining:5000,sound:false}],ar:[{id:'party',remaining:-1}],params});
  assert.deepEqual(h.sandbox.soundCalls.at(-1),[{kind:'effects',id:'rain'}]);
  assert.deepEqual(JSON.parse(JSON.stringify(h.sandbox.layerCalls)),[['effects','set',[{id:'rain',remaining:5000,sound:true},{id:'snow',remaining:5000,sound:false}]],['ar','set',[{id:'party',remaining:-1}],params]]);
  h.sandbox.layerCalls.length=0;
  h.events.visible(false);
  assert.deepEqual(JSON.parse(JSON.stringify(h.sandbox.layerCalls)),[['effects','stop'],['ar','stop']]);
  h.sandbox.layerCalls.length=0;
  h.events.effects({effects:[{id:'snow',remaining:5000}],ar:[],params});
  assert.deepEqual(JSON.parse(JSON.stringify(h.sandbox.layerCalls)),[['effects','stop'],['ar','stop']]);
});
