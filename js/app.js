/* VinMair · app.js — события, горячие клавиши, запуск приложения */
(function () {
  'use strict';

  const VM = window.VM, ICON = window.VMIcon, STK = window.VinStickers;
  const { esc } = VM;

  // ===== ОТЛОЖЕННОЕ СОХРАНЕНИЕ (черновики, поиск) =====
  let saveTimer = 0;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = 0; VM.saveState(); }, 350);
  }
  function flushSave() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; VM.saveState(); } }

  // ===== ВСПЛЫВАЮЩИЕ МЕНЮ =====
  function openPopMenu(html, anchor, opts) {
    opts = opts || {};
    VM.closePopMenu();
    const el = document.createElement('div');
    el.className = 'pop-menu ' + (opts.cls || '');
    el.setAttribute('role', 'menu');
    el.innerHTML = html;
    document.body.appendChild(el);
    VM.menuEl = el;
    let r = { left: window.innerWidth / 2, right: window.innerWidth / 2, top: window.innerHeight / 2, bottom: window.innerHeight / 2, width: 0, height: 0 };
    if (anchor && anchor.getBoundingClientRect) r = anchor.getBoundingClientRect();
    const mw = el.offsetWidth, mh = el.offsetHeight;
    const vw = window.innerWidth, vh = window.innerHeight, gap = 8;
    let left;
    if (opts.align === 'left') left = r.left;
    else if (opts.align === 'right') left = r.right - mw;
    else left = r.left + r.width / 2 - mw / 2;
    left = Math.max(gap, Math.min(vw - mw - gap, left));
    const below = r.bottom + 6, above = r.top - mh - 6;
    let top;
    if (opts.prefer === 'top') top = above >= gap ? above : Math.min(vh - mh - gap, below);
    else top = (below + mh <= vh - gap) ? below : (above >= gap ? above : Math.max(gap, Math.min(vh - mh - gap, below)));
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
  }

  const REACTIONS = ['❤️', '😂', '🔥', '👍', '😮', '😢', '🎉', '💜'];
  function openReactionMenu(anchor, msgId) {
    openPopMenu(REACTIONS.map(e => `<button data-action="toggle-reaction" data-msg="${esc(msgId)}" data-emoji="${e}" title="Реакция ${e}" aria-label="Реакция ${e}">${e}</button>`).join(''), anchor, { cls: 'reaction-menu', align: 'center' });
  }

  function openMsgMenu(anchor, msgId) {
    const chat = VM.activeChat(); if (!chat) return;
    const msg = chat.messages.find(m => m.id === msgId); if (!msg) return;
    const rows = [];
    rows.push(`<button data-action="reply-msg" data-msg="${msg.id}">${ICON('reply', 15)} Ответить</button>`);
    if ((msg.type === 'text' && msg.text) || (msg.type === 'image' && msg.caption)) rows.push(`<button data-action="copy-msg" data-msg="${msg.id}">${ICON('copy', 15)} Копировать текст</button>`);
    if (msg.type !== 'call' && msg.type !== 'system') rows.push(`<button data-action="forward-msg" data-msg="${msg.id}">${ICON('forward', 15)} Переслать</button>`);
    if (msg.from === 'me' && msg.type === 'text') rows.push(`<button data-action="edit-msg" data-msg="${msg.id}">${ICON('edit', 15)} Изменить</button>`);
    const canDel = msg.from === 'me' || (chat.type === 'channel' && chat.owner === 'me');
    if (canDel) rows.push(`<div class="pop-sep"></div><button class="danger" data-action="delete-msg" data-msg="${msg.id}">${ICON('trash', 15)} Удалить</button>`);
    openPopMenu(rows.join(''), anchor, { align: 'right' });
  }

  function openAttachMenu(anchor) {
    openPopMenu(`<div class="menu-label">Прикрепить</div>
      <button data-action="pick-attach" data-kind="image">${ICON('image', 15)} Фото или изображение</button>
      <button data-action="pick-attach" data-kind="file">${ICON('file', 15)} Документ или файл</button>`, anchor, { align: 'left', prefer: 'top' });
  }

  function openStickerBig(id) {
    const s = STK.find(id);
    VM.closePopMenu();
    VM.modalState = { type: 'sticker' };
    VM.openOverlay(`<div class="modal-card sticker-big-card" role="dialog" aria-modal="true" aria-label="Стикер ${esc(s.label)}">
      <div class="modal-head"><div><h2>${esc(s.label)}</h2></div><button class="icon-btn" data-action="modal-close" aria-label="Закрыть" title="Закрыть">${ICON('x', 19)}</button></div>
      <p class="modal-sub" style="margin-bottom:12px">Стикер · пак «${esc(s.packName)}»</p>
      <div class="sticker-big-box">${STK.svg(id, '')}</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-action="modal-close">Закрыть</button>
        <button class="btn btn-primary" data-action="sticker-send-big" data-sticker="${esc(id)}">${ICON('send', 15)} Отправить в чат</button>
      </div>
    </div>`);
  }

  // ===== ПАНЕЛЬ ИНФОРМАЦИИ =====
  function setInfoOpen(open) {
    if (!VM.state) return;
    VM.state.ui.infoOpen = !!open;
    const shell = document.getElementById('appShell'); if (!shell) return;
    shell.classList.toggle('info-open', !!open);
    const drawer = document.getElementById('infoDrawer');
    if (drawer) drawer.innerHTML = (open && VM.infoDrawerHtml) ? VM.infoDrawerHtml() : '';
    if (open) VM.closePopMenu();
  }

  // ===== ПИКЕРЫ ЭМОДЗИ И СТИКЕРОВ =====
  function togglePicker(kind) {
    const ui = VM.state && VM.state.ui; if (!ui || !VM.activeChat()) return;
    const isEmoji = kind === 'emoji';
    const next = isEmoji ? !ui.emojiOpen : !ui.stickerOpen;
    ui.emojiOpen = isEmoji ? next : false;
    ui.stickerOpen = isEmoji ? false : next;
    if (!isEmoji && next && (!ui.stickerPack || ui.stickerPack === 'recent')) ui.stickerPack = 'mood';
    VM.closePopMenu();
    VM.renderComposerOnly(true);
  }
  function closePickers(focus) {
    const ui = VM.state && VM.state.ui; if (!ui) return;
    if (!ui.emojiOpen && !ui.stickerOpen) return;
    ui.emojiOpen = false; ui.stickerOpen = false;
    VM.renderComposerOnly(!!focus);
  }
  VM.updatePickers = function () { if (VM.activeChat()) VM.renderComposerOnly(false); };

  function syncDraftFromComposer() {
    const ta = document.getElementById('composerInput'), chat = VM.activeChat();
    if (!ta || !chat) return;
    if (VM.transient.editingId) { VM.transient.editText = ta.value; return; }
    const ui = VM.state.ui;
    ui.drafts = ui.drafts || {};
    if (ta.value) ui.drafts[chat.id] = ta.value; else delete ui.drafts[chat.id];
    scheduleSave();
  }

  function insertEmoji(emoji) {
    if (!emoji) return;
    const ui = VM.state.ui, chat = VM.activeChat(); if (!chat) return;
    ui.recentEmoji = [emoji].concat((ui.recentEmoji || []).filter(e => e !== emoji)).slice(0, 16);
    const ta = document.getElementById('composerInput'); if (!ta) return;
    const start = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
    const end = ta.selectionEnd != null ? ta.selectionEnd : ta.value.length;
    const next = ta.value.slice(0, start) + emoji + ta.value.slice(end);
    if (next.length > 4000) { VM.toast('Достигнут предел длины сообщения', 'info', 1800); return; }
    ta.value = next;
    syncDraftFromComposer();
    const pos = start + emoji.length;
    VM.renderComposerOnly(false);
    const ta2 = document.getElementById('composerInput');
    if (ta2) {
      ta2.focus();
      try { ta2.setSelectionRange(pos, pos); } catch (e) {}
      if (VM.autoGrow) VM.autoGrow(ta2);
      if (VM.updateComposerUI) VM.updateComposerUI();
    }
  }

  // ===== САЙДБАР =====
  function setSidebarFilter(f) {
    if (['all', 'unread', 'dm', 'channels', 'groups'].indexOf(f) < 0) return;
    VM.state.ui.filter = f; VM.saveState();
    document.querySelectorAll('#sidebar .chips-row .chip').forEach(c => {
      const on = c.getAttribute('data-filter') === f;
      c.classList.toggle('active', on); c.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    VM.renderChatListOnly();
  }
  function clearSidebarSearch(focus) {
    if (!VM.state) return;
    VM.state.ui.search = ''; VM.saveState();
    const input = document.getElementById('chatSearch');
    if (input) { input.value = ''; if (focus) input.focus(); }
    const btn = document.querySelector('#sidebar [data-role="search-clear"]');
    if (btn) btn.style.display = 'none';
    VM.renderChatListOnly();
  }
  function focusSidebarSearch() {
    if (!VM.state) return;
    if (VM.state.ui.nav !== 'chats') VM.navTo('chats');
    const input = document.getElementById('chatSearch');
    if (input) { input.focus(); try { input.select(); } catch (e) {} }
  }

  // ===== ПРЕВЬЮ ПРОФИЛЯ В НАСТРОЙКАХ =====
  function updateProfilePreview() {
    const nameEl = document.getElementById('setName'), bioEl = document.getElementById('setBio'), userEl = document.getElementById('setUsername');
    const name = nameEl ? nameEl.value.trim() : '';
    const pn = document.getElementById('profilePreviewName');
    if (pn && name) pn.textContent = name;
    const pa = document.getElementById('profilePreviewAva');
    if (pa && name) pa.textContent = name.charAt(0).toUpperCase();
    const pu = document.getElementById('profilePreviewUser');
    if (pu && userEl) pu.textContent = '@' + (userEl.value.trim().toLowerCase().replace(/^@+/, '') || 'username');
    const pb = document.getElementById('profilePreviewBio');
    if (pb && bioEl) pb.textContent = (bioEl.value.trim().slice(0, 80) || 'Без описания');
  }

  // ===== ДЕЛЕГИРОВАНИЕ КЛИКОВ =====
  const ACTIONS = {
    // навигация
    'nav': el => VM.navTo(el.getAttribute('data-nav')),
    'open-compose': () => { VM.closePopMenu(); VM.openComposeModal(); },
    'clear-search': () => clearSidebarSearch(true),
    'set-filter': el => setSidebarFilter(el.getAttribute('data-filter')),
    'open-chat': el => VM.openChat(el.getAttribute('data-id')),
    'back-to-list': () => VM.backToList(),
    'open-info': () => setInfoOpen(true),
    'close-info': () => setInfoOpen(false),
    'toggle-mute': el => VM.toggleMute(el.getAttribute('data-id') || (VM.state && VM.state.activeChatId)),

    // чат
    'toggle-chat-search': () => VM.toggleChatSearch(),
    'close-chat-search': () => VM.toggleChatSearch(false),
    'search-prev': () => VM.chatSearchGo(-1),
    'search-next': () => VM.chatSearchGo(1),
    'scroll-bottom': () => {
      VM.scrollToBottom(true);
      const b = document.getElementById('scrollDownBtn'); if (b) b.classList.remove('show');
    },
    'quick-send': el => VM.quickSend(el.getAttribute('data-text') || ''),
    'reply-msg': el => VM.replyToMsg(el.getAttribute('data-msg')),
    'react-menu': el => openReactionMenu(el, el.getAttribute('data-msg')),
    'toggle-reaction': el => VM.toggleReaction(el.getAttribute('data-msg'), el.getAttribute('data-emoji')),
    'msg-menu': el => openMsgMenu(el, el.getAttribute('data-msg')),
    'copy-msg': el => { VM.closePopMenu(); VM.copyMessage(el.getAttribute('data-msg')); },
    'forward-msg': el => { VM.closePopMenu(); VM.openForwardModal(el.getAttribute('data-msg')); },
    'edit-msg': el => VM.startEdit(el.getAttribute('data-msg')),
    'delete-msg': el => VM.deleteMessage(el.getAttribute('data-msg')),
    'lightbox': el => VM.openLightbox(el.getAttribute('data-msg')),
    'download-file': el => VM.downloadMsgFile(el.getAttribute('data-msg')),
    'voice-play': el => VM.toggleVoice(el.getAttribute('data-msg')),
    'voice-seek': (el, e) => VM.seekVoice(el.getAttribute('data-msg'), el, e.clientX),
    'sticker-big': el => openStickerBig(el.getAttribute('data-sticker')),
    'sticker-send-big': el => { const id = el.getAttribute('data-sticker'); VM.closeOverlay(); VM.sendSticker(id); },
    'send-sticker': el => VM.sendSticker(el.getAttribute('data-sticker')),
    'sticker-pack': el => {
      VM.state.ui.stickerPack = el.getAttribute('data-pack');
      VM.state.ui.stickerOpen = true; VM.state.ui.emojiOpen = false;
      VM.renderComposerOnly(false);
    },
    'emoji-tab': el => {
      VM.state.ui.emojiTab = el.getAttribute('data-tab');
      VM.state.ui.emojiOpen = true; VM.state.ui.stickerOpen = false;
      VM.renderComposerOnly(false);
    },
    'insert-emoji': el => insertEmoji(el.getAttribute('data-emoji')),
    'toggle-emoji': () => togglePicker('emoji'),
    'toggle-stickers': () => togglePicker('sticker'),
    'close-pickers': () => closePickers(true),
    'composer-attach': el => openAttachMenu(el),
    'pick-attach': el => { const k = el.getAttribute('data-kind'); VM.closePopMenu(); VM.pickAttachment(k); },
    'composer-submit': () => VM.submitComposer(),
    'cancel-reply': () => VM.cancelReplyEdit(),
    'cancel-edit': () => VM.cancelReplyEdit(),
    'rec-cancel': () => VM.cancelRecording(),
    'rec-send': () => VM.finishRecording(),
    'toggle-subscribe': el => VM.toggleSubscribed(el.getAttribute('data-id'), el.getAttribute('data-open') === '1'),

    // звонки
    'start-call': el => { const chat = VM.activeChat(); if (chat) VM.startCall(chat, el.getAttribute('data-video') === '1'); },
    'call-chat': el => { const chat = VM.getChat(el.getAttribute('data-chat')); if (chat) VM.startCall(chat, el.getAttribute('data-video') === '1'); },
    'call-contact': el => {
      const contact = el.getAttribute('data-contact');
      const va = el.getAttribute('data-video');
      const picker = VM.modalState && VM.modalState.type === 'call-picker';
      const video = va != null ? va === '1' : !!(picker && VM.modalState.video);
      VM.callContact(contact, video);
    },
    'call-accept': () => VM.acceptCall(),
    'call-decline': () => VM.endCall('decline'),
    'call-end': () => VM.endCall('hangup'),
    'call-mute': () => VM.callToggleMute(),
    'call-cam': () => VM.callToggleCam(),
    'call-screen': () => VM.callToggleScreen(),
    'open-call-picker': () => VM.openCallPicker(false),
    'call-picker-kind': el => VM.setCallPickerKind(el.getAttribute('data-video') === '1'),

    // страницы
    'set-calls-filter': el => { VM.state.ui.callsFilter = el.getAttribute('data-filter'); VM.saveState(); VM.refreshPage(); },
    'set-channel-cat': el => { VM.state.ui.channelCategory = el.getAttribute('data-cat'); VM.saveState(); VM.refreshPage(); },
    'open-channel-create': () => VM.openChannelCreate(),
    'channel-preview': el => VM.openChannelPreview(el.getAttribute('data-id')),
    'open-dm': el => VM.openDmWithContact(el.getAttribute('data-contact')),
    'invite-friend': () => VM.copyText('Привет! Присоединяйся ко мне в VinMair ✦ — мессенджер со звёздами, каналами и звонками.'),
    'set-accent': el => VM.setAccent(el.getAttribute('data-accent')),
    'set-wallpaper': el => VM.setWallpaper(el.getAttribute('data-wallpaper')),
    'pick-grad': el => VM.pickGrad(el.getAttribute('data-grad')),
    'toggle-setting': el => VM.toggleSetting(el.getAttribute('data-key')),
    'save-profile': () => VM.saveProfile(),
    'ask-reset': () => VM.openConfirm({
      title: 'Сбросить настройки оформления?',
      text: 'Акцентная тема, обои, звуки и анимация фона вернутся к значениям по умолчанию. Переписка, профиль и контакты останутся на сервере без изменений.',
      confirmLabel: 'Сбросить', onConfirm: 'resetPreferences'
    }),
    'ask-logout': () => VM.openConfirm({
      title: 'Выйти из аккаунта?',
      text: 'Вы выйдете из аккаунта на этом устройстве. Переписка, каналы и профиль останутся на сервере — при следующем входе всё будет на месте.',
      confirmLabel: 'Выйти', onConfirm: 'logout'
    }),
    'auth-mode': el => { if (VM.setAuthMode) VM.setAuthMode(el.getAttribute('data-mode')); },

    // модальные окна
    'modal-close': () => VM.closeOverlay(),
    'confirm-yes': () => VM.confirmYes(),
    'compose-dm': () => VM.openDmPicker(),
    'compose-group': () => VM.openGroupModal(),
    'compose-channel': () => VM.openChannelCreate(),
    'group-emoji': el => VM.toggleGroupEmoji(el.getAttribute('data-emoji'), el),
    'group-member': el => VM.toggleGroupMember(el.getAttribute('data-contact'), el),
    'create-group': () => VM.createGroup(),
    'channel-emoji': el => VM.toggleChannelEmoji(el.getAttribute('data-emoji'), el),
    'channel-cat': el => VM.setChannelCat(el.getAttribute('data-cat'), el),
    'create-channel': () => VM.createChannel(),
    'forward-to': el => VM.forwardTo(el.getAttribute('data-chat')),
    'copy-text': el => VM.copyText(el.getAttribute('data-text') || '')
  };

  function onClick(e) {
    const target = e.target;
    const actEl = target && target.closest ? target.closest('[data-action]') : null;
    const menu = VM.menuEl;
    if (menu && (!actEl || !menu.contains(actEl))) VM.closePopMenu();
    if (target && target.matches && target.matches('.modal-overlay[data-overlay-backdrop]')) { VM.closeOverlay(); return; }
    if (!actEl) return;
    const action = actEl.getAttribute('data-action');
    const fn = ACTIONS[action];
    if (!fn) { console.warn('VinMair: неизвестное действие', action); return; }
    try { fn(actEl, e); } catch (err) { console.error('VinMair action "' + action + '":', err); VM.toast('Что-то пошло не так. Попробуйте ещё раз', 'error'); }
  }

  // ===== ВВОД ТЕКСТА =====
  function onInput(e) {
    const el = e.target;
    if (!el || !el.id) return;
    const id = el.id;
    if (id === 'authName' || id === 'authUsername' || id === 'authPassword') {
      const err = document.getElementById('authError'); if (err) err.textContent = '';
      return;
    }
    if (!VM.state) return;
    if (id === 'chatSearch') {
      VM.state.ui.search = el.value;
      const btn = document.querySelector('#sidebar [data-role="search-clear"]');
      if (btn) btn.style.display = el.value ? '' : 'none';
      VM.renderChatListOnly(); scheduleSave();
    } else if (id === 'composerInput') {
      if (el.value.length > 4000) el.value = el.value.slice(0, 4000);
      if (VM.autoGrow) VM.autoGrow(el);
      syncDraftFromComposer();
      if (VM.updateComposerUI) VM.updateComposerUI();
      const ach = VM.activeChat();
      if (ach && VM.net && VM.net.typing) {
        if (el.value.trim() && !VM.transient.editingId) VM.net.typing(ach.id, true);
        else VM.net.typing(ach.id, false);
      }
    } else if (id === 'chatSearchInput') {
      VM.applyChatSearch(el.value);
    } else if (id === 'channelSearch') {
      VM.state.ui.channelSearch = el.value; VM.refreshPage(); scheduleSave();
    } else if (id === 'contactSearch') {
      VM.state.ui.contactSearch = el.value; VM.refreshPage(); scheduleSave();
    } else if (id === 'dmSearch') {
      VM.filterDmPicker(el.value);
    } else if (id === 'callSearch') {
      if (VM.modalState && VM.modalState.type === 'call-picker') VM.modalState.q = el.value;
      VM.filterCallPicker(el.value);
    } else if (id === 'chName') {
      VM.suggestChannelUsername(el.value);
    } else if (id === 'chUsername') {
      if (VM.modalState && VM.modalState.type === 'channel') VM.modalState.usernameTouched = true;
    } else if (id === 'setName' || id === 'setBio' || id === 'setUsername') {
      updateProfilePreview();
    }
  }

  function onChange(e) {
    const el = e.target;
    if (!el || !el.id) return;
    if (el.id === 'fileImageInput') {
      const f = el.files && el.files[0]; el.value = '';
      if (f) VM.handleImageFile(f);
    } else if (el.id === 'fileDocInput') {
      const f = el.files && el.files[0]; el.value = '';
      if (f) VM.handleDocFile(f);
    }
  }

  // ===== ОТПРАВКА ФОРМ =====
  function handleAuthSubmit() {
    if (!VM.net || !VM.net.authSubmit) return;
    const mode = (VM.authMode === 'register') ? 'register' : 'login';
    VM.net.authSubmit(mode);
  }
  function onSubmit(e) {
    const form = e.target;
    if (form && form.id === 'authForm') { e.preventDefault(); handleAuthSubmit(); return; }
    e.preventDefault();
  }

  // ===== КЛАВИАТУРА =====
  function handleEscape(e) {
    if (VM.menuEl) { e.preventDefault(); VM.closePopMenu(); return; }
    const overlay = VM.els.overlayRoot && VM.els.overlayRoot.querySelector('.modal-overlay');
    if (overlay) { e.preventDefault(); VM.closeOverlay(); return; }
    if (!VM.state) return;
    const ui = VM.state.ui;
    if (ui.nav !== 'chats') return;
    if (ui.emojiOpen || ui.stickerOpen) { e.preventDefault(); closePickers(true); return; }
    if (ui.infoOpen) { e.preventDefault(); setInfoOpen(false); return; }
    if (VM.chatSearch.open) { e.preventDefault(); VM.toggleChatSearch(false); return; }
  }
  function onKeydown(e) {
    const t = e.target || {};
    const id = t.id || '';
    if (e.key === 'Escape' || e.key === 'Esc') { handleEscape(e); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyK' || String(e.key).toLowerCase() === 'k')) {
      if (!VM.state) return;
      e.preventDefault(); focusSidebarSearch(); return;
    }
    if (id === 'composerInput' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault(); VM.submitComposer(); return;
    }
    if (id === 'chatSearchInput' && e.key === 'Enter') {
      e.preventDefault();
      if (VM.chatSearch.query.trim()) VM.chatSearchGo(e.shiftKey ? -1 : 1);
      return;
    }
  }

  // ===== ЗАПУСК =====
  function init() {
    VM.voice = VM.voice || null;
    VM.initStarfield();
    // Вход по сохранённой сессии: состояние (аккаунт, чаты, сообщения) загружается с сервера.
    if (VM.net && VM.net.boot) {
      VM.net.boot().catch(function (e) { console.error('VinMair boot', e); if (VM.renderAuth) VM.renderAuth(); });
    } else if (VM.renderAuth) {
      VM.renderAuth();
    }
  }

  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', () => { VM.closePopMenu(); }, { passive: true });
  window.addEventListener('beforeunload', flushSave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
