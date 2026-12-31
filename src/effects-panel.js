// The quick-controls panel: one small window with three tabs (quick layout, effects, AR).
// Clicking an effect or AR tile starts it at once on the chosen camera; clicking it again
// stops it. Main keeps what is running and sends it back.
const customSelectControls=[];

function enhanceSelect(select){
  select.classList.add('nativeSelectFallback');
  const wrapper=document.createElement('div');
  wrapper.className='customSelect';
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='customSelectButton';
  trigger.setAttribute('aria-haspopup','listbox');
  trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-label',select.getAttribute('aria-label')||'選擇項目');
  const triggerText=document.createElement('span');
  trigger.appendChild(triggerText);
  const menu=document.createElement('div');
  menu.className='customSelectMenu';
  menu.setAttribute('role','listbox');
  menu.hidden=true;

  const optionButtons=Array.from(select.options,option=>{
    const button=document.createElement('button');
    button.type='button';
    button.className='customSelectOption';
    button.setAttribute('role','option');
    button.dataset.value=option.value;
    button.textContent=option.textContent;
    button.onclick=()=>{
      control.close();
      select.value=option.value;
      control.sync();
      select.dispatchEvent(new Event('change',{bubbles:true}));
      trigger.focus();
    };
    menu.appendChild(button);
    return button;
  });

  wrapper.append(trigger,menu);
  select.insertAdjacentElement('afterend',wrapper);

  const control={
    menu,
    close(){
      menu.hidden=true;
      wrapper.classList.remove('open');
      trigger.setAttribute('aria-expanded','false');
    },
    open(focusOption=false){
      customSelectControls.forEach(item=>{if(item!==control)item.close();});
      menu.hidden=false;
      wrapper.classList.add('open');
      trigger.setAttribute('aria-expanded','true');
      if(focusOption){
        (optionButtons.find(button=>button.dataset.value===select.value)||optionButtons[0])?.focus();
      }
    },
    sync(){
      const selected=Array.from(select.options).find(option=>option.value===select.value)||select.options[0];
      triggerText.textContent=selected?.textContent||'';
      optionButtons.forEach(button=>{
        const active=button.dataset.value===select.value;
        button.classList.toggle('selected',active);
        button.setAttribute('aria-selected',String(active));
      });
    }
  };

  trigger.onclick=event=>{
    event.stopPropagation();
    menu.hidden?control.open():control.close();
  };
  trigger.onkeydown=event=>{
    if(['ArrowDown','ArrowUp','Enter',' '].includes(event.key)){
      event.preventDefault();
      control.open(true);
    }
  };
  menu.onkeydown=event=>{
    const current=optionButtons.indexOf(document.activeElement);
    if(event.key==='Escape'){
      event.preventDefault();control.close();trigger.focus();return;
    }
    let next=current;
    if(event.key==='ArrowDown')next=Math.min(optionButtons.length-1,current+1);
    else if(event.key==='ArrowUp')next=Math.max(0,current-1);
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=optionButtons.length-1;
    else return;
    event.preventDefault();optionButtons[next]?.focus();
  };
  control.sync();
  customSelectControls.push(control);
  return control;
}

