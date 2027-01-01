// The "holiday & event decorations" small window: the same choices as the settings
// section, in a compact always-on-top window. Every change is saved through main at once.
(() => {
  const D = window.Decorations;
  const $ = id => document.getElementById(id);
  let target = '0', state, timer, pending = {}, pendingTarget, queue = Promise.resolve(), importBusy = false, collapsed = false;
  const CUSTOM_ICON = '<svg viewBox="0 0 160 90" aria-hidden="true"><rect x="4" y="4" width="152" height="82" rx="8" fill="#eef2f7" stroke="#8fa3bf" stroke-width="3" stroke-dasharray="8 6"/><path d="M58 64l18-20 14 14 10-10 16 16z" fill="#8fa3bf"/><circle cx="104" cy="32" r="8" fill="#8fa3bf"/></svg>';

  // Theme buttons: the ten built-in themes, then the imported image if there is one.
  D.presets.forEach(p => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'deco-preset'; button.dataset.preset = p.id;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = D.svg(p.id, 'sticker') + `<span>${p.name}</span>`;
    button.onclick = () => save({ preset: p.id, asset: '', assetName: '', enabled: true });
    $('decoPresets').append(button);
  });
  const customButton = document.createElement('button');
  customButton.type = 'button'; customButton.className = 'deco-preset custom'; customButton.hidden = true;
  customButton.setAttribute('aria-pressed', 'true');
  customButton.innerHTML = CUSTOM_ICON + '<span>自訂圖片</span>';
  customButton.onclick = () => save({ enabled: true });
  $('decoPresets').append(customButton);

  const selected = () => D.normalize(state?.decorations?.[target === 'all' ? 0 : Number(target)]);
  function paint() {
    if (!state) return;
    const d = selected();
    document.querySelectorAll('[data-deco-target]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.decoTarget === target)));
    document.querySelectorAll('[data-deco-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.decoMode === d.mode)));
    document.querySelectorAll('[data-deco-position]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.decoPosition === d.position)));
    $('decoEnabled').checked = d.enabled; $('decoAnimated').checked = d.animated;
    $('decoOpacity').value = d.opacity; $('decoOpacityOut').value = d.opacity + '%';
    $('decoSize').value = d.size; $('decoSizeOut').value = d.size + '%';
    $('decoSceneScale').value = d.sceneScale; $('decoSceneScaleOut').value = d.sceneScale + '%';
    $('decoShowBorder').checked = d.showBorder;
    $('decoStickerControls').hidden = d.mode !== 'sticker';
    $('decoSceneControls').hidden = d.mode !== 'frame' || !!d.asset;
    document.querySelectorAll('#decoPresets [data-preset]').forEach(b => b.setAttribute('aria-pressed', String(!d.asset && d.preset === b.dataset.preset)));
    customButton.hidden = !d.asset;
    customButton.title = d.assetName || '';
    $('decoFile').textContent = d.asset ? `自訂圖檔：${d.assetName || 'PNG／APNG'}（已保存副本）` : '';
  }
  function save(changes, chosenTarget = target) {
    $('decoMessage').textContent = '';
    queue = queue.then(async () => {
      try {
        const result = await window.desktop.saveDecoration({ target: chosenTarget, patch: changes });
        if (!result.ok) throw Error(result.message);
        state = result.state; if (!Object.keys(pending).length) paint();
      } catch (error) { $('decoMessage').textContent = error.message || '無法套用裝飾。'; }
    });
    return queue;
  }
  function flush() { clearTimeout(timer); if (Object.keys(pending).length) { const changes = pending; pending = {}; save(changes, pendingTarget); } }

  document.querySelectorAll('[data-deco-target]').forEach(b => b.onclick = () => {
    flush(); target = b.dataset.decoTarget; paint(); window.desktop.saveDecorationPanelState({ target });
  });
  document.querySelectorAll('[data-deco-mode]').forEach(b => b.onclick = () => { flush(); save({ mode: b.dataset.decoMode }); });
  document.querySelectorAll('[data-deco-position]').forEach(b => b.onclick = () => { flush(); save({ position: b.dataset.decoPosition }); });
  for (const [id, key] of [['decoEnabled', 'enabled'], ['decoAnimated', 'animated'], ['decoShowBorder', 'showBorder']]) $(id).onchange = () => { flush(); save({ [key]: $(id).checked }); };
  for (const [id, key] of [['decoSize', 'size'], ['decoOpacity', 'opacity'], ['decoSceneScale', 'sceneScale']]) $(id).oninput = () => {
    $(id + 'Out').value = $(id).value + '%'; pendingTarget = target; pending[key] = Number($(id).value);
    clearTimeout(timer); timer = setTimeout(flush, 70);
  };
  $('decoImport').onclick = async () => {
    if (importBusy) return; flush();
    const chosenTarget = target; importBusy = true; $('decoImport').disabled = true;
    try {
      const result = await window.desktop.importDecoration();
      if (result.cancelled) return;
      if (!result.ok) throw Error(result.message);
      await save({ asset: result.asset, assetName: result.assetName, enabled: true, animated: result.animated }, chosenTarget);
    } catch (error) { $('decoMessage').textContent = error.message || '匯入失敗，請重試。'; }
    finally { importBusy = false; $('decoImport').disabled = false; }
  };

  // Window chrome
  function paintCollapsed(next) {
    collapsed = !!next;
    document.body.classList.toggle('collapsed', collapsed);
    const t = $('toggleCollapse'); t.textContent = collapsed ? '+' : '−'; t.title = collapsed ? '展開' : '折疊'; t.setAttribute('aria-label', t.title);
  }
  $('toggleCollapse').onclick = () => { paintCollapsed(!collapsed); window.desktop.setDecorationPanelCollapsed(collapsed); };
  $('closeWindow').onclick = () => { flush(); window.desktop.closeDecorationPanel(); };
  $('alwaysOnTop').onchange = () => window.desktop.setDecorationPanelTop($('alwaysOnTop').checked);
  $('openSettings').onclick = () => window.desktop.openSettings();

  window.desktop.onStateChanged(s => { if (s?.decorations) { state = s; if (!Object.keys(pending).length) paint(); } });
  Promise.all([window.desktop.getDecorationPanelState(), window.desktop.getState()]).then(([saved, s]) => {
    if (saved) {
      target = ['0', '1', 'all'].includes(saved.target) ? saved.target : '0';
      $('alwaysOnTop').checked = saved.alwaysOnTop !== false;
      paintCollapsed(saved.collapsed === true);
    }
    state = s; paint();
  });
  window.addEventListener('pagehide', flush);
})();
