// Names, groups and small pictures of the camera effects and AR objects, shared by the
// settings window and the effects panel. Pictures are inline SVG built from these shapes.
(() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const effects = (() => {
    const c = (x, y, r) => `M${x} ${y - r}a${r} ${r} 0 1 0 .1 0`;
    const heart = (x, y, k) => `M${x} ${y + k}l${-k} ${-k}a${k / 2} ${k / 2} 0 0 1 ${k} ${-k * 0.6}a${k / 2} ${k / 2} 0 0 1 ${k} ${k * 0.6}z`;
    const spark = (x, y, k) => `M${x} ${y - k}l${k * .3} ${k * .7} ${k * .7} ${k * .3} ${-k * .7} ${k * .3} ${-k * .3} ${k * .7} ${-k * .3} ${-k * .7} ${-k * .7} ${-k * .3} ${k * .7} ${-k * .3}z`;
    const burst = (x, y, r) => [0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const t = a * Math.PI / 180; return `M${(x + Math.cos(t) * r * .35).toFixed(1)} ${(y + Math.sin(t) * r * .35).toFixed(1)}L${(x + Math.cos(t) * r).toFixed(1)} ${(y + Math.sin(t) * r).toFixed(1)}`; }).join('');
    const E = (id, name, desc, cat, isNew, bg, sil, more) => Object.assign({ id, name, desc, cat, isNew, bg, s: sil, p1: '', c1: 'none', p2: '', c2: 'none', w2: 2, p3: '', c3: 'none' }, more || {});
    const list = [
      E('bw', '黑白', '整個畫面轉為黑白', 'filter', false, '#9a9a9a', '#3c3c3c'),
      E('sepia', '復古褐色', '溫暖的老照片色調', 'filter', true, '#c9a676', '#6b4a28'),
      E('film', '舊電影', '泛黃＋跳動線條雜訊', 'filter', false, '#b8925e', '#5b4226', { p2: 'M30 0v70M118 0v70M142 0v44', c2: '#efe2c8', w2: 1.5, p3: c(20, 14, 2) + c(140, 60, 1.6), c3: '#2d2214' }),
      E('vhs', 'VHS 錄影帶', '色偏、掃描線與 PLAY 字樣', 'filter', true, '#3b4a6b', '#1c2235', { p2: 'M0 12h160M0 26h160M0 40h160M0 54h160', c2: '#8fa0c8', w2: 1, p3: 'M10 6l8 5-8 5z', c3: '#ffffff' }),
      E('night', '夜視鏡', '綠色雙筒視野與邊緣刻度', 'filter', true, '#1f4d22', '#0b2a0d', { p2: 'M17 35a34 32 0 1 1 68 0a34 32 0 1 1-68 0M75 35a34 32 0 1 1 68 0a34 32 0 1 1-68 0', c2: '#7dff8a', w2: 1.6 }),
      E('thermal', '熱感應', '紅外線熱影像配色', 'filter', true, '#2a1f8f', '#ff7a1a', { p3: c(80, 32, 8) + 'M66 70c2-10 6-14 14-14s12 4 14 14z', c3: '#ffe14d' }),
      E('pixel', '像素馬賽克', '畫面變成大格像素', 'filter', true, '#8fa6bd', '#4d6178', { p3: 'M0 0h20v20H0zM40 20h20v20H40zM120 0h20v20h-20zM100 40h20v20h-20zM20 50h20v20H20z', c3: '#6f88a3' }),
      E('spot', '聚光燈', '暖金色舞台光束與浮塵', 'filter', true, '#141922', '#6d5e4a', { p1: 'M80 2a46 36 0 1 0 .1 0', c1: '#fff1cc' }),
      E('rain', '下雨', '斜落的雨絲，畫面微暗', 'weather', false, '#5f7286', '#34414f', { p2: 'M16 6l-5 13M44 2l-5 13M70 10l-5 13M126 4l-5 13M150 14l-5 13M24 40l-5 13M144 44l-5 13M40 58l-4 10M130 58l-4 10M100 0l-4 10', c2: '#cfe3f5' }),
      E('snow', '下雪', '緩慢飄落的雪花', 'weather', false, '#9fb8cf', '#5d7287', { p3: c(18, 12, 3) + c(48, 32, 2.4) + c(30, 58, 3) + c(130, 16, 2.6) + c(150, 46, 3.2) + c(140, 64, 2) + c(74, 8, 2) + c(110, 6, 2.6) + c(10, 40, 2), c3: '#ffffff' }),
      E('storm', '打雷閃電', '左側藍白分岔閃電、雨絲與雷聲', 'weather', false, '#26304a', '#141a2b', { p3: 'M112 0 98 28h12L96 60l30-38h-14l12-22z', c3: '#fff6c4' }),
      E('fog', '起霧', '白霧從下方緩緩飄過', 'weather', true, '#8b9aa8', '#56636f', { p3: 'M0 44q20-8 40 0t40 0 40 0 40 0v26H0zM0 22q20-6 40 0t40 0 40 0 40 0v6q-20 6-40 0t-40 0-40 0-40 0z', c3: '#e8eef3' }),
      E('sakura', '櫻花飄落', '粉色花瓣隨風飄下', 'weather', true, '#f6d9e4', '#8a6f7d', { p3: c(20, 14, 3.2) + c(46, 40, 2.6) + c(126, 12, 3) + c(146, 46, 3.4) + c(30, 60, 2.4) + c(104, 4, 2.4) + c(12, 36, 2.6), c3: '#f28bb0' }),
      E('leaves', '落葉', '秋天的葉子旋轉飄落', 'weather', true, '#e9d8b8', '#7b6a52', { p3: 'M18 10q8-6 12 2-8 6-12-2zM130 14q8-6 12 2-8 6-12-2zM40 48q8-6 12 2-8 6-12-2zM140 52q8-6 12 2-8 6-12-2zM104 4q6-5 10 2-6 5-10-2z', c3: '#d9662b' }),
      E('crow', '烏鴉飛過', '飛過一次，留下冷場刪節號', 'fun', false, '#d9e4ef', '#7d8ea3', { p2: 'M30 18h44', c2: '#9fb0c4', p3: 'M96 16c8-11 18-14 27-12-6 2-10 5-11 9 6-2 13-2 19 2-8 0-14 2-18 6-5 5-12 6-17 5z', c3: '#1d1d22' }),
      E('hearts', '愛心飄浮', '愛心從下往上飄', 'anim', true, '#fbe3ea', '#9a7b86', { p3: heart(24, 30, 7) + heart(132, 20, 8) + heart(146, 52, 5) + heart(108, 8, 5) + heart(38, 58, 5), c3: '#e5457a' }),
      E('confetti', '彩帶灑落', '慶祝用的彩色紙片', 'anim', true, '#fff4dc', '#8f8471', { p2: 'M30 10l6 6M100 6l6 6M140 20l-6 6M16 30l6 6M130 44l6 6M60 4l-4 6', c2: '#f28c38', w2: 2.5, p3: 'M14 8h6v4h-6zM50 20h6v4h-6zM128 10h6v4h-6zM148 34h6v4h-6zM30 46h6v4h-6zM112 52h6v4h-6z', c3: '#2463dc' }),
      E('fireworks', '煙火', '背景綻放煙火', 'anim', true, '#141a33', '#070b1c', { p2: burst(36, 22, 18) + burst(128, 18, 14), c2: '#ffd25a', w2: 1.8 }),
      E('bubbles', '泡泡', '透明泡泡往上飄', 'anim', true, '#cfeaf5', '#6f8f9c', { p2: c(22, 20, 7) + c(48, 48, 5) + c(130, 22, 9) + c(146, 54, 5) + c(110, 8, 4), c2: '#ffffff' }),
      E('stars', '星星閃爍', '畫面四周閃亮小星星', 'anim', true, '#2b2f55', '#12142b', { p3: spark(22, 16, 7) + spark(136, 14, 8) + spark(146, 48, 5) + spark(30, 52, 5) + spark(108, 30, 4), c3: '#ffe27a' }),
      E('speed', '漫畫集中線', '四周集中線，強調重點', 'fun', true, '#73859b', '#4b5565', { p2: 'M0 0l30 14M160 0l-30 14M0 70l30-14M160 70l-30-14M0 35h22M160 35h-22M40 0l10 10M120 0l-10 10M40 70l10-10M120 70l-10-10', c2: '#ffffff', w2: 1.6 }),
      E('awkward', '尷尬黑線', '紫色陰影、黑線與汗滴', 'fun', true, '#e6e9ee', '#7d8ea3', { p2: 'M70 2v11M80 1v12M90 2v11', c2: '#1d1d22', w2: 2.5 }),
      E('shake', '畫面震動', '畫面左右晃動，表現震驚', 'fun', true, '#d9e4ef', '#7d8ea3', { p2: 'M44 24h-14M44 34h-18M44 44h-12M116 24h14M116 34h18M116 44h12', c2: '#52657e', w2: 2.5 }),
      E('countdown', '倒數 3·2·1', '大字倒數後自動消失', 'fun', true, '#1f2a44', '#0f1626', { p2: 'M70 12h20l-10 12c8 0 12 4 12 10s-6 10-12 10-10-2-12-5', c2: '#ffffff', w2: 5 }),
      E('question', '問號飄出', '頭上冒出問號', 'fun', true, '#fff1dc', '#9a8a72', { p2: 'M100 12a6 6 0 1 1 6 7v4M58 16a5 5 0 1 1 5 6v3', c2: '#e07b00', w2: 3, p3: c(106, 29, 1.8) + c(63, 30, 1.6), c3: '#e07b00' })
    ];
    list.push(E('clap', '鼓掌', '綜藝掌聲與彩紙', 'fun', true, '#ffedca', '#556584', { emoji: '👏' }));
    list.push(E('like', '給你一個讚', '大拇指與星芒', 'fun', true, '#ffedca', '#556584', { emoji: '👍' }));
    list.push(E('koi', '神來一筆', '金色錦鯉躍出水墨山景', 'anim', true, '#ffedca', '#556584', { emoji: '🐟' }));
    list.push(E('sun', '大太陽', '陽光與旋轉光芒', 'weather', true, '#cff1fa', '#556584', { emoji: '☀️' }));
    list.push(E('breeze', '風和日麗', '微風、白雲與綠葉', 'weather', true, '#cff1fa', '#556584', { emoji: '🍃' }));
    list.push(E('guest', '窗邊訪客', '長頸鹿探出頭', 'fun', true, '#ffedca', '#556584', { emoji: '🦒' }));
    list.push(E('ghost', '靈魂出竅', '攝影機殘影向上飄離', 'fun', true, '#ffedca', '#556584', { emoji: '👻' }));
    list.push(E('tear', '破框登場', '從金黃紙張中央破框登場', 'fun', true, '#ffedca', '#556584', { emoji: '⚡' }));
    list.push(E('rainbow', '雨後彩虹', '彩虹從雲間展開', 'weather', true, '#cff1fa', '#556584', { emoji: '🌈' }));
    return list;
  })();
  const ar = (() => {
    const c = (x, y, r) => `M${x} ${y - r}a${r} ${r} 0 1 0 .1 0`;
    const el = (x, y, rx, ry) => `M${x} ${y - ry}a${rx} ${ry} 0 1 0 .1 0`;
    const star = (x, y, k) => `M${x} ${y - k}l${k * .3} ${k * .7} ${k * .7} ${k * .3} ${-k * .7} ${k * .3} ${-k * .3} ${k * .7} ${-k * .3} ${-k * .7} ${-k * .7} ${-k * .3} ${k * .7} ${-k * .3}z`;
    const heart = (x, y, k) => `M${x} ${y + k}l${-k} ${-k}a${k / 2} ${k / 2} 0 0 1 ${k} ${-k * 0.6}a${k / 2} ${k / 2} 0 0 1 ${k} ${k * 0.6}z`;
    const A = (id, area, name, isNew, more) => Object.assign({ id, area, name, isNew, p1: '', c1: 'none', p2: '', c2: 'none', p3: '', c3: 'none', w3: 2, note: '' }, more);
    const items = [
      A('party', 'head', '派對帽', false, { p1: 'M20 5 31 35H9z', c1: '#f28c38', p2: c(20, 5, 3.5), c2: '#2463dc', p3: 'M14 23h12M12 29h16', c3: '#ffffff', w3: 2.5 }),
      A('tophat', 'head', '紳士帽', false, { p1: 'M11 6h18v22H11zM4 28h32v5H4z', c1: '#262a33', p2: 'M11 22h18v4H11z', c2: '#c0392b' }),
      A('afro', 'head', '爆炸頭假髮', false, { p1: c(20, 15, 11) + c(9, 20, 7) + c(31, 20, 7) + c(12, 9, 6) + c(28, 9, 6), c1: '#7a4a2a', p2: el(20, 27, 8, 9), c2: '#f2c9a0' }),
      A('longhair', 'head', '金色長假髮', false, { p1: 'M8 36V17C8 9 13 4 20 4s12 5 12 13v19h-6V18H14v18z', c1: '#e0b13a', p2: el(20, 20, 7, 9), c2: '#f2c9a0' }),
      A('crown', 'head', '皇冠', true, { p1: 'M6 30 8 12l7 8 5-12 5 12 7-8 2 18z', c1: '#e9b52f', p2: 'M6 29h28v5H6z' + c(20, 22, 2.5), c2: '#c0392b' }),
      A('catears', 'head', '貓耳', true, { p1: 'M5 30 9 6l12 13zM35 30 31 6 19 19z', c1: '#3b3b44', p2: 'M10 24l2-12 6 7zM30 24l-2-12-6 7z', c2: '#f4a6b8' }),
      A('bunny', 'head', '兔耳', true, { p1: 'M11 36c-5-10-5-28 2-33 7 5 7 23 2 33zM29 36c5-10 5-28-2-33-7 5-7 23-2 33z', c1: '#f5f5f7', p2: 'M13 31c-2-8-2-19 0-24 2 5 2 16 0 24zM27 31c2-8 2-19 0-24-2 5-2 16 0 24z', c2: '#f4a6b8', p3: 'M11 36c-5-10-5-28 2-33 7 5 7 23 2 33zM29 36c5-10 5-28-2-33-7 5-7 23-2 33z', c3: '#b9c4d4', w3: 1.5 }),
      A('santa', 'head', '聖誕帽', true, { p1: 'M6 29C10 13 18 5 28 7c4 1 6 6 6 12-4-5-8-6-11-4z', c1: '#d8342c', p2: 'M4 28h27v6H4z' + c(34, 20, 3.5), c2: '#ffffff', p3: 'M4 28h27v6H4z' + c(34, 20, 3.5), c3: '#c9d1dc', w3: 1.2 }),
      A('chef', 'head', '廚師帽', true, { p1: 'M10 24a7 7 0 0 1 2-14 8 8 0 0 1 16 0 7 7 0 0 1 2 14v10H10z', c1: '#ffffff', p3: 'M10 24a7 7 0 0 1 2-14 8 8 0 0 1 16 0 7 7 0 0 1 2 14v10H10zM10 28h20', c3: '#9aa6b8', w3: 1.5 }),
      A('halo', 'head', '天使光環', true, { p3: el(20, 16, 14, 5), c3: '#e9b52f', w3: 3.5, p2: el(20, 16, 14, 5), c2: '#fff6d6' }),
      A('wizard', 'head', '魔法帽', true, { p1: 'M20 2 31 31H9zM3 30h34v5H3z', c1: '#4b3aa8', p2: star(20, 20, 6), c2: '#ffd25a' }),
      A('grad', 'head', '博士帽', true, { p1: 'M20 8 38 16 20 24 2 16zM10 20v8c4 4 16 4 20 0v-8l-10 4z', c1: '#262a33', p3: 'M34 17v13', c3: '#e9b52f', w3: 2 }),
      A('mask', 'face', '口罩', false, { p1: 'M9 13h22v15a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z', c1: '#dbeefa', p3: 'M3 15c4 0 6 3 7 3M37 15c-4 0-6 3-7 3M9 13h22v15H9zM13 19h14M13 24h14', c3: '#7aa6c8', w3: 1.6 }),
      A('shades', 'face', '墨鏡', false, { p1: 'M5 15h13v10H5zM22 15h13v10H22z', c1: '#262a33', p3: 'M4 15h32', c3: '#262a33', w3: 2.5 }),
      A('mustache', 'face', '鬍子', false, { p1: 'M20 18c-3-4-9-5-13-1-2 2-3 6 0 7 1-3 4-4 7-2 3 2 5 1 6-1 1 2 3 3 6 1 3-2 6-1 7 2 3-1 2-5 0-7-4-4-10-3-13 1z', c1: '#3b2a1f' }),
      A('clown', 'face', '小丑鼻', false, { p1: c(20, 20, 9), c1: '#e0433a', p2: c(17, 17, 2.5), c2: '#ffcfcb' }),
      A('heartglasses', 'face', '愛心眼鏡', true, { p1: heart(12, 18, 7) + heart(28, 18, 7), c1: '#e5457a', p3: 'M18 17h4M5 16H2M35 16h3', c3: '#8a2a4a', w3: 2 }),
      A('round', 'face', '圓框眼鏡', true, { p3: c(12, 20, 6) + c(28, 20, 6) + 'M18 20h4M6 19H3M34 19h3', c3: '#5a4632', w3: 2 }),
      A('pirate', 'face', '海盜眼罩', true, { p1: 'M23 14h12v9a6 6 0 0 1-12 0z', c1: '#262a33', p3: 'M4 9l32 13', c3: '#262a33', w3: 2 }),
      A('blush', 'face', '腮紅', true, { p1: el(10, 21, 6, 4) + el(30, 21, 6, 4), c1: '#f4a6b8', p3: 'M7 20l2 2M11 20l2 2M27 20l2 2M31 20l2 2', c3: '#e07b98', w3: 1.2 }),
      A('whiskers', 'face', '貓鬍鬚', true, { p1: 'M17 18h6l-3 4z', c1: '#f4a6b8', p3: 'M3 15l12 4M3 22h12M3 29l12-4M37 15l-12 4M37 22H25M37 29l-12-4', c3: '#3b3b44', w3: 1.8 }),
      A('pig', 'face', '豬鼻', true, { p1: el(20, 20, 11, 8), c1: '#f6a5b5', p2: el(16, 20, 2, 3) + el(24, 20, 2, 3), c2: '#b0566a' }),
      A('groucho', 'face', '大鼻子眼鏡', true, { p1: 'M20 17c-4 0-6 9-2 12h4c4-3 2-12-2-12z', c1: '#f2b48c', p2: 'M10 33c3-3 7-3 10-1 3-2 7-2 10 1-3 2-7 2-10 0-3 2-7 2-10 0z', c2: '#3b2a1f', p3: c(11, 12, 5) + c(29, 12, 5) + 'M16 12h8', c3: '#262a33', w3: 2 }),
      A('bowtie', 'body', '領結', false, { p1: 'M5 11 18 18v4L5 29zM35 11 22 18v4l13 7z', c1: '#c0392b', p2: 'M17 16h6v8h-6z', c2: '#922b21' }),
      A('scarf', 'body', '圍巾', false, { p1: 'M6 10c8 4 20 4 28 0v8c-8 4-20 4-28 0zM22 17h8v19h-8z', c1: '#c0392b', p3: 'M23 26h6M23 31h6', c3: '#f5e6c8', w3: 2 }),
      A('medal', 'body', '金牌', false, { p1: c(20, 26, 9), c1: '#e9b52f', p3: 'M13 4l7 14 7-14', c3: '#2463dc', w3: 4 }),
      A('tie', 'body', '領帶', true, { p1: 'M17 5h6l-1 6 4 20-6 6-6-6 4-20z', c1: '#2463dc', p2: 'M17 5h6l-1 6h-4z', c2: '#174ea6' }),
      A('lei', 'body', '夏威夷花圈', true, { p1: c(7, 10, 4.5) + c(12, 19, 4.5) + c(20, 24, 4.5) + c(28, 19, 4.5) + c(33, 10, 4.5), c1: '#f28bb0', p2: c(7, 10, 1.6) + c(12, 19, 1.6) + c(20, 24, 1.6) + c(28, 19, 1.6) + c(33, 10, 1.6), c2: '#ffd25a' }),
      A('sash', 'body', '今日主角綬帶', true, { p1: 'M6 2h8l20 36h-8z', c1: '#d8342c', p2: c(12, 12, 4.5), c2: '#e9b52f' }),
      A('wings', 'body', '天使翅膀', true, { p1: 'M18 15C10 4 1 8 3 17c1 6 6 10 15 8zM22 15c8-11 17-7 15 2-1 6-6 10-15 8z', c1: '#ffffff', p3: 'M18 15C10 4 1 8 3 17c1 6 6 10 15 8zM22 15c8-11 17-7 15 2-1 6-6 10-15 8zM6 15c3 2 7 3 11 3M34 15c-3 2-7 3-11 3', c3: '#9aa6b8', w3: 1.5, note: '去背時最自然' }),
      A('bighead', 'fun', '大頭公仔', false, { p1: c(20, 15, 12), c1: '#f2c9a0', p2: 'M15 40c1-8 2-11 5-11s4 3 5 11z' + c(16, 14, 1.6) + c(24, 14, 1.6), c2: '#5d6b80', p3: 'M15 19q5 4 10 0', c3: '#262a33', w3: 1.8 }),
      A('fire', 'fun', '頭頂冒火', true, { p1: 'M20 3c6 8 12 12 12 20a12 12 0 0 1-24 0c0-6 4-8 6-14 2 4 3 6 6 6 1-4 0-8 0-12z', c1: '#f28c38', p2: 'M20 18c3 4 6 6 6 10a6 6 0 0 1-12 0c0-3 2-5 4-8 1 2 2 2 2-2z', c2: '#ffd25a' }),
      A('cloud', 'fun', '頭上烏雲', true, { p1: 'M10 22a6 6 0 0 1 3-11 8 8 0 0 1 15 1 5 5 0 0 1 2 10z', c1: '#5d6b80', p3: 'M14 26l-2 6M21 26l-2 6M28 26l-2 6', c3: '#2463dc', w3: 2 }),
      A('dizzy', 'fun', '星星繞頭', true, { p1: star(7, 23, 5) + star(33, 21, 5) + star(20, 12, 4.5), c1: '#e9b52f', p3: el(20, 22, 16, 6), c3: '#b9c4d4', w3: 1.5 }),
      A('heartring', 'fun', '愛心環繞', true, { p1: heart(8, 18, 5) + heart(32, 16, 5) + heart(20, 28, 5), c1: '#e5457a', p3: el(20, 22, 16, 6), c3: '#f4a6b8', w3: 1.5 }),
      A('bulb', 'fun', '靈光一閃', true, { p1: 'M20 7a10 10 0 0 0-6 18v5h12v-5a10 10 0 0 0-6-18z', c1: '#ffd25a', p2: 'M15 31h10v4H15z', c2: '#8a96a8', p3: 'M20 1v2M5 15H3M37 15h-2M8 5l1.5 1.5M32 5l-1.5 1.5', c3: '#e9b52f', w3: 2 }),
      A('steam', 'fun', '頭頂冒煙', true, { p1: c(12, 22, 6) + c(28, 22, 6) + c(20, 13, 7), c1: '#c3ccd8', p3: 'M15 36l3-4M25 36l-3-4', c3: '#d8342c', w3: 2.2 })
    ];
    items.push(A('bird', 'body', '肩上小鳥', true, { emoji: '🐦' }));
    items.push(A('dragon', 'body', '口袋小龍', true, { emoji: '🐲' }));
    items.push(A('starframes', 'face', '星星眼鏡', true, { emoji: '⭐' }));
    items.push(A('loading', 'fun', '腦袋載入中', true, { emoji: '⏳' }));
    items.push(A('galaxy', 'fun', '腦洞大開', true, { emoji: '🪐' }));
    items.push(A('power', 'fun', '快沒電了', true, { emoji: '🪫' }));
    items.push(A('sprout', 'head', '頭頂發芽', true, { emoji: '🌱' }));
    return items;
  })();
  const effectGroups = [['fun', '綜藝效果', '綜藝', '上課提醒、搞笑轉場'], ['anim', '動畫', '動畫', '從畫面經過或飄動的小動畫'], ['filter', '畫面濾鏡', '濾鏡', '改變整個畫面的顏色與質感'], ['weather', '天氣氛圍', '天氣', '飄在畫面上的天氣效果']]
    .map(([id, name, short, hint]) => ({ id, name, short, hint }));
  const arAreas = [['head', '頭部', '頭部'], ['face', '臉部', '臉部'], ['body', '身體', '身體'], ['fun', '綜藝效果', '綜藝']].map(([id, name, short]) => ({ id, name, short }));
  const SILHOUETTE = 'M80 17a13 13 0 1 0 .1 0M52 70c3-18 13-26 28-26s25 8 28 26z';
  function effectThumb(e) {
    return `<svg viewBox="0 0 160 70" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="160" height="70" fill="${e.bg}"/><path d="${e.p1}" fill="${e.c1}"/><path d="${SILHOUETTE}" fill="${e.s}"/><path d="${e.p2}" fill="none" stroke="${e.c2}" stroke-width="${e.w2}" stroke-linecap="round" stroke-linejoin="round"/><path d="${e.p3}" fill="${e.c3}"/>${e.emoji ? `<text x="107" y="46" font-size="39" font-family="Segoe UI Emoji">${e.emoji}</text>` : ""}</svg>`;
  }
  function arIcon(a) {
    if (a.id==="afro" || a.id==="longhair") return `<svg viewBox="0 0 40 40"><ellipse cx="20" cy="21" rx="6" ry="8" fill="#edc9a4"/><image href="assets/${a.id}.png" width="40" height="40"/></svg>`;
    if(a.emoji) return `<svg viewBox="0 0 40 40"><text x="2" y="32" font-family="Segoe UI Emoji" font-size="30">${a.emoji}</text></svg>`;
    return `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="${a.p1}" fill="${a.c1}"/><path d="${a.p2}" fill="${a.c2}"/><path d="${a.p3}" fill="none" stroke="${a.c3}" stroke-width="${a.w3}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  // Show effects in the order of their groups.
  effects.sort((a, b) => effectGroups.findIndex(g => g.id === a.cat) - effectGroups.findIndex(g => g.id === b.cat));
  const byId = { effects: Object.fromEntries(effects.map(e => [e.id, e])), ar: Object.fromEntries(ar.map(a => [a.id, a])) };
  window.FxCatalog = { effects, ar, effectGroups, arAreas, effectThumb, arIcon, byId, esc };
})();