const $=id=>document.getElementById(id);
const C=window.FxCatalog;
const target=$('fxTarget'),duration=$('fxDuration');
const targetControl=enhanceSelect(target),durationControl=enhanceSelect(duration);
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.customSelect'))customSelectControls.forEach(control=>control.close());});
let collapsed=false;
const ui={tab:'effects',cat:'all',area:'head'};
let fx={active:[],params:null},receivedAt=Date.now(),noticeTimer=0,notice='';
const seconds=()=>ui.tab==='ar'&&duration.value==='once'?5:({once:-1,'5':5,'10':10,'30':30,forever:0}[duration.value]??5);
const activeOf=(kind,id)=>fx.active.find(e=>e.kind===kind&&e.id===id);
function leftLabel(entry){
  if(entry.remaining<0)return '∞';
  return `${Math.max(1,Math.ceil((entry.remaining-(Date.now()-receivedAt))/1000))}s`;
}
function save(){window.desktop.saveEffectsPanelState({tab:ui.tab,target:target.value,duration:duration.value});}
function renderCats(){
  const box=$('fxCats');box.textContent='';
  const list=ui.tab==='effects'?[{id:'all',short:'全部'},...C.effectGroups]:C.arAreas;
  const current=ui.tab==='effects'?ui.cat:ui.area;
  for(const g of list){
    const b=document.createElement('button');b.type='button';b.textContent=g.short;b.setAttribute('aria-pressed',String(g.id===current));
    b.onclick=()=>{if(ui.tab==='effects')ui.cat=g.id;else ui.area=g.id;renderCats();renderGrid();};
    box.appendChild(b);
  }
}
function renderGrid(){
  const grid=$('fxGrid');grid.textContent='';
  const kind=ui.tab;
  const items=kind==='effects'?C.effects.filter(e=>ui.cat==='all'||e.cat===ui.cat):C.ar.filter(a=>a.area===ui.area);
  for(const item of items){
    const b=document.createElement('button');b.type='button';b.className='fxTile';b.dataset.id=item.id;b.title=item.desc||item.note||item.name;
    b.innerHTML=(kind==='effects'?`<span class="thumb">${C.effectThumb(item)}</span>`:`<span class="icon">${C.arIcon(item)}</span>`)+`<span class="name">${C.esc(item.name)}</span><span class="left" hidden></span>`;
    b.onclick=()=>window.desktop.toggleFx({kind,id:item.id,target:target.value,duration:seconds()});
    grid.appendChild(b);
  }
  paintActive();
}
function paintActive(){
  const kind=ui.tab;
  document.querySelectorAll('.fxTabs button').forEach(tab=>{
    const badge=tab.querySelector('.fxBadge');if(!badge)return;
    const n=fx.active.filter(e=>e.kind===tab.dataset.tab).length;
    badge.hidden=!n;badge.textContent=String(n);
  });
  if(kind==='layout')return;
  document.querySelectorAll('.fxTile').forEach(tile=>{
    const entry=activeOf(kind,tile.dataset.id),left=tile.querySelector('.left');
    tile.setAttribute('aria-pressed',String(!!entry));
    left.hidden=!entry;if(entry)left.textContent=leftLabel(entry);
  });
  const status=$('fxStatus');
  if(notice){status.textContent=notice;status.classList.add('warn');return;}
  status.classList.remove('warn');
  const names=fx.active.filter(e=>e.kind===kind).map(e=>C.byId[kind][e.id]?.name).filter(Boolean);
  status.textContent=names.length?(kind==='effects'?'播放中：':'配戴中：')+names.join('、'):(kind==='effects'?'點一下就播放，再點一下停止':'點一下就戴上，再點一下取下');
  $('fxStopAll').textContent=kind==='effects'?'全部停止':'全部取下';
}
function paintTab(){
  customSelectControls.forEach(control=>control.close());
  document.querySelectorAll('.fxTabs button').forEach(tab=>tab.setAttribute('aria-selected',String(tab.dataset.tab===ui.tab)));
  const layout=ui.tab==='layout';
  $('layoutPane').hidden=!layout;$('fxPane').hidden=layout;
  if(layout){paintActive();return;}
  duration.options[0].textContent=ui.tab==='ar'?'試戴 5 秒':'播放一次';
  durationControl.menu?.querySelector('[data-value=once]')?.replaceChildren(duration.options[0].textContent);
  durationControl.sync();
  $('durationTitle').textContent=ui.tab==='effects'?'播放時間':'配戴時間';
  renderCats();renderGrid();
}
function showTab(tab){
  ui.tab=['layout','effects','ar'].includes(tab)?tab:'effects';
  paintTab();
  if(collapsed){paintCollapsed(false);window.desktop.setEffectsPanelCollapsed(false);}
}
document.querySelectorAll('.fxTabs button').forEach(tab=>tab.onclick=()=>{showTab(tab.dataset.tab);save();});
window.desktop.onPanelTab?.(tab=>showTab(tab));

