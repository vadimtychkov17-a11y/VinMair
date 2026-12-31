/* VinMair · демо-данные, темы и генератор ответов */
(function () {
  'use strict';

  const GRADS = {
    violet: ['#8b5cf6', '#22d3ee'],
    pink: ['#f472b6', '#fb923c'],
    ocean: ['#38bdf8', '#6366f1'],
    sunset: ['#fb7185', '#f59e0b'],
    mint: ['#34d399', '#0ea5e9'],
    slate: ['#94a3b8', '#6366f1'],
    candy: ['#f9a8d4', '#a78bfa'],
    emerald: ['#10b981', '#84cc16'],
    bot: ['#8b5cf6', '#22d3ee'],
    royal: ['#6366f1', '#a855f7']
  };

  const ACCENTS = {
    violet: { name: 'Фиалка', rgb: '139, 92, 246', rgb2: '34, 211, 238', c1: '#8b5cf6', c2: '#22d3ee' },
    cyan: { name: 'Неон', rgb: '34, 211, 238', rgb2: '96, 165, 250', c1: '#22d3ee', c2: '#60a5fa' },
    pink: { name: 'Роза', rgb: '236, 72, 153', rgb2: '168, 85, 247', c1: '#ec4899', c2: '#a855f7' },
    emerald: { name: 'Изумруд', rgb: '16, 185, 129', rgb2: '34, 211, 238', c1: '#10b981', c2: '#22d3ee' },
    sunset: { name: 'Закат', rgb: '249, 115, 22', rgb2: '236, 72, 153', c1: '#f97316', c2: '#ec4899' }
  };

  const WALLPAPERS = [
    { id: 'cosmos', name: 'Космос', desc: 'Звёзды и глубокий фиолет' },
    { id: 'aurora', name: 'Аврора', desc: 'Северное сияние' },
    { id: 'abyss', name: 'Глубина', desc: 'Тёмный океан' },
    { id: 'pure', name: 'Минимал', desc: 'Чистый графит' }
  ];

  function svgAsset(w, h, inner) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function imageAsset(kind) {
    if (kind === 'mockup_ui') {
      const inner = `
        <defs>
          <linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17122e"/><stop offset=".55" stop-color="#0a0918"/><stop offset="1" stop-color="#071421"/></linearGradient>
          <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
          <radialGradient id="c" cx=".2" cy=".1" r=".9"><stop offset="0" stop-color="#7c3aed" stop-opacity=".55"/><stop offset=".6" stop-color="#7c3aed" stop-opacity="0"/></radialGradient>
          <radialGradient id="d" cx=".9" cy=".95" r=".8"><stop offset="0" stop-color="#0891b2" stop-opacity=".45"/><stop offset=".7" stop-color="#0891b2" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="1200" height="760" fill="url(#a)"/><rect width="1200" height="760" fill="url(#c)"/><rect width="1200" height="760" fill="url(#d)"/>
        ${Array.from({ length: 46 }, (_, i) => `<circle cx="${(i * 197 + 53) % 1200}" cy="${(i * 131 + 41) % 760}" r="${1 + (i % 3) * .5}" fill="#fff" opacity="${0.25 + (i % 5) * 0.1}"/>`).join('')}
        <rect x="86" y="76" width="1028" height="608" rx="38" fill="#0b0a17" fill-opacity=".82" stroke="#ffffff" stroke-opacity=".14" stroke-width="2"/>
        <rect x="86" y="76" width="86" height="608" rx="38" fill="#0e0c1d"/>
        <circle cx="129" cy="128" r="23" fill="url(#b)"/><text x="129" y="136" text-anchor="middle" font-family="Arial" font-weight="700" font-size="25" fill="#fff">V</text>
        <rect x="113" y="190" width="32" height="32" rx="10" fill="#8b5cf6" fill-opacity=".3"/><rect x="113" y="240" width="32" height="32" rx="10" fill="#ffffff" fill-opacity=".07"/><rect x="113" y="290" width="32" height="32" rx="10" fill="#ffffff" fill-opacity=".07"/><rect x="113" y="340" width="32" height="32" rx="10" fill="#ffffff" fill-opacity=".07"/>
        <rect x="204" y="112" width="220" height="26" rx="13" fill="#fff" fill-opacity=".12"/><rect x="204" y="160" width="196" height="44" rx="16" fill="#fff" fill-opacity=".06"/>
        <rect x="204" y="228" width="196" height="74" rx="20" fill="#8b5cf6" fill-opacity=".26"/><rect x="216" y="244" width="118" height="13" rx="6" fill="#fff" fill-opacity=".65"/><rect x="216" y="268" width="156" height="10" rx="5" fill="#fff" fill-opacity=".28"/>
        <rect x="204" y="316" width="196" height="66" rx="20" fill="#fff" fill-opacity=".055"/><rect x="216" y="332" width="102" height="12" rx="6" fill="#fff" fill-opacity=".5"/><rect x="216" y="354" width="144" height="10" rx="5" fill="#fff" fill-opacity=".22"/>
        <rect x="204" y="396" width="196" height="66" rx="20" fill="#fff" fill-opacity=".055"/><rect x="216" y="412" width="126" height="12" rx="6" fill="#fff" fill-opacity=".5"/><rect x="216" y="434" width="130" height="10" rx="5" fill="#fff" fill-opacity=".22"/>
        <rect x="446" y="112" width="628" height="528" rx="30" fill="#0d0b1c" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>
        <circle cx="486" cy="146" r="18" fill="url(#b)"/><rect x="514" y="134" width="122" height="12" rx="6" fill="#fff" fill-opacity=".7"/><rect x="514" y="153" width="70" height="8" rx="4" fill="#fff" fill-opacity=".28"/>
        <rect x="488" y="196" width="252" height="58" rx="22" fill="#fff" fill-opacity=".07"/><rect x="506" y="214" width="170" height="10" rx="5" fill="#fff" fill-opacity=".55"/><rect x="506" y="232" width="112" height="8" rx="4" fill="#fff" fill-opacity=".25"/>
        <rect x="778" y="274" width="252" height="58" rx="22" fill="url(#b)" fill-opacity=".9"/><rect x="798" y="292" width="182" height="10" rx="5" fill="#fff" fill-opacity=".85"/><rect x="798" y="310" width="106" height="8" rx="4" fill="#fff" fill-opacity=".5"/>
        <rect x="488" y="352" width="318" height="88" rx="24" fill="#fff" fill-opacity=".07"/><circle cx="532" cy="396" r="30" fill="url(#b)"/><text x="532" y="407" text-anchor="middle" font-size="30">🐱</text><rect x="576" y="380" width="132" height="11" rx="5" fill="#fff" fill-opacity=".6"/><rect x="576" y="400" width="190" height="9" rx="4" fill="#fff" fill-opacity=".28"/>
        <rect x="778" y="460" width="252" height="48" rx="22" fill="url(#b)" fill-opacity=".78"/><rect x="800" y="477" width="150" height="10" rx="5" fill="#fff" fill-opacity=".85"/>
        <rect x="476" y="558" width="568" height="54" rx="27" fill="#fff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".1"/><rect x="502" y="578" width="200" height="10" rx="5" fill="#fff" fill-opacity=".25"/><circle cx="999" cy="585" r="18" fill="url(#b)"/>
        <text x="600" y="730" text-anchor="middle" font-family="Arial" font-size="20" fill="#ffffff" fill-opacity=".55" letter-spacing="4">VINMAIR · UI CONCEPT</text>`;
      return { dataUrl: svgAsset(1200, 760, inner), name: 'vinmair-concept.svg', mime: 'image/svg+xml', width: 1200, height: 760, size: 6400 };
    }
    if (kind === 'night_city') {
      const buildings = Array.from({ length: 18 }, (_, i) => {
        const x = i * 70 - 10, h = 130 + ((i * 73) % 210), y = 760 - h;
        const windows = Array.from({ length: Math.floor(h / 42) }, (_, j) => {
          const on = (i * 7 + j * 5) % 3 !== 0;
          return on ? `<rect x="${x + 14 + (j % 2) * 26}" y="${y + 18 + j * 38}" width="12" height="16" rx="2" fill="${(i + j) % 3 === 0 ? '#22d3ee' : '#fde68a'}" opacity=".8"/>` : '';
        }).join('');
        return `<rect x="${x}" y="${y}" width="58" height="${h}" rx="4" fill="#0a0818" opacity=".92"/>${windows}`;
      }).join('');
      const stars = Array.from({ length: 36 }, (_, i) => `<circle cx="${(i * 157 + 31) % 1200}" cy="${(i * 89 + 23) % 390}" r="${0.8 + (i % 3) * .6}" fill="#fff" opacity="${.3 + (i % 4) * .15}"/>`).join('');
      const inner = `
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#100a2c"/><stop offset=".45" stop-color="#4c1d95"/><stop offset=".72" stop-color="#be185d"/><stop offset="1" stop-color="#fb923c"/></linearGradient>
          <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1038"/><stop offset="1" stop-color="#080612"/></linearGradient>
          <radialGradient id="moon" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff7ed"/><stop offset=".7" stop-color="#fde68a"/><stop offset="1" stop-color="#fbbf24"/></radialGradient>
          <filter id="blur"><feGaussianBlur stdDeviation="16"/></filter>
        </defs>
        <rect width="1200" height="760" fill="url(#sky)"/>${stars}
        <circle cx="880" cy="210" r="105" fill="#fbbf24" opacity=".35" filter="url(#blur)"/><circle cx="880" cy="210" r="58" fill="url(#moon)"/>
        <path d="M0 460 Q 180 390 360 440 T 720 428 T 1200 446 V 560 H 0 Z" fill="#1a0f3d" opacity=".8"/>
        <path d="M0 500 Q 220 430 470 480 T 900 470 T 1200 484 V 580 H 0 Z" fill="#120b2b"/>
        ${buildings}
        <rect y="560" width="1200" height="200" fill="url(#water)"/>
        <rect x="700" y="566" width="360" height="14" fill="#fb923c" opacity=".28"/><rect x="770" y="592" width="230" height="8" fill="#f472b6" opacity=".22"/><rect x="830" y="614" width="110" height="6" fill="#22d3ee" opacity=".22"/>
        <text x="600" y="716" text-anchor="middle" font-family="Arial" font-size="22" fill="#ffffff" fill-opacity=".6" letter-spacing="5">NIGHT WALK · KIRA VOLKOVA</text>`;
      return { dataUrl: svgAsset(1200, 760, inner), name: 'night-city.svg', mime: 'image/svg+xml', width: 1200, height: 760, size: 5900 };
    }
    if (kind === 'vm_banner') {
      const inner = `
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1140"/><stop offset=".5" stop-color="#0a0718"/><stop offset="1" stop-color="#052234"/></linearGradient>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#d7c9ff"/><stop offset="1" stop-color="#67e8f9"/></linearGradient>
          <radialGradient id="g1" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#8b5cf6" stop-opacity=".85"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/></radialGradient>
          <radialGradient id="g2" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#22d3ee" stop-opacity=".7"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="1200" height="630" fill="url(#bg)"/>
        <circle cx="250" cy="120" r="360" fill="url(#g1)"/><circle cx="1020" cy="560" r="330" fill="url(#g2)"/>
        ${Array.from({ length: 42 }, (_, i) => `<circle cx="${(i * 173 + 67) % 1200}" cy="${(i * 101 + 37) % 630}" r="${1 + (i % 3) * .6}" fill="#fff" opacity="${.25 + (i % 5) * .12}"/>`).join('')}
        <ellipse cx="600" cy="330" rx="410" ry="128" fill="none" stroke="#a78bfa" stroke-opacity=".35" stroke-width="2" transform="rotate(-12 600 330)"/>
        <ellipse cx="600" cy="330" rx="330" ry="185" fill="none" stroke="#22d3ee" stroke-opacity=".28" stroke-width="2" transform="rotate(18 600 330)"/>
        <circle cx="222" cy="390" r="12" fill="#22d3ee"/><circle cx="985" cy="244" r="15" fill="#c4b5fd"/><circle cx="862" cy="478" r="8" fill="#f472b6"/>
        <text x="600" y="330" text-anchor="middle" font-family="Segoe Script, Brush Script MT, cursive" font-size="138" fill="url(#lg)">VinMair</text>
        <text x="600" y="404" text-anchor="middle" font-family="Arial" font-size="21" fill="#e4e4ff" fill-opacity=".62" letter-spacing="9">СВЯЗЬ БЕЗ ЛИШНЕГО ШУМА</text>
        <text x="600" y="552" text-anchor="middle" font-family="Arial" font-size="18" fill="#fff" fill-opacity=".45" letter-spacing="5">VERSION 1.0 · 2026</text>`;
      return { dataUrl: svgAsset(1200, 630, inner), name: 'vinmair-1.0.svg', mime: 'image/svg+xml', width: 1200, height: 630, size: 4800 };
    }
    if (kind === 'nebula') {
      const stars = Array.from({ length: 90 }, (_, i) => `<circle cx="${(i * 149 + 43) % 1200}" cy="${(i * 97 + 19) % 760}" r="${.6 + (i % 4) * .55}" fill="#fff" opacity="${.25 + (i % 6) * .11}"/>`).join('');
      const inner = `
        <defs>
          <radialGradient id="sp" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#05040d"/><stop offset=".7" stop-color="#0f0a29"/><stop offset="1" stop-color="#1b1040"/></radialGradient>
          <radialGradient id="n1" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f472b6" stop-opacity=".95"/><stop offset=".35" stop-color="#a855f7" stop-opacity=".7"/><stop offset=".7" stop-color="#4338ca" stop-opacity=".3"/><stop offset="1" stop-color="#4338ca" stop-opacity="0"/></radialGradient>
          <radialGradient id="n2" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#67e8f9" stop-opacity=".85"/><stop offset=".45" stop-color="#3b82f6" stop-opacity=".45"/><stop offset="1" stop-color="#3b82f6" stop-opacity="0"/></radialGradient>
          <radialGradient id="n3" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fbbf24" stop-opacity=".8"/><stop offset=".5" stop-color="#f97316" stop-opacity=".35"/><stop offset="1" stop-color="#f97316" stop-opacity="0"/></radialGradient>
          <filter id="b"><feGaussianBlur stdDeviation="24"/></filter>
        </defs>
        <rect width="1200" height="760" fill="url(#sp)"/>${stars}
        <ellipse cx="560" cy="360" rx="430" ry="270" fill="url(#n1)" filter="url(#b)" transform="rotate(-24 560 360)"/>
        <ellipse cx="690" cy="430" rx="360" ry="190" fill="url(#n2)" filter="url(#b)" transform="rotate(18 690 430)"/>
        <ellipse cx="470" cy="260" rx="170" ry="120" fill="url(#n3)" filter="url(#b)" opacity=".85"/>
        <ellipse cx="560" cy="380" rx="190" ry="92" fill="#0a0618" opacity=".72" filter="url(#b)" transform="rotate(-24 560 380)"/>
        <circle cx="920" cy="170" r="3.4" fill="#fff"/><circle cx="260" cy="590" r="3" fill="#a5f3fc"/><circle cx="1040" cy="560" r="2.6" fill="#fbcfe8"/>
        <text x="600" y="712" text-anchor="middle" font-family="Arial" font-size="20" fill="#ffffff" fill-opacity=".55" letter-spacing="5">ORION NEBULA · ARTIST VIEW</text>`;
      return { dataUrl: svgAsset(1200, 760, inner), name: 'orion-nebula.svg', mime: 'image/svg+xml', width: 1200, height: 760, size: 5200 };
    }
    return null;
  }

  function createSeedState(profile) {
    const now = Date.now();
    const M = 60000, H = 3600000, D = 86400000;
    const user = {
      id: 'me',
      name: (profile && profile.name) || 'Вадим',
      username: (profile && profile.username) || 'vadim',
      bio: 'Люблю космос, чистые интерфейсы и хорошие шутки.',
      grad: 'violet',
      status: 'В сети'
    };

    const contacts = {
      marina: { id: 'marina', name: 'Марина Ковалёва', username: 'marina.k', avatar: { text: 'М', grad: 'pink' }, online: true, lastSeen: now, bio: 'Продуктовый дизайнер. Люблю кофе, макеты и красивые сетки.' },
      artem: { id: 'artem', name: 'Артём Соколов', username: 'artem.dev', avatar: { text: 'А', grad: 'ocean' }, online: true, lastSeen: now, bio: 'Frontend-разработчик. React, WebRTC и ночные деплои.' },
      kira: { id: 'kira', name: 'Кира Волкова', username: 'kira.film', avatar: { text: 'К', grad: 'violet' }, online: false, lastSeen: now - 22 * M, bio: 'Фотограф. Ловлю свет там, где его нет.' },
      lev: { id: 'lev', name: 'Лев Тихонов', username: 'lev.sound', avatar: { text: 'Л', grad: 'mint' }, online: false, lastSeen: now - 2 * H, bio: 'Музыкант и саунд-дизайнер. Пишу электронику по ночам.' },
      nika: { id: 'nika', name: 'Ника Орлова', username: 'nika.travel', avatar: { text: 'Н', grad: 'sunset' }, online: true, lastSeen: now, bio: 'Путешествия, горы и тысяча фото за поездку.' },
      stas: { id: 'stas', name: 'Стас Морозов', username: 'stas.play', avatar: { text: 'С', grad: 'slate' }, online: false, lastSeen: now - 1 * D, bio: 'Играю, стримлю, собираю механические клавиатуры.' },
      alina: { id: 'alina', name: 'Алина Белова', username: 'alina.draws', avatar: { text: 'А', grad: 'candy' }, online: true, lastSeen: now, bio: 'Иллюстратор. Рисую стикеры и персонажей.' },
      maxim: { id: 'maxim', name: 'Максим Громов', username: 'max.gromov', avatar: { text: 'М', grad: 'emerald' }, online: false, lastSeen: now - 5 * H, bio: 'Продюсер. Собираю команды и запускаю проекты.' },
      vinbot: { id: 'vinbot', name: 'ВинБот', username: 'vinbot', avatar: { emoji: '✦', grad: 'bot' }, online: true, lastSeen: now, bio: 'Официальный помощник VinMair. Отвечает на вопросы о мессенджере.' }
    };

    let seq = 0;
    const nextId = () => 'm' + (++seq);
    function mk(from, ts, type, payload, extra) {
      return Object.assign({ id: nextId(), from, ts: now - ts, type, reactions: {}, status: 'read' }, payload || {}, extra || {});
    }
    function replyToId(messages, backIndex) { return messages[messages.length - 1 - backIndex].id; }

    const chats = {};

    // --- Избранное ---
    {
      const ms = [];
      ms.push(mk('me', 2 * D + 3 * H, 'text', { text: 'Список идей для VinMair:\n1. Стикеры с котами 🐱\n2. Ночные звонки в 3 часа\n3. Каналы с красивыми обложками' }));
      ms.push(mk('me', 2 * D + 2 * H + 40 * M, 'text', { text: 'Не забыть: созвон с командой в пятницу в 18:00. И купить кофе ☕' }));
      chats.saved = { id: 'saved', type: 'saved', title: 'Избранное', username: 'saved', avatar: { emoji: '🔖', grad: 'royal' }, description: 'Заметки, ссылки и сообщения, которые хочется сохранить.', pinned: true, muted: false, unread: 0, messages: ms };
    }

    // --- Марина ---
    {
      const ms = [];
      ms.push(mk('marina', 2 * D + 5 * H, 'call', { call: { direction: 'out', video: false, status: 'answered', duration: 324 } }));
      ms.push(mk('marina', 80 * M, 'text', { text: 'Привет! Посмотрела твой макет главного экрана — выглядит космически 🌌' }, { reactions: { '🔥': ['me'] } }));
      ms.push(mk('me', 76 * M, 'text', { text: 'Привет! Спасибо 😄 Хочу добавить на главную живые звёзды и мягкое свечение.' }));
      ms.push(mk('marina', 74 * M, 'text', { text: 'Да, только не перегружай. И оставь побольше воздуха вокруг карточек.' }));
      ms.push(mk('marina', 58 * M, 'image', { media: imageAsset('mockup_ui'), caption: 'Вот вариант с фиолетово-циановым градиентом. Как тебе?' }));
      ms.push(mk('me', 55 * M, 'text', { text: 'Огонь! Особенно нравятся стикеры и то, как лёг градиент на активный чат.' }, { replyTo: replyToId(ms, 0) }));
      ms.push(mk('marina', 11 * M, 'text', { text: 'Кстати, я собрала новый стикерпак с котиками 🐱 Смотри, какой довольный!' }, { read: false }));
      ms.push(mk('marina', 11 * M - 20000, 'sticker', { stickerId: 'cat-party' }, { read: false }));
      chats.marina = { id: 'marina', type: 'dm', peerId: 'marina', title: contacts.marina.name, username: contacts.marina.username, avatar: contacts.marina.avatar, online: true, lastSeen: now, bio: contacts.marina.bio, pinned: true, muted: false, unread: 2, messages: ms };
    }

    // --- Артём ---
    {
      const ms = [];
      ms.push(mk('artem', 4 * D + 2 * H, 'call', { call: { direction: 'out', video: false, status: 'answered', duration: 125 } }));
      ms.push(mk('artem', 1 * D + 3 * H, 'call', { call: { direction: 'in', video: false, status: 'missed', duration: 0 } }));
      ms.push(mk('artem', 3 * H, 'text', { text: 'Слушай, я прикрутил WebRTC-звонки между вкладками. Работает!' }));
      ms.push(mk('me', 175 * M, 'text', { text: 'Да ладно?! Даже видео передаётся?' }));
      ms.push(mk('artem', 173 * M, 'text', { text: 'Ага. Открой VinMair во второй вкладке и позвони — увидишь. Если вторая вкладка не ответит, включится демо-режим.' }, { reactions: { '🚀': ['me', 'kira'] } }));
      ms.push(mk('me', 170 * M, 'text', { text: 'Проверю. Ты лучший 🙌' }));
      chats.artem = { id: 'artem', type: 'dm', peerId: 'artem', title: contacts.artem.name, username: contacts.artem.username, avatar: contacts.artem.avatar, online: true, lastSeen: now, bio: contacts.artem.bio, pinned: false, muted: false, unread: 0, messages: ms };
    }

    // --- Кира ---
    {
      const ms = [];
      ms.push(mk('kira', 3 * D, 'call', { call: { direction: 'out', video: true, status: 'answered', duration: 490 } }));
      ms.push(mk('me', 5 * H, 'text', { text: 'Кира, привет! Фото с ночной прогулки уже есть?' }));
      ms.push(mk('kira', 4 * H, 'image', { media: imageAsset('night_city'), caption: 'Есть! Вот одно из лучших. Поймала неон в луже 🎇' }));
      ms.push(mk('me', 230 * M, 'text', { text: 'Это просто открытка! Обязательно поставлю на обложку канала.' }));
      ms.push(mk('kira', 26 * M, 'text', { text: 'Кстати, в пятницу идём снимать закат на крыше. Ты с нами?' }, { read: false }));
      chats.kira = { id: 'kira', type: 'dm', peerId: 'kira', title: contacts.kira.name, username: contacts.kira.username, avatar: contacts.kira.avatar, online: false, lastSeen: now - 22 * M, bio: contacts.kira.bio, pinned: false, muted: false, unread: 1, messages: ms };
    }

    // --- Лев ---
    {
      const ms = [];
      ms.push(mk('lev', 2 * D + 4 * H, 'call', { call: { direction: 'in', video: false, status: 'answered', duration: 212 } }));
      ms.push(mk('lev', 1 * D + 2 * H, 'text', { text: 'Скинул трек, который написал под вдохновением от твоего интерфейса. Называется «Orbit».' }));
      ms.push(mk('me', 1 * D + 110 * M, 'text', { text: 'Уже слушаю. Атмосферно, как будто летишь сквозь туманность.' }));
      ms.push(mk('lev', 1 * D + 105 * M, 'text', { text: 'Спасибо! Думаю сделать целый альбом для канала «Музыка для работы».' }));
      chats.lev = { id: 'lev', type: 'dm', peerId: 'lev', title: contacts.lev.name, username: contacts.lev.username, avatar: contacts.lev.avatar, online: false, lastSeen: now - 2 * H, bio: contacts.lev.bio, pinned: false, muted: false, unread: 0, messages: ms };
    }

    // --- ВинБот ---
    {
      const ms = [];
      ms.push(mk('vinbot', 1 * D + 2 * H, 'text', { text: 'Привет! Я ВинБот — твой проводник по VinMair ✦\n\nВот что можно попробовать прямо сейчас:\n• Стикеры — кнопка со смайликом-стикером справа внизу\n• Голосовые — микрофон вместо кнопки отправки\n• Звонки — трубка или камера в шапке личного чата\n\nНапиши «что умеешь?» — расскажу подробнее.' }));
      ms.push(mk('me', 1 * D + 100 * M, 'text', { text: 'Привет! Что умеешь?' }));
      ms.push(mk('vinbot', 1 * D + 99 * M, 'text', { text: 'Отвечаю на вопросы о VinMair, подсказываю горячие клавиши и иногда присылаю стикеры 😉\n\nСпроси: «Какие есть каналы?» или «Как позвонить?»' }, { reactions: { '💜': ['me'] } }));
      chats.vinbot = { id: 'vinbot', type: 'bot', peerId: 'vinbot', title: contacts.vinbot.name, username: contacts.vinbot.username, avatar: contacts.vinbot.avatar, online: true, lastSeen: now, bio: contacts.vinbot.bio, pinned: false, muted: false, unread: 0, messages: ms };
    }

    // --- Группа: Команда VinMair ---
    {
      const ms = [];
      ms.push(mk('artem', 5 * H, 'text', { text: 'Всем привет! Собрал билд 0.9.4: добавил реакции, голосовые и поиск по чату.' }));
      ms.push(mk('marina', 285 * M, 'text', { text: 'Красота! Я обновила иконки и стикеры — можно смотреть.' }, { reactions: { '🔥': ['me', 'artem'] } }));
      ms.push(mk('me', 270 * M, 'text', { text: 'Отлично, сегодня вечером выкатываем. Осталось проверить звонки на мобильном.' }));
      ms.push(mk('lev', 250 * M, 'text', { text: 'Со звуком всё чисто, проверил на трёх парах наушников.' }));
      ms.push(mk('kira', 235 * M, 'text', { text: 'С меня обложки для каналов. Будут к утру 📸' }));
      chats.team = { id: 'team', type: 'group', title: 'Команда VinMair', username: 'vinmair_team', avatar: { emoji: '🛠️', grad: 'royal' }, description: 'Рабочие вопросы, релизы и немного мемов. Здесь всё по-взрослому, но с душой.', members: ['marina', 'artem', 'kira', 'lev', 'me'], pinned: false, muted: false, unread: 0, messages: ms };
    }

    // --- Группа: На выходные ---
    {
      const ms = [];
      ms.push(mk('nika', 6 * H, 'text', { text: 'Народ, в субботу едем на рассвет на гору. Кто со мной?' }));
      ms.push(mk('stas', 5 * H + 40 * M, 'text', { text: 'Я в деле! Только не в шесть утра…' }));
      ms.push(mk('nika', 330 * M, 'text', { text: 'Выезжаем в 5:30, так что да 😎' }));
      ms.push(mk('marina', 2 * H, 'text', { text: 'Я тоже за! Возьму термос и пледы.' }));
      ms.push(mk('nika', 40 * M, 'text', { text: 'Тогда договорились. Сбор у парка, не опаздываем!' }, { read: false }));
      chats.weekend = { id: 'weekend', type: 'group', title: 'На выходные', username: 'weekend_trip', avatar: { emoji: '🏔️', grad: 'sunset' }, description: 'Планируем поездки, походы и вечера без ноутбуков.', members: ['nika', 'stas', 'marina', 'me'], pinned: false, muted: false, unread: 1, messages: ms };
    }

    // --- Каналы ---
    chats.vmnews = {
      id: 'vmnews', type: 'channel', title: 'VinMair News', username: 'vinmair', avatar: { emoji: '✦', grad: 'violet' }, verified: true,
      subscribers: 128400, category: 'Технологии', subscribed: true, pinned: true, muted: false, unread: 2,
      description: 'Официальный канал VinMair: обновления, новые функции и закулисье разработки.',
      messages: [
        mk('vmnews', 1 * D + 4 * H, 'text', { text: 'VinMair 1.0 уже здесь 🚀\n\nЧаты, каналы, звонки, голосовые и стикеры — всё в одном лёгком интерфейсе. Спасибо, что были с нами!', views: 84500 }, { reactions: { '🚀': ['marina', 'artem', 'kira', 'lev', 'nika', 'stas'] } }),
        mk('vmnews', 1 * D + 2 * H, 'image', { media: imageAsset('vm_banner'), caption: 'Новая тёмная тема: меньше лишнего, больше воздуха.', views: 79300 }, { reactions: { '💜': ['marina', 'artem', 'nika', 'alina'] }, read: false }),
        mk('vmnews', 3 * H, 'text', { text: 'Что нового:\n• Звонки прямо из чата\n• 24 новых стикера в трёх паках\n• Поиск по сообщениям\n• 5 акцентных тем\n\nСтавьте 🔥, если уже пробуете!', views: 61200 }, { reactions: { '🔥': ['marina', 'artem', 'kira', 'lev', 'nika', 'stas', 'alina', 'maxim'] }, read: false })
      ]
    };

    chats.cosmos = {
      id: 'cosmos', type: 'channel', title: 'Космос каждый день', username: 'cosmos_daily', avatar: { emoji: '🪐', grad: 'ocean' }, verified: true,
      subscribers: 48200, category: 'Наука', subscribed: true, pinned: false, muted: false, unread: 1,
      description: 'Короткие истории о планетах, звёздах и далёких галактиках. Каждый день — новый горизонт.',
      messages: [
        mk('cosmos', 1 * D + H, 'image', { media: imageAsset('nebula'), caption: 'Туманность Ориона глазами художника: 1 344 световых года от Земли.', views: 18400 }, { reactions: { '🤩': ['me', 'marina', 'lev'], '🪐': ['artem'] } }),
        mk('cosmos', 5 * H, 'text', { text: 'День на Венере длиннее его года: 243 земных суток против 225. А ещё там идут дожди из серной кислоты ☁️', views: 12100 }, { reactions: { '😮': ['artem', 'kira'] }, read: false })
      ]
    };

    chats.design = {
      id: 'design', type: 'channel', title: 'Дизайн и код', username: 'design_code', avatar: { emoji: '◈', grad: 'pink' }, verified: false,
      subscribers: 23700, category: 'Дизайн', subscribed: true, pinned: false, muted: false, unread: 0,
      description: 'Об интерфейсах, типографике и фронтенде — просто и с примерами.',
      messages: [
        mk('design', 1 * D + 7 * H, 'text', { text: 'Правило воздуха: если сомневаетесь, увеличьте отступ в 1,5 раза. Интерфейс сразу начинает дышать.', views: 8300 }),
        mk('design', 7 * H, 'text', { text: 'Тёмная тема — это не «просто инверсия». Держите фон глубже, текст мягче, а акценты ярче. И не забывайте про контраст.', views: 6900 }, { reactions: { '💡': ['me', 'marina'] } })
      ]
    };

    chats.music = {
      id: 'music', type: 'channel', title: 'Музыка для работы', username: 'focus_music', avatar: { emoji: '♪', grad: 'sunset' }, verified: false,
      subscribers: 12400, category: 'Музыка', subscribed: true, pinned: false, muted: true, unread: 0,
      description: 'Плейлисты для кода, текстов и спокойных вечеров.',
      messages: [
        mk('music', 2 * D + 2 * H, 'text', { text: 'Плейлист «Ночной деплой»: 12 треков без слов, чтобы код писался сам.\n\n01. Orbit — Lev Tikhonov\n02. Slow Nebula — Kira & Sound\n03. Deep Focus — Mono Lake', views: 5400 }, { reactions: { '🎧': ['artem', 'lev'] } })
      ]
    };

    chats.cinema = {
      id: 'cinema', type: 'channel', title: 'Кино за 2 минуты', username: 'cinema_2min', avatar: { emoji: '🎬', grad: 'candy' }, verified: false,
      subscribers: 86400, category: 'Развлечения', subscribed: false, pinned: false, muted: false, unread: 0,
      description: 'Без спойлеров и воды: стоит ли смотреть и что взять с собой.',
      messages: [
        mk('cinema', 1 * D + 5 * H, 'text', { text: 'Сегодня в подборке: три фильма о космосе, которые стоит пересмотреть. Первый — «Интерстеллар» — вне конкуренции.', views: 31200 }, { reactions: { '🍿': ['marina', 'stas'] } })
      ]
    };

    chats.sport = {
      id: 'sport', type: 'channel', title: 'Спорт и движение', username: 'move_daily', avatar: { emoji: '⚡', grad: 'emerald' }, verified: false,
      subscribers: 31500, category: 'Спорт', subscribed: false, pinned: false, muted: false, unread: 0,
      description: 'Короткие тренировки, мотивация и полезные привычки.',
      messages: [
        mk('sport', 1 * D + 9 * H, 'text', { text: 'Правило двух минут: если не хочется тренироваться — просто наденьте кроссовки и выйдите на улицу. Дальше тело само попросит движения.', views: 11400 })
      ]
    };

    // помечаем несколько последних сообщений непрочитанными для каналов
    ['vmnews', 'cosmos'].forEach(id => {
      const ch = chats[id];
      let left = ch.unread;
      for (let i = ch.messages.length - 1; i >= 0 && left > 0; i--) {
        if (ch.messages[i].from !== 'me' && !ch.messages[i].call) { ch.messages[i].read = false; left--; }
      }
    });

    return {
      version: 1,
      createdAt: now,
      user,
      contacts,
      chats,
      activeChatId: 'marina',
      settings: { accent: 'violet', wallpaper: 'cosmos', sounds: true, bgAnim: true },
      ui: { nav: 'chats', search: '', filter: 'all', channelCategory: 'all', channelSearch: '', contactSearch: '', callsFilter: 'all', drafts: {}, emojiOpen: false, emojiTab: 'smile', stickerOpen: false, stickerPack: 'mood', recentStickers: ['mood-hi', 'cat-love'], recentEmoji: ['😊', '🔥', '💜'], infoOpen: false, mobileChat: false }
    };
  }

  // ====== ГЕНЕРАТОР ОТВЕТОВ ======
  const PERSONAS = {
    marina: { greet: 'Привет-привет! 😊', lines: ['Звучит отлично! Я только за ✨', 'Хм, интересно. Давай обсудим на созвоне?', 'Класс! Уже представляю, как это будет выглядеть.', 'Согласна на все сто 💜'], sticker: 'mood-love', question: 'Думаю, да! А что ты сам об этом думаешь?' },
    artem: { greet: 'О, привет! На связи 👋', lines: ['Принял, так и сделаем 🚀', 'Работает! Проверил у себя.', 'Звучит как челлендж, мне нравится 😎', 'Да, только давай без костылей)'], sticker: 'mood-ok', question: 'Скорее всего да. Могу проверить и написать?' },
    kira: { greet: 'Привет! Рада тебя слышать 📸', lines: ['Ого, это красиво! ✨', 'Обязательно возьму в кадр.', 'Звучит как идея для нового снимка.', 'Мне нравится, давай!'], sticker: 'space-star', question: 'Думаю, да. А есть референсы?' },
    lev: { greet: 'Привет! 👋', lines: ['Звучит вдохновляюще 🎧', 'Уже слышу, как это звучит!', 'Давай, я за!', 'Класс, добавлю в плейлист настроения.'], sticker: 'mood-ok', question: 'Скорее да, чем нет. Надо попробовать.' },
    nika: { greet: 'Приветик! ✈️', lines: ['Ого, я в деле!', 'Записывай меня!', 'А давай!', 'Звучит как приключение 😄'], sticker: 'space-go', question: 'Конечно да! Когда выдвигаемся?' },
    stas: { greet: 'Хай 👾', lines: ['Норм, погнали', 'Я в деле, но после катки 😅', 'Согласен!', 'Жми старт!'], sticker: 'mood-ok', question: 'Да должно быть. Проверим?' },
    alina: { greet: 'Привет! ✨', lines: ['Ой, как мило!', 'Можно я это нарисую? 🎨', 'Классная идея!', 'Уже вижу стикер с этим :)'], sticker: 'cat-love', question: 'Наверное, да! А как это будет выглядеть?' },
    maxim: { greet: 'Привет! На связи.', lines: ['Хорошая мысль, давай обсудим.', 'Поддерживаю.', 'Записал в план.', 'Отлично, так и сделаем.'], sticker: 'mood-ok', question: 'Думаю, да. Нужно посчитать сроки.' }
  };

  function pickSeeded(arr, seed) { return arr[Math.abs(seed) % arr.length]; }

  function replyFor(chat, lastMsg, state) {
    if (!chat || chat.type === 'saved' || chat.type === 'channel') return null;
    const text = lastMsg.type === 'text' ? (lastMsg.text || '').toLowerCase() : '';
    const seed = (lastMsg.id || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0) + text.length;

    if (chat.type === 'bot') {
      if (lastMsg.type === 'sticker') return { from: 'vinbot', type: 'text', text: 'Классный стикер! 😄 У меня такого нет, но могу подсказать, где найти ещё.', delay: 900 };
      if (lastMsg.type === 'image') return { from: 'vinbot', type: 'text', text: 'Скриншот получил! Если это баг — расскажи, что именно произошло, и я подскажу, куда нажать ✦', delay: 1100 };
      if (lastMsg.type === 'voice') return { from: 'vinbot', type: 'text', text: 'Голосовые я пока не умею слушать, но вижу, что ты освоил микрофон! 🎤', delay: 900 };
      if (/что умеешь|помощь|help|команды/.test(text)) return { from: 'vinbot', type: 'text', text: 'Я умею немногое, но полезное ✦\n\n• Подскажу, что нового в VinMair\n• Расскажу про звонки, стикеры и голосовые\n• Могу прислать стикер, если попросишь\n\nПопробуй спросить: «Какие есть каналы?» или «Как позвонить?»', delay: 1100 };
      if (/канал/.test(text)) return { from: 'vinbot', type: 'text', text: 'В разделе «Каналы» тебя ждут 6 каналов: новости VinMair, космос, дизайн, музыка, кино и спорт. Нажми на иконку 📡 в меню — там можно подписаться на новые.', delay: 1200 };
      if (/звон|позвон|webrtc|видео/.test(text)) return { from: 'vinbot', type: 'text', text: 'Открой личный чат и нажми на трубку или камеру в шапке. Если открыть VinMair во второй вкладке и ответить на звонок, он пойдёт по-настоящему через WebRTC. Если второй вкладки нет — включится демо-режим.', delay: 1300 };
      if (/стикер/.test(text)) return { from: 'vinbot', type: 'sticker', stickerId: 'space-star', delay: 800, then: 'Держи! И загляни в панель стикеров — там 24 штуки в трёх паках 😉' };
      if (/привет|здравств|хай|добрый/.test(text)) return { from: 'vinbot', type: 'text', text: 'Привет! Рад тебя видеть ✦ Чем помочь?', delay: 800 };
      if (/спасибо|благодар/.test(text)) return { from: 'vinbot', type: 'text', text: 'Всегда пожалуйста! ✦', delay: 700 };
      if (/голосов|микрофон/.test(text)) return { from: 'vinbot', type: 'text', text: 'Когда поле ввода пустое, справа появляется микрофон. Нажми — начнётся запись, нажми ещё раз — голосовое отправится в чат. Работает через MediaRecorder.', delay: 1200 };
      if (/поиск/.test(text)) return { from: 'vinbot', type: 'text', text: 'Поиск по чатам и сообщениям — в поле слева. А внутри открытого чата нажми на лупу в шапке: найдём все упоминания и подсветим совпадения.', delay: 1100 };
      return { from: 'vinbot', type: 'text', text: 'Интересный вопрос 🤔 Я пока учусь, но вот что точно пригодится: чаты — слева, каналы — на иконке 📡, звонки — в шапке личного чата. А ещё можно спросить «что умеешь?»', delay: 1100 };
    }

    let from = chat.type === 'group' ? pickSeeded((chat.members || []).filter(id => id !== 'me' && PERSONAS[id]), seed) : chat.peerId;
    if (!from) return null;
    const p = PERSONAS[from] || PERSONAS.marina;
    const delay = 900 + (seed % 7) * 110;

    if (lastMsg.type === 'sticker') return { from, type: seed % 2 ? 'sticker' : 'text', stickerId: p.sticker, text: pickSeeded(['Какой классный стикер 😄', 'Ого, сохранил себе!', 'Ахаха, точно в настроение!', 'Милота 🥰'], seed), delay };
    if (lastMsg.type === 'image') return { from, type: 'text', text: pickSeeded(['Ого, круто выглядит! 🔥', 'Вау, сохранил(а) себе.', 'Красиво! Особенно цвета.', 'Это то, что нужно!'], seed), delay: delay + 250 };
    if (lastMsg.type === 'file') return { from, type: 'text', text: pickSeeded(['Файл получил(а), спасибо! Посмотрю.', 'Скачал(а), гляну вечером 👌', 'Принято! Что-то ещё нужно от меня?'], seed), delay: delay + 150 };
    if (lastMsg.type === 'voice') return { from, type: 'text', text: pickSeeded(['Послушал(а) — голос у тебя что надо 😄', 'Голосовое получил(а), отвечу текстом!', 'Удобно! Я тоже скоро научусь записывать.'], seed), delay };
    if (lastMsg.type === 'call') return { from, type: 'text', text: 'Созвонились отлично! Если что — я снова на связи 📞', delay: 900 };

    if (/привет|здоров|хай|ку\b|добрый (день|вечер|утро)/.test(text)) return { from, type: 'text', text: p.greet, delay };
    if (/как дела|как ты|как жизнь|как настроение/.test(text)) return { from, type: 'text', text: pickSeeded(['Всё отлично, спасибо! Планы грандиозные 😄 А у тебя?', 'Бодро! Кофе, музыка и немного магии ✨ А ты как?', 'Лучше всех! Как раз думал(а) о тебе. Как сам?'], seed), delay };
    if (/спасибо|благодар|спс/.test(text)) return { from, type: 'text', text: pickSeeded(['Всегда пожалуйста! 😊', 'Обращайся! 💜', 'Да не за что!'], seed), delay: 700 };
    if (/пока|до связи|увидимся|спокойной ночи/.test(text)) return { from, type: 'text', text: pickSeeded(['До связи! 👋', 'Спокойной ночи! ✨', 'Увидимся!'], seed), delay: 800 };
    if (/звон|позвон|созвон/.test(text)) return { from, type: 'text', text: 'Давай! Нажми на трубку в шапке чата — проверим звонок. Если я не отвечу, значит, я в другой вкладке 😉', delay: 1200 };
    if (/стикер/.test(text)) return { from, type: 'sticker', stickerId: p.sticker, delay };
    if (/\?$/.test(text.trim())) return { from, type: 'text', text: p.question, delay: delay + 200 };
    if (/люблю|скучаю|ты лучш|обожаю/.test(text)) return { from, type: 'text', text: pickSeeded(['Ой, приятно 🥰 Я тоже!', 'Взаимно! 💜', 'Ты сделал мой день 😊'], seed), delay };
    return { from, type: 'text', text: pickSeeded(p.lines, seed) + (seed % 5 === 0 ? ' 😉' : ''), delay };
  }

  function formatDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  window.VinSeed = { GRADS, ACCENTS, WALLPAPERS, imageAsset, createSeedState, replyFor, formatDuration, PERSONAS };
})();
