/* VinMair · chat.js — чат: сообщения, поле ввода, вложения, голосовые, инфо-панель */
(function () {
  'use strict';

  const VM = window.VM, ICON = window.VMIcon, STK = window.VinStickers, SEED = window.VinSeed;
  const { esc, uid, avatarHtml, fmtTime, fmtDateDivider, fmtDuration, fmtBytes, fmtCount, fmtShort, ellipsis, senderInfo, messagePlainText, canWrite } = VM;

  // ===== ВСПОМОГАТЕЛЬНЫЕ =====
  function escapeReg(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function countOccurrences(raw, q) {
    if (!raw || !q) return 0;
    const m = String(raw).match(new RegExp(escapeReg(q), 'gi'));
    return m ? m.length : 0;
  }
  function isNearBottom(el, slack) { return el.scrollHeight - el.scrollTop - el.clientHeight <= (slack || 220); }
  function highlightText(raw, q, hit) {
    raw = String(raw == null ? '' : raw);
    if (!q) return esc(raw);
    const re = new RegExp(escapeReg(q), 'gi');
    let out = '', last = 0, m;
    while ((m = re.exec(raw))) {
      if (!m[0].length) { re.lastIndex++; continue; }
      out += esc(raw.slice(last, m.index));
      const cur = hit.n === hit.cur;
      out += `<mark class="search-hit ${cur ? 'current' : ''}" ${cur ? 'id="hit-current"' : ''}>${esc(m[0])}</mark>`;
      hit.n++; last = m.index + m[0].length;
    }
    out += esc(raw.slice(last));
    return out;
  }
  function extOf(name) { const m = String(name || '').match(/\.([a-z0-9]{1,6})$/i); return m ? m[1].toUpperCase() : 'ФАЙЛ'; }
  function replyIcon(msg) {
    if (!msg) return '';
    if (msg.type === 'image') return ICON('image', 12);
    if (msg.type === 'file') return ICON('file', 12);
    if (msg.type === 'sticker') return ICON('sticker', 12);
    if (msg.type === 'voice') return ICON('mic', 12);
    if (msg.type === 'call') return ICON('phone', 12);
    return '';
  }
  function replyQuoteHtml(chat, msg) {
    if (!msg.replyTo) return '';
    const t = chat.messages.find(m => m.id === msg.replyTo);
    if (!t) return '';
    const info = senderInfo(chat, t.from);
    return `<div class="msg-reply-quote"><b>${esc(info.name)}</b><span>${replyIcon(t)}${esc(ellipsis(messagePlainText(t), 90))}</span></div>`;
  }
  function callLogHtml(msg) {
    const c = msg.call || {};
    const missed = c.status === 'missed' || c.status === 'declined' || c.status === 'canceled';
    let ic = missed ? 'phoneMissed' : (c.direction === 'out' ? 'phoneOut' : 'phoneIn');
    return `<div class="call-log-row"><div class="call-log-pill ${missed ? 'missed' : ''}">${ICON(ic, 15)}<b>${esc(VM.callSummary(c))}</b><span>${fmtTime(msg.ts)}</span></div></div>`;
  }
  function metaHtml(chat, msg) {
    const mine = msg.from === 'me';
    let extra = '';
    if (chat.type === 'channel' && msg.views) extra = `<span title="Просмотры">${esc(fmtShort(msg.views))}</span>`;
    else if (mine) extra = msg.status === 'read' ? `<span class="read" title="Прочитано">${ICON('checkDouble', 14)}</span>` : `<span title="Отправлено">${ICON('check', 14)}</span>`;
    return `<span class="msg-meta"><span>${fmtTime(msg.ts)}</span>${extra}</span>`;
  }
  function actionsHtml(chat, msg) {
    const id = msg.id;
    return `<div class="msg-actions"><button data-action="react-menu" data-msg="${id}" title="Реакция" aria-label="Добавить реакцию">${ICON('smile', 15)}</button><button data-action="reply-msg" data-msg="${id}" title="Ответить" aria-label="Ответить">${ICON('reply', 15)}</button><button class="act-more" data-action="msg-menu" data-msg="${id}" title="Ещё" aria-label="Действия с сообщением">${ICON('more', 15)}</button></div>`;
  }
  function voiceHtml(msg) {
    const media = msg.media || {};
    const dur = Math.max(1, Math.round(media.duration || 1));
    let seed = 0; String(msg.id || 'v').split('').forEach(c => { seed = (seed * 31 + c.charCodeAt(0)) >>> 0; });
    let bars = '';
    for (let i = 0; i < 30; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const h = 22 + ((seed >>> 8) % 70);
      bars += `<i style="height:${h}%"></i>`;
    }
    const playing = !!(VM.voice && VM.voice.msgId === msg.id && !VM.voice.audio.paused);
    return `<div class="voice-player" data-voice-msg="${msg.id}"><button class="voice-play" data-action="voice-play" data-msg="${msg.id}" aria-label="${playing ? 'Пауза' : 'Воспроизвести'}">${ICON(playing ? 'pause' : 'play', 16)}</button><div class="voice-body"><div class="voice-wave" data-action="voice-seek" data-msg="${msg.id}">${bars}</div><div class="voice-info"><span class="voice-cur">0:00</span><span class="voice-dur">${fmtDuration(dur)}</span></div></div></div>`;
  }

  // ===== СООБЩЕНИЯ =====
  function messageHtml(chat, msg, prev, q, hit) {
    if (msg.type === 'call') return callLogHtml(msg);
    if (msg.type === 'system') return `<div class="system-row"><span>${esc(msg.text || '')}</span></div>`;
    const mine = msg.from === 'me';
    const continued = !!(prev && prev.from === msg.from && prev.type === msg.type && msg.ts - prev.ts < 5 * 60000);
    const showSlot = chat.type === 'group' && !mine;
    const info = senderInfo(chat, msg.from);
    const showSender = (chat.type === 'group') && !mine && !continued;
    const av = showSlot ? `<div class="msg-avatar-slot">${continued ? '' : avatarHtml(info.avatar, '', {})}</div>` : '';
    const quote = replyQuoteHtml(chat, msg);
    const fwd = msg.fwdFrom ? `<div class="msg-fwd">${ICON('forward', 12)}<span>Переслано из «${esc(msg.fwdFrom)}»</span></div>` : '';
    let bubbleCls = 'msg-bubble', inner = '';
    if (msg.type === 'sticker') {
      bubbleCls += ' is-sticker';
      const st = STK.find(msg.stickerId);
      inner = `${fwd}${quote}<button class="msg-sticker-btn" data-action="sticker-big" data-sticker="${esc(msg.stickerId)}" aria-label="Стикер: ${esc(st.label)}" title="${esc(st.label)}">${STK.svg(msg.stickerId, '')}</button>${metaHtml(chat, msg)}`;
    } else if (msg.type === 'image') {
      bubbleCls += ' has-image';
      const media = msg.media || {};
      const caption = msg.caption ? `<div class="msg-caption">${highlightText(msg.caption, q, hit)}</div>` : '';
      inner = `${fwd}${quote}<button class="msg-image-btn" data-action="lightbox" data-msg="${msg.id}" aria-label="Открыть фото"><img src="${esc(media.dataUrl || '')}" alt="${esc(msg.caption || media.name || 'Фото')}" loading="lazy"></button>${caption}${metaHtml(chat, msg)}`;
    } else if (msg.type === 'file') {
      const media = msg.media || {};
      inner = `${fwd}${quote}<div class="file-card"><span class="file-ico">${ICON('file', 20)}</span><div class="file-info"><b>${esc(media.name || 'Файл')}</b><span>${fmtBytes(media.size || 0)} · ${esc(extOf(media.name))}</span></div><button class="file-dl" data-action="download-file" data-msg="${msg.id}" title="Скачать файл" aria-label="Скачать файл">${ICON('download', 16)}</button></div>${metaHtml(chat, msg)}`;
    } else if (msg.type === 'voice') {
      inner = `${fwd}${quote}${voiceHtml(msg)}${metaHtml(chat, msg)}`;
    } else {
      if (msg.edited) bubbleCls += ' is-edited';
      inner = `${fwd}${quote}<div class="msg-text">${highlightText(msg.text || '', q, hit)}</div>${metaHtml(chat, msg)}`;
    }
    const rx = msg.reactions || {};
    const rkeys = Object.keys(rx).filter(k => rx[k] && rx[k].length);
    const reactions = rkeys.length ? `<div class="msg-reactions">${rkeys.map(e => `<button class="reaction-chip ${rx[e].indexOf('me') >= 0 ? 'mine' : ''}" data-action="toggle-reaction" data-msg="${msg.id}" data-emoji="${e}" title="${rx[e].length} чел.">${e}<span class="cnt">${rx[e].length}</span></button>`).join('')}</div>` : '';
    return `<div class="msg-row ${mine ? 'from-me' : 'from-them'} ${continued ? 'continued' : ''}" data-msg-id="${msg.id}">${av}<div class="msg-col">${showSender ? `<div class="msg-sender">${esc(info.name)}</div>` : ''}<div class="msg-bubble-wrap">${actionsHtml(chat, msg)}<div class="${bubbleCls}">${inner}</div></div>${reactions}</div></div>`;
  }
  function emptyChatHtml(chat) {
    const prompts = chat.type === 'saved' ? ['Идея: космический постер 🚀', 'Ссылка на вдохновение: https://vinmair.app', 'Купить кофе ☕'] : ['Привет! 👋', 'Как дела?', 'Что нового?'];
    return `<div class="chat-empty-state">${avatarHtml(chat.avatar, 'sz-64', { squircle: chat.type !== 'dm' && chat.type !== 'bot' })}<h3>${chat.type === 'saved' ? 'Здесь ваши заметки и ссылки' : 'Начните разговор первым'}</h3><p>${chat.type === 'saved' ? 'Сохраняйте сюда важные сообщения, файлы и идеи — их видите только вы.' : 'Напишите сообщение, отправьте стикер или запишите голосовое.'}</p><div class="suggestions">${prompts.map(p => `<button class="chip" data-action="quick-send" data-text="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>`;
  }
  function messagesHtml(chat) {
    const msgs = chat.messages || [];
    if (!msgs.length) { VM.chatSearch.total = 0; return emptyChatHtml(chat); }
    const q = VM.chatSearch.open ? VM.chatSearch.query.trim() : '';
    if (q) {
      let total = 0;
      msgs.forEach(m => { const raw = m.type === 'text' ? m.text : (m.type === 'image' ? (m.caption || '') : ''); if (raw) total += countOccurrences(raw, q); });
      VM.chatSearch.total = total;
      VM.chatSearch.index = total ? ((VM.chatSearch.index % total) + total) % total : 0;
    } else VM.chatSearch.total = 0;
    const hit = { n: 0, cur: VM.chatSearch.index || 0 };
    let html = '', lastDay = '', prev = null;
    msgs.forEach(msg => {
      const dk = VM.dayKey(msg.ts);
      if (dk !== lastDay) { html += `<div class="date-divider"><span>${esc(fmtDateDivider(msg.ts))}</span></div>`; lastDay = dk; prev = null; }
      html += messageHtml(chat, msg, prev, q, hit);
      prev = (msg.type === 'call' || msg.type === 'system') ? null : msg;
    });
    if (VM.typing[chat.id]) {
      html += `<div class="msg-row from-them typing-row"><div class="msg-col"><div class="msg-bubble typing-bubble"><i></i><i></i><i></i></div></div></div>`;
    }
    return html;
  }
  function searchCountText() {
    if (!VM.chatSearch.open) return '';
    if (!VM.chatSearch.query.trim()) return 'Поиск';
    if (!VM.chatSearch.total) return '0';
    return (VM.chatSearch.index + 1) + ' из ' + VM.chatSearch.total;
  }
  function updateSearchCount() { const el = document.getElementById('chatSearchCount'); if (el) el.textContent = searchCountText(); }
  function scrollToHit() { const el = document.getElementById('hit-current'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }

  function statusHtml(chat) {
    if (VM.typing[chat.id]) {
      return `<span class="chat-peer-status typing">${esc(VM.firstName(VM.senderName(chat, VM.typing[chat.id].from)))} печатает…</span>`;
    }
    const online = (chat.type === 'dm' || chat.type === 'bot') && chat.online;
    return `<span class="chat-peer-status">${online ? '<span class="st-dot"></span>' : ''}${esc(VM.chatStatus(chat))}</span>`;
  }

  // ===== ПИКЕРЫ И ПОЛЕ ВВОДА =====
  function pickerHtml(chat) {
    if (VM.transient.recording) return '';
    const ui = VM.state.ui;
    if (ui.stickerOpen) {
      const packs = STK.packs;
      const pack = packs.find(p => p.id === ui.stickerPack) || packs[0];
      const recent = (ui.recentStickers || []).slice(0, 4).filter(id => STK.all[id]);
      const items = (ui.stickerPack === 'recent' ? recent : pack.items.map(s => s.id)).map(id => `<button class="sticker-pick" data-action="send-sticker" data-sticker="${id}" title="${esc(STK.find(id).label)}" aria-label="${esc(STK.find(id).label)}">${STK.svg(id, '')}</button>`).join('');
      return `<div class="picker-pop" id="pickerPop">
        <div class="picker-head"><b>Стикеры</b><button class="picker-close" data-action="close-pickers" aria-label="Закрыть">${ICON('x', 15)}</button></div>
        <div class="picker-tabs">${packs.map(p => `<button class="picker-tab ${ui.stickerPack === p.id ? 'active' : ''}" data-action="sticker-pack" data-pack="${p.id}"><span class="pt-ico">${p.icon}</span><span>${p.name}</span></button>`).join('')}</div>
        <div class="sticker-pick-grid">${items || '<div class="picker-empty">Вы ещё не отправляли стикеры</div>'}</div>
      </div>`;
    }
    if (ui.emojiOpen) {
      const groups = STK.emojiGroups;
      const tab = groups.find(g => g.id === ui.emojiTab) || groups[0];
      const recent = ui.recentEmoji || [];
      return `<div class="picker-pop" id="pickerPop">
        <div class="picker-head"><b>Эмодзи</b><button class="picker-close" data-action="close-pickers" aria-label="Закрыть">${ICON('x', 15)}</button></div>
        ${recent.length ? `<div class="emoji-recent"><span>Недавние</span>${recent.map(e => `<button data-action="insert-emoji" data-emoji="${e}" aria-label="Эмодзи ${e}">${e}</button>`).join('')}</div>` : ''}
        <div class="picker-tabs">${groups.map(g => `<button class="picker-tab ${ui.emojiTab === g.id ? 'active' : ''}" data-action="emoji-tab" data-tab="${g.id}" title="${g.name}"><span class="pt-ico">${g.icon}</span></button>`).join('')}</div>
        <div class="emoji-grid">${tab.items.map(e => `<button class="emoji-btn" data-action="insert-emoji" data-emoji="${e}" aria-label="Эмодзи ${e}">${e}</button>`).join('')}</div>
      </div>`;
    }
    return '';
  }
  function bannersHtml(chat) {
    if (VM.transient.editingId) {
      const m = chat.messages.find(x => x.id === VM.transient.editingId);
      if (m) return `<div class="composer-reply"><div class="cr-body"><b>Редактирование сообщения</b><span>${esc(ellipsis(m.text || '', 90))}</span></div><button class="icon-btn" data-action="cancel-edit" aria-label="Отменить редактирование" title="Отменить">${ICON('x', 15)}</button></div>`;
    }
    if (VM.transient.replyTo) {
      const m = chat.messages.find(x => x.id === VM.transient.replyTo);
      if (m) { const info = senderInfo(chat, m.from); return `<div class="composer-reply"><div class="cr-body"><b>Ответ · ${esc(info.name)}</b><span>${replyIcon(m)}${esc(ellipsis(messagePlainText(m), 90))}</span></div><button class="icon-btn" data-action="cancel-reply" aria-label="Отменить ответ" title="Отменить">${ICON('x', 15)}</button></div>`; }
    }
    return '';
  }
  function readOnlyHtml(chat) {
    if (chat.type !== 'channel' || chat.owner) return '';
    const subscribed = chat.subscribed !== false;
    return `<div class="composer-area"><div class="channel-sub-bar"><div class="csb-text"><b>${subscribed ? 'Канал в режиме чтения' : 'Вы отписались от канала'}</b>${subscribed ? 'Публиковать сообщения могут только авторы канала' : 'Подпишитесь снова, чтобы получать новые публикации'}</div><button class="btn btn-ghost btn-sm" data-action="toggle-subscribe" data-id="${chat.id}">${ICON(subscribed ? 'bellOff' : 'plus', 14)} ${subscribed ? 'Отписаться' : 'Подписаться'}</button></div></div>`;
  }
  function composerHtml(chat) {
    if (!canWrite(chat)) return readOnlyHtml(chat);
    const ui = VM.state.ui, rec = VM.transient.recording;
    const draft = (ui.drafts && ui.drafts[chat.id]) || '';
    const editing = VM.transient.editingId ? chat.messages.find(m => m.id === VM.transient.editingId) : null;
    const placeholder = chat.type === 'channel' ? 'Написать пост в канал…' : chat.type === 'saved' ? 'Заметка или ссылка…' : chat.type === 'group' ? 'Написать в группу…' : chat.type === 'bot' ? 'Спросите ВинБота…' : 'Сообщение…';
    let row;
    if (rec) {
      row = `<div class="composer-row"><div class="recording-bar"><span class="rec-dot"></span><span class="rec-time" id="recTime">0:00</span><div class="rec-bars" id="recBars">${'<i></i>'.repeat(30)}</div><span class="rec-hint">Запись…</span><button class="icon-btn danger" data-action="rec-cancel" title="Отменить запись" aria-label="Отменить запись">${ICON('x', 17)}</button><button class="icon-btn accent" data-action="rec-send" title="Отправить голосовое" aria-label="Отправить голосовое">${ICON('send', 16)}</button></div></div>`;
    } else {
      const hasText = !!(draft.trim() || editing);
      const tip = hasText ? (editing ? 'Сохранить' : 'Отправить') : 'Записать голосовое';
      row = `<div class="composer-row">
        <button class="icon-btn composer-attach" data-action="composer-attach" title="Прикрепить фото или файл" aria-label="Прикрепить">${ICON('paperclip', 19)}</button>
        <div class="composer-field">
          <textarea id="composerInput" rows="1" maxlength="4000" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></textarea>
          <div class="composer-tools">
            <button class="icon-btn ${ui.emojiOpen ? 'is-active' : ''}" data-action="toggle-emoji" title="Эмодзи" aria-label="Эмодзи">${ICON('smile', 19)}</button>
            <button class="icon-btn ${ui.stickerOpen ? 'is-active' : ''}" data-action="toggle-stickers" title="Стикеры" aria-label="Стикеры">${ICON('sticker', 19)}</button>
          </div>
        </div>
        <button class="composer-send ${hasText ? '' : 'is-mic'}" data-action="composer-submit" title="${tip}" aria-label="${tip}">${hasText ? ICON(editing ? 'check' : 'send', 20) : ICON('mic', 20)}</button>
      </div>`;
    }
    const hint = rec ? '' : `<div class="composer-hint"><span><kbd>Enter</kbd> — отправить · <kbd>Shift</kbd>+<kbd>Enter</kbd> — новая строка</span><span>${draft.length ? draft.length + ' / 4000' : ''}</span></div>`;
    return `<div class="composer-area" id="composerArea">${pickerHtml(chat)}<div id="composerBanners">${bannersHtml(chat)}</div>${row}${hint}<input type="file" id="fileImageInput" accept="image/*" hidden><input type="file" id="fileDocInput" hidden></div>`;
  }
  function autoGrow(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    const sh = ta.scrollHeight;
    // +1..2px компенсируют округление line-height, иначе появляется лишняя полоса прокрутки
    ta.style.height = Math.min(132, Math.max(38, sh + (sh <= 44 ? 2 : 1))) + 'px';
  }
  function updateComposerUI() {
    const ta = document.getElementById('composerInput');
    const btn = document.querySelector('#composerArea .composer-send');
    if (!ta || !btn) return;
    const editing = !!VM.transient.editingId;
    const hasText = !!(ta.value.trim() || editing);
    btn.classList.toggle('is-mic', !hasText);
    btn.innerHTML = hasText ? ICON(editing ? 'check' : 'send', 20) : ICON('mic', 20);
    const tip = hasText ? (editing ? 'Сохранить' : 'Отправить') : 'Записать голосовое';
    btn.title = tip; btn.setAttribute('aria-label', tip);
    const hint = document.querySelector('#composerArea .composer-hint span:last-child');
    if (hint) hint.textContent = ta.value.length ? ta.value.length + ' / 4000' : '';
  }
  // ===== ЭТАП ЧАТА =====
  VM.chatStageHtml = function () {
    const chat = VM.activeChat();
    if (!chat) return VM.emptyStageHtml();
    if (VM.voice && VM.voice.chatId !== chat.id) stopVoice();
    const verified = chat.verified ? `<span class="verified" title="Подтверждённый канал">${ICON('star', 13)}</span>` : '';
    const isDM = chat.type === 'dm' || chat.type === 'bot';
    const actions = [`<button class="icon-btn" data-action="toggle-chat-search" title="Поиск в чате" aria-label="Поиск в чате">${ICON('search', 18)}</button>`];
    if (isDM) {
      actions.push(`<button class="icon-btn call-btn" data-action="start-call" data-video="0" title="Голосовой звонок" aria-label="Голосовой звонок">${ICON('phone', 18)}</button>`);
      actions.push(`<button class="icon-btn call-btn" data-action="start-call" data-video="1" title="Видеозвонок" aria-label="Видеозвонок">${ICON('video', 18)}</button>`);
    } else if (chat.type === 'channel' || chat.type === 'group') {
      actions.push(`<button class="icon-btn ${chat.muted ? 'is-active' : ''}" data-action="toggle-mute" data-id="${chat.id}" title="${chat.muted ? 'Включить уведомления' : 'Отключить уведомления'}" aria-label="Уведомления">${ICON(chat.muted ? 'bellOff' : 'bell', 18)}</button>`);
    }
    actions.push(`<button class="icon-btn info-btn" data-action="open-info" title="Информация" aria-label="Информация о чате">${ICON('info', 18)}</button>`);
    const searchBar = VM.chatSearch.open ? `<div class="chat-searchbar">
        <div class="input-wrap">${ICON('search', 16)}<input id="chatSearchInput" type="text" placeholder="Поиск в этом чате…" value="${esc(VM.chatSearch.query)}" autocomplete="off" spellcheck="false" aria-label="Поиск в чате"></div>
        <span class="search-count" id="chatSearchCount">${esc(searchCountText())}</span>
        <button class="icon-btn" data-action="search-prev" title="Предыдущее совпадение" aria-label="Предыдущее совпадение">${ICON('chevronUp', 17)}</button>
        <button class="icon-btn" data-action="search-next" title="Следующее совпадение" aria-label="Следующее совпадение">${ICON('chevronDown', 17)}</button>
        <button class="icon-btn" data-action="close-chat-search" title="Закрыть поиск" aria-label="Закрыть поиск">${ICON('x', 17)}</button>
      </div>` : '';
    const wp = VM.state.settings.wallpaper || 'cosmos';
    const messagesCls = wp === 'cosmos' ? '' : ('wallpaper-' + wp);
    const squircle = chat.type !== 'dm' && chat.type !== 'bot';
    return `<div class="chat-view">
      <header class="chat-head">
        <button class="icon-btn back-btn" data-action="back-to-list" aria-label="Назад к чатам" title="Назад">${ICON('chevronLeft', 20)}</button>
        <button class="chat-peer" data-action="open-info" aria-label="Информация о чате">
          ${avatarHtml(chat.avatar, 'sz-48', { squircle: squircle })}
          <span class="chat-peer-text"><span class="chat-peer-name"><span class="nm">${esc(chat.title)}</span>${verified}</span>${statusHtml(chat)}</span>
        </button>
        <div class="chat-head-actions">${actions.join('')}</div>
      </header>
      ${searchBar}
      <div class="messages-wrap">
        <div class="messages ${messagesCls}" id="messages" role="log" aria-live="polite">${messagesHtml(chat)}</div>
        <button class="scroll-down-btn" id="scrollDownBtn" data-action="scroll-bottom" aria-label="Вниз" title="К последним сообщениям">${ICON('chevronDown', 18)}<span class="unread-dot"></span></button>
      </div>
      ${composerHtml(chat)}
    </div>`;
  };

  VM.focusComposer = function () { const ta = document.getElementById('composerInput'); if (ta) ta.focus(); };

  VM.afterChatRender = function () {
    const chat = VM.activeChat(); if (!chat) return;
    const msgs = document.getElementById('messages');
    if (msgs) {
      if (VM.chatSearch.open && VM.chatSearch.query.trim()) setTimeout(scrollToHit, 40);
      else {
        msgs.scrollTop = msgs.scrollHeight;
        // картинки и шрифты могут изменить высоту после первой отрисовки — держим ленту внизу
        requestAnimationFrame(() => { msgs.scrollTop = msgs.scrollHeight; });
        msgs.querySelectorAll('img').forEach(img => {
          if (!img.complete) img.addEventListener('load', () => { if (!(VM.chatSearch.open && VM.chatSearch.query.trim())) msgs.scrollTop = msgs.scrollHeight; }, { once: true });
        });
      }
      msgs.addEventListener('scroll', () => {
        const btn = document.getElementById('scrollDownBtn');
        if (btn) btn.classList.toggle('show', msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight > 280);
      }, { passive: true });
    }
    const ta = document.getElementById('composerInput');
    if (ta) {
      const editing = VM.transient.editingId ? chat.messages.find(m => m.id === VM.transient.editingId) : null;
      ta.value = editing ? (VM.transient.editText != null ? VM.transient.editText : editing.text) : ((VM.state.ui.drafts && VM.state.ui.drafts[chat.id]) || '');
      autoGrow(ta); updateComposerUI();
      if (window.matchMedia('(min-width: 861px)').matches && !VM.chatSearch.open) {
        ta.focus(); const len = ta.value.length; try { ta.setSelectionRange(len, len); } catch (e) {}
      }
    }
    if (VM.chatSearch.open) { const si = document.getElementById('chatSearchInput'); if (si) { si.focus(); const len = si.value.length; try { si.setSelectionRange(len, len); } catch (e) {} } }
    updateVoiceUI();
  };

  VM.renderMessages = function (scrollToEnd) {
    const chat = VM.activeChat(); const el = document.getElementById('messages'); if (!chat || !el) return;
    const near = isNearBottom(el);
    el.innerHTML = messagesHtml(chat);
    updateSearchCount();
    updateVoiceUI();
    const searching = VM.chatSearch.open && !!VM.chatSearch.query.trim();
    if (scrollToEnd) el.scrollTop = el.scrollHeight;
    else if (near && !searching) el.scrollTop = el.scrollHeight;
    const btn = document.getElementById('scrollDownBtn'); if (btn) btn.classList.remove('show');
  };

  VM.renderComposerOnly = function (focus) {
    const chat = VM.activeChat(); let el = document.getElementById('composerArea');
    if (!chat) return;
    if (VM.transient.replyTo && !chat.messages.some(m => m.id === VM.transient.replyTo)) VM.transient.replyTo = null;
    if (VM.transient.editingId) { const em = chat.messages.find(m => m.id === VM.transient.editingId && m.from === 'me' && m.type === 'text'); if (!em) { VM.transient.editingId = null; VM.transient.editText = null; } }
    if (!canWrite(chat)) {
      if (el) el.outerHTML = readOnlyHtml(chat);
      else { const view = document.querySelector('.chat-view'); if (view) view.insertAdjacentHTML('beforeend', readOnlyHtml(chat)); }
      return;
    }
    if (!el) {
      const view = document.querySelector('.chat-view'); if (!view) return;
      view.insertAdjacentHTML('beforeend', composerHtml(chat));
      el = document.getElementById('composerArea');
    } else {
      el.outerHTML = composerHtml(chat);
      el = document.getElementById('composerArea');
    }
    const ta = document.getElementById('composerInput');
    if (ta) {
      const editing = VM.transient.editingId ? chat.messages.find(m => m.id === VM.transient.editingId) : null;
      ta.value = editing ? (VM.transient.editText != null ? VM.transient.editText : editing.text) : ((VM.state.ui.drafts && VM.state.ui.drafts[chat.id]) || '');
      autoGrow(ta); updateComposerUI();
      if (focus) { ta.focus(); const len = ta.value.length; try { ta.setSelectionRange(len, len); } catch (e) {} }
    }
  };

  // ===== ОТПРАВКА И АВТООТВЕТЫ =====
  VM.isActiveChat = function (id) { return VM.state.ui.nav === 'chats' && VM.state.activeChatId === id; };

  function afterSendUI(chat, opts) {
    opts = opts || {};
    if (VM.isActiveChat(chat.id)) {
      VM.renderComposerOnly(!!opts.focusComposer && window.innerWidth > 860);
      VM.renderMessages(true);
      const drawer = document.getElementById('infoDrawer');
      if (drawer && VM.state.ui.infoOpen) drawer.innerHTML = VM.infoDrawerHtml();
    }
    if (VM.renderChatListOnly) VM.renderChatListOnly();
    if (VM.renderRailOnly) VM.renderRailOnly();
  }

  function clearChatTimers(chatId) {
    (VM.typingTimers[chatId] || []).forEach(t => clearTimeout(t));
    VM.typingTimers[chatId] = [];
  }

  function setTyping(chatId, from, on) {
    VM.typing[chatId] = on ? { from: from } : null;
    const chat = VM.getChat(chatId); if (!chat) return;
    if (VM.isActiveChat(chatId)) {
      const msgs = document.getElementById('messages');
      if (msgs) { const near = isNearBottom(msgs); msgs.innerHTML = messagesHtml(chat); updateSearchCount(); updateVoiceUI(); if (near) msgs.scrollTop = msgs.scrollHeight; }
      const st = document.querySelector('.chat-peer-status');
      if (st) { const tmp = document.createElement('div'); tmp.innerHTML = statusHtml(chat); if (tmp.firstElementChild) st.replaceWith(tmp.firstElementChild); }
    }
  }

  function pushIncoming(chat, r) {
    if (!VM.getChat(chat.id)) return;
    const msg = { id: uid('m'), from: r.from, ts: Date.now(), type: r.type, status: 'read', reactions: {}, read: false };
    if (r.type === 'text') msg.text = r.text || ''; else if (r.type === 'sticker') msg.stickerId = r.stickerId || 'mood-hi';
    chat.messages.forEach(m => { if (m.from === 'me') m.status = 'read'; });
    chat.messages.push(msg);
    const active = VM.isActiveChat(chat.id) && !document.hidden;
    if (active) { msg.read = true; chat.unread = 0; } else chat.unread = (chat.unread || 0) + 1;
    VM.saveState();
    if (active) {
      const msgs = document.getElementById('messages');
      if (msgs) { const near = isNearBottom(msgs, 320); msgs.innerHTML = messagesHtml(chat); updateSearchCount(); updateVoiceUI(); if (near) msgs.scrollTop = msgs.scrollHeight; }
      const st = document.querySelector('.chat-peer-status');
      if (st) { const tmp = document.createElement('div'); tmp.innerHTML = statusHtml(chat); if (tmp.firstElementChild) st.replaceWith(tmp.firstElementChild); }
    } else if (!chat.muted) {
      const name = VM.firstName(VM.senderName(chat, r.from));
      const txt = ellipsis(messagePlainText({ type: r.type, text: r.text, stickerId: r.stickerId }), 60);
      VM.toast(`${name}: ${txt}`, 'info', 3200);
    }
    if (VM.renderChatListOnly) VM.renderChatListOnly();
    if (VM.renderRailOnly) VM.renderRailOnly();
    if (!chat.muted) VM.sfx('receive');
  }

  function scheduleAutoReply(chat, msg) {
    // В серверном режиме автоответы (ВинБот) присылает сам сервер — локальные не нужны.
    if (VM.net && VM.net.ready) return;
    const reply = SEED.replyFor(chat, msg, VM.state);
    if (!reply) return;
    clearChatTimers(chat.id);
    setTyping(chat.id, reply.from, true);
    const t1 = setTimeout(() => {
      if (!VM.getChat(chat.id)) return;
      setTyping(chat.id, null, false);
      pushIncoming(chat, reply);
      if (reply.then) {
        const t2 = setTimeout(() => {
          if (!VM.getChat(chat.id)) return;
          setTyping(chat.id, reply.from, true);
          const t3 = setTimeout(() => {
            if (!VM.getChat(chat.id)) return;
            setTyping(chat.id, null, false);
            pushIncoming(chat, { from: reply.from, type: 'text', text: reply.then });
          }, 1500);
          VM.typingTimers[chat.id].push(t3);
        }, 650);
        VM.typingTimers[chat.id].push(t2);
      }
    }, Math.max(550, reply.delay || 1000));
    VM.typingTimers[chat.id].push(t1);
  }

  // Отправка через сервер: сообщение появится в чате, когда его примет сервер (или придёт по WebSocket).
  async function deliverMessageServer(chat, payload, opts) {
    const replyTo = (VM.transient.replyTo && chat.messages.some(m => m.id === VM.transient.replyTo)) ? VM.transient.replyTo : null;
    const ui = VM.state.ui;
    const prevDraft = (opts.clearDraft && ui.drafts) ? (ui.drafts[chat.id] || null) : null;
    VM.transient.replyTo = null;
    if (opts.clearDraft && ui.drafts) delete ui.drafts[chat.id];
    afterSendUI(chat, opts);
    try {
      const r = await VM.net.sendMessage(chat.id, payload, replyTo);
      const msg = r && r.message;
      if (msg) {
        const already = chat.messages.some(m => m.id === msg.id);
        if (!already) { VM.net.ingestMessage(chat.id, msg); VM.sfx('send'); }
      }
      if (VM.net.typing) VM.net.typing(chat.id, false);
      return msg || null;
    } catch (e) {
      // не отправлено — вернём черновик и цитату, чтобы можно было повторить
      if (prevDraft && VM.state.ui.drafts && !VM.state.ui.drafts[chat.id]) VM.state.ui.drafts[chat.id] = prevDraft;
      if (replyTo && !VM.transient.replyTo) VM.transient.replyTo = replyTo;
      if (VM.isActiveChat(chat.id)) VM.renderComposerOnly(true);
      if (!e || (!e.down && !e.handled && e.status !== 401)) VM.toast((e && e.message) || 'Не удалось отправить сообщение', 'error', 3200);
      return null;
    }
  }

  function deliverMessage(chat, payload, opts) {
    opts = opts || {};
    if (VM.net && VM.net.ready) return deliverMessageServer(chat, payload, opts);
    const msg = { id: uid('m'), from: 'me', ts: Date.now(), status: 'sent', reactions: {} };
    if (VM.transient.replyTo && chat.messages.some(m => m.id === VM.transient.replyTo)) msg.replyTo = VM.transient.replyTo;
    Object.assign(msg, payload);
    chat.messages.push(msg);
    VM.transient.replyTo = null;
    if (opts.clearDraft && VM.state.ui.drafts) delete VM.state.ui.drafts[chat.id];
    VM.saveState();
    VM.sfx('send');
    afterSendUI(chat, opts);
    scheduleAutoReply(chat, msg);
    return msg;
  }
  VM.deliverMessage = deliverMessage;

  VM.submitComposer = function () {
    const chat = VM.activeChat(); if (!chat || !canWrite(chat)) return;
    if (VM.transient.recording) { VM.finishRecording(); return; }
    const ta = document.getElementById('composerInput');
    const raw = ta ? ta.value : ((VM.state.ui.drafts && VM.state.ui.drafts[chat.id]) || '');
    const text = raw.replace(/\s+$/, '');
    if (VM.transient.editingId) {
      const editingId = VM.transient.editingId;
      const m = chat.messages.find(x => x.id === editingId);
      if (!m) { VM.cancelReplyEdit(); return; }
      if (!text.trim()) { VM.toast('Текст сообщения не может быть пустым', 'error', 2200); return; }
      const clean = text.trim();
      if (VM.net && VM.net.ready) {
        VM.transient.editingId = null; VM.transient.editText = null;
        if (VM.isActiveChat(chat.id)) VM.renderComposerOnly(true);
        VM.net.editMessage(editingId, clean).then(function () {
          VM.sfx('send');
          if (VM.isActiveChat(chat.id)) VM.renderMessages(false);
          VM.toast('Сообщение изменено', 'success', 1800);
        }).catch(function (e) {
          if (VM.transient && !VM.transient.editingId) { VM.transient.editingId = editingId; VM.transient.editText = clean; if (VM.isActiveChat(chat.id)) VM.renderComposerOnly(true); }
          if (!e || (!e.down && !e.handled && e.status !== 401)) VM.toast((e && e.message) || 'Не удалось изменить сообщение', 'error', 2800);
        });
        return;
      }
      m.text = clean; m.edited = true;
      VM.transient.editingId = null; VM.transient.editText = null;
      VM.saveState(); VM.sfx('send');
      VM.renderComposerOnly(true); VM.renderMessages(true);
      VM.renderChatListOnly(); VM.renderRailOnly();
      VM.toast('Сообщение изменено', 'success', 1800);
      return;
    }
    if (!text.trim()) { VM.startRecording(); return; }
    deliverMessage(chat, { type: 'text', text: text.trim() }, { clearDraft: true, focusComposer: true });
  };

  VM.quickSend = function (text) {
    const chat = VM.activeChat(); if (!chat || !canWrite(chat)) return;
    deliverMessage(chat, { type: 'text', text: text }, { focusComposer: true });
  };

  VM.sendSticker = function (stickerId) {
    const chat = VM.activeChat(); if (!chat || !canWrite(chat) || !STK.all[stickerId]) return;
    const ui = VM.state.ui;
    ui.recentStickers = [stickerId].concat((ui.recentStickers || []).filter(x => x !== stickerId)).slice(0, 8);
    ui.stickerOpen = false; ui.emojiOpen = false;
    deliverMessage(chat, { type: 'sticker', stickerId: stickerId }, {});
  };

  VM.stickerClick = function (stickerId) {
    const s = STK.find(stickerId), chat = VM.activeChat();
    if (chat && canWrite(chat)) {
      const ui = VM.state.ui; ui.stickerOpen = true; ui.emojiOpen = false; ui.stickerPack = s.pack;
      VM.renderComposerOnly(false);
    } else VM.toast(`Стикер «${s.label}» · пак «${s.packName}»`, 'info', 2200);
  };

  // ===== ВЛОЖЕНИЯ =====
  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.onerror = () => reject(fr.error || new Error('read error')); fr.readAsDataURL(file); });
  }
  function loadImageEl(src) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('image load error')); img.src = src; });
  }
  async function processImage(file) {
    const raw = await readFileAsDataUrl(file);
    const img = await loadImageEl(raw);
    const w0 = img.naturalWidth || img.width || 800, h0 = img.naturalHeight || img.height || 600;
    if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
      return { dataUrl: raw, name: file.name || 'image', mime: file.type, width: w0, height: h0, size: file.size || Math.round(raw.length * 0.75) };
    }
    const max = 1400; const scale = Math.min(1, max / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#0b0a1a'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
    let q = 0.82, out = c.toDataURL('image/jpeg', q);
    while (out.length > 900000 && q > 0.4) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }
    const base = String(file.name || 'image').replace(/\.[^.]+$/, '') || 'image';
    return { dataUrl: out, name: base + '.jpg', mime: 'image/jpeg', width: w, height: h, size: Math.round(out.length * 0.75) };
  }
  VM.handleImageFile = async function (file) {
    const chat = VM.activeChat(); if (!file || !chat || !canWrite(chat)) return;
    if (!/^image\//.test(file.type)) { VM.toast('Можно прикрепить только изображение', 'error'); return; }
    if (file.size > 12 * 1024 * 1024) { VM.toast('Изображение больше 12 МБ', 'error'); return; }
    try {
      const media = await processImage(file);
      if (media.dataUrl.length > 1500000) { VM.toast('Изображение слишком большое для отправки (лимит сервера ~1,5 МБ)', 'error', 3200); return; }
      if (VM.activeChat() !== chat) return;
      deliverMessage(chat, { type: 'image', media: media, caption: '' }, {});
    } catch (e) { VM.toast('Не удалось обработать изображение', 'error'); }
  };
  VM.handleDocFile = async function (file) {
    const chat = VM.activeChat(); if (!file || !chat || !canWrite(chat)) return;
    if (file.size > 1.2 * 1024 * 1024) { VM.toast('Файл больше 1,2 МБ — сервер не примет вложение такого размера', 'error', 3600); return; }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (dataUrl.length > 1600000) { VM.toast('Файл слишком большой для отправки на сервер', 'error', 3200); return; }
      if (VM.activeChat() !== chat) return;
      deliverMessage(chat, { type: 'file', media: { dataUrl: dataUrl, name: file.name || 'file', mime: file.type || 'application/octet-stream', size: file.size || 0 } }, {});
    } catch (e) { VM.toast('Не удалось прикрепить файл', 'error'); }
  };
  VM.pickAttachment = function (kind) {
    const el = document.getElementById(kind === 'image' ? 'fileImageInput' : 'fileDocInput');
    if (el) { el.value = ''; el.click(); }
  };

  // ===== ГОЛОСОВЫЕ =====
  VM.startRecording = async function () {
    const chat = VM.activeChat(); if (!chat || !canWrite(chat) || VM.transient.recording) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { VM.toast('Запись с микрофона не поддерживается этим браузером', 'error', 3200); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { VM.toast('Нет доступа к микрофону. Разрешите его в настройках браузера', 'error', 3600); return; }
    if (VM.transient.recording) { stream.getTracks().forEach(t => t.stop()); return; }
    const rec = { chunks: [], startedAt: Date.now(), canceled: false, stream: stream, recorder: null, intervalId: null, chatId: chat.id };
    try { rec.recorder = new MediaRecorder(stream); }
    catch (e) { stream.getTracks().forEach(t => t.stop()); VM.toast('Не удалось начать запись', 'error'); return; }
    rec.recorder.ondataavailable = e => { if (e.data && e.data.size) rec.chunks.push(e.data); };
    rec.recorder.onstop = () => {
      clearInterval(rec.intervalId);
      try { rec.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
      if (rec.canceled || VM.transient.recording !== rec) return;
      VM.transient.recording = null;
      const target = VM.getChat(rec.chatId);
      const dur = Math.max(1, Math.round((Date.now() - rec.startedAt) / 1000));
      VM.renderComposerOnly(false);
      if (!target || !canWrite(target)) return;
      const blob = new Blob(rec.chunks, { type: rec.recorder.mimeType || 'audio/webm' });
      if (!blob.size) { VM.toast('Запись получилась пустой', 'error'); return; }
      const fr = new FileReader();
      fr.onload = () => {
        const dataUrl = fr.result;
        if (!dataUrl || dataUrl.length > 1700000) { VM.toast('Запись слишком длинная для отправки (лимит сервера ~1,7 МБ)', 'error', 3200); return; }
        deliverMessage(target, { type: 'voice', media: { dataUrl: dataUrl, duration: dur, mime: blob.type || 'audio/webm', size: blob.size } }, {});
      };
      fr.onerror = () => VM.toast('Не удалось сохранить запись', 'error');
      fr.readAsDataURL(blob);
    };
    VM.transient.recording = rec;
    VM.state.ui.emojiOpen = false; VM.state.ui.stickerOpen = false;
    try { rec.recorder.start(200); } catch (e) { rec.recorder.start(); }
    VM.renderComposerOnly(false);
    const t0 = rec.startedAt;
    rec.intervalId = setInterval(() => {
      const rt = document.getElementById('recTime'); if (rt) rt.textContent = fmtDuration((Date.now() - t0) / 1000);
      const bars = document.querySelectorAll('#recBars i');
      const mid = bars.length / 2, now = Date.now() / 170;
      bars.forEach((b, i) => { b.style.height = (20 + Math.abs(Math.sin(now + Math.abs(i - mid) * 0.55)) * 66 + Math.random() * 12) + '%'; });
    }, 130);
  };
  VM.finishRecording = function () {
    const rec = VM.transient.recording; if (!rec) return;
    clearInterval(rec.intervalId);
    try { if (rec.recorder.state !== 'inactive') rec.recorder.stop(); } catch (e) {}
  };
  VM.cancelRecording = function () {
    const rec = VM.transient.recording; if (!rec) return;
    rec.canceled = true; VM.transient.recording = null; clearInterval(rec.intervalId);
    try { if (rec.recorder.state !== 'inactive') rec.recorder.stop(); } catch (e) {}
    try { rec.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    VM.renderComposerOnly(true);
  };
  // ===== ВОСПРОИЗВЕДЕНИЕ ГОЛОСОВЫХ =====
  function updateVoiceUI() {
    const v = VM.voice;
    document.querySelectorAll('.voice-player').forEach(el => {
      const id = el.getAttribute('data-voice-msg');
      const isCur = !!(v && v.msgId === id);
      const playing = isCur && !v.audio.paused && !v.audio.ended;
      const btn = el.querySelector('.voice-play');
      if (btn) { btn.innerHTML = ICON(playing ? 'pause' : 'play', 16); btn.setAttribute('aria-label', playing ? 'Пауза' : 'Воспроизвести'); }
      const cur = el.querySelector('.voice-cur');
      const haveDur = isCur && isFinite(v.audio.duration) && v.audio.duration > 0;
      const total = haveDur ? v.audio.duration : (isCur ? v.durationHint : null);
      const frac = isCur && total ? Math.min(1, (v.audio.currentTime || 0) / total) : 0;
      if (cur) cur.textContent = fmtDuration(isCur ? (v.audio.currentTime || 0) : 0);
      if (isCur && haveDur) { const de = el.querySelector('.voice-dur'); if (de) de.textContent = fmtDuration(v.audio.duration); }
      el.querySelectorAll('.voice-wave i').forEach((b, i) => b.classList.toggle('played', isCur && (i + 0.5) / 30 <= frac));
    });
  }
  function stopVoice() {
    if (VM.voice) { try { VM.voice.audio.pause(); VM.voice.audio.removeAttribute('src'); VM.voice.audio.load(); } catch (e) {} VM.voice = null; }
    updateVoiceUI();
  }
  VM.stopVoice = stopVoice;
  VM.toggleVoice = function (msgId) {
    const chat = VM.activeChat(); if (!chat) return;
    const msg = chat.messages.find(m => m.id === msgId); if (!msg || !msg.media || !msg.media.dataUrl) return;
    const v = VM.voice;
    if (v && v.msgId === msgId) {
      if (v.audio.paused) v.audio.play().catch(() => {}); else v.audio.pause();
      updateVoiceUI(); return;
    }
    stopVoice();
    const audio = new Audio(msg.media.dataUrl);
    const st = { audio: audio, msgId: msgId, chatId: VM.state.activeChatId, durationHint: Math.max(1, msg.media.duration || 1) };
    VM.voice = st;
    audio.addEventListener('loadedmetadata', updateVoiceUI);
    audio.addEventListener('timeupdate', updateVoiceUI);
    audio.addEventListener('play', updateVoiceUI);
    audio.addEventListener('pause', updateVoiceUI);
    audio.addEventListener('ended', () => { if (VM.voice === st) { VM.voice = null; updateVoiceUI(); try { audio.removeAttribute('src'); audio.load(); } catch (e) {} } });
    audio.play().then(updateVoiceUI).catch(() => { if (VM.voice === st) { VM.voice = null; updateVoiceUI(); VM.toast('Не удалось воспроизвести запись', 'error'); } });
    updateVoiceUI();
  };
  VM.seekVoice = function (msgId, waveEl, clientX) {
    const v = VM.voice;
    if (!v || v.msgId !== msgId) { VM.toggleVoice(msgId); return; }
    if (!waveEl) return;
    const rect = waveEl.getBoundingClientRect(); if (!rect.width) return;
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const dur = isFinite(v.audio.duration) && v.audio.duration > 0 ? v.audio.duration : v.durationHint;
    try { v.audio.currentTime = frac * dur; } catch (e) {}
    updateVoiceUI();
  };

  // ===== ДЕЙСТВИЯ С СООБЩЕНИЯМИ =====
  VM.toggleReaction = function (msgId, emoji) {
    const chat = VM.activeChat(); if (!chat || !emoji) return;
    const msg = chat.messages.find(m => m.id === msgId); if (!msg) return;
    if (VM.net && VM.net.ready) {
      VM.closePopMenu();
      VM.net.react(msgId, emoji).catch(function (e) {
        if (!e || (!e.down && !e.handled && e.status !== 401)) VM.toast((e && e.message) || 'Не удалось поставить реакцию', 'error', 2600);
      });
      return;
    }
    msg.reactions = msg.reactions || {};
    const arr = msg.reactions[emoji] || (msg.reactions[emoji] = []);
    const i = arr.indexOf('me'); if (i >= 0) arr.splice(i, 1); else arr.push('me');
    if (!arr.length) delete msg.reactions[emoji];
    VM.saveState(); VM.closePopMenu(); VM.renderMessages(false);
  };
  VM.replyToMsg = function (msgId) {
    const chat = VM.activeChat(); const msg = chat && chat.messages.find(m => m.id === msgId); if (!msg) return;
    if (!canWrite(chat)) { VM.toast('В этом канале нельзя отвечать на сообщения', 'info', 2400); VM.closePopMenu(); return; }
    VM.transient.replyTo = msgId; VM.transient.editingId = null; VM.transient.editText = null;
    VM.closePopMenu(); VM.renderComposerOnly(true);
  };
  VM.startEdit = function (msgId) {
    const chat = VM.activeChat(); const msg = chat && chat.messages.find(m => m.id === msgId); if (!msg) return;
    if (msg.from !== 'me' || msg.type !== 'text') { VM.toast('Можно изменить только своё текстовое сообщение', 'info', 2400); VM.closePopMenu(); return; }
    VM.transient.editingId = msgId; VM.transient.editText = msg.text || ''; VM.transient.replyTo = null;
    VM.state.ui.emojiOpen = false; VM.state.ui.stickerOpen = false;
    VM.closePopMenu(); VM.renderComposerOnly(true);
  };
  VM.cancelReplyEdit = function () {
    VM.transient.replyTo = null; VM.transient.editingId = null; VM.transient.editText = null;
    VM.closePopMenu(); VM.renderComposerOnly(true);
  };
  VM.deleteMessage = function (msgId) {
    const chat = VM.activeChat(); if (!chat) return;
    const idx = chat.messages.findIndex(m => m.id === msgId); if (idx < 0) return;
    const msg = chat.messages[idx];
    const canDelete = msg.from === 'me' || (chat.type === 'channel' && chat.owner === 'me');
    if (!canDelete) { VM.toast('Можно удалить только свои сообщения', 'info', 2200); VM.closePopMenu(); return; }
    if (VM.net && VM.net.ready) {
      VM.closePopMenu();
      VM.net.deleteMessage(msgId).then(function () {
        VM.toast('Сообщение удалено', 'success', 1800);
      }).catch(function (e) {
        if (!e || (!e.down && !e.handled && e.status !== 401)) VM.toast((e && e.message) || 'Не удалось удалить сообщение', 'error', 2600);
      });
      return;
    }
    chat.messages.splice(idx, 1);
    if (VM.transient.editingId === msgId) { VM.transient.editingId = null; VM.transient.editText = null; }
    if (VM.transient.replyTo === msgId) VM.transient.replyTo = null;
    VM.saveState(); VM.closePopMenu();
    VM.renderComposerOnly(false); VM.renderMessages(false);
    VM.renderChatListOnly(); VM.renderRailOnly();
    if (VM.state.ui.infoOpen) { const d = document.getElementById('infoDrawer'); if (d) d.innerHTML = VM.infoDrawerHtml(); }
    VM.toast('Сообщение удалено', 'success', 1800);
  };
  VM.copyText = function (text) {
    text = String(text == null ? '' : text);
    const done = () => VM.toast('Скопировано в буфер обмена', 'success', 1800);
    const fallback = () => {
      try {
        const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.focus(); ta.select(); document.execCommand('copy'); ta.remove(); done();
      } catch (e) { VM.toast('Не удалось скопировать', 'error'); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
    else fallback();
  };
  VM.copyMessage = function (msgId) {
    const chat = VM.activeChat(); const msg = chat && chat.messages.find(m => m.id === msgId); if (!msg) return;
    const text = msg.type === 'image' ? (msg.caption || '') : messagePlainText(msg);
    if (!text) { VM.toast('В этом сообщении нечего копировать', 'info'); return; }
    VM.copyText(text);
  };
  VM.downloadMsgFile = function (msgId) {
    const chat = VM.activeChat(); const msg = chat && chat.messages.find(m => m.id === msgId); if (!msg) return;
    const media = msg.media || {}; if (!media.dataUrl) { VM.toast('Файл недоступен', 'error'); return; }
    try {
      const a = document.createElement('a'); a.href = media.dataUrl; a.download = media.name || 'file';
      document.body.appendChild(a); a.click(); a.remove();
      VM.toast('Скачивание началось', 'success', 1800);
    } catch (e) { VM.toast('Не удалось скачать файл', 'error'); }
  };
  VM.openLightbox = function (msgId) {
    const chat = VM.activeChat(); const msg = chat && chat.messages.find(m => m.id === msgId); if (!msg || !msg.media) return;
    VM.closePopMenu();
    VM.openOverlay(`<button class="lightbox-close" data-action="modal-close" aria-label="Закрыть" title="Закрыть">${ICON('x', 20)}</button><img class="lightbox-img" src="${esc(msg.media.dataUrl)}" alt="${esc(msg.caption || msg.media.name || 'Фото')}">${msg.caption ? `<div class="lightbox-caption">${esc(msg.caption)}</div>` : ''}`, 'lightbox-overlay');
  };

  // ===== ПОИСК ПО ЧАТУ =====
  VM.toggleChatSearch = function (force) {
    const chat = VM.activeChat(); if (!chat) return;
    VM.chatSearch.open = force === undefined ? !VM.chatSearch.open : !!force;
    if (!VM.chatSearch.open) { VM.chatSearch.query = ''; }
    VM.chatSearch.index = 0;
    VM.state.ui.infoOpen = false;
    VM.renderAll();
  };
  VM.applyChatSearch = function (q) {
    VM.chatSearch.query = String(q || ''); VM.chatSearch.index = 0;
    const chat = VM.activeChat(); if (!chat) return;
    VM.renderMessages(false);
    if (VM.chatSearch.query.trim()) setTimeout(scrollToHit, 40);
    else { const el = document.getElementById('messages'); if (el) el.scrollTop = el.scrollHeight; }
  };
  VM.chatSearchGo = function (dir) {
    if (!VM.chatSearch.open || !VM.chatSearch.total) return;
    VM.chatSearch.index = ((VM.chatSearch.index + dir) % VM.chatSearch.total + VM.chatSearch.total) % VM.chatSearch.total;
    VM.renderMessages(false);
    scrollToHit();
  };

  // ===== ПАНЕЛЬ ИНФОРМАЦИИ =====
  VM.infoDrawerHtml = function () {
    const chat = VM.activeChat(); if (!chat) return '';
    const isDM = chat.type === 'dm' || chat.type === 'bot';
    const verified = chat.verified ? `<span class="verified" title="Подтверждённый канал">${ICON('star', 13)}</span>` : '';
    const grad = VM.gradStyle(chat.avatar && chat.avatar.grad);
    const glyph = (chat.avatar && chat.avatar.emoji) || VM.initials(chat.title);
    const status = isDM ? `<div class="info-status">${chat.online ? '<span class="st-dot"></span>в сети' : esc(VM.chatStatus(chat))}</div>` : '';
    const actions = [];
    if (isDM) {
      actions.push(`<button class="info-action" data-action="start-call" data-video="0">${ICON('phone', 19)}<span>Звонок</span></button>`);
      actions.push(`<button class="info-action" data-action="start-call" data-video="1">${ICON('video', 19)}<span>Видео</span></button>`);
    }
    actions.push(`<button class="info-action" data-action="toggle-chat-search">${ICON('search', 19)}<span>Поиск</span></button>`);
    if (chat.type !== 'saved') actions.push(`<button class="info-action ${chat.muted ? 'active' : ''}" data-action="toggle-mute" data-id="${chat.id}">${ICON(chat.muted ? 'bell' : 'bellOff', 19)}<span>${chat.muted ? 'Включить' : 'Без звука'}</span></button>`);
    let rows = '';
    if (chat.description || chat.bio) rows += `<div class="info-row">${ICON('info', 16)}<div><small>О ${chat.type === 'channel' ? 'канале' : chat.type === 'group' ? 'группе' : 'себе'}</small>${esc(chat.description || chat.bio)}</div></div>`;
    if (chat.username) rows += `<div class="info-row">${ICON('at', 16)}<div style="flex:1;min-width:0"><small>Имя пользователя</small><div class="link-row"><span>@${esc(chat.username)}</span><button class="icon-btn" data-action="copy-text" data-text="@${esc(chat.username)}" title="Скопировать" aria-label="Скопировать имя пользователя" style="width:28px;height:28px;border-radius:9px">${ICON('copy', 14)}</button></div></div></div>`;
    if (chat.type === 'channel') {
      rows += `<div class="info-row">${ICON('users', 16)}<div><small>Подписчики</small><b>${fmtCount(chat.subscribers || 1)}</b></div></div>`;
      if (chat.category) rows += `<div class="info-row">${ICON('bookmark', 16)}<div><small>Категория</small><b>${esc(chat.category)}</b></div></div>`;
      if (chat.subscribed !== false) rows += `<div class="info-row">${ICON('bell', 16)}<div><small>Уведомления</small><b>${chat.muted ? 'Отключены' : 'Включены'}</b></div></div>`;
    }
    if (chat.type === 'group') rows += `<div class="info-row">${ICON('users', 16)}<div><small>Участники</small><b>${chat.members ? chat.members.length : 1}</b></div></div>`;
    if (chat.type === 'saved') rows += `<div class="info-row">${ICON('lock', 16)}<div><small>Доступ</small>Только вы. Заметки хранятся на сервере под вашим аккаунтом.</div></div>`;
    const imgs = chat.messages.filter(m => m.type === 'image' && m.media && m.media.dataUrl);
    const mediaHtml = imgs.length ? `<div class="media-grid">${imgs.slice(-6).reverse().map(m => `<button class="media-thumb" data-action="lightbox" data-msg="${m.id}" title="${esc(m.caption || 'Фото')}" aria-label="Открыть фото"><img src="${esc(m.media.dataUrl)}" alt="${esc(m.caption || 'Фото')}" loading="lazy"></button>`).join('')}</div>` : `<div class="info-placeholder">Здесь появятся фото из этого чата</div>`;
    let membersHtml = '';
    if (chat.type === 'group') {
      const list = (chat.members || []).map(id => id === 'me' ? { id: 'me', name: VM.state.user.name, avatar: VM.userAvatarData(), me: true } : (VM.state.contacts[id] ? Object.assign({}, VM.state.contacts[id]) : null)).filter(Boolean);
      membersHtml = `<div class="info-section"><div class="info-section-title"><span>Участники</span><span>${list.length}</span></div>${list.map(c => `<div class="member-row">${avatarHtml(c.avatar, 'sz-32', {})}<b>${esc(c.name)}</b>${c.me ? '<small>вы</small>' : (c.online ? '<small style="color:#6ee7b7">в сети</small>' : '')}</div>`).join('')}</div>`;
    }
    const danger = chat.type === 'channel' && !chat.owner ? `<button class="btn btn-ghost info-danger" data-action="toggle-subscribe" data-id="${chat.id}">${ICON(chat.subscribed !== false ? 'bellOff' : 'plus', 15)} ${chat.subscribed !== false ? 'Отписаться от канала' : 'Подписаться на канал'}</button>` : '';
    const squircle = chat.type !== 'dm' && chat.type !== 'bot';
    return `<div class="info-head"><h3>Информация</h3><button class="icon-btn" data-action="close-info" aria-label="Закрыть" title="Закрыть">${ICON('x', 18)}</button></div>
      <div class="info-scroll">
        <div class="info-cover" style="${grad}"><span class="info-cover-glyph">${esc(glyph)}</span></div>
        <div class="info-profile">
          ${avatarHtml(chat.avatar, 'sz-96', { squircle: squircle })}
          <div class="info-name">${esc(chat.title)}${verified}</div>
          ${chat.username ? `<div class="info-username">@${esc(chat.username)}</div>` : ''}
          ${status}
          <div class="info-actions">${actions.join('')}</div>
        </div>
        ${rows ? `<div class="info-rows">${rows}</div>` : ''}
        <div class="info-section"><div class="info-section-title"><span>Медиа</span><span>${imgs.length ? imgs.length + ' фото' : ''}</span></div>${mediaHtml}</div>
        ${membersHtml}
        ${danger}
        <div class="info-note">VinMair · защищённое соединение<br>Сообщения хранятся на сервере</div>
      </div>`;
  };

  // ===== ЭКСПОРТ ВСПОМОГАТЕЛЬНЫХ ФУНКЦИЙ ДЛЯ app.js =====
  VM.updateComposerUI = updateComposerUI;
  VM.autoGrow = autoGrow;
  VM.updateVoiceUI = updateVoiceUI;
  VM.scheduleAutoReply = scheduleAutoReply;
  VM.setTyping = setTyping;
})();
