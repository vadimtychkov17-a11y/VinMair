/* VinMair · pages.js — Звонки, Каналы, Контакты, Настройки и модальные окна */
(function () {
  'use strict';

  const VM = window.VM, ICON = window.VMIcon, STK = window.VinStickers, SEED = window.VinSeed;
  const { esc, uid, avatarHtml, fmtCount, fmtShort, fmtTime, fmtListTime, fmtDuration, fmtCallSpan, ellipsis, normalize } = VM;
  const { ACCENTS, WALLPAPERS, GRADS } = SEED;

  // ===== ОБЩЕЕ ДЛЯ СТРАНИЦ =====
  VM.refreshPage = function () {
    const nav = VM.state && VM.state.ui.nav;
    if (!nav || nav === 'chats') return;
    const stage = document.getElementById('stage'); if (!stage) return;
    const page = stage.querySelector('.page');
    const scroller = page && page.querySelector('.page-scroll');
    const top = scroller ? scroller.scrollTop : 0;
    const ae = document.activeElement && document.activeElement.id;
    stage.innerHTML = VM.pagesStageHtml(nav);
    const ns = stage.querySelector('.page-scroll'); if (ns) ns.scrollTop = top;
    if (ae) { const el = document.getElementById(ae); if (el && el.focus) { el.focus(); try { const v = el.value; el.setSelectionRange(v.length, v.length); } catch (e) {} } }
  };
  VM.afterPagesRender = function () {};

  VM.pagesStageHtml = function (nav) {
    if (nav === 'calls') return callsPageHtml();
    if (nav === 'channels') return channelsPageHtml();
    if (nav === 'contacts') return contactsPageHtml();
    if (nav === 'settings') return settingsPageHtml();
    return VM.emptyStageHtml();
  };

  // ===== ЗВОНКИ =====
  function collectCalls() {
    const list = [];
    Object.values(VM.state.chats).forEach(chat => {
      chat.messages.forEach(m => { if (m.type === 'call' && m.call) list.push({ chat: chat, msg: m, call: m.call, ts: m.ts }); });
    });
    return list.sort((a, b) => b.ts - a.ts);
  }
  function callLineText(c) {
    if (c.status === 'missed') return c.direction === 'in' ? 'Пропущенный звонок' : 'Звонок отменён';
    if (c.status === 'declined') return 'Звонок отклонён';
    if (c.status === 'canceled') return 'Звонок отменён';
    return (c.direction === 'out' ? 'Исходящий ' : 'Входящий ') + (c.video ? 'видеозвонок' : 'звонок') + ' · ' + fmtDuration(c.duration || 0);
  }
  function callsPageHtml() {
    const ui = VM.state.ui;
    const all = collectCalls();
    const missedAll = all.filter(x => ['missed', 'declined', 'canceled'].indexOf(x.call.status) >= 0);
    const minutes = Math.round(all.filter(x => x.call.status === 'answered').reduce((s, x) => s + (x.call.duration || 0), 0) / 60);
    const f = ui.callsFilter || 'all';
    const list = all.filter(x => {
      if (f === 'missed') return ['missed', 'declined', 'canceled'].indexOf(x.call.status) >= 0;
      if (f === 'out') return x.call.direction === 'out';
      if (f === 'in') return x.call.direction === 'in';
      return true;
    });
    const chips = [['all', 'Все'], ['missed', 'Пропущенные'], ['out', 'Исходящие'], ['in', 'Входящие']];
    const items = list.map(x => {
      const chat = x.chat, c = x.call;
      const missed = ['missed', 'declined', 'canceled'].indexOf(c.status) >= 0;
      const ic = missed ? 'phoneMissed' : (c.direction === 'out' ? 'phoneOut' : 'phoneIn');
      const contactable = chat.type === 'dm' || chat.type === 'bot';
      const verified = chat.verified ? `<span class="verified">${ICON('star', 13)}</span>` : '';
      return `<div class="call-item">
        <button class="call-item-main" data-action="open-chat" data-id="${esc(chat.id)}" title="Открыть чат">
          ${avatarHtml(chat.avatar, 'sz-48', { squircle: chat.type !== 'dm' && chat.type !== 'bot' })}
          <span class="call-item-info">
            <span class="call-item-name"><span class="nm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(chat.title)}</span>${verified}</span>
            <span class="call-item-sub ${missed ? 'missed' : ''}">${ICON(ic, 14)}<span>${esc(callLineText(c))}</span><span class="dotsep">·</span><span>${esc(fmtListTime(x.ts))}</span></span>
          </span>
        </button>
        <div class="call-item-side">
          <span class="call-item-time">${fmtTime(x.ts)}</span>
          ${contactable ? `<button class="icon-btn" data-action="call-chat" data-chat="${esc(chat.id)}" data-video="0" title="Позвонить" aria-label="Позвонить ${esc(chat.title)}">${ICON('phone', 17)}</button><button class="icon-btn" data-action="call-chat" data-chat="${esc(chat.id)}" data-video="1" title="Видеозвонок" aria-label="Видеозвонок ${esc(chat.title)}">${ICON('video', 17)}</button>` : ''}
        </div>
      </div>`;
    }).join('');
    return `<section class="page page-calls">
      <header class="page-head">
        <div class="page-head-main">
          <p class="eyebrow">Звонки</p>
          <h1>Голос и видео</h1>
          <p class="page-sub">Созванивайтесь в один клик. Если собеседник в сети и отвечает, звонок идёт по-настоящему через WebRTC. Если он не в сети или не отвечает — включится наглядный демо-режим.</p>
        </div>
        <div class="page-actions"><button class="btn btn-primary" data-action="open-call-picker">${ICON('phone', 16)} Новый звонок</button></div>
      </header>
      <div class="page-scroll">
        <div class="calls-hero fade-in">
          <div class="calls-hero-orb">${ICON('phone', 34)}</div>
          <div class="calls-hero-text">
            <h2>Связь без границ</h2>
            <p>Голосовые и видеозвонки работают прямо в браузере — без плагинов. Микрофон и камера запрашиваются только в момент звонка.</p>
          </div>
          <div class="calls-hero-stats">
            <div class="call-stat"><b>${fmtCount(all.length)}</b><span>${VM.plural(all.length, ['звонок', 'звонка', 'звонков'])}</span></div>
            <div class="call-stat"><b>${fmtCount(missedAll.length)}</b><span>пропущено</span></div>
            <div class="call-stat"><b>${fmtCount(minutes)}</b><span>${VM.plural(minutes, ['минута', 'минуты', 'минут'])}</span></div>
          </div>
        </div>
        <div class="calls-toolbar">
          <div class="chips-row" role="tablist" aria-label="Фильтр звонков">
            ${chips.map(c => `<button class="chip ${f === c[0] ? 'active' : ''}" data-action="set-calls-filter" data-filter="${c[0]}" role="tab" aria-selected="${f === c[0]}">${c[1]}</button>`).join('')}
          </div>
        </div>
        ${items ? `<div class="call-history">${items}</div>` : `<div class="call-empty">${ICON('phone', 30)}<b>${all.length ? 'В этой категории звонков нет' : 'Звонков пока нет'}</b>${all.length ? 'Попробуйте выбрать другой фильтр.' : 'Позвоните контакту — история звонков появится здесь.'}</div>`}
      </div>
    </section>`;
  }

  // ===== КАНАЛЫ =====
  function channelList() { return Object.values(VM.state.chats).filter(c => c.type === 'channel'); }
  function channelCategories() {
    const cats = [];
    channelList().forEach(c => { if (c.category && cats.indexOf(c.category) < 0) cats.push(c.category); });
    return cats;
  }
  function channelCardHtml(c) {
    const g = GRADS[c.avatar && c.avatar.grad] || GRADS.violet;
    const glyph = (c.avatar && c.avatar.emoji) || VM.initials(c.title);
    const subscribed = c.subscribed !== false;
    const posts = c.messages.filter(m => m.type !== 'system').length;
    return `<article class="channel-card" style="--g1:${g[0]};--g2:${g[1]}">
      <div class="channel-banner">
        <span class="channel-banner-cat">${esc(c.category || 'Канал')}</span>
        ${subscribed ? '<span class="channel-banner-badge">Вы подписаны</span>' : ''}
        <span class="channel-banner-glyph">${esc(glyph)}</span>
      </div>
      <div class="channel-card-body">
        <div class="channel-card-top">
          ${avatarHtml(c.avatar, 'sz-52', { squircle: true })}
          <div class="channel-card-title"><h3><span class="nm" style="overflow:hidden;text-overflow:ellipsis">${esc(c.title)}</span>${c.verified ? `<span class="verified" title="Подтверждённый канал">${ICON('star', 13)}</span>` : ''}</h3><span>@${esc(c.username || c.id)}</span></div>
        </div>
        <p class="channel-desc">${esc(c.description || '')}</p>
        <div class="channel-meta">
          <span>${ICON('users', 13)} ${esc(fmtShort(c.subscribers || 1))} ${VM.plural(c.subscribers || 1, ['подписчик', 'подписчика', 'подписчиков'])}</span>
          <span>${ICON('edit', 13)} ${posts} ${VM.plural(posts, ['пост', 'поста', 'постов'])}</span>
          ${c.owner === 'me' ? '<span style="color:#6ee7b7">ваш канал</span>' : ''}
        </div>
        <div class="channel-card-actions">
          ${subscribed
            ? `<button class="btn btn-primary btn-sm" data-action="open-chat" data-id="${esc(c.id)}">${ICON('chat', 14)} Открыть</button><button class="btn btn-ghost btn-sm" data-action="toggle-subscribe" data-id="${esc(c.id)}">${ICON('bellOff', 14)} Отписаться</button>`
            : `<button class="btn btn-primary btn-sm" data-action="toggle-subscribe" data-id="${esc(c.id)}" data-open="1">${ICON('plus', 14)} Подписаться</button><button class="btn btn-ghost btn-sm" data-action="channel-preview" data-id="${esc(c.id)}">${ICON('info', 14)} Подробнее</button>`}
        </div>
      </div>
    </article>`;
  }
  function channelsPageHtml() {
    const ui = VM.state.ui;
    const all = channelList();
    const q = normalize((ui.channelSearch || '').trim());
    const cat = ui.channelCategory || 'all';
    const cats = channelCategories();
    const list = all.filter(c => {
      if (cat === 'subs') { if (c.subscribed === false) return false; }
      else if (cat !== 'all') { if (c.category !== cat) return false; }
      if (!q) return true;
      return normalize([c.title, c.username, c.description, c.category].join(' ')).indexOf(q) >= 0;
    });
    const catChips = [['all', 'Все каналы'], ['subs', 'Мои подписки']].concat(cats.map(x => [x, x]));
    return `<section class="page page-channels">
      <header class="page-head">
        <div class="page-head-main">
          <p class="eyebrow">Каналы</p>
          <h1>Каналы и авторы</h1>
          <p class="page-sub">Подписывайтесь на любимых авторов, читайте новости и создавайте собственный канал — посты в нём сможете публиковать только вы.</p>
        </div>
        <div class="page-actions"><button class="btn btn-primary" data-action="open-channel-create">${ICON('plus', 16)} Создать канал</button></div>
      </header>
      <div class="page-scroll">
        <div class="channels-tools">
          <div class="input-wrap">${ICON('search', 18)}<input id="channelSearch" type="text" placeholder="Поиск каналов по названию, теме или @имени" value="${esc(ui.channelSearch || '')}" autocomplete="off" spellcheck="false" aria-label="Поиск каналов"></div>
        </div>
        <div class="chips-row channels-cats" role="tablist" aria-label="Категории каналов">
          ${catChips.map(c => `<button class="chip ${cat === c[0] ? 'active' : ''}" data-action="set-channel-cat" data-cat="${esc(c[0])}" role="tab" aria-selected="${cat === c[0]}">${esc(c[1])}</button>`).join('')}
        </div>
        ${list.length ? `<div class="channel-grid">${list.map(channelCardHtml).join('')}</div>` : `<div class="page-empty">${ICON('channels', 30)}<b>Каналы не найдены</b>Попробуйте изменить запрос, выбрать другую категорию или создать свой канал.</div>`}
      </div>
    </section>`;
  }

  // ===== КОНТАКТЫ =====
  function contactsPageHtml() {
    const ui = VM.state.ui;
    const q = normalize((ui.contactSearch || '').trim());
    const all = Object.values(VM.state.contacts).filter(c => c.id !== 'vinbot');
    const list = all.filter(c => !q || normalize([c.name, c.username, c.bio].join(' ')).indexOf(q) >= 0)
      .sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || a.name.localeCompare(b.name, 'ru'));
    const online = all.filter(c => c.online).length;
    const cards = list.map(c => `<article class="contact-card">
        <div class="contact-ava">${avatarHtml(c.avatar, 'sz-80', { presence: !!c.online })}</div>
        <h3>${esc(c.name)}</h3>
        <div class="contact-user">@${esc(c.username)}</div>
        <p class="contact-bio">${esc(c.bio || '')}</p>
        <div class="contact-actions">
          <button class="btn btn-primary btn-sm" data-action="open-dm" data-contact="${esc(c.id)}">${ICON('chat', 14)} Написать</button>
          <button class="icon-btn" data-action="call-contact" data-contact="${esc(c.id)}" data-video="0" title="Позвонить" aria-label="Позвонить ${esc(c.name)}">${ICON('phone', 17)}</button>
          <button class="icon-btn" data-action="call-contact" data-contact="${esc(c.id)}" data-video="1" title="Видеозвонок" aria-label="Видеозвонок ${esc(c.name)}">${ICON('video', 17)}</button>
        </div>
      </article>`).join('');
    return `<section class="page page-contacts">
      <header class="page-head">
        <div class="page-head-main">
          <p class="eyebrow">Контакты</p>
          <h1>Ваши люди</h1>
          <p class="page-sub">Коллеги, друзья и близкие — все в одном месте. Напишите, позвоните или пригласите нового друга в VinMair.</p>
        </div>
        <div class="page-actions"><button class="btn btn-primary" data-action="invite-friend">${ICON('userPlus', 16)} Пригласить друга</button></div>
      </header>
      <div class="page-scroll">
        <div class="contacts-tools">
          <div class="input-wrap">${ICON('search', 18)}<input id="contactSearch" type="text" placeholder="Поиск по имени, @нику или описанию" value="${esc(ui.contactSearch || '')}" autocomplete="off" spellcheck="false" aria-label="Поиск контактов"></div>
          <span class="contacts-count">${all.length} ${VM.plural(all.length, ['контакт', 'контакта', 'контактов'])} · ${online} в сети</span>
        </div>
        ${cards ? `<div class="contacts-grid">${cards}</div>` : `<div class="page-empty">${ICON('users', 30)}<b>Никого не нашли</b>Попробуйте изменить запрос или очистите поиск.</div>`}
      </div>
    </section>`;
  }
  // ===== НАСТРОЙКИ =====
  function settingsPageHtml() {
    const u = VM.state.user, st = VM.state.settings;
    const grad = VM.transient.settingsGrad || u.grad || 'violet';
    const g = GRADS[grad] || GRADS.violet;
    const accentOpts = Object.keys(ACCENTS).map(k => {
      const a = ACCENTS[k];
      return `<button class="accent-option ${st.accent === k ? 'active' : ''}" data-action="set-accent" data-accent="${k}" title="${esc(a.name)}"><span class="accent-dot" style="--c1:${a.c1};--c2:${a.c2}"></span><span class="accent-name">${esc(a.name)}</span></button>`;
    }).join('');
    const wpOpts = WALLPAPERS.map(w => `<button class="wallpaper-option ${st.wallpaper === w.id ? 'active' : ''}" data-action="set-wallpaper" data-wallpaper="${w.id}" title="${esc(w.desc)}"><span class="wp-preview wp-${w.id}"></span><span>${esc(w.name)}</span></button>`).join('');
    const swatches = Object.keys(GRADS).filter(k => k !== 'bot').map(k => `<button type="button" class="swatch ${k === grad ? 'active' : ''}" style="--g1:${GRADS[k][0]};--g2:${GRADS[k][1]}" data-action="pick-grad" data-grad="${k}" title="${k}" aria-label="Цвет аватара ${k}"></button>`).join('');
    const toggle = (key, title, desc) => `<div class="toggle-row"><div><b>${title}</b><span>${desc}</span></div><button class="switch ${st[key] ? 'on' : ''}" data-action="toggle-setting" data-key="${key}" role="switch" aria-checked="${st[key] ? 'true' : 'false'}" aria-label="${title}"></button></div>`;
    return `<section class="page page-settings">
      <header class="page-head">
        <div class="page-head-main">
          <p class="eyebrow">Настройки</p>
          <h1>Профиль и оформление</h1>
          <p class="page-sub">Настройте VinMair под себя: имя, аватар, акцентный цвет, обои чата и звуки. Профиль и настройки сохраняются на сервере за вашим аккаунтом.</p>
        </div>
      </header>
      <div class="page-scroll">
        <div class="settings-layout">
          <div class="settings-col">
            <div class="settings-card fade-in">
              <h2>Профиль</h2>
              <p>Так вас видят собеседники в чатах, группах и звонках.</p>
              <div class="profile-preview">
                <span class="avatar sz-64" id="profilePreviewAva" style="--g1:${g[0]};--g2:${g[1]}">${esc(VM.initials(u.name))}</span>
                <div><b id="profilePreviewName">${esc(u.name)}</b><span id="profilePreviewUser">@${esc(u.username)}</span><small id="profilePreviewBio">${esc((u.bio || '').slice(0, 80) || 'Без описания')}</small></div>
              </div>
              <div class="settings-form">
                <div class="form-grid-2">
                  <div class="field"><label for="setName">Имя</label><div class="input-wrap">${ICON('user', 17)}<input id="setName" type="text" maxlength="30" value="${esc(u.name)}" autocomplete="off"></div></div>
                  <div class="field"><label for="setUsername">Имя пользователя</label><div class="input-wrap"><span class="prefix">@</span><input id="setUsername" type="text" maxlength="20" value="${esc(u.username)}" autocomplete="off" spellcheck="false"></div></div>
                </div>
                <div class="field"><label for="setBio">О себе</label><textarea id="setBio" class="textarea-field" maxlength="160" placeholder="Пара слов о вас…">${esc(u.bio || '')}</textarea></div>
                <div><div class="field-label">Цвет аватара</div><div class="swatches">${swatches}</div></div>
                <div><button class="btn btn-primary" type="button" data-action="save-profile">${ICON('check', 15)} Сохранить профиль</button></div>
              </div>
            </div>
            <div class="settings-card danger-zone fade-in">
              <h2>Данные и сессия</h2>
              <p>Сброс вернёт только оформление (тема, обои, звуки). Переписка, профиль и контакты хранятся на сервере. Выход завершит сессию на этом устройстве.</p>
              <div class="btn-row">
                <button class="btn btn-ghost" data-action="ask-reset">${ICON('refresh', 15)} Сбросить оформление</button>
                <button class="btn btn-danger" data-action="ask-logout">${ICON('logout', 15)} Выйти из аккаунта</button>
              </div>
            </div>
          </div>
          <div class="settings-col">
            <div class="settings-card fade-in">
              <h2>Оформление</h2>
              <p>Акцентная тема меняет цвет кнопок, исходящих сообщений и свечений. Обои применяются к фону переписки.</p>
              <h3>Акцентная тема</h3>
              <div class="accent-grid">${accentOpts}</div>
              <h3>Обои чата</h3>
              <div class="wallpaper-grid">${wpOpts}</div>
              <h3>Звук и анимация</h3>
              ${toggle('sounds', 'Звуки интерфейса', 'Короткие сигналы при отправке и получении сообщений')}
              ${toggle('bgAnim', 'Живой фон', 'Плавное свечение и движение звёзд на фоне')}
            </div>
            <div class="settings-card fade-in">
              <h2>Горячие клавиши</h2>
              <p>Немного ускоряют работу с чатами.</p>
              <div class="key-list">
                <div class="key-row"><span><kbd>Ctrl</kbd> + <kbd>K</kbd></span><span>Поиск по чатам</span></div>
                <div class="key-row"><span><kbd>Enter</kbd></span><span>Отправить сообщение</span></div>
                <div class="key-row"><span><kbd>Shift</kbd> + <kbd>Enter</kbd></span><span>Новая строка</span></div>
                <div class="key-row"><span><kbd>Esc</kbd></span><span>Закрыть окно, меню или поиск</span></div>
              </div>
              <div class="settings-version">VinMair 2.0 «Космос» · клиент-серверный мессенджер${VM.net && VM.net.apiBase ? ' · сервер: ' + esc(VM.net.apiBase) : ''}</div>
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  VM.pickGrad = function (grad) {
    if (!GRADS[grad]) return;
    VM.transient.settingsGrad = grad;
    const av = document.getElementById('profilePreviewAva');
    if (av) { av.style.setProperty('--g1', GRADS[grad][0]); av.style.setProperty('--g2', GRADS[grad][1]); }
    document.querySelectorAll('.swatch[data-grad]').forEach(b => b.classList.toggle('active', b.getAttribute('data-grad') === grad));
  };
  function netReady() { return !!(VM.net && VM.net.ready); }
  function reportErr(e, fallback) {
    if (!e || e.down || e.handled || e.status === 401) return;
    VM.toast((e && e.message) || fallback || 'Что-то пошло не так', 'error', 3000);
  }
  function findActionBtn(action, attr, val) {
    const list = document.querySelectorAll('#overlayRoot [data-action="' + action + '"]');
    for (let i = 0; i < list.length; i++) if (!attr || list[i].getAttribute(attr) === val) return list[i];
    return null;
  }
  function busy(btn, on) {
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('is-busy', !!on);
  }
  function pushSettings(patch) {
    if (!netReady()) { VM.saveState(); return; }
    VM.net.updateSettings(patch).catch(function (e) {
      if (!e || e.down || e.handled || e.status === 401) return;
      VM.toast('Не удалось сохранить настройки на сервере', 'error', 2600);
    });
  }

  VM.saveProfile = async function () {
    const nameEl = document.getElementById('setName'), userEl = document.getElementById('setUsername'), bioEl = document.getElementById('setBio');
    if (!nameEl || !userEl) return;
    const name = nameEl.value.trim().replace(/\s+/g, ' '), username = userEl.value.trim().toLowerCase().replace(/^@+/, '');
    const bio = bioEl ? bioEl.value.trim().slice(0, 160) : '';
    if (name.length < 2) { VM.toast('Имя должно содержать хотя бы 2 символа', 'error'); nameEl.focus(); return; }
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) { VM.toast('Имя пользователя: 3–20 символов, латиница, цифры, точка или _', 'error', 3200); userEl.focus(); return; }
    const grad = VM.transient.settingsGrad || VM.state.user.grad || 'violet';
    if (netReady()) {
      const btn = findActionBtn('save-profile');
      if (btn && btn.disabled) return;
      busy(btn, true);
      try {
        await VM.net.updateProfile({ name: name, username: username, bio: bio, grad: grad });
        VM.transient.settingsGrad = null;
        VM.renderRailOnly(); VM.refreshPage();
        VM.toast('Профиль сохранён', 'success', 2200);
      } catch (e) {
        if (e && (e.code === 'username_taken' || e.code === 'bad_username')) userEl.focus();
        reportErr(e, 'Не удалось сохранить профиль');
      } finally { busy(btn, false); }
      return;
    }
    const taken = Object.values(VM.state.contacts).some(c => c.username === username) || Object.values(VM.state.chats).some(c => c.type === 'channel' && c.username === username);
    if (taken) { VM.toast('Это имя пользователя уже занято', 'error'); userEl.focus(); return; }
    const u = VM.state.user;
    u.name = name; u.username = username; u.bio = bio; u.grad = grad;
    VM.transient.settingsGrad = null;
    VM.saveState(); VM.renderRailOnly(); VM.refreshPage();
    VM.toast('Профиль сохранён', 'success', 2200);
  };
  VM.setAccent = function (id) {
    if (!ACCENTS[id]) return;
    VM.state.settings.accent = id; VM.applyTheme(); pushSettings({ accent: id }); VM.refreshPage();
    VM.toast('Акцентная тема: ' + ACCENTS[id].name, 'success', 1800);
  };
  VM.setWallpaper = function (id) {
    const w = WALLPAPERS.find(x => x.id === id); if (!w) return;
    VM.state.settings.wallpaper = id; pushSettings({ wallpaper: id }); VM.refreshPage();
    VM.toast('Обои чата: ' + w.name, 'success', 1800);
  };
  VM.toggleSetting = function (key) {
    if (key !== 'sounds' && key !== 'bgAnim') return;
    VM.state.settings[key] = !VM.state.settings[key];
    VM.applyTheme(); pushSettings({ [key]: VM.state.settings[key] }); VM.refreshPage();
    VM.toast((key === 'sounds' ? 'Звуки ' : 'Анимация фона ') + (VM.state.settings[key] ? 'включены' : 'выключены'), 'info', 1900);
  };

  // ===== ЧАТЫ, ПОДПИСКИ, СБРОС =====
  VM.toggleMute = function (id) {
    const chat = VM.getChat(id); if (!chat) return;
    const next = !chat.muted;
    chat.muted = next; VM.renderAll();
    const msg = next ? `Уведомления от «${chat.title}» отключены` : `Уведомления от «${chat.title}» включены`;
    if (netReady()) {
      VM.net.setMute(chat.id, next).then(function () {
        VM.toast(msg, 'info', 2200);
      }).catch(function (e) {
        chat.muted = !next; VM.renderAll();
        reportErr(e, 'Не удалось изменить уведомления');
      });
      return;
    }
    VM.saveState(); VM.renderAll();
    VM.toast(msg, 'info', 2200);
  };
  function findDmChat(contactId) {
    return Object.values(VM.state.chats).find(ch => (ch.type === 'dm' || ch.type === 'bot') && ch.peerId === contactId) || null;
  }
  async function ensureDmChat(contactId) {
    const c = VM.state.contacts[contactId]; if (!c) return null;
    const existing = findDmChat(contactId);
    if (existing) return existing;
    if (netReady()) {
      // на сервере личный чат создаётся по uid собеседника
      try {
        const r = await VM.net.openDm(contactId);
        if (r && r.chat) return VM.getChat(r.chat.id) || r.chat;
      } catch (e) { reportErr(e, 'Не удалось открыть чат'); }
      return null;
    }
    const chat = {
      id: VM.state.chats[contactId] ? uid('dm_') : contactId, type: contactId === 'vinbot' ? 'bot' : 'dm', peerId: contactId,
      title: c.name, username: c.username, avatar: JSON.parse(JSON.stringify(c.avatar)), online: !!c.online, lastSeen: c.lastSeen, bio: c.bio,
      pinned: false, muted: false, unread: 0, messages: []
    };
    VM.state.chats[chat.id] = chat;
    return chat;
  }
  VM.ensureDmChat = ensureDmChat;
  VM.openDmWithContact = async function (contactId) {
    const chat = await ensureDmChat(contactId); if (!chat) return;
    const fresh = VM.getChat(chat.id) || chat;
    VM.closeOverlay(); VM.openChat(fresh.id);
  };
  VM.callContact = async function (contactId, video) {
    const chat = await ensureDmChat(contactId); if (!chat) return;
    const fresh = VM.getChat(chat.id) || chat;
    VM.closeOverlay();
    if (VM.startCall) VM.startCall(fresh, !!video);
  };
  VM.toggleSubscribed = function (id, openAfter) {
    const chat = VM.getChat(id); if (!chat || chat.type !== 'channel') return;
    if (netReady()) {
      const btn = findActionBtn('toggle-subscribe', 'data-id', id);
      if (btn && btn.disabled) return;
      busy(btn, true);
      VM.net.subscribe(id).then(function (r) {
        busy(btn, false);
        const c = VM.getChat(id); if (!c) return;
        const nowSub = (r && typeof r.subscribed === 'boolean') ? r.subscribed : (c.subscribed !== false);
        if (nowSub) c.unread = 0;
        if (nowSub) VM.sfx('receive');
        VM.toast(nowSub ? `Вы подписались на «${c.title}»` : `Вы отписались от «${c.title}»`, 'success', 2400);
        if (nowSub && openAfter) { VM.closeOverlay(); VM.openChat(id); return; }
        if (VM.modalState && VM.modalState.type === 'channel-preview') { VM.openChannelPreview(id); return; }
        if (VM.state.ui.nav === 'channels') { VM.refreshPage(); return; }
        VM.renderAll();
      }).catch(function (e) {
        busy(btn, false);
        reportErr(e, 'Не удалось изменить подписку');
      });
      return;
    }
    const willSub = chat.subscribed === false;
    chat.subscribed = willSub;
    if (willSub) chat.unread = 0;
    VM.saveState();
    if (willSub) VM.sfx('receive');
    VM.toast(willSub ? `Вы подписались на «${chat.title}»` : `Вы отписались от «${chat.title}»`, 'success', 2400);
    if (willSub && openAfter) { VM.closeOverlay(); VM.openChat(id); return; }
    if (VM.modalState && VM.modalState.type === 'channel-preview') { VM.openChannelPreview(id); return; }
    if (VM.state.ui.nav === 'channels') { VM.refreshPage(); return; }
    VM.renderAll();
  };
  const DEFAULT_PREFS = { accent: 'violet', wallpaper: 'cosmos', sounds: true, bgAnim: true };
  VM.resetPreferences = function () {
    if (!VM.state) return;
    VM.state.settings = Object.assign({}, VM.state.settings, DEFAULT_PREFS);
    VM.applyTheme();
    if (netReady()) {
      VM.net.updateSettings(DEFAULT_PREFS).catch(function (e) {
        if (!e || e.down || e.handled || e.status === 401) return;
        VM.toast('Не удалось сохранить настройки на сервере', 'error', 2600);
      });
    }
    VM.renderAll();
    VM.toast('Оформление сброшено к стандартному', 'success', 2400);
  };
  // ===== МОДАЛЬНЫЕ ОКНА =====
  function modalCloseBtn() { return `<button class="icon-btn" data-action="modal-close" aria-label="Закрыть" title="Закрыть">${ICON('x', 19)}</button>`; }
  VM.modalClose = function () { VM.closeOverlay(); };

  VM.openComposeModal = function () {
    const rows = [
      ['compose-dm', 'chat', 'Личный чат', 'Написать контакту или ВинБоту'],
      ['compose-group', 'users', 'Новая группа', 'Собрать нескольких человек вместе'],
      ['compose-channel', 'channels', 'Новый канал', 'Вещать для подписчиков']
    ];
    VM.modalState = { type: 'compose' };
    VM.openOverlay(`<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head"><div><h2 id="modalTitle">Начать новое</h2></div>${modalCloseBtn()}</div>
      <p class="modal-sub">Что создаём сегодня?</p>
      <div class="pick-list">${rows.map(r => `<button class="pick-row" data-action="${r[0]}"><span class="file-ico" style="width:42px;height:42px">${ICON(r[1], 19)}</span><span class="pick-row-main"><b>${r[2]}</b><span>${r[3]}</span></span><span class="pick-row-tail">${ICON('chevronRight', 16)}</span></button>`).join('')}</div>
      <p class="modal-note">Чаты, группы и каналы создаются на сервере и сразу доступны с других устройств.</p>
    </div>`);
  };

  VM.openDmPicker = function () {
    VM.modalState = { type: 'dm-picker' };
    VM.openOverlay(`<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head"><div><h2 id="modalTitle">Личный чат</h2></div>${modalCloseBtn()}</div>
      <p class="modal-sub">Выберите собеседника — откроем существующий диалог или создадим новый.</p>
      <div class="input-wrap modal-search">${ICON('search', 17)}<input id="dmSearch" type="text" placeholder="Поиск по контактам…" autocomplete="off" aria-label="Поиск контактов"></div>
      <div class="pick-list" id="dmPickList">${dmPickListHtml('')}</div>
      <p class="modal-note">Сообщение увидят все, кто онлайн в VinMair. ВинБот отвечает автоматически.</p>
    </div>`);
    const el = document.getElementById('dmSearch'); if (el) el.focus();
  };
  function dmPickListHtml(q) {
    q = normalize(String(q || '').trim());
    const list = Object.values(VM.state.contacts).filter(c => !q || normalize([c.name, c.username, c.bio].join(' ')).indexOf(q) >= 0);
    if (!list.length) return `<div class="page-empty" style="margin-top:0;padding:26px 14px">${ICON('search', 24)}<b>Никого не нашли</b>Попробуйте другой запрос.</div>`;
    return list.map(c => {
      const existing = Object.values(VM.state.chats).find(ch => (ch.type === 'dm' || ch.type === 'bot') && ch.peerId === c.id);
      const badge = c.id === 'vinbot' ? ` <span class="verified">${ICON('sparkles', 12)}</span>` : '';
      return `<button class="pick-row" data-action="open-dm" data-contact="${esc(c.id)}">${avatarHtml(c.avatar, 'sz-40', { squircle: c.id === 'vinbot' })}<span class="pick-row-main"><b>${esc(c.name)}${badge}</b><span>@${esc(c.username)} · ${existing ? 'уже в чатах' : (c.online ? 'в сети' : 'не в сети')}</span></span><span class="pick-row-tail">${ICON('chevronRight', 16)}</span></button>`;
    }).join('');
  }
  VM.filterDmPicker = function (q) { const el = document.getElementById('dmPickList'); if (el) el.innerHTML = dmPickListHtml(q); };

  VM.openGroupModal = function () {
    const emojis = ['🎉', '🚀', '🛠️', '🏔️', '🎮', '🎨', '🍿', '💜', '🌌', '🔥'];
    const contacts = Object.values(VM.state.contacts).filter(c => c.id !== 'vinbot');
    const preferred = contacts.filter(c => c.id === 'marina' || c.id === 'artem').map(c => c.id);
    const initialMembers = preferred.length ? preferred : contacts.slice(0, 2).map(c => c.id);
    VM.modalState = { type: 'group', emoji: '🎉', members: initialMembers };
    const m = VM.modalState;
    const emojiBtns = emojis.map(e => `<button type="button" class="${e === m.emoji ? 'active' : ''}" data-action="group-emoji" data-emoji="${e}" aria-label="Иконка ${e}">${e}</button>`).join('');
    const memberRows = contacts.map(c => {
      const on = m.members.indexOf(c.id) >= 0;
      return `<button type="button" class="check-row ${on ? 'checked' : ''}" data-action="group-member" data-contact="${esc(c.id)}"><span class="check-box">${ICON('check', 13)}</span>${avatarHtml(c.avatar, 'sz-36', {})}<span><b>${esc(c.name)}</b><small>@${esc(c.username)} · ${c.online ? 'в сети' : 'не в сети'}</small></span></button>`;
    }).join('');
    VM.openOverlay(`<div class="modal-card wide" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head"><div><h2 id="modalTitle">Новая группа</h2></div>${modalCloseBtn()}</div>
      <p class="modal-sub">Соберите друзей в одном чате: выберите название, иконку и участников.</p>
      <div class="modal-body">
        <div><div class="field-label">Иконка группы</div><div class="emoji-choose" id="groupEmojiRow">${emojiBtns}</div></div>
        <div class="field"><label for="groupName">Название группы</label><div class="input-wrap"><span class="prefix">#</span><input id="groupName" type="text" maxlength="40" placeholder="Например, Космическая команда" autocomplete="off"></div></div>
        <div><div class="field-label" style="display:flex;justify-content:space-between">Участники <span id="groupMembersCount" style="color:rgba(var(--accent2-rgb),.9);font-weight:500">${m.members.length} ${VM.plural(m.members.length, ['выбран', 'выбрано', 'выбрано'])}</span></div><div class="check-list" id="groupMembers">${memberRows}</div></div>
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" data-action="modal-close">Отмена</button><button class="btn btn-primary" data-action="create-group">${ICON('plus', 15)} Создать группу</button></div>
      <p class="modal-note">Вы автоматически станете участником и владельцем группы.</p>
    </div>`);
    const el = document.getElementById('groupName'); if (el) el.focus();
  };
  VM.toggleGroupEmoji = function (emoji, btn) {
    if (!VM.modalState || VM.modalState.type !== 'group') return;
    VM.modalState.emoji = emoji;
    const row = document.getElementById('groupEmojiRow');
    if (row) row.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
  };
  VM.toggleGroupMember = function (contactId, row) {
    const m = VM.modalState; if (!m || m.type !== 'group') return;
    if (!VM.state.contacts[contactId]) return;
    const i = m.members.indexOf(contactId);
    if (i >= 0) m.members.splice(i, 1); else m.members.push(contactId);
    if (row) row.classList.toggle('checked', m.members.indexOf(contactId) >= 0);
    const cnt = document.getElementById('groupMembersCount');
    if (cnt) cnt.textContent = `${m.members.length} ${VM.plural(m.members.length, ['выбран', 'выбрано', 'выбрано'])}`;
  };
  VM.createGroup = async function () {
    const m = VM.modalState; if (!m || m.type !== 'group') return;
    const nameEl = document.getElementById('groupName');
    const name = nameEl ? nameEl.value.trim().replace(/\s+/g, ' ') : '';
    if (name.length < 2) { VM.toast('Название группы — хотя бы 2 символа', 'error'); if (nameEl) nameEl.focus(); return; }
    if (!m.members.length) { VM.toast('Выберите хотя бы одного участника', 'error'); return; }
    if (netReady()) {
      const btn = findActionBtn('create-group');
      if (btn && btn.disabled) return;
      busy(btn, true);
      try {
        const r = await VM.net.createGroup({ title: name, emoji: m.emoji || '🎉', members: m.members.slice() });
        VM.closeOverlay();
        if (r && r.chat) {
          VM.openChat(r.chat.id);
          VM.toast(`Группа «${name}» создана`, 'success', 2400);
        }
      } catch (e) {
        reportErr(e, 'Не удалось создать группу');
      } finally { busy(btn, false); }
      return;
    }
    const id = uid('g');
    const grads = ['royal', 'sunset', 'ocean', 'pink', 'emerald', 'mint', 'violet', 'candy'];
    const chat = {
      id: id, type: 'group', title: name, username: (VM.translit(name) || ('group_' + id)).slice(0, 20),
      avatar: { emoji: m.emoji || '🎉', grad: grads[m.members.length % grads.length] },
      description: 'Группа, созданная вами. Пригласите друзей и начните общение!',
      members: m.members.concat(['me']), owner: 'me', pinned: false, muted: false, unread: 0,
      messages: [{ id: uid('m'), from: 'me', ts: Date.now(), type: 'system', text: `Вы создали группу «${name}»`, reactions: {}, status: 'read' }]
    };
    VM.state.chats[id] = chat;
    VM.saveState(); VM.closeOverlay(); VM.openChat(id);
    VM.toast(`Группа «${name}» создана`, 'success', 2400);
  };

  VM.openChannelCreate = function () {
    const emojis = ['📣', '🚀', '🪐', '🎨', '🎵', '🎬', '⚡', '💜', '📚', '🧠'];
    const cats = ['Технологии', 'Наука', 'Дизайн', 'Музыка', 'Развлечения', 'Спорт', 'Путешествия', 'Другое'];
    VM.modalState = { type: 'channel', emoji: '📣', category: 'Технологии', usernameTouched: false };
    const m = VM.modalState;
    const emojiBtns = emojis.map(e => `<button type="button" class="${e === m.emoji ? 'active' : ''}" data-action="channel-emoji" data-emoji="${e}" aria-label="Иконка ${e}">${e}</button>`).join('');
    const catBtns = cats.map(c => `<button type="button" class="radio-pill ${c === m.category ? 'active' : ''}" data-action="channel-cat" data-cat="${esc(c)}"><i></i>${esc(c)}</button>`).join('');
    VM.openOverlay(`<div class="modal-card wide" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head"><div><h2 id="modalTitle">Создать канал</h2></div>${modalCloseBtn()}</div>
      <p class="modal-sub">Канал — это ваша лента для подписчиков. Публиковать посты сможете только вы.</p>
      <div class="modal-body">
        <div><div class="field-label">Иконка канала</div><div class="emoji-choose" id="chEmojiRow">${emojiBtns}</div></div>
        <div class="field"><label for="chName">Название канала</label><div class="input-wrap"><span class="prefix">#</span><input id="chName" type="text" maxlength="40" placeholder="Например, Вечерний космос" autocomplete="off"></div></div>
        <div class="field"><label for="chUsername">Имя пользователя</label><div class="input-wrap"><span class="prefix">@</span><input id="chUsername" type="text" maxlength="20" placeholder="my_channel" autocomplete="off" spellcheck="false"></div><div class="field-hint">Латиница, цифры и «_», от 3 до 20 символов. Имя подставится из названия автоматически.</div></div>
        <div><div class="field-label">Категория</div><div class="radio-row" id="chCats">${catBtns}</div></div>
        <div class="field"><label for="chDesc">Описание</label><textarea id="chDesc" class="textarea-field" maxlength="160" placeholder="О чём канал? Пара предложений для будущих подписчиков." style="min-height:78px"></textarea></div>
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" data-action="modal-close">Отмена</button><button class="btn btn-primary" data-action="create-channel">${ICON('plus', 15)} Создать канал</button></div>
      <p class="modal-note">После создания канал появится в разделе «Каналы» и в списке чатов.</p>
    </div>`);
    const el = document.getElementById('chName'); if (el) el.focus();
  };
  VM.autoChannelUsername = function (name) {
    let u = VM.translit(name || '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20);
    if (u.length < 3) u = (u + '_channel').slice(0, 20);
    return u;
  };
  VM.suggestChannelUsername = function (name) {
    if (!VM.modalState || VM.modalState.type !== 'channel' || VM.modalState.usernameTouched) return;
    const el = document.getElementById('chUsername'); if (el) el.value = VM.autoChannelUsername(name);
  };
  VM.toggleChannelEmoji = function (emoji, btn) {
    if (!VM.modalState || VM.modalState.type !== 'channel') return;
    VM.modalState.emoji = emoji;
    const row = document.getElementById('chEmojiRow');
    if (row) row.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
  };
  VM.setChannelCat = function (cat, btn) {
    if (!VM.modalState || VM.modalState.type !== 'channel') return;
    VM.modalState.category = cat;
    const row = document.getElementById('chCats');
    if (row) row.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
  };
  VM.createChannel = async function () {
    const m = VM.modalState; if (!m || m.type !== 'channel') return;
    const nameEl = document.getElementById('chName'), userEl = document.getElementById('chUsername'), descEl = document.getElementById('chDesc');
    const name = nameEl ? nameEl.value.trim().replace(/\s+/g, ' ') : '';
    const username = userEl ? userEl.value.trim().toLowerCase().replace(/^@+/, '') : '';
    const desc = descEl ? descEl.value.trim().slice(0, 160) : '';
    if (name.length < 3) { VM.toast('Название канала — хотя бы 3 символа', 'error'); if (nameEl) nameEl.focus(); return; }
    if (!/^[a-z0-9_]{3,20}$/.test(username)) { VM.toast('Имя пользователя: 3–20 символов, латиница, цифры и _', 'error', 3200); if (userEl) userEl.focus(); return; }
    if (netReady()) {
      const btn = findActionBtn('create-channel');
      if (btn && btn.disabled) return;
      busy(btn, true);
      try {
        const r = await VM.net.createChannel({ title: name, username: username, description: desc, category: m.category || 'Другое', emoji: m.emoji || '📣' });
        VM.closeOverlay();
        if (r && r.chat) {
          VM.openChat(r.chat.id);
          VM.toast(`Канал «${name}» создан`, 'success', 2600);
        }
      } catch (e) {
        if (e && (e.code === 'username_taken' || e.code === 'bad_username') && userEl) userEl.focus();
        reportErr(e, 'Не удалось создать канал');
      } finally { busy(btn, false); }
      return;
    }
    const taken = Object.values(VM.state.chats).some(c => c.username === username) || Object.values(VM.state.contacts).some(c => c.username === username) || VM.state.user.username === username;
    if (taken) { VM.toast('Это имя пользователя уже занято', 'error'); if (userEl) userEl.focus(); return; }
    const id = uid('ch');
    const grads = ['violet', 'pink', 'ocean', 'sunset', 'emerald', 'candy', 'royal', 'mint'];
    const chat = {
      id: id, type: 'channel', title: name, username: username,
      avatar: { emoji: m.emoji || '📣', grad: grads[Object.keys(VM.state.chats).length % grads.length] },
      verified: false, subscribers: 1, category: m.category || 'Другое', subscribed: true, owner: 'me',
      description: desc || 'Новый канал в VinMair.', pinned: false, muted: false, unread: 0,
      messages: [{ id: uid('m'), from: 'me', ts: Date.now(), type: 'system', text: 'Канал создан. Опубликуйте первый пост — его увидят подписчики!', reactions: {}, status: 'read' }]
    };
    VM.state.chats[id] = chat;
    VM.saveState(); VM.closeOverlay(); VM.openChat(id);
    VM.toast(`Канал «${name}» создан`, 'success', 2600);
  };

  VM.openChannelPreview = function (id) {
    const c = VM.getChat(id); if (!c || c.type !== 'channel') return;
    VM.modalState = { type: 'channel-preview', id: id };
    const g = GRADS[c.avatar && c.avatar.grad] || GRADS.violet;
    const subscribed = c.subscribed !== false;
    const posts = c.messages.filter(m => m.type !== 'system');
    const verified = c.verified ? `<span class="verified">${ICON('star', 13)}</span>` : '';
    const glyph = (c.avatar && c.avatar.emoji) || VM.initials(c.title);
    const body = subscribed
      ? `<button class="btn btn-primary" data-action="open-chat" data-id="${esc(c.id)}">${ICON('chat', 15)} Открыть канал</button><button class="btn btn-ghost" data-action="toggle-subscribe" data-id="${esc(c.id)}">${ICON('bellOff', 15)} Отписаться</button>`
      : `<button class="btn btn-primary" data-action="toggle-subscribe" data-id="${esc(c.id)}" data-open="1">${ICON('plus', 15)} Подписаться</button><button class="btn btn-ghost" data-action="modal-close">Закрыть</button>`;
    VM.openOverlay(`<div class="modal-card wide" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <button class="lightbox-close" style="position:absolute;top:16px;right:16px;width:38px;height:38px" data-action="modal-close" aria-label="Закрыть">${ICON('x', 18)}</button>
      <div class="channel-banner" style="--g1:${g[0]};--g2:${g[1]};border-radius:20px;height:124px;margin-bottom:0">
        <span class="channel-banner-cat">${esc(c.category || 'Канал')}</span>
        ${subscribed ? '<span class="channel-banner-badge">Вы подписаны</span>' : ''}
        <span class="channel-banner-glyph">${esc(glyph)}</span>
      </div>
      <div class="channel-card-top" style="margin-top:-24px;margin-bottom:10px;margin-right:26px">${avatarHtml(c.avatar, 'sz-64', { squircle: true })}<div class="channel-card-title"><h3><span class="nm">${esc(c.title)}</span>${verified}</h3><span>@${esc(c.username || c.id)}</span></div></div>
      <p class="modal-sub" style="margin-bottom:12px">${esc(c.description || '')}</p>
      <div class="channel-meta" style="margin-bottom:6px">
        <span>${ICON('users', 13)} ${esc(fmtCount(c.subscribers || 1))} ${VM.plural(c.subscribers || 1, ['подписчик', 'подписчика', 'подписчиков'])}</span>
        <span>${ICON('edit', 13)} ${posts.length} ${VM.plural(posts.length, ['пост', 'поста', 'постов'])}</span>
        <span>${ICON('bookmark', 13)} ${esc(c.category || 'Канал')}</span>
      </div>
      <div class="modal-actions">${body}</div>
    </div>`);
  };

  VM.openForwardModal = function (msgId) {
    const src = VM.activeChat(); const msg = src && src.messages.find(m => m.id === msgId); if (!msg) return;
    VM.modalState = { type: 'forward', msgId: msgId, chatId: src.id };
    const targets = Object.values(VM.state.chats).filter(c => c.id !== src.id && VM.canWrite(c) && (c.type !== 'channel' || c.subscribed !== false || c.owner)).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || VM.chatLastTs(b) - VM.chatLastTs(a));
    const rows = targets.map(c => `<button class="pick-row" data-action="forward-to" data-chat="${esc(c.id)}">${avatarHtml(c.avatar, 'sz-40', { squircle: c.type !== 'dm' && c.type !== 'bot' })}<span class="pick-row-main"><b>${esc(c.title)}</b><span>${esc(VM.chatStatus(c))}</span></span><span class="pick-row-tail">${ICON('forward', 15)}</span></button>`).join('');
    VM.openOverlay(`<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head"><div><h2 id="modalTitle">Переслать сообщение</h2></div>${modalCloseBtn()}</div>
      <p class="modal-sub">Из чата «${esc(src.title)}»: ${esc(ellipsis(VM.messagePlainText(msg), 110))}</p>
      <div class="pick-list">${rows || `<div class="page-empty" style="margin-top:0;padding:26px 14px">${ICON('forward', 24)}<b>Пока некуда пересылать</b>Начните новый чат или создайте канал.</div>`}</div>
    </div>`);
  };
  VM.forwardTo = async function (targetId) {
    const m = VM.modalState; if (!m || m.type !== 'forward') return;
    const src = VM.getChat(m.chatId), target = VM.getChat(targetId);
    const msg = src && src.messages.find(x => x.id === m.msgId);
    if (!msg || !target || !VM.canWrite(target)) { VM.toast('Не удалось переслать сообщение', 'error'); return; }
    if (netReady()) {
      const btn = findActionBtn('forward-to', 'data-chat', targetId);
      if (btn && btn.disabled) return;
      busy(btn, true);
      try {
        await VM.net.forward(msg.id, targetId);
        VM.closeOverlay(); VM.sfx('send');
        VM.toast(`Переслано в «${target.title}»`, 'success', 2200);
      } catch (e) {
        busy(btn, false);
        reportErr(e, 'Не удалось переслать сообщение');
      }
      return;
    }
    const clone = JSON.parse(JSON.stringify(msg));
    clone.id = uid('m'); clone.from = 'me'; clone.ts = Date.now(); clone.status = 'sent'; clone.reactions = {};
    delete clone.replyTo; delete clone.read; delete clone.views; delete clone.edited;
    clone.fwdFrom = src.title;
    target.messages.push(clone);
    VM.closeOverlay(); VM.saveState(); VM.sfx('send');
    if (VM.isActiveChat(target.id)) { VM.renderMessages(true); VM.renderComposerOnly(false); }
    VM.renderChatListOnly(); VM.renderRailOnly();
    VM.toast(`Переслано в «${target.title}»`, 'success', 2200);
    if (VM.scheduleAutoReply && target.type !== 'channel') VM.scheduleAutoReply(target, clone);
  };

  function callPickerListHtml(q) {
    q = normalize(String(q || '').trim());
    const video = !!(VM.modalState && VM.modalState.video);
    const list = Object.values(VM.state.contacts).filter(c => c.id !== 'vinbot')
      .filter(c => !q || normalize([c.name, c.username].join(' ')).indexOf(q) >= 0)
      .sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
    if (!list.length) return `<div class="page-empty" style="margin-top:0;padding:26px 14px">${ICON('search', 24)}<b>Никого не нашли</b>Попробуйте другой запрос.</div>`;
    return list.map(c => `<button class="pick-row" data-action="call-contact" data-contact="${esc(c.id)}">${avatarHtml(c.avatar, 'sz-40', { presence: !!c.online })}<span class="pick-row-main"><b>${esc(c.name)}</b><span>@${esc(c.username)} · ${c.online ? 'в сети' : 'не в сети'}</span></span><span class="pick-row-tail">${ICON(video ? 'video' : 'phone', 17)}</span></button>`).join('');
  }
  VM.openCallPicker = function (video) {
    const v = !!video;
    VM.modalState = { type: 'call-picker', video: v, q: '' };
    VM.openOverlay(`<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head"><div><h2 id="modalTitle">Новый звонок</h2></div>${modalCloseBtn()}</div>
      <p class="modal-sub">Выберите контакт и тип звонка. Если собеседник в сети и ответит, звонок пойдёт по-настоящему через WebRTC. Если он не в сети — включится демо-режим.</p>
      <div class="radio-row" id="callKindRow" style="margin-bottom:12px">
        <button type="button" class="radio-pill ${!v ? 'active' : ''}" data-action="call-picker-kind" data-video="0"><i></i>${ICON('phone', 14)} Аудиозвонок</button>
        <button type="button" class="radio-pill ${v ? 'active' : ''}" data-action="call-picker-kind" data-video="1"><i></i>${ICON('video', 14)} Видеозвонок</button>
      </div>
      <div class="input-wrap modal-search">${ICON('search', 17)}<input id="callSearch" type="text" placeholder="Поиск по контактам…" autocomplete="off" aria-label="Поиск контактов"></div>
      <div class="pick-list" id="callPickList">${callPickerListHtml('')}</div>
    </div>`);
  };
  VM.filterCallPicker = function (q) { const el = document.getElementById('callPickList'); if (el) el.innerHTML = callPickerListHtml(q); };
  VM.setCallPickerKind = function (video) {
    if (!VM.modalState || VM.modalState.type !== 'call-picker') return;
    VM.modalState.video = !!video;
    const row = document.getElementById('callKindRow');
    if (row) row.querySelectorAll('.radio-pill').forEach(b => b.classList.toggle('active', (b.getAttribute('data-video') === '1') === !!video));
    const list = document.getElementById('callPickList'); if (list) list.innerHTML = callPickerListHtml('');
    const s = document.getElementById('callSearch'); if (s) s.value = '';
  };

  VM.openConfirm = function (opts) {
    VM.modalState = Object.assign({ type: 'confirm' }, opts || {});
    const m = VM.modalState;
    VM.openOverlay(`<div class="modal-card" role="alertdialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head"><div><h2 id="modalTitle">${esc(m.title || 'Подтвердите действие')}</h2></div>${modalCloseBtn()}</div>
      <p class="modal-sub">${esc(m.text || '')}</p>
      <div class="modal-actions"><button class="btn btn-ghost" data-action="modal-close">${esc(m.cancelLabel || 'Отмена')}</button><button class="btn ${m.danger === false ? 'btn-primary' : 'btn-danger'}" data-action="confirm-yes">${esc(m.confirmLabel || 'Подтвердить')}</button></div>
    </div>`);
  };
  VM.confirmYes = function () {
    const m = VM.modalState; if (!m || m.type !== 'confirm') return;
    const fn = m.onConfirm; VM.closeOverlay();
    if (typeof fn === 'function') { try { fn(); } catch (e) { console.error(e); } }
    else if (typeof fn === 'string' && typeof VM[fn] === 'function') VM[fn]();
  };
})();
