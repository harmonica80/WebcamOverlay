// Interface languages. The Traditional Chinese text in the pages and scripts is the key;
// i18n-strings.js holds its English, Simplified Chinese, Japanese and Korean versions.
// Keys may hold {0}, {1}… for parts that change (numbers, names); those parts are
// translated too when they are known text. In a page, every text node and the title,
// aria-label, placeholder and alt attributes are translated as they appear, so scripts
// keep writing Chinese and the user sees their own language. Mark a subtree with
// data-i18n-skip to leave it as it is (the language names in the language menu).
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.I18n = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  const LANGS = [
    { code: 'en', name: 'English' },
    { code: 'zh-Hant', name: '繁體中文' },
    { code: 'zh-Hans', name: '简体中文' },
    { code: 'ja', name: '日本語' },
    { code: 'ko', name: '한국어' }
  ];
  const CODES = LANGS.map(l => l.code);
  const COLUMN = { en: 0, 'zh-Hans': 1, ja: 2, ko: 3 };
  const FONTS = {
    en: '"Segoe UI", "Helvetica Neue", Arial, "Microsoft JhengHei", sans-serif',
    'zh-Hant': '"Microsoft JhengHei", "PingFang TC", "Segoe UI", sans-serif',
    'zh-Hans': '"Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif',
    ja: '"Yu Gothic UI", "Meiryo", "Hiragino Sans", "Segoe UI", sans-serif',
    ko: '"Malgun Gothic", "Apple SD Gothic Neo", "Segoe UI", sans-serif'
  };
  const LIST_SEPARATOR = { en: ', ', 'zh-Hant': '、', 'zh-Hans': '、', ja: '、', ko: ', ' };

  // First system language decides: Chinese by script or region, then Japanese, Korean,
  // and English for everything else.
  function detect(locales) {
    const first = String((Array.isArray(locales) ? locales[0] : locales) || '').toLowerCase().replace(/_/g, '-');
    if (first.startsWith('zh')) return /hant|-tw|-hk|-mo/.test(first) ? 'zh-Hant' : 'zh-Hans';
    if (first.startsWith('ja')) return 'ja';
    if (first.startsWith('ko')) return 'ko';
    return 'en';
  }

  const STRINGS = (root && root.WebcamI18nStrings) || (typeof require === 'function' ? require('./i18n-strings.js') : {});
  const exact = new Map();
  const reverse = new Map();
  const patterns = [];
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function addPattern(text, key) {
    const parts = text.split(/\{(\d+)\}/);
    if (parts.length < 3) return;
    const literal = parts.filter((_, i) => i % 2 === 0).join('');
    if (literal.trim().length < 1) return;
    const order = parts.filter((_, i) => i % 2 === 1).map(Number);
    const source = parts.map((p, i) => (i % 2 ? '([\\s\\S]+?)' : escapeRe(p))).join('');
    patterns.push({ re: new RegExp('^' + source + '$'), key, order, weight: literal.length });
  }
  for (const [key, values] of Object.entries(STRINGS)) {
    exact.set(key, values);
    if (/\{\d+\}/.test(key)) addPattern(key, key);
    (values || []).forEach(v => {
      if (!v || v === key) return;
      if (!reverse.has(v)) reverse.set(v, key);
      if (/\{\d+\}/.test(v)) addPattern(v, key);
    });
  }
  patterns.sort((a, b) => b.weight - a.weight);

  const valueOf = (key, lang) => (lang === 'zh-Hant' ? key : (exact.get(key) || [])[COLUMN[lang]] || key);
  const cache = new Map();

  // Translates one whole string, or returns null when it is not known text.
  function lookup(core, lang, depth) {
    let key = exact.has(core) ? core : reverse.get(core);
    if (key === undefined && /[ \t\r\n]{2,}|[\t\r\n]/.test(core)) {
      const flat = core.replace(/[ \t\r\n]+/g, ' ');
      key = exact.has(flat) ? flat : reverse.get(flat);
    }
    if (key !== undefined) return valueOf(key, lang);
    if (depth > 3) return null;
    for (const p of patterns) {
      const m = p.re.exec(core);
      if (!m) continue;
      const caps = {};
      p.order.forEach((n, i) => { caps[n] = part(m[i + 1], lang, depth + 1); });
      return valueOf(p.key, lang).replace(/\{(\d+)\}/g, (all, n) => (n in caps ? caps[n] : all));
    }
    return null;
  }
  // A changing part: known text, or a list of known text, or left as it is.
  function part(text, lang, depth) {
    const whole = lookup(text.trim(), lang, depth);
    if (whole !== null) return text.replace(text.trim(), whole);
    const sep = text.includes('、') ? '、' : null;
    if (sep) return text.split(sep).map(x => lookup(x.trim(), lang, depth) ?? x).join(LIST_SEPARATOR[lang]);
    return text;
  }
  function translate(text, lang) {
    if (typeof text !== 'string' || !text.trim()) return text;
    let byLang = cache.get(lang);
    if (!byLang) cache.set(lang, (byLang = new Map()));
    if (byLang.has(text)) return byLang.get(text);
    const core = text.trim();
    const out = lookup(core, lang, 0);
    const result = out === null ? text : text.replace(core, out);
    if (byLang.size > 5000) byLang.clear();
    byLang.set(text, result);
    return result;
  }

  let current = 'zh-Hant';
  const listeners = [];
  // t('攝影機 {0}', [2]) → "Camera 2" (explicit use from scripts and the main process).
  function t(key, params, lang) {
    const out = translate(key, lang || current);
    if (!params) return out;
    const list = Array.isArray(params) ? params : [params];
    return out.replace(/\{(\d+)\}/g, (all, n) => (list[n] === undefined ? all : String(list[n])));
  }

  const api = {
    LANGS, CODES, FONTS, detect, translate, t,
    normalize: code => (CODES.includes(code) ? code : null),
    get lang() { return current; },
    get fontFamily() { return FONTS[current]; },
    setLang(code) { if (CODES.includes(code)) current = code; return current; },
    onChange(fn) { listeners.push(fn); }
  };
  if (typeof document === 'undefined') return api;

  // ---- Pages ----
  const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
  const textMemo = new WeakMap();
  const attrMemo = new WeakMap();
  const skipped = node => {
    const el = node.nodeType === 1 ? node : node.parentElement;
    return !el || !!el.closest('script,style,textarea,[data-i18n-skip]');
  };
  function doText(node) {
    if (skipped(node)) return;
    const value = node.nodeValue;
    const memo = textMemo.get(node);
    const src = memo && memo.out === value ? memo.src : value;
    const out = translate(src, current);
    textMemo.set(node, { src, out });
    if (out !== value) node.nodeValue = out;
  }
  function doAttrs(el) {
    if (skipped(el)) return;
    let memo = attrMemo.get(el);
    for (const name of ATTRS) {
      const value = el.getAttribute(name);
      if (value === null) continue;
      if (!memo) attrMemo.set(el, (memo = {}));
      const m = memo[name];
      const src = m && m.out === value ? m.src : value;
      const out = translate(src, current);
      memo[name] = { src, out };
      if (out !== value) el.setAttribute(name, out);
    }
  }
  function walk(rootNode) {
    if (!rootNode) return;
    if (rootNode.nodeType === 3) { doText(rootNode); return; }
    if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9 && rootNode.nodeType !== 11) return;
    if (rootNode.nodeType === 1) doAttrs(rootNode);
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) (node.nodeType === 3 ? doText(node) : doAttrs(node));
  }
  function paintLanguage() {
    const html = document.documentElement;
    html.lang = current;
    let style = document.getElementById('i18nFonts');
    if (!style) {
      style = document.createElement('style');
      style.id = 'i18nFonts';
      (document.head || html).appendChild(style);
    }
    style.textContent = `html,html body,html :is(#message,#matteStatus,#decorationError){font-family:${FONTS[current]}!important}`;
  }
  const observer = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'characterData') doText(r.target);
      else if (r.type === 'attributes') doAttrs(r.target);
      else r.addedNodes.forEach(walk);
    }
  });
  function start() {
    paintLanguage();
    walk(document.documentElement);
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  api.apply = function (code) {
    if (!CODES.includes(code)) return;
    const changed = code !== current;
    current = code;
    paintLanguage();
    walk(document.documentElement);
    if (changed) listeners.forEach(fn => { try { fn(current); } catch {} });
  };
  const desktop = root.desktop;
  current = (desktop && desktop.language && CODES.includes(desktop.language.active)) ? desktop.language.active : 'zh-Hant';
  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
  if (desktop && desktop.onLanguageChanged) desktop.onLanguageChanged(data => { if (data && data.active) api.apply(data.active); });
  return api;
});
