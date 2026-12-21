// Camera effects and AR in the settings window. Clicking a card starts that effect or
// object at once; clicking it again stops it. Main keeps what is running (shared with
// the effects panel) and sends it back; nothing is written to settings.json.
(() => {
  const $ = id => document.getElementById(id);
  const C = window.FxCatalog, esc = C.esc;
  const TARGET_NAMES = { 1: '攝影機 1', 2: '攝影機 2', both: '兩個攝影機' };

  // Single-choice button rows (target, duration).
  const choice = group => document.querySelector(`[data-group="${group}"] button.active`)?.dataset.value;
  document.querySelectorAll('.choiceRow').forEach(row => row.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    row.querySelectorAll('button').forEach(item => { item.classList.toggle('active', item === button); item.setAttribute('aria-pressed', String(item === button)); });
    const custom = row.querySelector('.customSeconds');
    if (custom) custom.hidden = button.dataset.value !== 'custom';
  }));
  const durationOf = kind => {
    const value = choice(`${kind}Duration`);
    if (value === 'custom') return Math.max(1, Math.min(600, Number($(`${kind}Seconds`).value) || 5));
    return Number(value) || 0;
  };

  let fx = { active: [] }, receivedAt = Date.now();
  const ui = { effectsOpen: C.effectGroups[0].id, arTab: 'head' };
  const activeOf = (kind, id) => fx.active.find(e => e.kind === kind && e.id === id);
  const left = entry => (entry.remaining < 0 ? '永久' : `${Math.max(1, Math.ceil((entry.remaining - (Date.now() - receivedAt)) / 1000))} 秒`);
  const toggle = (kind, id) => window.desktop.toggleFx({ kind, id, target: choice(`${kind === 'ar' ? 'ar' : 'effects'}Target`), duration: durationOf(kind === 'ar' ? 'ar' : 'effects') });

  function tabButton(label, sub, on, onPick, subOn) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(on));
    b.innerHTML = `<span>${esc(label)}</span>${sub == null ? '' : `<small class="${subOn ? 'on' : ''}">${esc(sub)}</small>`}`;
    b.onclick = onPick;
    return b;
  }
  function chips(box, kind, emptyText) {
    box.textContent = '';
    const list = fx.active.filter(e => e.kind === kind);
    const title = document.createElement('b');
    title.textContent = kind === 'effects' ? `正在播放 ${list.length} 個：` : '目前搭配：';
    box.appendChild(title);
    if (!list.length) { const s = document.createElement('span'); s.className = 'hint'; s.textContent = emptyText; box.appendChild(s); return; }
    for (const entry of list) {
      const item = C.byId[kind][entry.id];
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.setAttribute('aria-label', `${kind === 'effects' ? '停止' : '取下'} ${item.name}`);
      b.innerHTML = `${kind === 'ar' ? `<small>${esc(C.arAreas.find(a => a.id === item.area).short)}</small>` : ''}${esc(item.name)}<small>${esc(left(entry))}・${esc(TARGET_NAMES[entry.target])}</small>`;
      b.onclick = () => window.desktop.toggleFx({ kind, id: entry.id });
      box.appendChild(b);
    }
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'clear'; clear.textContent = kind === 'effects' ? '全部停止' : '全部取下';
    clear.onclick = () => window.desktop.stopFx(kind);
    box.appendChild(clear);
  }

  // ---- effects ----
  // Groups are collapsible; one is open at a time, the first by default.
  function renderEffects() {
    const box = $('effectsGroups'); box.textContent = '';
    for (const g of C.effectGroups) {
      const open = ui.effectsOpen === g.id;
      const wrap = document.createElement('div'); wrap.className = 'fxGroup' + (open ? ' open' : ''); wrap.dataset.group = g.id;
      const head = document.createElement('button');
      head.type = 'button'; head.className = 'fxGroupHead'; head.setAttribute('aria-expanded', String(open));
      head.innerHTML = `<b>${esc(g.name)}</b><span class="fxGroupHint">${esc(g.hint)}</span><span class="fxGroupCount">${C.effects.filter(e => e.cat === g.id).length} 種</span><span class="fxGroupOn" hidden></span><span class="fxChevron" aria-hidden="true"></span>`;
      head.onclick = () => { ui.effectsOpen = open ? '' : g.id; renderEffects(); };
      wrap.appendChild(head);
      if (open) {
        const grid = document.createElement('div'); grid.className = 'effectGrid';
        for (const e of C.effects.filter(e => e.cat === g.id)) {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'effectCard'; b.dataset.kind = 'effects'; b.dataset.id = e.id;
          b.innerHTML = `${C.effectThumb(e)}<strong>${esc(e.name)}${e.isNew ? '<span class="newMark">新</span>' : ''}</strong><span>${esc(e.desc)}</span><b class="left" hidden></b>`;
          b.onclick = () => toggle('effects', e.id);
          grid.appendChild(b);
        }
        wrap.appendChild(grid);
      }
      box.appendChild(wrap);
    }
    paint();
  }

  // ---- AR ----
  function renderAR() {
    const tabs = $('arTabs'); tabs.textContent = '';
    for (const area of C.arAreas) {
      const on = fx.active.filter(e => e.kind === 'ar' && C.byId.ar[e.id]?.area === area.id);
      const sub = area.id === 'fun' ? (on.length ? `配戴 ${on.length} 個` : '未選') : (on[0] ? C.byId.ar[on[0].id].name : '未選');
      tabs.appendChild(tabButton(area.name, sub, ui.arTab === area.id, () => { ui.arTab = area.id; renderAR(); }, on.length > 0));
    }
    $('arTabHint').textContent = ui.arTab === 'fun' ? '綜藝效果可以複選，也能和頭部、臉部、身體的物件一起使用。' : '這個部位一次戴一樣：點配戴中的物件會取下，點另一樣會直接換掉。';
    const grid = $('arTiles'); grid.textContent = '';
    for (const a of C.ar.filter(a => a.area === ui.arTab)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'arTile'; b.dataset.kind = 'ar'; b.dataset.id = a.id;
      b.innerHTML = `${C.arIcon(a)}${esc(a.name)}${a.note ? `<small>${esc(a.note)}</small>` : ''}${a.isNew ? '<span class="newMark">新</span>' : ''}<b class="left" hidden></b>`;
      b.onclick = () => toggle('ar', a.id);
      grid.appendChild(b);
    }
    paint();
  }

  // Selected state, countdowns, chips.
  function paint() {
    document.querySelectorAll('.effectCard[data-id], .arTile[data-id]').forEach(card => {
      const entry = activeOf(card.dataset.kind, card.dataset.id), badge = card.querySelector('.left');
      card.setAttribute('aria-pressed', String(!!entry));
      if (badge) { badge.hidden = !entry; if (entry) badge.textContent = left(entry); }
    });
    // Closed groups still show how many of their effects are playing.
    document.querySelectorAll('.fxGroup[data-group]').forEach(group => {
      const n = fx.active.filter(e => e.kind === 'effects' && C.byId.effects[e.id]?.cat === group.dataset.group).length, badge = group.querySelector('.fxGroupOn');
      badge.hidden = !n; badge.textContent = `播放中 ${n}`;
    });
    chips($('effectsChips'), 'effects', '點下面的特效就會開始播放');
    chips($('arChips'), 'ar', '尚未配戴物件');
  }

  // Size, position and big-head scale apply at once.
  const sliders = [['arSize', v => `${v}%`], ['arOffset', v => `${v > 0 ? '+' : ''}${v}`], ['arBigScale', v => `${(v / 10).toFixed(1)} 倍`]];
  const sendParams = () => window.desktop.setFxParams({ size: Number($('arSize').value), offset: -Number($('arOffset').value), bigScale: Number($('arBigScale').value) / 10 });
  sliders.forEach(([id, format]) => {
    const input = $(id), paintValue = () => { $(`${id}Value`).textContent = format(Number(input.value)); };
    input.addEventListener('input', () => { paintValue(); sendParams(); }); paintValue();
  });


  // Effect sound on/off and volume (saved by main, shared with the other window).
  const soundOn = document.getElementById('fxSoundOn'), soundVolume = document.getElementById('fxSoundVolume'), soundValue = document.getElementById('fxSoundVolumeValue');
  const sendSound = () => { soundValue.textContent = soundVolume.value; soundVolume.disabled = !soundOn.checked; window.desktop.setFxSound({ enabled: soundOn.checked, volume: Number(soundVolume.value) }); };
  soundOn.addEventListener('change', sendSound);
  soundVolume.addEventListener('input', sendSound);
  const showSound = sound => {
    if (!sound) return;
    soundOn.checked = sound.enabled !== false;
    if (document.activeElement !== soundVolume) soundVolume.value = sound.volume;
    soundValue.textContent = soundVolume.value; soundVolume.disabled = !soundOn.checked;
  };
  let noticeTimer = 0;
  window.desktop.onFxState?.(state => {
    if (!state) return;
    const arTabsBefore = JSON.stringify(fx.active.filter(e => e.kind === 'ar').map(e => e.id));
    fx = { active: state.active || [] }; receivedAt = Date.now(); showSound(state.sound);
    if (state.params) {
      $('arSize').value = state.params.size; $('arOffset').value = -state.params.offset; $('arBigScale').value = Math.round(state.params.bigScale * 10);
      sliders.forEach(([id, format]) => { $(`${id}Value`).textContent = format(Number($(id).value)); });
    }
    if (JSON.stringify(fx.active.filter(e => e.kind === 'ar').map(e => e.id)) !== arTabsBefore) renderAR(); else paint();
    for (const kind of ['effects', 'ar']) $(kind === 'ar' ? 'arStatus' : 'effectsStatus').textContent = '';
    if (state.notice) {
      const element = $(state.notice.kind === 'ar' ? 'arStatus' : 'effectsStatus');
      element.textContent = state.notice.text; clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { element.textContent = ''; }, 6000);
    }
  });
  setInterval(() => { if (fx.active.some(e => e.remaining > 0)) paint(); }, 250);

  $('stopEffects').onclick = () => window.desktop.stopFx('effects');
  $('stopAR').onclick = () => window.desktop.stopFx('ar');
  document.querySelectorAll('.openEffectsPanel').forEach(button => { button.onclick = () => window.desktop.openEffectsPanel(); });
  renderEffects(); renderAR();
  window.desktop.getFxState?.().then(state => { if (state) { fx = { active: state.active || [] }; receivedAt = Date.now(); showSound(state.sound); renderAR(); } });
})();