// Quick layout tab: one camera on the nine-grid, or both cameras in a preset layout.
let layoutSource=0;
const paintLayoutSource=()=>document.querySelectorAll('.segmented [data-source]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.source)===layoutSource)));
document.querySelectorAll('.segmented [data-source]').forEach(b=>b.onclick=()=>{
  layoutSource=Number(b.dataset.source)===1?1:0;paintLayoutSource();
  window.desktop.saveQuickPanelState({mode:'single',sourceIndex:layoutSource});
});
const layoutStatus=text=>{const el=$('layoutStatus');el.textContent=text;clearTimeout(layoutStatus.timer);layoutStatus.timer=setTimeout(()=>{el.textContent='';},4000);};
document.querySelectorAll('#layoutPane [data-position]').forEach(button=>button.onclick=()=>{
  window.desktop.quickPositionSingle({sourceIndex:layoutSource,position:button.dataset.position});
  layoutStatus(`已將攝影機 ${layoutSource+1} 移到${button.title}。`);
});
document.querySelectorAll('#layoutPane [data-layout]').forEach(button=>button.onclick=()=>{
  window.desktop.arrangeOverlays(button.dataset.layout);
  layoutStatus(`已套用「${button.querySelector('.layoutName').textContent.trim()}」排列並顯示兩個攝影機。`);
});
window.desktop.getState?.().then(state=>{layoutSource=state?.quickPanel?.sourceIndex===1?1:0;paintLayoutSource();});
target.onchange=save;duration.onchange=save;
$('fxStopAll').onclick=()=>window.desktop.stopFx(ui.tab);
$('alwaysOnTop').onchange=()=>window.desktop.setEffectsPanelTop($('alwaysOnTop').checked);
$('openSettings').onclick=()=>window.desktop.openSettings();
$('closeWindow').onclick=()=>window.desktop.closeEffectsPanel();
function paintCollapsed(next){
  customSelectControls.forEach(control=>control.close());
  collapsed=!!next;document.body.classList.toggle('collapsed',collapsed);
  const t=$('toggleCollapse');t.textContent=collapsed?'+':'−';t.title=collapsed?'展開':'折疊';t.setAttribute('aria-label',t.title);
}
$('toggleCollapse').onclick=()=>{paintCollapsed(!collapsed);window.desktop.setEffectsPanelCollapsed(collapsed);};

// Effect sound on/off and volume (saved by main, shared with the other window).
const soundOn = $('fxSoundOn'), soundVolume = $('fxSoundVolume'), soundValue = $('fxSoundVolumeValue');
const sendSound = () => { soundValue.textContent = soundVolume.value; soundVolume.disabled = !soundOn.checked; window.desktop.setFxSound({ enabled: soundOn.checked, volume: Number(soundVolume.value) }); };
soundOn.addEventListener('change', sendSound);
soundVolume.addEventListener('input', sendSound);
const showSound = sound => {
  if (!sound) return;
  soundOn.checked = sound.enabled !== false;
  if (document.activeElement !== soundVolume) soundVolume.value = sound.volume;
  soundValue.textContent = soundVolume.value; soundVolume.disabled = !soundOn.checked;
};
function takeState(state){
  if(!state)return;
  showSound(state.sound);
  fx={active:state.active||[],params:state.params};receivedAt=Date.now();
  if(state.notice){
    notice=state.notice.text||'';clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>{notice='';paintActive();},5000);
  }
  paintActive();
}
window.desktop.onFxState(takeState);
window.desktop.getEffectsPanelState().then(saved=>{
  if(saved){
    ui.tab=['layout','effects','ar'].includes(saved.tab)?saved.tab:'effects';
    target.value=['1','2','both'].includes(saved.fxTarget)?saved.fxTarget:'1';
    duration.value=['once','5','10','30','forever'].includes(saved.duration)?saved.duration:'5';
    $('alwaysOnTop').checked=saved.alwaysOnTop!==false;
    paintCollapsed(saved.collapsed===true);
  }
  targetControl.sync();durationControl.sync();paintTab();
  return window.desktop.getFxState();
}).then(takeState);
setInterval(()=>{if(fx.active.some(e=>e.remaining>0))paintActive();},250);
