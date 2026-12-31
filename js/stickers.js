/* VinMair · стикеры и эмодзи */
(function () {
  'use strict';

  const PACKS = [
    {
      id: 'mood', name: 'Настроение', icon: '💜',
      items: [
        { id: 'mood-hi', label: 'Привет!', emoji: '👋', c1: '#8b5cf6', c2: '#22d3ee' },
        { id: 'mood-ok', label: 'Окей!', emoji: '👌', c1: '#06b6d4', c2: '#3b82f6' },
        { id: 'mood-thanks', label: 'Спасибо!', emoji: '🙏', c1: '#ec4899', c2: '#fb923c' },
        { id: 'mood-love', label: 'Нравится!', emoji: '😍', c1: '#f43f5e', c2: '#ec4899' },
        { id: 'mood-laugh', label: 'Ахаха!', emoji: '😂', c1: '#f59e0b', c2: '#f43f5e' },
        { id: 'mood-wow', label: 'Вау!', emoji: '🤯', c1: '#8b5cf6', c2: '#ec4899' },
        { id: 'mood-sad', label: 'Ну почему…', emoji: '🥺', c1: '#64748b', c2: '#8b5cf6' },
        { id: 'mood-bye', label: 'Пока!', emoji: '🫡', c1: '#6366f1', c2: '#0ea5e9' }
      ]
    },
    {
      id: 'space', name: 'Космос', icon: '🚀',
      items: [
        { id: 'space-go', label: 'Погнали!', emoji: '🚀', c1: '#7c3aed', c2: '#f43f5e' },
        { id: 'space-planet', label: 'Космос', emoji: '🪐', c1: '#312e81', c2: '#06b6d4' },
        { id: 'space-alien', label: 'Мы не одни', emoji: '👽', c1: '#22c55e', c2: '#06b6d4' },
        { id: 'space-star', label: 'Сияй!', emoji: '🌟', c1: '#f59e0b', c2: '#ec4899' },
        { id: 'space-moon', label: 'Тихая ночь', emoji: '🌙', c1: '#4f46e5', c2: '#0f172a' },
        { id: 'space-comet', label: 'Быстрее света', emoji: '☄️', c1: '#f97316', c2: '#7c3aed' },
        { id: 'space-astro', label: 'На связи', emoji: '🧑‍🚀', c1: '#0ea5e9', c2: '#8b5cf6' },
        { id: 'space-hole', label: 'Глубина', emoji: '🕳️', c1: '#1f2937', c2: '#7c3aed' }
      ]
    },
    {
      id: 'cats', name: 'Котики', icon: '🐱',
      items: [
        { id: 'cat-wave', label: 'Мяу!', emoji: '🐱', c1: '#fb923c', c2: '#f472b6' },
        { id: 'cat-sleep', label: 'Сплю…', emoji: '😸', c1: '#a78bfa', c2: '#60a5fa' },
        { id: 'cat-love', label: 'Люблю', emoji: '😻', c1: '#f472b6', c2: '#fb7185' },
        { id: 'cat-food', label: 'Ням-ням', emoji: '😋', c1: '#f59e0b', c2: '#84cc16' },
        { id: 'cat-angry', label: 'Не зли', emoji: '😾', c1: '#ef4444', c2: '#f97316' },
        { id: 'cat-cry', label: 'Грустим', emoji: '😿', c1: '#64748b', c2: '#3b82f6' },
        { id: 'cat-party', label: 'Праздник!', emoji: '😹', c1: '#a855f7', c2: '#f59e0b' },
        { id: 'cat-think', label: 'Хм…', emoji: '🐈', c1: '#14b8a6', c2: '#6366f1' }
      ]
    }
  ];

  const ALL = {};
  PACKS.forEach(p => p.items.forEach(s => { ALL[s.id] = Object.assign({ pack: p.id, packName: p.name }, s); }));

  function escapeXml(str) {
    return String(str).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  }

  function spark(x, y, s, opacity) {
    return `<path d="M0 -7 L1.9 -1.9 L7 0 L1.9 1.9 L0 7 L-1.9 1.9 L-7 0 L-1.9 -1.9 Z" transform="translate(${x} ${y}) scale(${s})" fill="#ffffff" opacity="${opacity}"/>`;
  }

  function svg(id, cls) {
    const s = ALL[id] || ALL['mood-hi'];
    const label = escapeXml(s.label);
    const fs = s.label.length > 11 ? 9.6 : s.label.length > 8 ? 10.8 : 12;
    const pillW = Math.min(156, Math.round(s.label.length * fs * 0.68 + 28));
    const pillX = (200 - pillW) / 2;
    const emojiSize = Array.from(s.emoji).length > 2 ? 56 : 76;
    return `<svg class="sticker-svg ${cls || ''}" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}">` +
      `<defs>` +
      `<linearGradient id="vm-g-${s.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s.c1}"/><stop offset="1" stop-color="${s.c2}"/></linearGradient>` +
      `<radialGradient id="vm-s-${s.id}" cx=".28" cy=".18" r=".8"><stop offset="0" stop-color="#ffffff" stop-opacity=".5"/><stop offset=".55" stop-color="#ffffff" stop-opacity=".06"/><stop offset="1" stop-color="#000000" stop-opacity=".12"/></radialGradient>` +
      `<filter id="vm-f-${s.id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#000000" flood-opacity=".38"/></filter>` +
      `</defs>` +
      `<g filter="url(#vm-f-${s.id})"><g transform="rotate(-3 100 100)">` +
      `<rect x="15" y="15" width="170" height="170" rx="54" fill="url(#vm-g-${s.id})" stroke="rgba(255,255,255,.4)" stroke-width="2"/>` +
      `<rect x="15" y="15" width="170" height="170" rx="54" fill="url(#vm-s-${s.id})"/>` +
      `<circle cx="162" cy="45" r="24" fill="rgba(255,255,255,.12)"/><circle cx="38" cy="152" r="27" fill="rgba(0,0,0,.13)"/>` +
      `<circle cx="46" cy="55" r="5" fill="rgba(255,255,255,.25)"/>` +
      spark(164, 69, 1.05, .85) + spark(42, 106, .72, .6) + spark(142, 128, .55, .5) +
      `<text x="100" y="92" font-size="${emojiSize}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif">${s.emoji}</text>` +
      `<rect x="${pillX}" y="148" width="${pillW}" height="29" rx="14.5" fill="rgba(6,5,17,.64)" stroke="rgba(255,255,255,.2)" stroke-width="1"/>` +
      `<text x="100" y="163" text-anchor="middle" dominant-baseline="middle" font-family="Unbounded, Inter, Arial, sans-serif" font-size="${fs}" font-weight="700" fill="#ffffff" letter-spacing="-.1">${label}</text>` +
      `</g></g>` +
      spark(174, 30, 1.25, .95) + spark(86, 22, .55, .7) +
      `</svg>`;
  }

  const EMOJI_GROUPS = [
    { id: 'smile', icon: '😀', name: 'Смайлы', items: '😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 🙃 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🥴 🤥 🤫 🤔 🤠 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🥳 😵 😎 🤓 🧐 😕 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👾 🤖'.split(' ') },
    { id: 'gestures', icon: '👍', name: 'Жесты', items: '👋 🤚 🖐️ ✋ 🖖 👌 🙋 🤏 ✌️ 🤞 🙆 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 💁 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🤷 🙇 👤 👥 🧠 👀 👁️ 👄 🦷 🦴 👃'.split(' ') },
    { id: 'emotions', icon: '💜', name: 'Чувства', items: '💜 💙 💚 💛 🧡 ❤️ 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 ✨ 🌟 ⭐ 🔥 💥 💫 💦 💨 🎉 🎊 🎈 🎁 🏆 👑 💎 🔮 🎀 🎯 ⚡ 🌈 ☀️ 🌙'.split(' ') },
    { id: 'animals', icon: '🐱', name: 'Животные', items: '🐱 🐶 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦄 🐝 🦋 🐢 🐙 🦕 🦖 🐳 🐬 🦈 🐊 🐘 🦒 🦓 🐆 🐺 🦉 🦇 🐿️ 🦔 🌸 🌺 🌻 🌷 🌹 🍀'.split(' ') },
    { id: 'food', icon: '🍕', name: 'Еда', items: '🍕 🍔 🍟 🌭 🍿 🥗 🍣 🍜 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🥑 🍓 🍒 🍉 🍊 🍋 🥝 🍇 🍎 🥞 🧇 🥐 🥖 🧀 🥚 🍳 ☕ 🍵 🥤 🍶 🍺 🥂 🍷 🍸 🍹'.split(' ') },
    { id: 'symbols', icon: '⚡', name: 'Символы', items: '✅ ❌ ⚡ 💯 🔔 🔕 🎵 🎶 🎧 📌 📎 🔗 💡 🚀 🛸 🪐 🌙 ☀️ ⛅ 🌊 🍀 🎯 🎮 🕹️ 🎲 🧩 ♟️ 📷 🎬 📚 ✏️ 💻 📱 ⌚ 🎨 🎭 🎪 🏀 ⚽ 🏆 🥇 🎁 🎈'.split(' ') }
  ];

  window.VinStickers = {
    packs: PACKS,
    all: ALL,
    svg,
    emojiGroups: EMOJI_GROUPS,
    find(id) { return ALL[id] || ALL['mood-hi']; }
  };
})();
