// Settings for camera effects and AR. Choices stay in this window only; applying sends
// a command through main to the camera windows (nothing is written to settings.json).
(() => {
  const $ = id => document.getElementById(id);
  const EFFECT_NAMES = { bw: '黑白', film: '舊電影', storm: '打雷閃電', crow: '烏鴉飛過', rain: '下雨', snow: '下雪' };
  const AR_NAMES = { party: '派對帽', tophat: '紳士帽', afro: '爆炸頭假髮', longhair: '金色長假髮', mask: '口罩', shades: '墨鏡', mustache: '鬍子', clown: '小丑鼻', bowtie: '領結', scarf: '圍巾', medal: '金牌' };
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

  // Effect cards: multi-select.
  const cards = [...document.querySelectorAll('.effectCard')];
  const pickedEffects = () => cards.filter(card => card.getAttribute('aria-pressed') === 'true').map(card => card.dataset.effect);
  const paintCount = () => { const n = pickedEffects().length; $('effectsCount').textContent = n ? `（可複選，已選 ${n} 個）` : '（可複選）'; };
  cards.forEach(card => card.addEventListener('click', () => {
    card.setAttribute('aria-pressed', String(card.getAttribute('aria-pressed') !== 'true'));
    paintCount();
  }));

  // AR tiles: one per body area.
  document.querySelectorAll('.arTile').forEach(tile => tile.addEventListener('click', () => {
    document.querySelectorAll(`.arTile[data-ar="${tile.dataset.ar}"]`).forEach(item => { item.classList.toggle('active', item === tile); item.setAttribute('aria-pressed', String(item === tile)); });
  }));
  const arPick = area => document.querySelector(`.arTile.active[data-ar="${area}"]`)?.dataset.value || '';
  const sliders = [['arSize', v => `${v}%`], ['arOffset', v => `${v > 0 ? '+' : ''}${v}`], ['arBigScale', v => `${(v / 10).toFixed(1)} 倍`]];
  sliders.forEach(([id, format]) => { const input = $(id); const paint = () => { $(`${id}Value`).textContent = format(Number(input.value)); }; input.addEventListener('input', paint); paint(); });
  const arConfig = () => ({ head: arPick('head'), face: arPick('face'), body: arPick('body'), bigHead: $('arBigHead').checked, size: Number($('arSize').value), offset: -Number($('arOffset').value), bigScale: Number($('arBigScale').value) / 10 });

  // Status lines with a local countdown, refreshed whenever main reports a change.
  const timers = { effects: null, ar: null };
  function showStatus(kind, info) {
    const element = $(kind === 'ar' ? 'arStatus' : 'effectsStatus');
    clearInterval(timers[kind]);
    if (!info || !info.last || info.remaining === 0) { element.textContent = ''; return; }
    const last = info.last;
    const names = kind === 'ar'
      ? [last.ar.head, last.ar.face, last.ar.body].map(id => AR_NAMES[id]).filter(Boolean).concat(last.ar.bigHead ? ['大頭公仔'] : [])
      : last.effects.map(id => EFFECT_NAMES[id]);
    const label = `正在套用：${names.join('、')}（${TARGET_NAMES[last.target]}`;
    if (info.remaining < 0) { element.textContent = `${label}，永久）`; return; }
    const end = Date.now() + info.remaining;
    const paint = () => {
      const left = Math.ceil((end - Date.now()) / 1000);
      if (left <= 0) { element.textContent = ''; clearInterval(timers[kind]); return; }
      element.textContent = `${label}，剩 ${left} 秒）`;
    };
    paint(); timers[kind] = setInterval(paint, 250);
  }
  window.desktop.onEffectsState?.(info => {
    if (info.notice) { $(info.notice.kind === 'ar' ? 'arStatus' : 'effectsStatus').textContent = info.notice.text; return; }
    showStatus('effects', info.effects); showStatus('ar', info.ar);
  });
  window.desktop.getEffectsState?.();

  const notVisible = () => (state?.displayMode === 0 ? '目前攝影機畫面是隱藏的，請先在「顯示狀態」選擇顯示 1 個或 2 個。' : '');
  $('applyEffects').onclick = () => {
    const effects = pickedEffects();
    if (!effects.length) { $('effectsStatus').textContent = '請先選擇至少一個特效。'; return; }
    const hidden = notVisible(); if (hidden) { $('effectsStatus').textContent = hidden; return; }
    window.desktop.sendEffectsCommand({ kind: 'effects', action: 'apply', target: choice('effectsTarget'), duration: durationOf('effects'), effects });
  };
  $('stopEffects').onclick = () => window.desktop.sendEffectsCommand({ kind: 'effects', action: 'stop', target: 'both' });
  $('applyAR').onclick = () => {
    const ar = arConfig();
    if (!ar.head && !ar.face && !ar.body && !ar.bigHead) { $('arStatus').textContent = '請先選擇至少一個物件，或開啟大頭公仔。'; return; }
    const hidden = notVisible(); if (hidden) { $('arStatus').textContent = hidden; return; }
    window.desktop.sendEffectsCommand({ kind: 'ar', action: 'apply', target: choice('arTarget'), duration: durationOf('ar'), ar });
  };
  $('stopAR').onclick = () => window.desktop.sendEffectsCommand({ kind: 'ar', action: 'stop', target: 'both' });
})();
