/* VinMair · core.js — состояние, утилиты, темы, вход, каркас, сайдбар */
(function () {
  'use strict';

  const VM = window.VM = window.VM || {};
  const ICON = window.VMIcon;
  const SEED = window.VinSeed;
  const { GRADS, ACCENTS } = SEED;
  const STORE_KEY = 'vinmair.state.v1';
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

  Object.assign(VM, {
    STORE_KEY,
    els: {
      authRoot: document.getElementById('authRoot'),
      appRoot: document.getElementById('appRoot'),
      overlayRoot: document.getElementById('overlayRoot'),
      toastRoot: document.getElementById('toastRoot'),
      callRoot: document.getElementById('callRoot')
    },
    state: null,
    modalState: null,
    menuEl: null,
    chatSearch: { open: false, query: '', index: 0 },
    typing: {},
    typingTimers: {},
    transient: { replyTo: null, editingId: null, recording: null },
    call: null,
    audioPlayer: null
  });

  // ===== БАЗОВЫЕ УТИЛИТЫ =====
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function uid(prefix) {
    return (prefix || 'id') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function initials(name) { return (String(name || '?').trim().charAt(0) || '?').toUpperCase(); }
  function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
  function plural(n, forms) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }
  function fmtCount(n) { return Number(n || 0).toLocaleString('ru-RU'); }
  function fmtShort(n) {
    n = Number(n || 0);
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace('.', ',').replace(',0', '') + ' млн';
    if (n >= 100000) return Math.round(n / 1000) + ' тыс.';
    if (n >= 1000) return (n / 1000).toFixed(1).replace('.', ',').replace(',0', '') + ' тыс.';
    return String(n);
  }
  function fmtBytes(b) {
    b = Number(b || 0);
    if (b < 1024) return b + ' Б';
    if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' КБ';
    return (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' МБ';
  }
  function fmtTime(ts) { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function isSameDay(a, b) { return dayKey(a) === dayKey(b); }
  function daysAgo(ts) { const a = new Date(ts); a.setHours(0, 0, 0, 0); const b = new Date(); b.setHours(0, 0, 0, 0); return Math.round((b - a) / 86400000); }
  function fmtListTime(ts) {
    const d = new Date(ts), now = new Date();
    if (isSameDay(ts, now)) return fmtTime(ts);
    const diff = daysAgo(ts);
    if (diff === 1) return 'вчера';
    if (diff > 1 && diff < 7) return WEEKDAYS[d.getDay()];
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getFullYear()).slice(2);
  }
  function fmtDateDivider(ts) {
    const diff = daysAgo(ts), d = new Date(ts), now = new Date();
    if (diff === 0) return 'Сегодня';
    if (diff === 1) return 'Вчера';
    let out = d.getDate() + ' ' + MONTHS_GEN[d.getMonth()];
    if (d.getFullYear() !== now.getFullYear()) out += ' ' + d.getFullYear();
    return out;
  }
  function fmtLastSeen(ts) {
    if (!ts) return 'не в сети';
    const diff = Date.now() - ts;
    if (diff < 60000) return 'только что';
    const m = Math.floor(diff / 60000);
    if (m < 60) return m + ' мин назад';
    const h = Math.floor(m / 60);
    if (h < 24) return h + ' ' + plural(h, ['час', 'часа', 'часов']) + ' назад';
    const d = Math.floor(h / 24);
    if (d === 1) return 'вчера';
    return d + ' ' + plural(d, ['день', 'дня', 'дней']) + ' назад';
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    if (m >= 60) { const h = Math.floor(m / 60); return h + ' ч ' + (m % 60) + ' мин'; }
    return m + ':' + String(s).padStart(2, '0');
  }
  function fmtCallSpan(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    if (m >= 60) return Math.floor(m / 60) + ' ч ' + (m % 60) + ' мин';
    return m + ' мин ' + s + ' сек';
  }
  function linkify(text) {
    return esc(text).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)»"])/g, m => `<a href="${m}" target="_blank" rel="noopener noreferrer">${m}</a>`);
  }
  function ellipsis(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function initialsAvatar(av, size, opts) {
    opts = opts || {};
    av = av || { text: '?', grad: 'violet' };
    const g = GRADS[av.grad] || GRADS.violet;
    const content = av.emoji ? `<span class="av-emoji">${esc(av.emoji)}</span>` : esc(av.text || '?');
    const cls = ['avatar', opts.squircle ? 'squircle' : '', size ? 'sz-' + size : '', opts.cls || ''].filter(Boolean).join(' ');
    const avEl = `<span class="${cls}" style="--g1:${g[0]};--g2:${g[1]}" aria-hidden="true">${content}</span>`;
    if (opts.presence === undefined) return avEl;
    return `<span class="av-wrap">${avEl}<span class="presence ${opts.presence ? '' : 'off'}"></span></span>`;
  }
  function avatarHtml(av, size, opts) {
    opts = opts || {};
    if (opts.presence !== undefined) {
      const inner = initialsAvatar(av, size, { squircle: opts.squircle, cls: opts.cls });
      return `<span class="av-wrap">${inner}<span class="presence ${opts.presence ? '' : 'off'}"></span></span>`;
    }
    return initialsAvatar(av, size, { squircle: opts.squircle, cls: opts.cls });
  }
  function userAvatar(size, opts) {
    const u = VM.state.user;
    return initialsAvatar({ text: initials(u.name), grad: u.grad }, size, opts || {});
  }
  function userAvatarData() { return { text: initials(VM.state.user.name), grad: VM.state.user.grad }; }
  function translit(str) {
    const map = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
    return String(str || '').toLowerCase().split('').map(c => (c in map ? map[c] : c)).join('').replace(/[^a-z0-9_.]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
  }
  function normalize(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }

  Object.assign(VM, { esc, uid, clamp, initials, firstName, plural, fmtCount, fmtShort, fmtBytes, fmtTime, dayKey, isSameDay, daysAgo, fmtListTime, fmtDateDivider, fmtLastSeen, fmtDuration, fmtCallSpan, linkify, ellipsis, avatarHtml, userAvatar, userAvatarData, translit, normalize, gradStyle: g => { const p = GRADS[g] || GRADS.violet; return `--g1:${p[0]};--g2:${p[1]}`; } });

  // ===== ПОЛЬЗОВАТЕЛЬ, ЧАТЫ, ПОСЛЕДНИЕ СООБЩЕНИЯ =====
  function getChat(id) { return VM.state && VM.state.chats ? VM.state.chats[id] : null; }
  function activeChat() { return getChat(VM.state && VM.state.activeChatId); }
  function chatLastTs(chat) { const m = chat.messages; return m && m.length ? m[m.length - 1].ts : 0; }
  function lastMessage(chat) { const m = chat.messages; return m && m.length ? m[m.length - 1] : null; }
  function senderName(chat, fromId) {
    if (fromId === 'me') return VM.state.user.name;
    const c = VM.state.contacts[fromId];
    if (c) return c.name;
    const ch = getChat(fromId);
    return ch ? ch.title : chat.title;
  }
  function senderInfo(chat, fromId) {
    if (chat.type === 'channel') return { name: chat.title, avatar: chat.avatar };
    if (fromId === 'me') return { name: VM.state.user.name, avatar: userAvatarData() };
    const c = VM.state.contacts[fromId];
    if (c) return { name: c.name, avatar: c.avatar, online: c.online };
    return { name: chat.title, avatar: chat.avatar };
  }
  function canWrite(chat) { return chat.type === 'channel' ? !!chat.owner : true; }
  function messagePlainText(msg) {
    if (!msg) return '';
    if (msg.type === 'text') return msg.text || '';
    if (msg.type === 'sticker') return (window.VinStickers.find(msg.stickerId).label) + ' · стикер';
    if (msg.type === 'image') return msg.caption || 'Фото';
    if (msg.type === 'file') return msg.media ? msg.media.name : 'Файл';
    if (msg.type === 'voice') return 'Голосовое сообщение · ' + fmtDuration(msg.media && msg.media.duration ? Math.max(1, msg.media.duration) : 1);
    if (msg.type === 'call') return callSummary(msg.call);
    return '';
  }
  function callSummary(call) {
    if (!call) return 'Звонок';
    if (call.status === 'missed') return 'Пропущенный звонок';
    if (call.status === 'declined') return 'Звонок отклонён';
    if (call.status === 'canceled') return 'Звонок отменён';
    return (call.video ? 'Видеозвонок' : 'Звонок') + ' · ' + fmtDuration(call.duration || 0);
  }
  function previewText(chat, msg) {
    if (!msg) return 'Нет сообщений';
    if (msg.type === 'sticker') return `<span class="sticker-preview">${esc(VinStickers.find(msg.stickerId).label)} · стикер</span>`;
    if (msg.type === 'image') return `${ICON('image', 13)} ${esc(msg.caption || 'Фото')}`;
    if (msg.type === 'file') return `${ICON('file', 13)} ${esc(msg.media ? msg.media.name : 'Файл')}`;
    if (msg.type === 'voice') return `${ICON('mic', 13)} Голосовое · ${fmtDuration(msg.media ? Math.max(1, msg.media.duration) : 1)}`;
    if (msg.type === 'call') {
      const c = msg.call || {};
      const ic = c.status === 'missed' ? 'phoneMissed' : (c.direction === 'out' ? 'phoneOut' : 'phoneIn');
      return `${ICON(ic, 13)} ${esc(callSummary(c))}`;
    }
    if (msg.type === 'system') return esc(msg.text || '');
    let prefix = '';
    if (chat.type === 'group' && msg.from !== 'me') prefix = `<span class="prefix">${esc(firstName(senderName(chat, msg.from)))}: </span>`;
    else if (chat.type !== 'channel' && chat.type !== 'saved' && msg.from === 'me') prefix = '<span class="prefix">Вы: </span>';
    return prefix + esc(ellipsis((msg.text || '').replace(/\s+/g, ' '), 120));
  }
  function chatStatus(chat) {
    if (chat.type === 'channel') return fmtCount(chat.subscribers || 1) + ' ' + plural(chat.subscribers || 1, ['подписчик', 'подписчика', 'подписчиков']);
    if (chat.type === 'group') return (chat.members ? chat.members.length : 1) + ' ' + plural(chat.members ? chat.members.length : 1, ['участник', 'участника', 'участников']);
    if (chat.type === 'saved') return 'ваши заметки и файлы';
    if (chat.type === 'bot') return 'онлайн-помощник';
    return chat.online ? 'в сети' : 'был(а) ' + fmtLastSeen(chat.lastSeen);
  }
  Object.assign(VM, { getChat, activeChat, chatLastTs, lastMessage, senderName, senderInfo, canWrite, messagePlainText, callSummary, previewText, chatStatus });

  // ===== ХРАНИЛИЩЕ =====
  function hydrateState(s) {
    if (!s || !s.user || !s.chats) return null;
    s.settings = Object.assign({ accent: 'violet', wallpaper: 'cosmos', sounds: true, bgAnim: true }, s.settings || {});
    s.ui = Object.assign({ nav: 'chats', search: '', filter: 'all', channelCategory: 'all', channelSearch: '', contactSearch: '', callsFilter: 'all', drafts: {}, emojiOpen: false, emojiTab: 'smile', stickerOpen: false, stickerPack: 'mood', recentStickers: ['mood-hi', 'cat-love'], recentEmoji: ['😊', '🔥', '💜'], infoOpen: false, mobileChat: false }, s.ui || {});
    if (!ACCENTS[s.settings.accent]) s.settings.accent = 'violet';
    s.ui.emojiOpen = false; s.ui.stickerOpen = false; s.ui.infoOpen = false; s.ui.mobileChat = false;
    if (!s.chats[s.activeChatId]) s.activeChatId = Object.keys(s.chats)[0] || null;
    Object.keys(s.chats).forEach(id => {
      const c = s.chats[id];
      c.messages = c.messages || [];
      c.unread = c.unread || 0;
      c.messages.forEach(m => { if (!m.reactions) m.reactions = {}; if (!m.id) m.id = uid('m'); });
    });
    return s;
  }
  function loadState() {
    try { const raw = localStorage.getItem(STORE_KEY); if (!raw) return null; return hydrateState(JSON.parse(raw)); } catch (e) { return null; }
  }
  function saveState() {
    if (!VM.state) return false;
    // В серверном режиме локально хранятся только настройки интерфейса (тема, черновики, открытый чат).
    // Переписка и профиль сохраняются на сервере через VM.net.
    if (VM.net && VM.net.saveLocal) return VM.net.saveLocal(VM.state);
    return false;
  }
  VM.hydrateState = hydrateState; VM.loadState = loadState; VM.saveState = saveState;

  // ===== ТЕМА И ОФОРМЛЕНИЕ =====
  function applyTheme() {
    const s = VM.state;
    const acc = ACCENTS[s && s.settings ? s.settings.accent : 'violet'] || ACCENTS.violet;
    const root = document.documentElement.style;
    root.setProperty('--accent-rgb', acc.rgb);
    root.setProperty('--accent2-rgb', acc.rgb2);
    root.setProperty('--accent-hex', acc.c1);
    root.setProperty('--accent2-hex', acc.c2);
    document.body.classList.toggle('no-bg-anim', !!(s && s.settings && !s.settings.bgAnim));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', '#04040a');
  }
  VM.applyTheme = applyTheme;

  // ===== ЗВУКИ =====
  let audioCtx = null;
  function sfx(kind) {
    if (!VM.state || !VM.state.settings.sounds) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const presets = {
        send: [[620, 0, 0.055, 0.045], [880, 0.055, 0.09, 0.04]],
        receive: [[520, 0, 0.075, 0.045], [660, 0.075, 0.11, 0.04]],
        call: [[440, 0, 0.16, 0.06], [554, 0.18, 0.2, 0.055]],
        end: [[440, 0, 0.11, 0.05], [330, 0.12, 0.17, 0.045]],
        error: [[240, 0, 0.14, 0.055], [200, 0.15, 0.18, 0.05]]
      };
      const notes = presets[kind] || presets.send;
      notes.forEach(([f, at, dur, vol]) => {
        const t = audioCtx.currentTime + at;
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t); o.stop(t + dur + 0.03);
      });
    } catch (e) { /* звук не критичен */ }
  }
  VM.sfx = sfx;

  // ===== УВЕДОМЛЕНИЯ =====
  function toast(text, kind, ms) {
    const root = VM.els.toastRoot;
    if (!root) return;
    kind = kind || 'info';
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    const iconName = kind === 'success' ? 'check' : kind === 'error' ? 'ban' : kind === 'call' ? 'phone' : 'sparkles';
    el.innerHTML = `${ICON(iconName, 16)}<span>${esc(text)}</span>`;
    root.appendChild(el);
    while (root.children.length > 4) root.removeChild(root.firstElementChild);
    setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 280); }, ms || 3000);
  }
  VM.toast = toast;

  // ===== ЗВЁЗДНОЕ НЕБО =====
  VM.initStarfield = function () {
    const canvas = document.getElementById('starfield');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const BUCKETS = 12, TAU = Math.PI * 2;
    const colors = Array.from({ length: BUCKETS + 1 }, (_, i) => `rgba(255,255,255,${(i / BUCKETS).toFixed(3)})`);
    const buckets = Array.from({ length: BUCKETS + 1 }, () => []);
    let W = 0, H = 0, stars = [], raf = 0, start = 0, last = -100, resizeTimer = 0;
    let mx = 0, my = 0, tx = 0, ty = 0;
    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = W < 768 ? 120 : 210;
      stars = Array.from({ length: n }, () => ({
        x: Math.random() * W, y: Math.random() * H,
        r: Math.random() * 1.3 + 0.4, a: Math.random() * 0.45 + 0.25,
        sp: Math.random() * 0.008 + 0.004, ph: Math.random() * TAU, depth: Math.random() * 0.8 + 0.2
      }));
      if (reduce.matches) draw(0);
    }
    function draw(time) {
      ctx.clearRect(0, 0, W, H);
      mx += (tx - mx) * 0.025; my += (ty - my) * 0.025;
      const px = (mx - W / 2) * 0.012, py = (my - H / 2) * 0.012;
      for (let b = 0; b <= BUCKETS; b++) buckets[b].length = 0;
      for (const s of stars) {
        const a = s.a + Math.sin(time * s.sp + s.ph) * 0.28;
        if (a <= 0) continue;
        buckets[a >= 1 ? BUCKETS : (a * BUCKETS + 0.5) | 0].push(s);
      }
      for (let b = 0; b <= BUCKETS; b++) {
        const list = buckets[b]; if (!list.length) continue;
        ctx.fillStyle = colors[b]; ctx.beginPath();
        for (const s of list) {
          const x = s.x + px * s.depth, y = s.y + py * s.depth;
          ctx.moveTo(x + s.r, y); ctx.arc(x, y, s.r, 0, TAU);
        }
        ctx.fill();
      }
    }
    function frame(time) {
      raf = requestAnimationFrame(frame);
      if (time - last < 32) return;
      last = time; draw(time - start);
    }
    function startLoop() {
      if (raf || reduce.matches || document.hidden) return;
      start = performance.now(); last = -100; raf = requestAnimationFrame(frame);
    }
    function stopLoop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 120); }, { passive: true });
    window.addEventListener('mousemove', e => { tx = e.clientX; ty = e.clientY; }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopLoop(); else startLoop(); });
    if (reduce.addEventListener) reduce.addEventListener('change', () => { if (reduce.matches) { stopLoop(); draw(0); } else startLoop(); });
    resize(); startLoop();
  };

  // ===== АВТОРИЗАЦИЯ =====
  function authShowcaseSticker() { return VinStickers.svg('cat-love', ''); }
  VM.authMode = 'login';
  function authCardHtml(mode) {
    const reg = mode === 'register';
    return `<div class="auth-card-top">
            <div class="auth-brand">
              <span class="avatar" style="--g1:#7c3aed;--g2:#0891b2">V</span>
              <div><b>VinMair</b><span>Добро пожаловать</span></div>
            </div>
            <span class="auth-status" id="authStatus"><i></i>Проверяем сервер…</span>
          </div>
          <h2 id="authTitle">${reg ? 'Создать аккаунт' : 'Войти в свой космос'}</h2>
          <p>${reg ? 'Придумайте имя, @имя пользователя и пароль. Аккаунт сохранится на сервере — переписка будет доступна с любого устройства.' : 'Войдите по @имени и паролю — переписка и настройки хранятся на сервере.'}</p>
          <div class="auth-tabs" role="tablist" aria-label="Вход или регистрация">
            <button type="button" class="auth-tab ${reg ? '' : 'active'}" data-action="auth-mode" data-mode="login" role="tab" aria-selected="${!reg}">Вход</button>
            <button type="button" class="auth-tab ${reg ? 'active' : ''}" data-action="auth-mode" data-mode="register" role="tab" aria-selected="${reg}">Регистрация</button>
          </div>
          <form class="auth-form" id="authForm" data-mode="${mode}" novalidate autocomplete="off">
            ${reg ? `<div class="field">
              <label for="authName">Ваше имя</label>
              <div class="input-wrap">${ICON('user', 18)}<input id="authName" name="name" type="text" maxlength="30" placeholder="Например, Вадим" autocomplete="off" spellcheck="false"></div>
            </div>` : ''}
            <div class="field">
              <label for="authUsername">Имя пользователя</label>
              <div class="input-wrap"><span class="prefix">@</span><input id="authUsername" name="username" type="text" maxlength="20" placeholder="vadim" autocomplete="username" spellcheck="false" autocapitalize="off"></div>
              ${reg ? '<div class="field-hint">Латиница, цифры, точка и подчёркивание — от 3 до 20 символов.</div>' : ''}
            </div>
            <div class="field">
              <label for="authPassword">Пароль</label>
              <div class="input-wrap">${ICON('lock', 18)}<input id="authPassword" name="password" type="password" maxlength="72" placeholder="${reg ? 'Придумайте пароль (от 6 символов)' : 'Ваш пароль'}" autocomplete="${reg ? 'new-password' : 'current-password'}"></div>
              ${reg ? '<div class="field-hint">Минимум 6 символов. На сервере хранится только хэш пароля.</div>' : ''}
            </div>
            <p class="field-error" id="authError" role="alert"></p>
            <button class="btn btn-primary auth-submit" id="authSubmitBtn" type="submit">${reg ? 'Создать аккаунт' : 'Войти в VinMair'} ${ICON('arrowUpRight', 16)}</button>
          </form>
          <div class="auth-perks">
            <div>${ICON('shield', 15)}<span><b>Настоящий сервер.</b> Аккаунты, сообщения, каналы и звонки работают через сервер VinMair — переписывайтесь между браузерами и устройствами.</span></div>
            <div>${ICON('sparkles', 15)}<span><b>Внутри уже всё готово:</b> ВинБот, официальные каналы, демо-собеседники и звонки через WebRTC.</span></div>
          </div>`;
  }
  VM.setAuthMode = function (mode) {
    if (mode !== 'login' && mode !== 'register') return;
    VM.authMode = mode;
    const card = document.getElementById('authCard'); if (!card) return;
    const prevUser = (document.getElementById('authUsername') || {}).value || '';
    card.innerHTML = authCardHtml(mode);
    const u = document.getElementById('authUsername'); if (u) u.value = prevUser;
    const first = document.getElementById(mode === 'register' ? 'authName' : (prevUser ? 'authPassword' : 'authUsername'));
    if (first) first.focus();
  };
  VM.renderAuth = function () {
    VM.state = null;
    VM.authMode = 'login';
    document.body.classList.add('auth-mode');
    document.body.classList.remove('no-bg-anim');
    VM.els.appRoot.hidden = true; VM.els.appRoot.innerHTML = '';
    VM.els.authRoot.hidden = false;
    VM.els.overlayRoot.innerHTML = ''; VM.els.callRoot.innerHTML = '';
    applyTheme();
    VM.els.authRoot.innerHTML = `
      <div class="auth-wrap">
        <section class="auth-hero">
          <div class="auth-eyebrow"><span class="dot"></span>Мессенджер нового поколения</div>
          <h1 class="auth-logo">VinMair</h1>
          <p class="auth-tagline">Твои люди. Твои каналы. <br><span class="text-gradient">Твоя вселенная.</span></p>
          <p class="auth-desc">Чаты, каналы, звонки, голосовые и стикеры — в одном лёгком окне. Аккаунт живёт на сервере, поэтому переписка доступна с любого устройства.</p>
          <div class="auth-features">
            <div class="auth-feature"><span class="af-ico">${ICON('chat', 18)}</span><div><b>Чаты и каналы</b><span>Личные, группы, каналы</span></div></div>
            <div class="auth-feature"><span class="af-ico">${ICON('video', 18)}</span><div><b>Звонки и видео</b><span>WebRTC прямо в браузере</span></div></div>
            <div class="auth-feature"><span class="af-ico">${ICON('sticker', 18)}</span><div><b>Стикеры и голос</b><span>24 стикера и запись с микрофона</span></div></div>
          </div>
          <div class="auth-showcase" aria-hidden="true">
            <div class="show-bubble b1"><b>Марина</b>Как тебе новый интерфейс? ✨</div>
            <div class="show-bubble b2">Космос! Особенно стикеры 🚀</div>
            <div class="show-sticker">${authShowcaseSticker()}</div>
            <div class="show-call"><span class="sc-ico">${ICON('phone', 16)}</span><div><b>Голосовой звонок</b><span>соединение · 00:42</span></div></div>
          </div>
        </section>
        <section class="auth-card" id="authCard" aria-labelledby="authTitle">${authCardHtml(VM.authMode || 'login')}</section>
      </div>`;
    const u = document.getElementById('authUsername');
    if (u) { const last = VM.net && VM.net.lastUser ? VM.net.lastUser() : ''; if (last) u.value = last; }
    if (VM.net && VM.net.refreshAuthStatus) VM.net.refreshAuthStatus();
  };

  VM.uiReset = function () {
    VM.modalState = null; VM.chatSearch = { open: false, query: '', index: 0 };
    VM.typing = {}; Object.values(VM.typingTimers || {}).forEach(t => { clearTimeout(t); clearTimeout(t.typing); }); VM.typingTimers = {};
    VM.transient = { replyTo: null, editingId: null, recording: null, settingsGrad: null };
    VM.audioPlayer = null;
  };

  function enterApp(isNew) {
    document.body.classList.remove('auth-mode');
    VM.els.authRoot.hidden = true; VM.els.authRoot.innerHTML = '';
    VM.els.appRoot.hidden = false;
    applyTheme();
    renderAll();
    if (VM.initCallSignaling) VM.initCallSignaling();
    if (isNew) {
      const name = firstName(VM.state.user.name);
      setTimeout(() => toast(`Добро пожаловать в VinMair, ${name}! ✦`, 'success', 3600), 450);
    }
  }
  VM.enterApp = enterApp;
  VM.logout = function () {
    if (VM.endCall) { try { VM.endCall('hangup', true); } catch (e) {} }
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
    if (VM.net && VM.net.logout) VM.net.logout();
    VM.closeOverlay(); VM.closePopMenu(); closeCallSignaling();
    VM.renderAuth();
  };
  function closeCallSignaling() { if (VM.callChannel) { try { VM.callChannel.close(); } catch (e) {} VM.callChannel = null; } }

  // ===== ОВЕРЛЕИ И МЕНЮ =====
  VM.openOverlay = function (html, cls) {
    VM.closePopMenu();
    VM.els.overlayRoot.innerHTML = `<div class="modal-overlay ${cls || ''}" data-overlay-backdrop="1">${html}</div>`;
  };
  VM.closeOverlay = function () { VM.modalState = null; VM.els.overlayRoot.innerHTML = ''; };
  VM.closePopMenu = function () { if (VM.menuEl) { VM.menuEl.remove(); VM.menuEl = null; } };
  VM.closeAllTransientUI = function () {
    VM.closePopMenu();
    const sc = VM.els.appRoot.querySelector('.sidebar-search input'); // no-op, keeps references simple
    if (VM.state) {
      let changed = false;
      if (VM.state.ui.emojiOpen) { VM.state.ui.emojiOpen = false; changed = true; }
      if (VM.state.ui.stickerOpen) { VM.state.ui.stickerOpen = false; changed = true; }
      if (changed && VM.updatePickers) VM.updatePickers();
    }
  };

  // ===== КАРКАС И НАВИГАЦИЯ =====
  function totalUnread() {
    if (!VM.state) return 0;
    return Object.values(VM.state.chats).reduce((sum, c) => sum + ((!c.muted && c.unread) ? c.unread : 0), 0);
  }
  function railHtml() {
    const nav = VM.state.ui.nav;
    const unread = totalUnread();
    const item = (id, icon, label, badge) => `<button class="rail-item ${nav === id ? 'active' : ''}" data-action="nav" data-nav="${id}" aria-label="${label}" ${nav === id ? 'aria-current="page"' : ''}>${ICON(icon, 22)}${badge ? `<span class="rail-badge">${badge}</span>` : ''}<span class="rail-tip">${label}</span></button>`;
    return `<button class="rail-logo" data-action="nav" data-nav="chats" aria-label="VinMair — к чатам" title="VinMair">V</button>
      <div class="rail-nav">
        ${item('chats', 'chat', 'Чаты', unread ? (unread > 99 ? '99+' : unread) : '')}
        ${item('calls', 'phone', 'Звонки')}
        ${item('channels', 'channels', 'Каналы')}
        ${item('contacts', 'users', 'Контакты')}
        ${item('settings', 'settings', 'Настройки')}
      </div>
      <div class="rail-bottom">
        <span class="rail-divider"></span>
        <button class="rail-avatar" data-action="nav" data-nav="settings" aria-label="Профиль и настройки">${userAvatar('', {})}<span class="rail-tip">${esc(VM.state.user.name)}</span></button>
      </div>`;
  }
  function visibleChats() {
    return Object.values(VM.state.chats).filter(c => c.type !== 'channel' || c.subscribed !== false);
  }
  function filteredChats() {
    const ui = VM.state.ui;
    const q = normalize(ui.search.trim());
    let list = visibleChats().filter(c => {
      if (ui.filter === 'unread' && !c.unread) return false;
      if (ui.filter === 'dm' && !(c.type === 'dm' || c.type === 'bot')) return false;
      if (ui.filter === 'channels' && c.type !== 'channel') return false;
      if (ui.filter === 'groups' && c.type !== 'group') return false;
      return true;
    });
    if (q) {
      list = list.filter(c => {
        const base = normalize([c.title, c.username, c.description, callSummaryText(c)].join(' '));
        if (base.includes(q)) return true;
        return c.messages.some(m => {
          if (m.type === 'text' && normalize(m.text).includes(q)) return true;
          if (m.type === 'image' && normalize(m.caption || '').includes(q)) return true;
          if (m.type === 'file' && m.media && normalize(m.media.name).includes(q)) return true;
          return false;
        });
      });
    }
    return list.sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      return VM.chatLastTs(b) - VM.chatLastTs(a);
    });
  }
  function callSummaryText(c) { return ''; }
  function chatItemHtml(chat) {
    const last = lastMessage(chat);
    const active = chat.id === VM.state.activeChatId && VM.state.ui.nav === 'chats';
    const isSquircle = chat.type !== 'dm';
    const showPresence = chat.type === 'dm' || chat.type === 'bot';
    const av = `<span class="chat-avatar">${avatarHtml(chat.avatar, 52, { squircle: isSquircle, presence: showPresence ? !!chat.online : undefined })}</span>`;
    const verified = chat.verified ? `<span class="verified" title="Подтверждённый канал">${ICON('star', 13)}</span>` : '';
    const flags = `${chat.pinned ? `<span class="chat-flags" title="Закреплён">${ICON('pin', 12)}</span>` : ''}${chat.muted ? `<span class="chat-flags" title="Без звука">${ICON('bellOff', 12)}</span>` : ''}`;
    const badge = chat.unread ? `<span class="unread-badge ${chat.muted ? 'muted' : ''}">${chat.unread > 99 ? '99+' : chat.unread}</span>` : '';
    return `<button class="chat-item ${active ? 'active' : ''} ${chat.unread ? 'unread' : ''}" data-action="open-chat" data-id="${esc(chat.id)}" title="${esc(chat.title)}">
      ${av}
      <span class="chat-main">
        <span class="chat-top"><span class="chat-name"><span class="nm">${esc(chat.title)}</span>${verified}</span><span class="chat-time">${last ? fmtListTime(chatLastTs(chat)) : ''}</span></span>
        <span class="chat-bottom"><span class="chat-preview">${previewText(chat, last)}</span>${flags}${badge}</span>
      </span>
    </button>`;
  }
  function chatListHtml() {
    const ui = VM.state.ui, q = ui.search.trim();
    const list = filteredChats();
    if (!list.length) {
      return `<div class="chat-empty">${ICON('search', 28)}<b>${q ? 'Ничего не найдено' : 'Пока пусто'}</b>${q ? 'Попробуйте изменить запрос или выбрать другой фильтр.' : 'Начните новый чат — нажмите на кнопку с карандашом выше.'}</div>`;
    }
    const item = chatItemHtml;
    const grouped = !q && ui.filter === 'all';
    if (!grouped) return `<div class="list-label"><span>${q ? 'Результаты поиска' : 'Чаты'}</span><span>${list.length}</span></div>` + list.map(item).join('');
    const pinned = list.filter(c => c.pinned), rest = list.filter(c => !c.pinned);
    let html = '';
    if (pinned.length) html += `<div class="list-label"><span>Закреплённые</span><span>${pinned.length}</span></div>` + pinned.map(item).join('');
    if (rest.length) html += `<div class="list-label"><span>${pinned.length ? 'Все чаты' : 'Чаты'}</span><span>${rest.length}</span></div>` + rest.map(item).join('');
    return html;
  }
  function renderChatListOnly() {
    const el = document.querySelector('#chatList');
    if (el) el.innerHTML = chatListHtml();
  }
  function sidebarHtml() {
    const ui = VM.state.ui, q = ui.search || '';
    const filters = [['all', 'Все'], ['unread', 'Непрочитанные'], ['dm', 'Личные'], ['channels', 'Каналы'], ['groups', 'Группы']];
    return `<div class="sidebar-head">
        <div><p class="eyebrow">VinMair</p><h1>Сообщения</h1></div>
        <button class="icon-btn accent" data-action="open-compose" aria-label="Новое сообщение" title="Новое сообщение">${ICON('edit', 19)}</button>
      </div>
      <div class="sidebar-search">
        ${ICON('search', 18)}
        <input id="chatSearch" type="text" placeholder="Поиск чатов и сообщений" value="${esc(q)}" autocomplete="off" spellcheck="false" aria-label="Поиск чатов и сообщений">
        <button class="icon-btn" data-action="clear-search" data-role="search-clear" style="${q ? '' : 'display:none'};width:27px;height:27px;border-radius:9px" aria-label="Очистить поиск">${ICON('x', 14)}</button>
        <kbd>Ctrl K</kbd>
      </div>
      <div class="chips-row" role="tablist" aria-label="Фильтр чатов">
        ${filters.map(f => `<button class="chip ${ui.filter === f[0] ? 'active' : ''}" data-action="set-filter" data-filter="${f[0]}" role="tab" aria-selected="${ui.filter === f[0]}">${f[1]}</button>`).join('')}
      </div>
      <div class="chat-list" id="chatList">${chatListHtml()}</div>
      <div class="sidebar-foot"><span class="dot"${VM.net && !VM.net.connected ? ' style="background:#fb7185;box-shadow:0 0 8px #fb7185"' : ''}></span>${VM.net && !VM.net.connected ? 'Подключение к серверу…' : 'Онлайн · сервер VinMair'}</div>`;
  }
  function renderRailOnly() { const el = document.querySelector('#rail'); if (el) el.innerHTML = railHtml(); }
  function renderSidebar() {
    const el = document.querySelector('#sidebar');
    if (el) el.innerHTML = sidebarHtml();
    renderRailOnly();
  }
  VM.renderRailOnly = renderRailOnly; VM.renderSidebar = renderSidebar; VM.renderChatListOnly = renderChatListOnly; VM.chatListHtml = chatListHtml;

  function emptyStageHtml() {
    const first = visibleChats().find(c => c.id !== VM.state.activeChatId) || visibleChats()[0];
    return `<div class="empty-stage">
      <div class="empty-orb"><span class="orb-star">${ICON('sparkles', 20)}</span>V</div>
      <h2>Выберите, с кем<br><span class="text-gradient">поговорить</span></h2>
      <p>Откройте чат слева или начните новый. А ещё можно заглянуть в каналы, позвонить другу или отправить стикер.</p>
      <div class="empty-actions">
        <button class="btn btn-primary" data-action="open-compose">${ICON('edit', 15)} Новый чат</button>
        <button class="btn btn-ghost" data-action="nav" data-nav="channels">${ICON('channels', 15)} Каналы</button>
        <button class="btn btn-ghost" data-action="nav" data-nav="calls">${ICON('phone', 15)} Звонки</button>
      </div>
    </div>`;
  }
  VM.emptyStageHtml = emptyStageHtml;

  function renderAll() {
    if (!VM.state) return;
    applyTheme();
    const st = VM.state, nav = st.ui.nav;
    const sectionMode = nav !== 'chats';
    const chat = activeChat();
    // открытый и видимый чат считается прочитанным (на десктопе переписка видна всегда, на мобильном — только в режиме чата)
    if (!sectionMode && chat && (window.innerWidth > 860 || st.ui.mobileChat)) {
      const dirty = chat.unread > 0 || chat.messages.some(m => m.from !== 'me' && !m.read);
      if (dirty) {
        chat.unread = 0;
        chat.messages.forEach(m => { if (chat.type === 'channel' || m.from !== 'me') m.read = true; });
        if (VM.net && VM.net.markRead) VM.net.markRead(chat.id);
      }
    }
    const infoOpen = !!st.ui.infoOpen && !sectionMode && !!chat;
    const mobileChat = !sectionMode && !!st.ui.mobileChat;
    const stage = sectionMode ? VM.pagesStageHtml(nav) : VM.chatStageHtml();
    const info = infoOpen && VM.infoDrawerHtml ? VM.infoDrawerHtml() : '';
    VM.els.appRoot.innerHTML = `<div class="app-shell ${sectionMode ? 'section-mode' : ''} ${mobileChat ? 'mobile-chat' : ''} ${infoOpen ? 'info-open' : ''}" id="appShell">
      <nav class="rail" id="rail" aria-label="Разделы VinMair">${railHtml()}</nav>
      <aside class="sidebar" id="sidebar" aria-label="Список чатов">${sidebarHtml()}</aside>
      <main class="stage" id="stage">${stage}</main>
      <div class="info-backdrop" data-action="close-info"></div>
      <aside class="info-drawer" id="infoDrawer" aria-label="Информация о чате">${info}</aside>
    </div>`;
    if (!sectionMode && VM.afterChatRender) VM.afterChatRender();
    if (sectionMode && VM.afterPagesRender) VM.afterPagesRender(nav);
  }
  VM.renderAll = renderAll;

  function navTo(nav) {
    if (!['chats', 'calls', 'channels', 'contacts', 'settings'].includes(nav)) return;
    if (VM.transient.recording) VM.cancelRecording && VM.cancelRecording();
    VM.state.ui.nav = nav;
    VM.state.ui.infoOpen = false;
    VM.chatSearch.open = false;
    if (nav === 'chats') VM.state.ui.mobileChat = false;
    VM.transient.replyTo = null; VM.transient.editingId = null;
    VM.closePopMenu(); VM.closeOverlay();
    if (VM.updatePickers) { VM.state.ui.emojiOpen = false; VM.state.ui.stickerOpen = false; }
    saveState();
    renderAll();
    if (nav !== 'chats' && window.matchMedia('(max-width: 860px)').matches) {
      const scroller = document.querySelector('.page-scroll'); if (scroller) scroller.scrollTop = 0;
    }
  }
  VM.navTo = navTo;

  function markChatRead(chat) {
    if (!chat) return;
    chat.unread = 0;
    chat.messages.forEach(m => {
      if (chat.type === 'channel') { m.read = true; return; }
      if (m.from === 'me') m.status = 'read'; else m.read = true;
    });
  }
  function openChat(id) {
    const chat = getChat(id);
    if (!chat) return;
    if (VM.transient.recording) VM.cancelRecording && VM.cancelRecording();
    if (chat.type === 'channel' && chat.subscribed === false && VM.toggleSubscribed) {
      // канал из каталога: сначала подписываемся на сервере, потом открываем
      VM.toggleSubscribed(id, true);
      return;
    }
    markChatRead(chat);
    if (VM.net && VM.net.markRead) VM.net.markRead(id);
    VM.state.activeChatId = id;
    VM.state.ui.nav = 'chats';
    VM.state.ui.mobileChat = true;
    VM.state.ui.infoOpen = false;
    VM.state.ui.emojiOpen = false; VM.state.ui.stickerOpen = false;
    VM.chatSearch = { open: false, query: '', index: 0 };
    VM.transient.replyTo = null; VM.transient.editingId = null;
    VM.closeOverlay(); VM.closePopMenu();
    saveState();
    renderAll();
    if (window.matchMedia('(min-width: 861px)').matches && VM.focusComposer) VM.focusComposer();
  }
  VM.openChat = openChat; VM.markChatRead = markChatRead;

  // ===== ВЫХОД ИЗ ЧАТА / НАЗАД НА МОБИЛЬНОМ =====
  VM.backToList = function () {
    if (VM.transient.recording) VM.cancelRecording && VM.cancelRecording();
    VM.state.ui.mobileChat = false;
    VM.state.ui.infoOpen = false;
    VM.chatSearch.open = false;
    VM.transient.replyTo = null; VM.transient.editingId = null;
    if (VM.updatePickers) { VM.state.ui.emojiOpen = false; VM.state.ui.stickerOpen = false; }
    VM.closePopMenu(); saveState(); renderAll();
  };

  // ===== ДОПОЛНИТЕЛЬНЫЕ КОМАНДЫ =====
  VM.ensureArray = function (v) { return Array.isArray(v) ? v : []; };
  VM.scrollToBottom = function (smooth) {
    const el = document.querySelector('#messages'); if (!el) return;
    if (smooth && el.scrollTo) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); else el.scrollTop = el.scrollHeight;
  };
})();
