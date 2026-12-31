/* VinMair · net.js — сетевой слой: вход, API, WebSocket в реальном времени, окно недоступности сервера */
(function () {
  'use strict';

  const VM = window.VM, ICON = window.VMIcon;
  const { esc } = VM;

  const SESSION_KEY = 'vinmair.session.v1';
  const LAST_USER_KEY = 'vinmair.lastUser';
  const DOWN_TEXT = 'Извините но сервер на котором находятся ваши переписки временно не доступен 😥';

  // ===== АДРЕС СЕРВЕРА =====
  function normalizeBase(s) { return String(s || '').trim().replace(/\/+$/, ''); }
  function resolveBase() {
    let override = '';
    try { override = localStorage.getItem('vinmair.server') || ''; } catch (e) {}
    if (override) return normalizeBase(override);
    const cfg = window.VINMAIR_CONFIG || {};
    if (cfg.server) return normalizeBase(cfg.server);
    if (location.protocol === 'http:' || location.protocol === 'https:') return location.origin;
    return 'http://localhost:3000';
  }
  const API_BASE = resolveBase();

  // ===== СОСТОЯНИЕ СЕТИ =====
  let token = '';
  let ws = null, wsWanted = false, wsRetry = 0, wsRetryTimer = 0, pingTimer = 0, needsSyncOnOpen = false;
  let down = false, downTimer = 0, syncing = false, refreshing = null;
  const typingOffTimers = {};
  const readTimers = {};
  const typingSentAt = {};

  function readSession() {
    try { const raw = localStorage.getItem(SESSION_KEY); if (!raw) return null; const s = JSON.parse(raw); return (s && s.token) ? s : null; } catch (e) { return null; }
  }
  function saveSession(tok, uid) {
    token = tok;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ token: tok, uid: uid })); } catch (e) {}
  }
  function clearSession() {
    token = '';
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }
  function rememberUser(username) { try { localStorage.setItem(LAST_USER_KEY, username || ''); } catch (e) {} }
  function lastUser() { try { return localStorage.getItem(LAST_USER_KEY) || ''; } catch (e) { return ''; } }

  function loadLocalUI(uid) {
    try { return JSON.parse(localStorage.getItem('vinmair.ui.v1:' + uid) || 'null') || {}; } catch (e) { return {}; }
  }

  // ===== HTTP =====
  async function request(method, path, body) {
    const headers = {};
    if (token) headers['Authorization'] = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch(API_BASE + path, { method: method, headers: headers, body: body !== undefined ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch (e) {
      const err = new Error('Нет связи с сервером'); err.network = true; throw err;
    }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (res.ok) return data || {};
    const err = new Error((data && data.error) || ('Ошибка сервера (' + res.status + ')')); err.status = res.status; err.code = data && data.code;
    throw err;
  }
  function isDownError(e) { return !e || e.network || !e.status || e.status === 429 || e.status >= 500; }

  /** Запрос, требующий входа: сам показывает окно недоступности сервера при сбое/лимите. */
  async function api(method, path, body) {
    try { return await request(method, path, body); }
    catch (e) {
      if (e.status === 401 && token) { sessionExpired(); e.handled = true; throw e; }
      if (isDownError(e)) { serverDown(e); e.down = true; }
      throw e;
    }
  }

  async function healthCheck() {
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tmr = ctrl ? setTimeout(() => ctrl.abort(), 4000) : 0;
      const r = await fetch(API_BASE + '/api/health', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      if (tmr) clearTimeout(tmr);
      return r.ok;
    } catch (e) { return false; }
  }

  // ===== ОКНО «СЕРВЕР НЕДОСТУПЕН» =====
  function ensureDownEl() {
    let el = document.getElementById('serverDown');
    if (el) return el;
    const canLogout = !!(token || (VM.state && VM.els.appRoot && !VM.els.appRoot.hidden));
    el = document.createElement('div');
    el.id = 'serverDown'; el.className = 'server-down'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'sdTitle');
    el.innerHTML = `<div class="server-down-card">
        <div class="sd-glow" aria-hidden="true"></div>
        <div class="sd-emoji" aria-hidden="true">😥</div>
        <span class="sd-eyebrow">VinMair · связь</span>
        <h2 class="sd-title" id="sdTitle">Сервер временно недоступен</h2>
        <p class="sd-text">${DOWN_TEXT}</p>
        <p class="sd-hint" id="sdHint">Проверяем соединение…</p>
        <div class="sd-actions">
          <button class="btn btn-primary sd-retry" type="button" data-sd="retry">${ICON('refresh', 15)}<span>Повторить</span></button>
          ${canLogout ? `<button class="btn btn-ghost" type="button" data-sd="logout">${ICON('logout', 15)}<span>Выйти из аккаунта</span></button>` : ''}
        </div>
        <p class="sd-foot">Окно закроется само, как только сервер снова ответит.</p>
      </div>`;
    document.body.appendChild(el);
    document.body.classList.add('server-down-open');
    el.addEventListener('click', function (e) {
      const b = e.target.closest ? e.target.closest('[data-sd]') : null; if (!b) return;
      const act = b.getAttribute('data-sd');
      if (act === 'retry') { net.retry(); }
      else if (act === 'logout') { downLogout(); }
    });
    return el;
  }
  function downHint(err) {
    if (err && (err.code === 'rate_limit' || err.status === 429)) return 'Сервер ограничил запросы из-за лимитов. Подождите немного — доступ вернётся автоматически.';
    if (err && err.status === 503) return 'Сервер перегружен или на обслуживании.';
    if (err && (err.network || !err.status)) return 'Нет связи с сервером. Проверьте интернет или запустите сервер заново.';
    return 'Что-то пошло не так на стороне сервера. Попробуйте повторить через несколько секунд.';
  }
  function serverDown(err) {
    if (err && err.handled) return;
    const first = !down;
    down = true;
    const el = ensureDownEl();
    const hint = el.querySelector('#sdHint'); if (hint) hint.textContent = downHint(err);
    const btn = el.querySelector('[data-sd="retry"]');
    if (btn) btn.classList.remove('is-busy');
    if (first) {
      // если окно открыто поверх экрана входа без сохранённой сессии — кнопка «Выйти» не нужна
      const canLogout = !!(token || (VM.state && VM.els.appRoot && !VM.els.appRoot.hidden));
      const lo = el.querySelector('[data-sd="logout"]');
      if (canLogout && !lo) {
        const actions = el.querySelector('.sd-actions');
        if (actions) actions.insertAdjacentHTML('beforeend', `<button class="btn btn-ghost" type="button" data-sd="logout">${ICON('logout', 15)}<span>Выйти из аккаунта</span></button>`);
      }
    }
    clearInterval(downTimer);
    downTimer = setInterval(function () { autoRetry(); }, 4000);
  }
  function hideServerDown() {
    down = false; clearInterval(downTimer); downTimer = 0;
    const el = document.getElementById('serverDown'); if (el) el.remove();
    document.body.classList.remove('server-down-open');
  }
  function flashDown() {
    const el = document.getElementById('serverDown'); if (!el) return;
    const hint = el.querySelector('#sdHint'); if (hint) hint.textContent = 'Сервер пока не отвечает. Проверьте соединение и попробуйте ещё раз.';
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  }
  // Индикатор соединения в подвале сайдбара и на экране входа
  function refreshConnUI() {
    const foot = document.querySelector('.sidebar-foot');
    if (foot) {
      const on = !!(net.connected && token);
      foot.innerHTML = `<span class="dot"${on ? '' : ' style="background:#fb7185;box-shadow:0 0 8px #fb7185"'}></span>${on ? 'Онлайн · сервер VinMair' : 'Подключение к серверу…'}`;
    }
  }
  async function refreshAuthStatus() {
    const el = document.getElementById('authStatus'); if (!el) return;
    el.classList.remove('off'); el.innerHTML = '<i></i>Проверяем сервер…';
    const ok = await healthCheck();
    const cur = document.getElementById('authStatus'); if (!cur) return;
    if (ok) { cur.classList.remove('off'); cur.innerHTML = '<i></i>Сервер онлайн'; }
    else { cur.classList.add('off'); cur.innerHTML = '<i></i>Сервер недоступен'; }
  }
  function downLogout() {
    if (VM.endCall) { try { VM.endCall('hangup', true); } catch (e) {} }
    net.logout(true);
    hideServerDown();
    VM.state = null;
    try { VM.closeOverlay(); VM.closePopMenu(); } catch (e) {}
    VM.renderAuth();
  }
  async function autoRetry() {
    if (!down) return;
    if (refreshing) return;
    refreshing = (async function () {
      const ok = await healthCheck();
      refreshing = null;
      if (ok && down) net.retry({ auto: true });
    })();
  }

  // ===== ПРИМЕНЕНИЕ СОСТОЯНИЯ =====
  function pickDefaultChat(state) {
    const list = Object.values(state.chats).filter(c => c.type !== 'channel' || c.subscribed !== false);
    list.sort((a, b) => ((b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)) || (VM.chatLastTs(b) - VM.chatLastTs(a)));
    return list.length ? list[0].id : (Object.keys(state.chats)[0] || null);
  }
  function applyState(serverState, keepUi) {
    const uid = serverState.user.uid;
    const prev = keepUi && VM.state ? VM.state : null;
    let ui = null, active = null;
    if (prev) { ui = prev.ui; active = prev.activeChatId; }
    else { const local = loadLocalUI(uid); ui = local.ui || null; active = local.activeChatId || null; }
    if (ui) { serverState.ui = ui; serverState.activeChatId = active; }
    VM.userId = uid; net.userId = uid; net.ready = true;
    VM.state = VM.hydrateState(serverState);
    if (!VM.state) return;
    if (!VM.state.activeChatId || !VM.state.chats[VM.state.activeChatId]) VM.state.activeChatId = pickDefaultChat(VM.state);
    // защита от устаревших ссылок в UI
    VM.state.ui.emojiOpen = false; VM.state.ui.stickerOpen = false; VM.state.ui.infoOpen = false;
  }

  function enterFromState(state, isNew) {
    applyState(state, false);
    if (VM.uiReset) VM.uiReset();
    VM.enterApp(!!isNew);
    connectWS();
  }

  async function syncState() {
    if (!token || syncing) return false;
    syncing = true;
    try {
      const r = await api('GET', '/api/state');
      applyState(r.state, true);
      hideServerDown();
      VM.applyTheme();
      if (!VM.els.appRoot.hidden) VM.renderAll();
      return true;
    } catch (e) {
      if (e.status === 401 && !e.handled) { sessionExpired(); }
      return false;
    } finally { syncing = false; }
  }

  function sessionExpired() {
    wsWanted = false; closeWS(); clearSession(); hideServerDown();
    if (VM.endCall) { try { VM.endCall('hangup', true); } catch (e) {} }
    VM.state = null; net.ready = false;
    try { VM.closeOverlay(); VM.closePopMenu(); } catch (e) {}
    VM.renderAuth();
    const err = document.getElementById('authError'); if (err) err.textContent = 'Сессия истекла — войдите снова.';
  }

  // ===== WEBSOCKET =====
  function wsSend(obj) {
    if (!ws || !wsReady()) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function wsReady() { return !!(ws && ws.readyState === 1); }
  function startPing() {
    stopPing();
    pingTimer = setInterval(function () { wsSend({ type: 'ping', t: Date.now() }); }, 25000);
  }
  function stopPing() { if (pingTimer) { clearInterval(pingTimer); pingTimer = 0; } }
  function closeWS() {
    clearTimeout(wsRetryTimer); stopPing();
    if (ws) { try { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.onopen = null; ws.close(); } catch (e) {} ws = null; }
    net.connected = false;
    if (VM.state) refreshConnUI();
  }
  function connectWS(force) {
    if (!token) return;
    wsWanted = true;
    if (ws && ws.readyState === 1 && !force) { needsSyncOnOpen = true; return; }
    openWS();
  }
  function openWS() {
    if (!wsWanted || !token) return;
    clearTimeout(wsRetryTimer);
    if (ws) { try { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.onopen = null; ws.close(); } catch (e) {} ws = null; }
    let url = API_BASE.replace(/^http/i, 'ws') + '/ws?token=' + encodeURIComponent(token);
    let sock;
    try { sock = new WebSocket(url); } catch (e) { scheduleReconnect(); return; }
    ws = sock;
    sock.onopen = function () {
      if (ws !== sock) return;
      wsRetry = 0; net.connected = true;
      startPing(); refreshConnUI();
      if (down) { hideServerDown(); needsSyncOnOpen = true; }
      if (needsSyncOnOpen) { needsSyncOnOpen = false; syncState(); }
    };
    sock.onmessage = function (ev) {
      if (ws !== sock) return;
      let data; try { data = JSON.parse(ev.data); } catch (e) { return; }
      try { handleEvent(data); } catch (e) { console.warn('VinMair event', e); }
    };
    sock.onerror = function () {};
    sock.onclose = function () {
      if (ws !== sock) return;
      ws = null; net.connected = false; stopPing(); refreshConnUI();
      if (!wsWanted || !token) return;
      if (VM.state && !down) serverDown({ network: true });
      scheduleReconnect();
    };
  }
  function scheduleReconnect() {
    clearTimeout(wsRetryTimer);
    const delay = Math.min(5000, 1000 + wsRetry * 800); wsRetry++;
    wsRetryTimer = setTimeout(function () { if (token && wsWanted) openWS(); }, delay);
  }

  function setContactOnline(id, online, lastSeen) {
    const c = VM.state && VM.state.contacts ? VM.state.contacts[id] : null;
    if (c) { c.online = !!online; if (lastSeen) c.lastSeen = lastSeen; }
    if (!VM.state) return;
    Object.values(VM.state.chats).forEach(ch => {
      if ((ch.type === 'dm' || ch.type === 'bot') && ch.peerId === id) { ch.online = !!online; if (lastSeen) ch.lastSeen = lastSeen; }
    });
  }
  function refreshStatusUI() {
    if (!VM.state) return;
    if (VM.renderChatListOnly) VM.renderChatListOnly();
    if (VM.renderRailOnly) VM.renderRailOnly();
    if (VM.updateActiveStatus) VM.updateActiveStatus();
    if (VM.state.ui.infoOpen && VM.activeChat) {
      const chat = VM.activeChat();
      if (chat && (chat.type === 'dm' || chat.type === 'bot')) { const d = document.getElementById('infoDrawer'); if (d && VM.infoDrawerHtml) d.innerHTML = VM.infoDrawerHtml(); }
    }
  }

  // ===== СОБЫТИЯ СЕРВЕРА =====
  function handleEvent(ev) {
    if (!ev || !ev.type || !VM.state) return;
    const st = VM.state;
    switch (ev.type) {
      case 'hello': {
        const online = Array.isArray(ev.online) ? ev.online : [];
        Object.values(st.contacts).forEach(c => {
          if (c.id === 'vinbot') return;
          const on = online.indexOf(c.id) >= 0;
          c.online = on;
          Object.values(st.chats).forEach(ch => { if ((ch.type === 'dm' || ch.type === 'bot') && ch.peerId === c.id) ch.online = on; });
        });
        refreshStatusUI();
        if (st.ui.nav === 'contacts' && VM.refreshPage) VM.refreshPage();
        break;
      }
      case 'message:new': applyMessageNew(ev); break;
      case 'message:update': applyMessageUpdate(ev); break;
      case 'message:delete': applyMessageDelete(ev); break;
      case 'typing': applyTyping(ev); break;
      case 'chat:new': applyChatNew(ev); break;
      case 'chat:update': applyChatUpdate(ev); break;
      case 'presence': {
        setContactOnline(ev.userId, ev.online, ev.lastSeen);
        refreshStatusUI();
        if (st.ui.nav === 'contacts' && VM.refreshPage) VM.refreshPage();
        break;
      }
      case 'directory:add': {
        if (!ev.contact || ev.contact.id === VM.userId) break;
        if (!st.contacts[ev.contact.id]) st.contacts[ev.contact.id] = ev.contact;
        if (st.ui.nav === 'contacts' && VM.refreshPage) VM.refreshPage();
        const dm = document.getElementById('dmSearch'); if (dm && VM.modalState && VM.modalState.type === 'dm-picker' && VM.filterDmPicker) VM.filterDmPicker(dm.value);
        const cs = document.getElementById('callSearch'); if (cs && VM.modalState && VM.modalState.type === 'call-picker' && VM.filterCallPicker) VM.filterCallPicker(cs.value);
        break;
      }
      case 'user:update': applyUserUpdate(ev); break;
      case 'peer:read': applyPeerRead(ev); break;
      case 'call': {
        if (ev.from === 'system' || (ev.data && ev.data.type === 'offline')) {
          if (VM.callPeerOffline && ev.data) VM.callPeerOffline(ev.data.callId);
        } else if (VM.onCallSignal) VM.onCallSignal(ev.from, ev.data);
        break;
      }
      case 'pong': break;
      case 'error': if (ev.message) VM.toast(ev.message, 'error'); break;
      default: break;
    }
  }

  function isChatVisible(chatId) {
    if (!VM.isActiveChat || !VM.isActiveChat(chatId) || document.hidden) return false;
    return window.innerWidth > 860 || !!(VM.state && VM.state.ui.mobileChat);
  }
  function refreshActiveMessageUI(chat, scroll) {
    if (!chat) return;
    if (VM.isActiveChat(chat.id)) {
      const msgs = document.getElementById('messages');
      const near = msgs ? (msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight <= 260) : false;
      if (VM.renderMessages) VM.renderMessages(!!scroll || near);
      if (VM.updateActiveStatus) VM.updateActiveStatus();
    }
    if (VM.state.ui.infoOpen && VM.state.activeChatId === chat.id) {
      const d = document.getElementById('infoDrawer'); if (d && VM.infoDrawerHtml) d.innerHTML = VM.infoDrawerHtml();
    }
    if (VM.renderChatListOnly) VM.renderChatListOnly();
    if (VM.renderRailOnly) VM.renderRailOnly();
    if (VM.state.ui.nav === 'calls' && VM.refreshPage) VM.refreshPage();
  }

  function applyMessageNew(ev) {
    const chat = VM.getChat(ev.chatId);
    const msg = ev.message;
    if (!chat || !msg) return;
    const idx = chat.messages.findIndex(m => m.id === msg.id);
    const isNew = idx < 0;
    if (!isNew) { return; } // уже добавлено (например, ответом на свой же запрос)
    chat.messages.push(msg);
    const mine = msg.from === 'me';
    const visible = isChatVisible(chat.id);
    if (!mine && msg.type !== 'system') {
      if (visible || chat.type === 'channel') {
        if (chat.type === 'channel') {
          if (chat.subscribed !== false) { chat.unread = (chat.unread || 0) + (visible ? 0 : 1); if (visible) net.markRead(chat.id); }
        } else {
          chat.unread = 0;
          msg.read = true;
          net.markRead(chat.id);
        }
      } else {
        chat.unread = (chat.unread || 0) + 1;
        if (!chat.muted) {
          const name = VM.getChat(ev.chatId).type === 'group' ? VM.firstName(VM.senderName(chat, msg.from)) : VM.firstName(chat.title);
          const txt = VM.ellipsis(VM.messagePlainText(msg), 70);
          VM.toast(`${name}: ${txt}`, 'info', 3200);
        }
      }
    }
    if (mine) {
      // сообщение из другой вкладки этого же аккаунта
      if (!visible) { /* без звука */ } else if (VM.sfx) VM.sfx('send');
    } else if (!chat.muted && msg.type !== 'system' && VM.sfx) {
      VM.sfx('receive');
    }
    if (VM.isActiveChat(chat.id) && !visible && window.innerWidth <= 860) {
      // на мобильном открыт список чатов — просто обновим список
      if (VM.renderChatListOnly) VM.renderChatListOnly();
      if (VM.renderRailOnly) VM.renderRailOnly();
      return;
    }
    refreshActiveMessageUI(chat, mine);
  }

  function applyMessageUpdate(ev) {
    const chat = VM.getChat(ev.chatId); if (!chat || !ev.message) return;
    const i = chat.messages.findIndex(m => m.id === ev.message.id); if (i < 0) return;
    chat.messages[i] = Object.assign({}, chat.messages[i], ev.message);
    refreshActiveMessageUI(chat, false);
  }
  function applyMessageDelete(ev) {
    const chat = VM.getChat(ev.chatId); if (!chat) return;
    const i = chat.messages.findIndex(m => m.id === ev.msgId); if (i < 0) return;
    chat.messages.splice(i, 1);
    if (VM.transient) {
      if (VM.transient.editingId === ev.msgId) { VM.transient.editingId = null; VM.transient.editText = null; }
      if (VM.transient.replyTo === ev.msgId) VM.transient.replyTo = null;
    }
    refreshActiveMessageUI(chat, false);
  }
  function applyTyping(ev) {
    if (!ev.chatId || !ev.from) return;
    if (VM.setTyping) VM.setTyping(ev.chatId, ev.from, !!ev.on);
    const key = ev.chatId + ':' + ev.from;
    clearTimeout(typingOffTimers[key]);
    if (ev.on) typingOffTimers[key] = setTimeout(function () { if (VM.setTyping) VM.setTyping(ev.chatId, ev.from, false); }, 6000);
  }
  function rerenderAfterChatsChanged() {
    if (!VM.state) return;
    if (VM.state.ui.nav === 'channels' && VM.refreshPage) { VM.refreshPage(); if (VM.renderChatListOnly) VM.renderChatListOnly(); if (VM.renderRailOnly) VM.renderRailOnly(); return; }
    // новые чаты могут появиться в списке — перерисовываем каркас, сохраняя ввод
    if (VM.renderAll) VM.renderAll();
  }
  function applyChatNew(ev) {
    const chat = ev.chat; if (!chat || !chat.id) return;
    if (VM.state.chats[chat.id]) { applyChatUpdate(ev); return; }
    VM.state.chats[chat.id] = chat;
    // если это личный чат и сейчас открыт раздел чатов — не переключаем активный чат
    if (!VM.state.activeChatId) VM.state.activeChatId = chat.id;
    rerenderAfterChatsChanged();
  }
  function applyChatUpdate(ev) {
    const chat = ev.chat; if (!chat || !chat.id) return;
    const existing = VM.state.chats[chat.id];
    if (!existing) { VM.state.chats[chat.id] = chat; rerenderAfterChatsChanged(); return; }
    const keepMsgs = chat.messages == null ? existing.messages : null;
    Object.assign(existing, chat);
    if (keepMsgs) existing.messages = keepMsgs;
    if (VM.state.ui.nav === 'channels' && VM.refreshPage) { VM.refreshPage(); if (VM.renderChatListOnly) VM.renderChatListOnly(); if (VM.renderRailOnly) VM.renderRailOnly(); return; }
    if (VM.renderChatListOnly) VM.renderChatListOnly();
    if (VM.renderRailOnly) VM.renderRailOnly();
  }
  function applyUserUpdate(ev) {
    const c = ev.contact; if (!c || !c.id) return;
    const st = VM.state;
    if (c.id === VM.userId) {
      st.user.name = c.name; st.user.username = c.username; st.user.bio = c.bio; st.user.grad = c.grad;
      if (VM.renderAll) VM.renderAll();
      return;
    }
    if (st.contacts[c.id]) Object.assign(st.contacts[c.id], c);
    else st.contacts[c.id] = c;
    let affectsActive = false;
    Object.values(st.chats).forEach(ch => {
      if ((ch.type === 'dm' || ch.type === 'bot') && ch.peerId === c.id) {
        ch.title = c.name; ch.username = c.username; ch.avatar = c.avatar; ch.bio = c.bio;
        if (ch.id === st.activeChatId) affectsActive = true;
      }
    });
    if (st.ui.nav === 'contacts' && VM.refreshPage) VM.refreshPage();
    if (affectsActive && st.ui.nav === 'chats' && VM.renderAll) { VM.renderAll(); return; }
    if (VM.renderChatListOnly) VM.renderChatListOnly();
    if (VM.renderRailOnly) VM.renderRailOnly();
    if (st.ui.infoOpen) { const d = document.getElementById('infoDrawer'); if (d && VM.infoDrawerHtml) d.innerHTML = VM.infoDrawerHtml(); }
  }
  function applyPeerRead(ev) {
    const chat = VM.getChat(ev.chatId); if (!chat) return;
    let changed = false;
    chat.messages.forEach(m => { if (m.from === 'me' && m.status !== 'read') { m.status = 'read'; m.read = true; changed = true; } });
    if (!changed) return;
    if (VM.isActiveChat(chat.id) && VM.renderMessages) VM.renderMessages(false);
    if (VM.renderChatListOnly) VM.renderChatListOnly();
  }

  // ===== ПУБЛИЧНЫЕ МЕТОДЫ =====
  const net = VM.net = {
    ready: false, connected: false, userId: null, apiBase: API_BASE, downText: DOWN_TEXT,
    lastUser: lastUser,

    saveLocal: function (state) {
      if (!VM.userId) return false;
      try { localStorage.setItem('vinmair.ui.v1:' + VM.userId, JSON.stringify({ ui: state.ui, activeChatId: state.activeChatId })); return true; } catch (e) { return false; }
    },

    boot: async function () {
      const s = readSession();
      if (!s) { if (VM.renderAuth) VM.renderAuth(); return; }
      token = s.token; net.userId = s.uid || null;
      try {
        const r = await request('GET', '/api/state');
        hideServerDown();
        enterFromState(r.state, false);
      } catch (e) {
        if (e.status === 401) { clearSession(); if (VM.renderAuth) VM.renderAuth(); const err = document.getElementById('authError'); if (err) err.textContent = 'Сессия истекла — войдите снова.'; return; }
        serverDown(e);
      }
    },

    retry: async function (opts) {
      opts = opts || {};
      if (!opts.auto) { const b = document.querySelector('#serverDown [data-sd="retry"]'); if (b) b.classList.add('is-busy'); }
      const ok = await healthCheck();
      const b = document.querySelector('#serverDown [data-sd="retry"]'); if (b) b.classList.remove('is-busy');
      if (!ok) { if (!opts.auto) flashDown(); return; }
      if (!token) { hideServerDown(); return; }
      if (!VM.state || (VM.els.appRoot && VM.els.appRoot.hidden)) {
        try {
          const r = await request('GET', '/api/state');
          hideServerDown();
          enterFromState(r.state, false);
        } catch (e) {
          if (e.status === 401) { clearSession(); hideServerDown(); if (VM.renderAuth) VM.renderAuth(); }
          else serverDown(e);
        }
        return;
      }
      hideServerDown();
      if (wsReady()) { await syncState(); }
      else { wsWanted = true; needsSyncOnOpen = true; openWS(); }
    },

    authSubmit: async function (mode) {
      const nameEl = document.getElementById('authName'), userEl = document.getElementById('authUsername'), passEl = document.getElementById('authPassword'), errEl = document.getElementById('authError');
      const setErr = function (t) { if (errEl) errEl.textContent = t || ''; };
      const busyBtn = document.getElementById('authSubmitBtn');
      if (busyBtn && busyBtn.disabled) return;
      setErr('');
      const name = nameEl ? nameEl.value.trim().replace(/\s+/g, ' ') : '';
      const username = userEl ? userEl.value.trim().toLowerCase().replace(/^@+/, '') : '';
      const password = passEl ? passEl.value : '';
      if (mode === 'register' && name.length < 2) { setErr('Имя должно содержать хотя бы 2 символа.'); if (nameEl) nameEl.focus(); if (VM.sfx) VM.sfx('error'); return; }
      if (!/^[a-z0-9_.]{3,20}$/.test(username)) { setErr('Имя пользователя: 3–20 символов, латиница, цифры, точка или _.'); if (userEl) userEl.focus(); if (VM.sfx) VM.sfx('error'); return; }
      if (password.length < 6) { setErr('Пароль должен быть не короче 6 символов.'); if (passEl) passEl.focus(); if (VM.sfx) VM.sfx('error'); return; }
      const btn = document.getElementById('authSubmitBtn');
      if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
      try {
        const body = mode === 'register' ? { name: name, username: username, password: password } : { username: username, password: password };
        const r = await request('POST', mode === 'register' ? '/api/register' : '/api/login', body);
        saveSession(r.token, r.state.user.uid);
        rememberUser(username);
        hideServerDown();
        enterFromState(r.state, true);
      } catch (e) {
        if (isDownError(e)) { serverDown(e); }
        else { setErr(e.message || 'Не удалось войти'); if (VM.sfx) VM.sfx('error'); }
      } finally { if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); } }
    },

    logout: function (skipRequest) {
      wsWanted = false; closeWS();
      const t = token; token = null;
      if (t && !skipRequest) {
        try { fetch(API_BASE + '/api/logout', { method: 'POST', headers: { 'Authorization': 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' }).catch(function () {}); } catch (e) {}
      }
      clearSession(); net.ready = false; net.userId = null; hideServerDown();
    },

    sync: syncState,
    retryDown: function () { serverDown({ network: true }); },
    refreshAuthStatus: refreshAuthStatus,
    refreshConnUI: refreshConnUI,

    // --- сообщения ---
    ingestMessage: function (chatId, msg) { if (msg) applyMessageNew({ chatId: chatId, message: msg }); },
    sendMessage: function (chatId, payload, replyTo) {
      const body = Object.assign({}, payload); if (replyTo) body.replyTo = replyTo;
      return api('POST', '/api/chats/' + encodeURIComponent(chatId) + '/messages', body);
    },
    editMessage: async function (msgId, text) {
      const r = await api('PATCH', '/api/messages/' + encodeURIComponent(msgId), { text: text });
      if (r && r.message) applyMessageUpdate({ chatId: r.chatId, message: r.message });
      return r;
    },
    deleteMessage: async function (msgId) {
      const r = await api('DELETE', '/api/messages/' + encodeURIComponent(msgId));
      if (r && r.ok) applyMessageDelete({ chatId: r.chatId, msgId: r.msgId });
      return r;
    },
    react: async function (msgId, emoji) {
      const r = await api('POST', '/api/messages/' + encodeURIComponent(msgId) + '/react', { emoji: emoji });
      if (r && r.message) applyMessageUpdate({ chatId: r.chatId, message: r.message });
      return r;
    },
    forward: async function (msgId, chatId) {
      const r = await api('POST', '/api/messages/' + encodeURIComponent(msgId) + '/forward', { chatId: chatId });
      if (r && r.message) applyMessageNew({ chatId: r.chatId, message: r.message });
      return r;
    },
    logCall: async function (chatId, call) {
      const r = await api('POST', '/api/chats/' + encodeURIComponent(chatId) + '/calllog', { call: call });
      if (r && r.message) applyMessageNew({ chatId: r.chatId, message: r.message });
      return r;
    },

    markRead: function (chatId) {
      if (!chatId || !token) return;
      if (readTimers[chatId]) return;
      readTimers[chatId] = setTimeout(function () {
        delete readTimers[chatId];
        api('POST', '/api/chats/' + encodeURIComponent(chatId) + '/read', {}).catch(function () {});
      }, 120);
    },

    typing: function (chatId, on) {
      if (!chatId || !wsReady()) return;
      const now = Date.now();
      if (on) {
        if (now - (typingSentAt[chatId] || 0) < 1800) return;
        typingSentAt[chatId] = now;
        wsSend({ type: 'typing', chatId: chatId, on: true });
      } else {
        typingSentAt[chatId] = 0;
        wsSend({ type: 'typing', chatId: chatId, on: false });
      }
    },

    callSignal: function (to, data) { return wsSend({ type: 'call', to: to, data: data }); },

    // --- чаты и профиль ---
    openDm: async function (userId) {
      const r = await api('POST', '/api/dm', { userId: userId });
      if (r && r.chat) applyChatNew({ chat: r.chat });
      return r;
    },
    createGroup: async function (payload) {
      const r = await api('POST', '/api/groups', payload);
      if (r && r.chat) applyChatNew({ chat: r.chat });
      return r;
    },
    createChannel: async function (payload) {
      const r = await api('POST', '/api/channels', payload);
      if (r && r.chat) applyChatNew({ chat: r.chat });
      return r;
    },
    subscribe: async function (chatId) {
      const r = await api('POST', '/api/chats/' + encodeURIComponent(chatId) + '/subscribe', {});
      if (r && r.chat) applyChatUpdate({ chat: r.chat });
      return r;
    },
    setMute: async function (chatId, muted) {
      const r = await api('POST', '/api/chats/' + encodeURIComponent(chatId) + '/mute', { muted: muted });
      if (r && typeof r.muted === 'boolean') { const chat = VM.getChat(chatId); if (chat) chat.muted = r.muted; }
      return r;
    },
    updateProfile: async function (fields) {
      const r = await api('PATCH', '/api/profile', fields);
      if (r && r.user && VM.state) {
        const u = VM.state.user, nu = r.user;
        u.name = nu.name; u.username = nu.username; u.bio = nu.bio; u.grad = nu.grad;
      }
      return r;
    },
    updateSettings: async function (settings) {
      const r = await api('PATCH', '/api/settings', settings);
      if (r && r.settings && VM.state) VM.state.settings = Object.assign({}, VM.state.settings, r.settings);
      return r;
    },

    // --- утилиты для UI ---
    showDown: serverDown,
    hideDown: hideServerDown,
    isDown: function () { return down; }
  };

  // онлайн-события браузера
  window.addEventListener('online', function () { if (token && down) net.retry({ auto: true }); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && token && down) autoRetry(); });
})();
