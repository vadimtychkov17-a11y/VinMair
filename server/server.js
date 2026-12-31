#!/usr/bin/env node
'use strict';
/*
 * VinMair · server.js
 * Настоящий сервер мессенджера: HTTP API + WebSocket (real-time) + файловая база.
 * Без внешних зависимостей — нужен только Node.js 18+.
 *
 * Запуск:  node server/server.js   (или npm start в папке server)
 * Порт:    PORT (по умолчанию 3000)
 * База:    server/data/db.json (путь можно задать через VINMAIR_DATA_DIR)
 *
 * Облачное хранилище (для бесплатных хостингов вроде Render, где диск стирается):
 *   VINMAIR_REDIS_URL   — REST-адрес базы Upstash Redis (https://xxx.upstash.io)
 *   VINMAIR_REDIS_TOKEN — токен Upstash
 *   (также понимаются стандартные имена UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)
 *   Если обе переменные заданы, база целиком (сжатая gzip) хранится в Redis под ключом
 *   VINMAIR_REDIS_KEY (по умолчанию vinmair:db), а локальный файл не используется.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.VINMAIR_DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const REDIS_URL = String(process.env.VINMAIR_REDIS_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
const REDIS_TOKEN = String(process.env.VINMAIR_REDIS_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const REDIS_KEY = String(process.env.VINMAIR_REDIS_KEY || 'vinmair:db').trim() || 'vinmair:db';
const REMOTE = !!(REDIS_URL && REDIS_TOKEN);
const REMOTE_SAVE_DEBOUNCE = Math.max(200, Number(process.env.VINMAIR_REMOTE_SAVE_MS || 1200));
const REMOTE_MAX_BYTES = 9.5 * 1024 * 1024; // у бесплатного Upstash лимит 10 МБ на запрос
const RATE_LIMIT = Math.max(1, Number(process.env.VINMAIR_RATE_LIMIT || 120)); // сообщений в минуту на пользователя
// В облачном режиме (Upstash) запас медиа меньше: вся база должна влезать в один запрос SET (лимит 10 МБ).
const MEDIA_QUOTA_MB = Number(process.env.VINMAIR_MEDIA_QUOTA_MB || (REMOTE ? 6 : 50));
const MEDIA_QUOTA = Math.max(1, MEDIA_QUOTA_MB) * 1024 * 1024;
const MAX_BODY = 5 * 1024 * 1024;
const MAX_MEDIA_CHARS = 2400000;
const MAX_WS_PAYLOAD = 512 * 1024;
const SESSION_TTL = 30 * 24 * 3600 * 1000;
const ALLOWED_GRADS = ['violet', 'pink', 'ocean', 'sunset', 'mint', 'slate', 'candy', 'emerald', 'royal'];
const ALLOWED_ACCENTS = ['violet', 'cyan', 'pink', 'emerald', 'sunset'];
const ALLOWED_WALLPAPERS = ['cosmos', 'aurora', 'abyss', 'pure'];
const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;
const NAME_RE = /^.{2,30}$/u;

// ---------- вспомогательные данные из клиентского data.js (генератор SVG-картинок для каналов) ----------
let VinSeed = null;
try {
  if (!global.window) global.window = {};
  require(path.join(ROOT, 'js', 'data.js'));
  VinSeed = global.window.VinSeed;
} catch (e) { console.warn('[VinMair] data.js helper недоступен:', e.message); }

// =====================================================================
//  БАЗА ДАННЫХ
// =====================================================================
function defaultSettings() { return { accent: 'violet', wallpaper: 'cosmos', sounds: true, bgAnim: true }; }
function defPrefs(pinned) { return { pinned: !!pinned, muted: false, unread: 0, lastReadTs: 0 }; }
function newId(prefix, bytes) { return prefix + crypto.randomBytes(bytes || 6).toString('hex'); }

let db = null;
let saveTimer = 0;

function dbShapeOk(d) {
  if (d && typeof d === 'object' && d.users && d.chats) {
    d.sessions = d.sessions || {};
    d.prefs = d.prefs || {};
    return true;
  }
  return false;
}

// --- локальный файл (обычный запуск на своём компьютере / VPS) ---
function loadDbLocal() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const d = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (dbShapeOk(d)) return d;
    }
  } catch (e) { console.error('[VinMair] Не удалось прочитать базу, создаю новую:', e.message); }
  const fresh = seedDb();
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(DB_FILE, JSON.stringify(fresh)); } catch (e) { console.error(e.message); }
  return fresh;
}

function saveDb() {
  if (REMOTE) {
    remoteDirty = true;
    if (!remoteTimer && !remoteInFlight) scheduleRemoteSave(remoteFailStreak ? remoteRetryDelay : REMOTE_SAVE_DEBOUNCE);
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDb, 120);
}
function flushDb() {
  clearTimeout(saveTimer);
  if (!db || REMOTE) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) { console.error('[VinMair] Ошибка сохранения базы:', e.message); }
}

// --- удалённое хранилище: Upstash Redis по REST (чтобы данные переживали
//     перезапуски бесплатного хостинга с эфемерным диском, например Render) ---
let remoteDirty = false;
let remoteInFlight = null;
let remoteTimer = 0;
let remoteRetryDelay = 0;
let remoteFailStreak = 0;

function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

async function redisCmd(args, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 10000);
  try {
    const r = await fetch(REDIS_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: ctrl.signal
    });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) {}
    if (!r.ok) throw new Error('HTTP ' + r.status + (data && data.error ? ': ' + data.error : ''));
    if (data && data.error) throw new Error(String(data.error));
    return data ? data.result : null;
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('таймаут запроса к Upstash');
    throw e;
  } finally { clearTimeout(timer); }
}

function encodeDb(obj) {
  return zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 6 }).toString('base64');
}
function decodeDb(str) {
  return JSON.parse(zlib.gunzipSync(Buffer.from(String(str), 'base64')).toString('utf8'));
}

async function loadDbRemote() {
  let lastErr = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt) await sleep(Math.min(4000, 500 * Math.pow(2, attempt - 1)));
    let raw;
    try { raw = await redisCmd(['GET', REDIS_KEY], 12000); }
    catch (e) {
      lastErr = e;
      console.error('[VinMair] Upstash Redis (чтение), попытка ' + (attempt + 1) + '/6:', e.message);
      continue;
    }
    if (raw == null) {
      // ключа ещё нет — это первый запуск: создаём начальную базу и сразу сохраняем
      const fresh = seedDb();
      try {
        await redisCmd(['SET', REDIS_KEY, encodeDb(fresh)], 20000);
        console.log('[VinMair] База создана заново и сохранена в Upstash Redis (' + REDIS_KEY + ')');
        return fresh;
      } catch (e) {
        lastErr = e;
        console.error('[VinMair] Upstash Redis (запись начальной базы), попытка ' + (attempt + 1) + '/6:', e.message);
        continue;
      }
    }
    try {
      const d = decodeDb(raw);
      if (!dbShapeOk(d)) throw new Error('неверная структура базы');
      console.log('[VinMair] База загружена из Upstash Redis (' + REDIS_KEY + ')');
      return d;
    } catch (e) {
      // чужой или повреждённый ключ — не затираем его молча
      throw new Error('Ключ ' + REDIS_KEY + ' в Upstash Redis содержит не базу VinMair: ' + e.message);
    }
  }
  throw new Error('Upstash Redis недоступен: ' + (lastErr && lastErr.message));
}

function scheduleRemoteSave(delay) {
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(function () { remoteTimer = 0; pushRemote(); }, Math.max(0, delay));
}

function pushRemote() {
  if (!REMOTE || !db) return Promise.resolve();
  if (remoteInFlight) { remoteDirty = true; return remoteInFlight; }
  remoteDirty = false;
  remoteInFlight = (async function () {
    try {
      const payload = encodeDb(db);
      const bytes = Buffer.byteLength(payload, 'utf8');
      if (bytes > REMOTE_MAX_BYTES) console.warn('[VinMair] База VinMair занимает ' + Math.round(bytes / 1024) + ' КБ — близко к лимиту запроса Upstash (10 МБ)');
      await redisCmd(['SET', REDIS_KEY, payload], 25000);
      remoteFailStreak = 0; remoteRetryDelay = 0;
    } catch (e) {
      remoteDirty = true;
      remoteFailStreak++;
      remoteRetryDelay = Math.min(15000, 1500 * Math.pow(2, Math.min(4, remoteFailStreak - 1)));
      console.error('[VinMair] Не удалось сохранить базу в Upstash Redis (' + e.message + '). Повтор через ' + Math.round(remoteRetryDelay / 1000) + ' с');
    } finally {
      remoteInFlight = null;
      if (remoteDirty) scheduleRemoteSave(remoteFailStreak ? remoteRetryDelay : REMOTE_SAVE_DEBOUNCE);
    }
  })();
  return remoteInFlight;
}

// сохранить всё, что ещё не ушло в Redis (при остановке сервера)
async function flushRemoteNow(maxWaitMs) {
  if (!REMOTE || !db) return;
  clearTimeout(remoteTimer); remoteTimer = 0;
  const work = (async function () {
    if (remoteInFlight) { try { await remoteInFlight; } catch (e) {} }
    if (remoteDirty) {
      remoteDirty = false;
      try { await redisCmd(['SET', REDIS_KEY, encodeDb(db)], 5000); remoteFailStreak = 0; remoteRetryDelay = 0; }
      catch (e) { remoteDirty = true; console.error('[VinMair] Не удалось сохранить базу при остановке:', e.message); }
    }
  })();
  await Promise.race([work, sleep(maxWaitMs || 6000)]);
}

async function initDb() {
  if (REMOTE) db = await loadDbRemote();
  else db = loadDbLocal();
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), String(salt), 64).toString('hex');
}
function verifyPassword(user, password) {
  if (!user || !user.hash || !user.salt) return false;
  try {
    const a = Buffer.from(hashPassword(password, user.salt), 'hex');
    const b = Buffer.from(user.hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (e) { return false; }
}

function seedDb() {
  const now = Date.now();
  const M = 60000, H = 3600000, D = 86400000;
  const d = { version: 1, createdAt: now, users: {}, chats: {}, sessions: {}, prefs: {} };

  d.users.system = { id: 'system', name: 'VinMair', username: 'vinmair_system', bio: 'Официальные каналы VinMair', grad: 'violet', isSystem: true, createdAt: now, lastSeen: now, settings: defaultSettings() };
  d.users.vinbot = { id: 'vinbot', name: 'ВинБот', username: 'vinbot', bio: 'Официальный помощник VinMair. Отвечает на вопросы о мессенджере.', grad: 'bot', isBot: true, createdAt: now, lastSeen: now, settings: defaultSettings() };

  // Демо-собеседники — настоящие аккаунты. В любой из них можно войти (пароль vinmair)
  // с другого браузера или устройства и переписываться/созваниваться по-настоящему.
  const demoPeople = [
    ['marina', 'Марина Ковалёва', 'marina.k', 'pink', 'Продуктовый дизайнер. Люблю кофе, макеты и красивые сетки.'],
    ['artem', 'Артём Соколов', 'artem.dev', 'ocean', 'Frontend-разработчик. React, WebRTC и ночные деплои.'],
    ['kira', 'Кира Волкова', 'kira.film', 'violet', 'Фотограф. Ловлю свет там, где его нет.'],
    ['lev', 'Лев Тихонов', 'lev.sound', 'mint', 'Музыкант и саунд-дизайнер. Пишу электронику по ночам.'],
    ['nika', 'Ника Орлова', 'nika.travel', 'sunset', 'Путешествия, горы и тысяча фото за поездку.'],
    ['stas', 'Стас Морозов', 'stas.play', 'slate', 'Играю, стримлю, собираю механические клавиатуры.'],
    ['alina', 'Алина Белова', 'alina.draws', 'candy', 'Иллюстратор. Рисую стикеры и персонажей.'],
    ['maxim', 'Максим Громов', 'max.gromov', 'emerald', 'Продюсер. Собираю команды и запускаю проекты.']
  ];
  demoPeople.forEach(([id, name, username, grad, bio], i) => {
    const salt = crypto.randomBytes(16).toString('hex');
    d.users[id] = { id: id, name: name, username: username, bio: bio, grad: grad, salt: salt, hash: hashPassword('vinmair', salt), demo: true, createdAt: now - 30 * D, lastSeen: now - (i + 1) * 3600000, settings: defaultSettings() };
  });

  const img = k => { try { return VinSeed ? VinSeed.imageAsset(k) : null; } catch (e) { return null; } };

  function addChannel(def) {
    const msgs = def.posts.map((p, i) => {
      const m = { id: 'seed_' + def.id + '_' + i, from: 'system', ts: now - p.ago, type: p.type || 'text', reactions: p.reactions || {}, edited: false };
      if (p.text) m.text = p.text;
      if (p.media) m.media = p.media;
      if (p.caption) m.caption = p.caption;
      if (p.views) m.views = p.views;
      return m;
    });
    d.chats[def.id] = {
      id: def.id, type: 'channel', title: def.title, username: def.username,
      avatar: def.avatar, verified: !!def.verified, description: def.description, category: def.category,
      ownerId: 'system', members: [], baseSubscribers: def.baseSubscribers || 0, createdAt: now - 30 * D,
      messages: msgs
    };
  }

  addChannel({
    id: 'vmnews', title: 'VinMair News', username: 'vinmair', avatar: { emoji: '✦', grad: 'violet' }, verified: true,
    description: 'Официальный канал VinMair: обновления, новые функции и закулисье разработки.',
    category: 'Технологии', baseSubscribers: 128400,
    posts: [
      { ago: 1 * D + 4 * H, text: 'VinMair 2.0 уже здесь 🚀\n\nТеперь это настоящий мессенджер: регистрация, личные диалоги, группы, каналы и звонки между устройствами. Сервер работает на вашем Node.js, а переписка хранится в базе на сервере.', views: 84500, reactions: { '🚀': ['seed1', 'seed2', 'seed3', 'seed4', 'seed5', 'seed6'] } },
      { ago: 1 * D + 2 * H, type: 'image', media: img('vm_banner'), caption: 'Новая тёмная тема: меньше лишнего, больше воздуха.', views: 79300, reactions: { '💜': ['seed2', 'seed3', 'seed4', 'seed5'] } },
      { ago: 3 * H, text: 'Что нового:\n• Настоящие аккаунты и обмен сообщениями\n• Группы и каналы с подписчиками\n• Звонки через WebSocket-сигналинг\n• Стикеры, голосовые, реакции и поиск\n\nСтавьте 🔥, если уже пробуете!', views: 61200, reactions: { '🔥': ['seed1', 'seed2', 'seed3', 'seed4', 'seed5', 'seed6', 'seed7', 'seed8'] } }
    ]
  });
  addChannel({
    id: 'cosmos', title: 'Космос каждый день', username: 'cosmos_daily', avatar: { emoji: '🪐', grad: 'ocean' }, verified: true,
    description: 'Короткие истории о планетах, звёздах и далёких галактиках. Каждый день — новый горизонт.',
    category: 'Наука', baseSubscribers: 48200,
    posts: [
      { ago: 1 * D + H, type: 'image', media: img('nebula'), caption: 'Туманность Ориона глазами художника: 1 344 световых года от Земли.', views: 18400, reactions: { '🤩': ['seed1', 'seed2', 'seed3'], '🪐': ['seed4'] } },
      { ago: 5 * H, text: 'День на Венере длиннее его года: 243 земных суток против 225. А ещё там идут дожди из серной кислоты ☁️', views: 12100, reactions: { '😮': ['seed1', 'seed5'] } }
    ]
  });
  addChannel({
    id: 'design', title: 'Дизайн и код', username: 'design_code', avatar: { emoji: '◈', grad: 'pink' }, verified: false,
    description: 'Об интерфейсах, типографике и фронтенде — просто и с примерами.',
    category: 'Дизайн', baseSubscribers: 23700,
    posts: [
      { ago: 1 * D + 7 * H, text: 'Правило воздуха: если сомневаетесь, увеличьте отступ в 1,5 раза. Интерфейс сразу начинает дышать.', views: 8300 },
      { ago: 7 * H, text: 'Тёмная тема — это не «просто инверсия». Держите фон глубже, текст мягче, а акценты ярче. И не забывайте про контраст.', views: 6900, reactions: { '💡': ['seed1', 'seed2'] } }
    ]
  });
  addChannel({
    id: 'music', title: 'Музыка для работы', username: 'focus_music', avatar: { emoji: '♪', grad: 'sunset' }, verified: false,
    description: 'Плейлисты для кода, текстов и спокойных вечеров.',
    category: 'Музыка', baseSubscribers: 12400,
    posts: [
      { ago: 2 * D + 2 * H, text: 'Плейлист «Ночной деплой»: 12 треков без слов, чтобы код писался сам.\n\n01. Orbit — Lev Tikhonov\n02. Slow Nebula — Kira & Sound\n03. Deep Focus — Mono Lake', views: 5400, reactions: { '🎧': ['seed3', 'seed4'] } }
    ]
  });
  addChannel({
    id: 'cinema', title: 'Кино за 2 минуты', username: 'cinema_2min', avatar: { emoji: '🎬', grad: 'candy' }, verified: false,
    description: 'Без спойлеров и воды: стоит ли смотреть и что взять с собой.',
    category: 'Развлечения', baseSubscribers: 86400,
    posts: [
      { ago: 1 * D + 5 * H, text: 'Сегодня в подборке: три фильма о космосе, которые стоит пересмотреть. Первый — «Интерстеллар» — вне конкуренции.', views: 31200, reactions: { '🍿': ['seed2', 'seed6'] } }
    ]
  });
  addChannel({
    id: 'sport', title: 'Спорт и движение', username: 'move_daily', avatar: { emoji: '⚡', grad: 'emerald' }, verified: false,
    description: 'Короткие тренировки, мотивация и полезные привычки.',
    category: 'Спорт', baseSubscribers: 31500,
    posts: [
      { ago: 1 * D + 9 * H, text: 'Правило двух минут: если не хочется тренироваться — просто наденьте кроссовки и выйдите на улицу. Дальше тело само попросит движения.', views: 11400 }
    ]
  });

  return d;
}

// =====================================================================
//  ПРЕДСТАВЛЕНИЕ ДАННЫХ ДЛЯ КЛИЕНТА
// =====================================================================
function isOnline(userId) { return onlineUsers.has(userId) || !!(db.users[userId] && db.users[userId].isBot); }
function avatarOf(u) {
  if (!u) return { text: '?', grad: 'violet' };
  if (u.isBot) return { emoji: '✦', grad: 'bot' };
  return { text: (String(u.name || '?').trim().charAt(0) || '?').toUpperCase(), grad: u.grad || 'violet' };
}
function publicContact(u) {
  return { id: u.id, name: u.name, username: u.username, bio: u.bio || '', avatar: avatarOf(u), online: isOnline(u.id), lastSeen: u.lastSeen || 0, grad: u.grad || 'violet' };
}
function ensurePrefs(userId) { if (!db.prefs[userId]) db.prefs[userId] = {}; return db.prefs[userId]; }
function chatPref(chat, userId, create) {
  const p = ensurePrefs(userId);
  if (!p[chat.id]) {
    if (!create) return defPrefs(chat.type === 'saved');
    p[chat.id] = defPrefs(chat.type === 'saved');
  }
  return p[chat.id];
}
function subscribersOf(chat) { return (chat.baseSubscribers || 0) + chat.members.length; }

function flipDirection(call) {
  const c = Object.assign({}, call);
  c.direction = c.direction === 'out' ? 'in' : 'out';
  return c;
}
function mapMessage(m, chat, recipientId) {
  const out = { id: m.id, from: m.from === recipientId ? 'me' : m.from, ts: m.ts, type: m.type, reactions: {}, status: 'sent' };
  if (m.text != null) out.text = m.text;
  if (m.stickerId) out.stickerId = m.stickerId;
  if (m.media) out.media = m.media;
  if (m.caption) out.caption = m.caption;
  if (m.replyTo) out.replyTo = m.replyTo;
  if (m.fwdFrom) out.fwdFrom = m.fwdFrom;
  if (m.edited) out.edited = true;
  if (m.views != null) out.views = m.views;
  // Звонок хранится с точки зрения звонящего (direction:'out'). У собеседника направление обратное.
  if (m.call) out.call = m.from === recipientId ? Object.assign({}, m.call) : flipDirection(m.call);
  if (m.reactions) {
    Object.keys(m.reactions).forEach(e => {
      const arr = (m.reactions[e] || []).filter(Boolean);
      if (arr.length) out.reactions[e] = arr.map(id => id === recipientId ? 'me' : id);
    });
  }
  return out;
}
function mapMessages(chat, recipientId) { return (chat.messages || []).map(m => mapMessage(m, chat, recipientId)); }

/** Полное представление чата для конкретного пользователя (в форме, которую ждёт клиент). */
function chatView(chat, userId) {
  const isMember = chat.members.indexOf(userId) >= 0;
  if (!isMember) {
    // Каталог каналов: посторонним отдаём канал в режиме предпросмотра (subscribed:false)
    if (chat.type !== 'channel') return null;
    return {
      id: chat.id, type: 'channel', title: chat.title, username: chat.username, avatar: chat.avatar,
      verified: !!chat.verified, description: chat.description || '', category: chat.category || 'Другое',
      subscribers: subscribersOf(chat), subscribed: false, owner: chat.ownerId === userId ? 'me' : null,
      pinned: false, muted: false, unread: 0, messages: mapMessages(chat, userId)
    };
  }
  const prefs = chatPref(chat, userId, true);
  const base = {
    id: chat.id, type: chat.type, title: chat.title || '', username: chat.username || '', avatar: chat.avatar || { text: '?', grad: 'violet' },
    pinned: !!prefs.pinned, muted: !!prefs.muted, unread: prefs.unread || 0, messages: mapMessages(chat, userId)
  };
  if (chat.type === 'dm' || chat.type === 'bot') {
    const peerId = chat.members.find(id => id !== userId) || userId;
    const peer = db.users[peerId] || { id: peerId, name: chat.title || 'Собеседник', username: '', grad: 'violet' };
    return Object.assign(base, {
      type: peer.isBot ? 'bot' : 'dm', peerId: peerId, title: peer.name, username: peer.username || '',
      avatar: avatarOf(peer), online: isOnline(peer.id), lastSeen: peer.lastSeen || 0, bio: peer.bio || ''
    });
  }
  if (chat.type === 'saved') {
    return Object.assign(base, { type: 'saved', title: 'Избранное', username: 'saved', avatar: { emoji: '🔖', grad: 'royal' }, description: 'Заметки, ссылки и сообщения, которые хочется сохранить.' });
  }
  if (chat.type === 'group') {
    return Object.assign(base, {
      type: 'group', title: chat.title, username: chat.username || '', avatar: chat.avatar, description: chat.description || '',
      members: chat.members.map(id => id === userId ? 'me' : id), owner: chat.ownerId === userId ? 'me' : chat.ownerId
    });
  }
  // channel (участник = подписчик)
  return Object.assign(base, {
    type: 'channel', verified: !!chat.verified, description: chat.description || '', category: chat.category || 'Другое',
    subscribers: subscribersOf(chat), subscribed: true, owner: chat.ownerId === userId ? 'me' : null
  });
}

function buildState(userId) {
  const me = db.users[userId];
  if (!me) return null;
  const contacts = {};
  Object.values(db.users).forEach(u => {
    if (u.id === userId || u.isSystem) return;
    contacts[u.id] = publicContact(u);
  });
  const chats = {};
  Object.values(db.chats).forEach(chat => {
    if (chat.type === 'channel') {
      const v = chatView(chat, userId);
      if (v) chats[chat.id] = v;
    } else if (chat.members.indexOf(userId) >= 0) {
      const v = chatView(chat, userId);
      if (v) chats[chat.id] = v;
    }
  });
  return {
    user: { id: 'me', uid: userId, name: me.name, username: me.username, bio: me.bio || '', grad: me.grad || 'violet' },
    contacts: contacts, chats: chats, activeChatId: null, settings: Object.assign(defaultSettings(), me.settings || {})
  };
}

// =====================================================================
//  ПОЛЬЗОВАТЕЛИ, СЕССИИ, ЧАТЫ
// =====================================================================
function findUserByUsername(username) {
  const un = String(username || '').toLowerCase();
  return Object.values(db.users).find(u => u.username === un) || null;
}
function usernameTaken(username) {
  const un = String(username || '').toLowerCase();
  if (Object.values(db.users).some(u => u.username === un)) return true;
  return Object.values(db.chats).some(c => c.type === 'channel' && c.username === un);
}
function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: userId, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL };
  // заодно чистим просроченные
  Object.keys(db.sessions).forEach(t => { if (db.sessions[t].expiresAt < Date.now()) delete db.sessions[t]; });
  saveDb();
  return token;
}
function userByToken(token) {
  if (!token) return null;
  const s = db.sessions[token];
  if (!s) return null;
  if (s.expiresAt < Date.now()) { delete db.sessions[token]; saveDb(); return null; }
  return db.users[s.userId] || null;
}
function dmId(a, b) { return 'dm:' + [a, b].sort().join(':'); }
function savedId(userId) { return 'saved:' + userId; }

function ensureDm(a, b) {
  const id = dmId(a, b);
  if (db.chats[id]) return db.chats[id];
  const ua = db.users[a], ub = db.users[b];
  if (!ua || !ub) return null;
  const chat = { id: id, type: 'dm', title: ub.name, username: '', avatar: null, ownerId: null, members: [a, b], createdAt: Date.now(), messages: [] };
  db.chats[id] = chat;
  chatPref(chat, a, true); chatPref(chat, b, true);
  return chat;
}

function createUserAccount(name, username, password) {
  const now = Date.now();
  const id = newId('u', 6);
  const salt = crypto.randomBytes(16).toString('hex');
  const grads = ['violet', 'ocean', 'pink', 'mint', 'sunset', 'royal', 'candy', 'emerald'];
  const user = {
    id: id, name: name, username: username, bio: '', grad: grads[Math.floor(Math.random() * grads.length)],
    salt: salt, hash: hashPassword(password, salt), createdAt: now, lastSeen: now, settings: defaultSettings()
  };
  db.users[id] = user;

  // Избранное
  const saved = { id: savedId(id), type: 'saved', title: 'Избранное', username: 'saved', avatar: { emoji: '🔖', grad: 'royal' }, ownerId: id, members: [id], createdAt: now, messages: [
    { id: newId('m'), from: id, ts: now - 1200, type: 'text', reactions: {}, text: 'Добро пожаловать в «Избранное»! Здесь можно хранить заметки, ссылки и файлы, которые видны только вам.' }
  ] };
  db.chats[saved.id] = saved;
  const sp = chatPref(saved, id, true); sp.pinned = true;

  // Чат с ВинБотом
  const bot = ensureDm(id, 'vinbot');
  if (bot) {
    bot.messages.push({ id: newId('m'), from: 'vinbot', ts: now - 900, type: 'text', reactions: {}, text: botGreeting() });
  }

  // Подписка на официальный канал
  const news = db.chats.vmnews;
  if (news) {
    news.members.push(id);
    const np = chatPref(news, id, true); np.unread = 0;
  }
  saveDb();
  return user;
}

function botGreeting() {
  return 'Привет! Я ВинБот — твой проводник по VinMair ✦\n\nВот что можно попробовать прямо сейчас:\n• Напиши другу: контакты — во вкладке «Контакты», новый чат — кнопка с карандашом\n• Голосовые — микрофон вместо кнопки отправки\n• Стикеры — кнопка со стикером справа внизу\n• Звонки — трубка или камера в шапке личного чата\n\nНапиши «что умеешь?» — расскажу подробнее.';
}

function botReplyFor(text) {
  const t = String(text || '').toLowerCase();
  if (/что умеешь|помощь|help|команды/.test(t)) return { type: 'text', text: 'Я умею немногое, но полезное ✦\n\n• Подскажу, что нового в VinMair\n• Расскажу про звонки, стикеры и голосовые\n• Могу прислать стикер, если попросишь\n\nПопробуй спросить: «Какие есть каналы?» или «Как позвонить?»' };
  if (/канал/.test(t)) return { type: 'text', text: 'Во вкладке «Каналы» тебя ждут официальные каналы VinMair: новости, космос, дизайн, музыка, кино и спорт. На них можно подписаться, а ещё создать собственный канал и публиковать посты.' };
  if (/звон|позвон|webrtc|видео/.test(t)) return { type: 'text', text: 'Открой личный чат и нажми на трубку или камеру в шапке. Если собеседник в сети, звонок пойдёт по-настоящему через WebRTC. Если нет — включится демо-режим.' };
  if (/стикер/.test(t)) return { type: 'sticker', stickerId: 'space-star', then: 'Держи! И загляни в панель стикеров — там 24 штуки в трёх паках 😉' };
  if (/привет|здравств|хай|добрый/.test(t)) return { type: 'text', text: 'Привет! Рад тебя видеть ✦ Чем помочь?' };
  if (/спасибо|благодар/.test(t)) return { type: 'text', text: 'Всегда пожалуйста! ✦' };
  if (/голосов|микрофон/.test(t)) return { type: 'text', text: 'Когда поле ввода пустое, справа появляется микрофон. Нажми — начнётся запись, нажми ещё раз — голосовое отправится в чат. Работает через MediaRecorder.' };
  if (/поиск/.test(t)) return { type: 'text', text: 'Поиск по чатам и сообщениям — в поле слева. А внутри открытого чата нажми на лупу в шапке: найдём все упоминания и подсветим совпадения.' };
  if (/друг|регистрац|аккаунт/.test(t)) return { type: 'text', text: 'Чтобы начать переписку с другом, пусть он откроет VinMair и зарегистрируется. Затем нажми «Новый чат» → «Личный чат» и выбери его в списке — или найди в разделе «Контакты».' };
  return { type: 'text', text: 'Интересный вопрос 🤔 Я пока учусь, но вот что точно пригодится: чаты — слева, каналы — на иконке 📡, звонки — в шапке личного чата. А ещё можно спросить «что умеешь?»' };
}

function bumpUnread(chat, exceptUserId) {
  chat.members.forEach(uid => {
    if (uid === exceptUserId) return;
    const u = db.users[uid];
    if (!u || u.isSystem || u.isBot) return;
    const p = chatPref(chat, uid, true);
    p.unread = (p.unread || 0) + 1;
  });
}

function addMessage(chat, fromUserId, data) {
  const msg = Object.assign({ id: newId('m', 8), from: fromUserId, ts: Date.now(), reactions: {}, edited: false }, data);
  if (!msg.reactions) msg.reactions = {};
  chat.messages.push(msg);
  return msg;
}

function scheduleBotReply(chat, userText, imageText) {
  const chatId = chat.id;
  const reply = botReplyFor(imageText != null ? imageText : (userText || ''));
  const human = chat.members.find(id => id !== 'vinbot');
  if (!human) return;
  setTimeout(() => {
    const c = db.chats[chatId]; if (!c) return;
    wsSendToUser(human, { type: 'typing', chatId: chatId, from: 'vinbot', name: 'ВинБот', on: true });
    setTimeout(() => {
      const cc = db.chats[chatId]; if (!cc) return;
      wsSendToUser(human, { type: 'typing', chatId: chatId, from: 'vinbot', name: 'ВинБот', on: false });
      const data = reply.type === 'sticker' ? { type: 'sticker', stickerId: reply.stickerId } : { type: 'text', text: reply.text };
      const m = addMessage(cc, 'vinbot', data);
      bumpUnread(cc, 'vinbot');
      notifyMessage(cc, m, 'vinbot');
      if (reply.then) {
        setTimeout(() => {
          const c3 = db.chats[chatId]; if (!c3) return;
          wsSendToUser(human, { type: 'typing', chatId: chatId, from: 'vinbot', name: 'ВинБот', on: true });
          setTimeout(() => {
            const c4 = db.chats[chatId]; if (!c4) return;
            wsSendToUser(human, { type: 'typing', chatId: chatId, from: 'vinbot', name: 'ВинБот', on: false });
            const m2 = addMessage(c4, 'vinbot', { type: 'text', text: reply.then });
            bumpUnread(c4, 'vinbot');
            notifyMessage(c4, m2, 'vinbot');
            saveDb();
          }, 900);
        }, 500);
      }
      saveDb();
    }, 900 + Math.floor(Math.random() * 500));
  }, 350);
}

function recipientsOf(chat) {
  return chat.members.filter(id => { const u = db.users[id]; return u && !u.isSystem; });
}

// =====================================================================
//  WEB-SOCKET СОЕДИНЕНИЯ
// =====================================================================
const onlineUsers = new Set();
const conns = new Set();
let nextConnId = 1;

function wsSend(socket, obj) {
  try { wsSendRaw(socket, 0x1, Buffer.from(JSON.stringify(obj), 'utf8')); } catch (e) { /* соединение закрыто */ }
}
function wsSendRaw(socket, opcode, payload) {
  if (!socket || socket.destroyed) return;
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.alloc(2); header[1] = len; }
  else if (len < 65536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeUInt32BE(0, 2); header.writeUInt32BE(len, 6); }
  header[0] = 0x80 | (opcode & 0x0f);
  try { socket.write(Buffer.concat([header, payload])); } catch (e) {}
}
function wsSendToUser(userId, obj, exceptConn) {
  conns.forEach(c => { if (c.userId === userId && c !== exceptConn) wsSend(c.socket, obj); });
}

function broadcastPresence(userId, online) {
  const u = db.users[userId];
  if (!u) return;
  const ev = { type: 'presence', userId: userId, online: online, lastSeen: u.lastSeen || Date.now() };
  conns.forEach(c => { if (c.userId !== userId) wsSend(c.socket, ev); });
}

/** Разослать chat:new / chat:update всем заинтересованным (с персональным представлением). */
function broadcastChat(chat, kind) {
  const cache = new Map();
  conns.forEach(c => {
    if (!db.users[c.userId]) return;
    if (!cache.has(c.userId)) cache.set(c.userId, chatView(chat, c.userId));
    const view = cache.get(c.userId);
    if (view) wsSend(c.socket, { type: kind, chat: view });
  });
}

/** Разослать новое/изменённое сообщение участникам чата (или подписчикам канала). */
function notifyMessage(chat, msg, exceptUserId) {
  const cache = new Map();
  conns.forEach(c => {
    if (c.userId === exceptUserId) return;
    if (chat.members.indexOf(c.userId) < 0) return;
    if (!cache.has(c.userId)) cache.set(c.userId, { type: 'message:new', chatId: chat.id, message: mapMessage(msg, chat, c.userId) });
    wsSend(c.socket, cache.get(c.userId));
  });
}
function notifyMessageUpdate(chat, msg) {
  const cache = new Map();
  conns.forEach(c => {
    if (chat.members.indexOf(c.userId) < 0) return;
    if (!cache.has(c.userId)) cache.set(c.userId, { type: 'message:update', chatId: chat.id, message: mapMessage(msg, chat, c.userId) });
    wsSend(c.socket, cache.get(c.userId));
  });
}
function notifyMessageDelete(chat, msgId) {
  conns.forEach(c => { if (chat.members.indexOf(c.userId) >= 0) wsSend(c.socket, { type: 'message:delete', chatId: chat.id, msgId: msgId }); });
}

function wsHandleUpgrade(req, socket, head) {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (e) { socket.destroy(); return; }
  if (url.pathname !== '/ws') { socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
  const token = url.searchParams.get('token') || '';
  const s = db.sessions[token];
  const user = (s && s.expiresAt >= Date.now() && db.users[s.userId]) ? db.users[s.userId] : null;
  if (!user) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }

  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);

  const conn = { id: nextConnId++, socket: socket, userId: user.id, buf: Buffer.alloc(0), frags: [], fragOp: 0, closed: false, alive: true };
  conns.add(conn);

  const wasOffline = !onlineUsers.has(user.id);
  onlineUsers.add(user.id);
  user.lastSeen = Date.now();
  if (wasOffline) broadcastPresence(user.id, true);

  // приветствие: список онлайн-пользователей
  const online = [];
  onlineUsers.forEach(id => { if (db.users[id] && !db.users[id].isBot) online.push(id); });
  wsSend(socket, { type: 'hello', userId: user.id, online: online });

  if (head && head.length) processWsData(conn, head);
  socket.on('data', chunk => processWsData(conn, chunk));
  socket.on('error', () => {});
  socket.on('close', () => wsCleanup(conn));

  // heartbeat
  conn.pingTimer = setInterval(() => {
    if (conn.closed) return;
    if (!conn.alive) { try { socket.destroy(); } catch (e) {} return; }
    conn.alive = false;
    wsSendRaw(socket, 0x9, Buffer.from('vm')); // ping
  }, 30000);
}

function wsCleanup(conn) {
  if (conn.closed) return;
  conn.closed = true;
  clearInterval(conn.pingTimer);
  conns.delete(conn);
  const user = db.users[conn.userId];
  if (!user) return;
  let stillOnline = false;
  conns.forEach(c => { if (c.userId === conn.userId) stillOnline = true; });
  if (!stillOnline) {
    onlineUsers.delete(conn.userId);
    user.lastSeen = Date.now();
    broadcastPresence(conn.userId, false);
    saveDb();
  }
  try { conn.socket.destroy(); } catch (e) {}
}

function processWsData(conn, chunk) {
  if (conn.closed) return;
  conn.buf = conn.buf.length ? Buffer.concat([conn.buf, chunk]) : chunk;
  if (conn.buf.length > MAX_WS_PAYLOAD + 64) { try { conn.socket.destroy(); } catch (e) {} return; }
  while (true) {
    const buf = conn.buf;
    if (buf.length < 2) return;
    const b0 = buf[0], b1 = buf[1];
    const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f, off = 2;
    if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (buf.length < 10) return; len = buf.readUInt32BE(6); off = 10; }
    if (len > MAX_WS_PAYLOAD) { try { conn.socket.destroy(); } catch (e) {} return; }
    let maskKey = null;
    if (masked) { if (buf.length < off + 4) return; maskKey = buf.subarray(off, off + 4); off += 4; }
    if (buf.length < off + len) return;
    let payload = Buffer.from(buf.subarray(off, off + len));
    if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3];
    conn.buf = buf.subarray(off + len);

    if (opcode === 0x8) { // close
      try { wsSendRaw(conn.socket, 0x8, Buffer.alloc(0)); } catch (e) {}
      try { conn.socket.end(); } catch (e) {}
      wsCleanup(conn); return;
    }
    if (opcode === 0x9) { wsSendRaw(conn.socket, 0xA, payload); continue; } // ping → pong
    if (opcode === 0xA) { conn.alive = true; continue; } // pong
    if (opcode === 0x1 || opcode === 0x2) {
      conn.fragOp = opcode;
      if (fin) { handleWsMessage(conn, payload); conn.frags = []; }
      else conn.frags = [payload];
    } else if (opcode === 0x0) {
      conn.frags.push(payload);
      let total = conn.frags.reduce((n, b) => n + b.length, 0);
      if (total > MAX_WS_PAYLOAD) { try { conn.socket.destroy(); } catch (e) {} return; }
      if (fin) {
        const full = Buffer.concat(conn.frags); conn.frags = [];
        if (conn.fragOp === 0x1) handleWsMessage(conn, full);
      }
    }
  }
}

function handleWsMessage(conn, payload) {
  conn.alive = true;
  let msg;
  try { msg = JSON.parse(payload.toString('utf8')); } catch (e) { return; }
  if (!msg || typeof msg.type !== 'string') return;
  const user = db.users[conn.userId];
  if (!user) return;

  if (msg.type === 'ping') { wsSend(conn.socket, { type: 'pong', t: Date.now() }); return; }

  if (msg.type === 'typing') {
    const chat = db.chats[msg.chatId];
    if (!chat || chat.members.indexOf(user.id) < 0) return;
    if (chat.type === 'channel' || chat.type === 'saved') return;
    recipientsOf(chat).forEach(uid => {
      if (uid === user.id) return;
      wsSendToUser(uid, { type: 'typing', chatId: chat.id, from: user.id, name: user.name, on: !!msg.on });
    });
    return;
  }

  if (msg.type === 'call') {
    // WebRTC-сигналинг: пересылаем данные конкретному пользователю
    const to = msg.to;
    const data = msg.data;
    if (!to || typeof to !== 'string' || !data || typeof data !== 'object') return;
    if (to === user.id) return;
    let delivered = 0;
    conns.forEach(c => { if (c.userId === to) { delivered++; wsSend(c.socket, { type: 'call', from: user.id, data: data }); } });
    if (!delivered && data.type === 'invite' && data.callId) {
      wsSend(conn.socket, { type: 'call', from: 'system', data: { type: 'offline', callId: data.callId, to: to } });
    }
    return;
  }
}

// =====================================================================
//  HTTP API
// =====================================================================
const rateBuckets = new Map();
function checkRate(userId) {
  const now = Date.now();
  let r = rateBuckets.get(userId);
  if (!r || now > r.resetAt) { r = { count: 0, resetAt: now + 60000 }; rateBuckets.set(userId, r); }
  r.count++;
  return r.count <= RATE_LIMIT;
}
setInterval(() => { const now = Date.now(); rateBuckets.forEach((r, k) => { if (now > r.resetAt) rateBuckets.delete(k); }); }, 120000).unref();

// Защита входа и регистрации от перебора: не больше 80 попыток за 10 минут с одного адреса
const authBuckets = new Map();
function checkAuthRate(ip) {
  const now = Date.now();
  let r = authBuckets.get(ip);
  if (!r || now > r.resetAt) { r = { count: 0, resetAt: now + 10 * 60000 }; authBuckets.set(ip, r); }
  r.count++;
  return r.count <= 80;
}
setInterval(() => { const now = Date.now(); authBuckets.forEach((r, k) => { if (now > r.resetAt) authBuckets.delete(k); }); }, 600000).unref();

function mediaUsage(userId) {
  let total = 0;
  Object.values(db.chats).forEach(chat => {
    if (chat.members.indexOf(userId) < 0) return;
    chat.messages.forEach(m => { if (m.from === userId && m.media && m.media.dataUrl) total += m.media.dataUrl.length; });
  });
  return total;
}

class HttpError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code || ''; } }

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  // отдаём только клиентские файлы; server/ и служебные файлы закрыты
  const allowed = rel === '/index.html' || rel === '/favicon.ico' || rel.startsWith('/css/') || rel.startsWith('/js/');
  if (!allowed) return false;
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch (e) { return false; }
  if (decoded.indexOf('..') >= 0) return false;
  const file = path.join(ROOT, decoded);
  if (!file.startsWith(ROOT + path.sep)) return false;
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { sendJson(res, 404, { error: 'Not found' }); return; }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'no-cache'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
  return true;
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj == null ? {} : obj), 'utf8');
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'Слишком большой запрос', 'too_large')); try { req.destroy(); } catch (e) {} return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) { resolve({}); return; }
      try { const t = Buffer.concat(chunks).toString('utf8'); resolve(t ? JSON.parse(t) : {}); }
      catch (e) { reject(new HttpError(400, 'Некорректный JSON', 'bad_json')); }
    });
    req.on('error', () => reject(new HttpError(400, 'Ошибка запроса', 'bad_request')));
  });
}
function bearer(req) {
  const h = req.headers['authorization'] || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : '';
}

function sanitizeProfileFields(body, user) {
  if (body.name != null) {
    const name = String(body.name).trim().replace(/\s+/g, ' ');
    if (!NAME_RE.test(name)) throw new HttpError(400, 'Имя должно содержать от 2 до 30 символов', 'bad_name');
    user.name = name;
  }
  if (body.username != null) {
    const un = String(body.username).trim().toLowerCase().replace(/^@+/, '');
    if (!USERNAME_RE.test(un)) throw new HttpError(400, 'Имя пользователя: 3–20 символов, латиница, цифры, точка или _', 'bad_username');
    const taken = Object.values(db.users).some(u => u.id !== user.id && u.username === un) ||
      Object.values(db.chats).some(c => c.type === 'channel' && c.username === un);
    if (taken) throw new HttpError(409, 'Это имя пользователя уже занято', 'username_taken');
    user.username = un;
  }
  if (body.bio != null) user.bio = String(body.bio).trim().slice(0, 160);
  if (body.grad != null && ALLOWED_GRADS.indexOf(body.grad) >= 0) user.grad = body.grad;
}

function publicUserPayload(u) { return { id: 'me', uid: u.id, name: u.name, username: u.username, bio: u.bio || '', grad: u.grad || 'violet' }; }

function isMember(chat, userId) { return chat && chat.members.indexOf(userId) >= 0; }
function locateMessage(msgId) {
  for (const chat of Object.values(db.chats)) {
    const idx = chat.messages.findIndex(m => m.id === msgId);
    if (idx >= 0) return { chat: chat, idx: idx, msg: chat.messages[idx] };
  }
  return null;
}
function validateMedia(media, kind) {
  if (!media || typeof media !== 'object') throw new HttpError(400, 'Не переданы данные вложения', 'bad_media');
  const dataUrl = String(media.dataUrl || '');
  if (!/^data:(image|audio|application|text|video)\/[\w.+-]+(;[^,]*)?,/i.test(dataUrl)) throw new HttpError(400, 'Некорректный формат вложения', 'bad_media');
  if (dataUrl.length > MAX_MEDIA_CHARS) throw new HttpError(413, 'Вложение слишком большое (максимум ~1,7 МБ)', 'media_too_large');
  const out = { dataUrl: dataUrl, mime: String(media.mime || 'application/octet-stream').slice(0, 80), name: String(media.name || (kind === 'voice' ? 'voice.webm' : 'file')).slice(0, 140), size: Number(media.size) || 0 };
  if (kind === 'voice') out.duration = Math.max(1, Math.min(600, Math.round(Number(media.duration) || 1)));
  if (kind === 'image') { out.width = Number(media.width) || 0; out.height = Number(media.height) || 0; }
  return out;
}

const api = {
  'GET /api/health': async (ctx) => ({ ok: true, name: 'VinMair', version: 2, time: Date.now(), rateLimit: RATE_LIMIT }),

  'POST /api/register': async (ctx) => {
    const b = ctx.body;
    const name = String(b.name || '').trim().replace(/\s+/g, ' ');
    const username = String(b.username || '').trim().toLowerCase().replace(/^@+/, '');
    const password = String(b.password || '');
    if (!NAME_RE.test(name)) throw new HttpError(400, 'Имя должно содержать от 2 до 30 символов.', 'bad_name');
    if (!USERNAME_RE.test(username)) throw new HttpError(400, 'Имя пользователя: 3–20 символов, латиница, цифры, точка или _.', 'bad_username');
    if (password.length < 6) throw new HttpError(400, 'Пароль должен быть не короче 6 символов.', 'bad_password');
    if (usernameTaken(username)) throw new HttpError(409, 'Это имя пользователя уже занято. Попробуйте другое.', 'username_taken');
    const user = createUserAccount(name, username, password);
    const token = createSession(user.id);
    // сообщаем остальным онлайн-пользователям о новом контакте
    conns.forEach(c => { if (c.userId !== user.id && db.users[c.userId] && !db.users[c.userId].isSystem) wsSend(c.socket, { type: 'directory:add', contact: publicContact(user) }); });
    return { token: token, state: buildState(user.id) };
  },

  'POST /api/login': async (ctx) => {
    const b = ctx.body;
    const username = String(b.username || '').trim().toLowerCase().replace(/^@+/, '');
    const password = String(b.password || '');
    const user = findUserByUsername(username);
    if (!user || user.isBot || user.isSystem || !verifyPassword(user, password)) throw new HttpError(401, 'Неверное имя пользователя или пароль.', 'bad_credentials');
    user.lastSeen = Date.now();
    const token = createSession(user.id);
    return { token: token, state: buildState(user.id) };
  },

  'POST /api/logout': async (ctx) => {
    if (ctx.token) { delete db.sessions[ctx.token]; saveDb(); }
    return { ok: true };
  },

  'GET /api/state': async (ctx) => {
    const st = buildState(ctx.user.id);
    if (!st) throw new HttpError(401, 'Сессия не найдена', 'unauthorized');
    return { state: st };
  },

  'PATCH /api/profile': async (ctx) => {
    const u = ctx.user;
    sanitizeProfileFields(ctx.body, u);
    saveDb();
    const contact = publicContact(u);
    conns.forEach(c => { if (c.userId !== u.id) wsSend(c.socket, { type: 'user:update', contact: contact }); });
    // своим другим вкладкам тоже
    conns.forEach(c => { if (c.userId === u.id) wsSend(c.socket, { type: 'user:update', contact: contact, self: true }); });
    return { user: publicUserPayload(u) };
  },

  'PATCH /api/settings': async (ctx) => {
    const u = ctx.user; const b = ctx.body; const s = Object.assign(defaultSettings(), u.settings || {});
    if (ALLOWED_ACCENTS.indexOf(b.accent) >= 0) s.accent = b.accent;
    if (ALLOWED_WALLPAPERS.indexOf(b.wallpaper) >= 0) s.wallpaper = b.wallpaper;
    if (typeof b.sounds === 'boolean') s.sounds = b.sounds;
    if (typeof b.bgAnim === 'boolean') s.bgAnim = b.bgAnim;
    u.settings = s; saveDb();
    return { settings: s };
  },

  'POST /api/dm': async (ctx) => {
    const me = ctx.user; const peerId = String(ctx.body.userId || '');
    const peer = db.users[peerId];
    if (!peer || peer.isSystem || peerId === me.id) throw new HttpError(404, 'Пользователь не найден', 'no_user');
    const existed = !!db.chats[dmId(me.id, peerId)];
    const chat = ensureDm(me.id, peerId);
    saveDb();
    if (!existed) {
      // уведомляем собеседника о новом чате
      wsSendToUser(peerId, { type: 'chat:new', chat: chatView(chat, peerId) });
    }
    return { chat: chatView(chat, me.id) };
  },

  'POST /api/groups': async (ctx) => {
    const me = ctx.user; const b = ctx.body;
    const title = String(b.title || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (title.length < 2) throw new HttpError(400, 'Название группы — хотя бы 2 символа', 'bad_title');
    const rawMembers = Array.isArray(b.members) ? b.members : [];
    const members = [];
    rawMembers.forEach(id => { if (typeof id === 'string' && db.users[id] && !db.users[id].isSystem && !db.users[id].isBot && id !== me.id && members.indexOf(id) < 0) members.push(id); });
    if (!members.length) throw new HttpError(400, 'Выберите хотя бы одного участника', 'no_members');
    const emoji = String(b.emoji || '🎉').slice(0, 8);
    const grads = ['royal', 'sunset', 'ocean', 'pink', 'emerald', 'mint', 'violet', 'candy'];
    let uname = (b.username && USERNAME_RE.test(String(b.username).toLowerCase())) ? String(b.username).toLowerCase() : ('group_' + crypto.randomBytes(3).toString('hex'));
    const id = newId('g', 6);
    const chat = {
      id: id, type: 'group', title: title, username: uname, avatar: { emoji: emoji, grad: grads[members.length % grads.length] },
      description: String(b.description || 'Группа, созданная вами. Пригласите друзей и начните общение!').slice(0, 160),
      ownerId: me.id, members: [me.id].concat(members), createdAt: Date.now(), messages: []
    };
    db.chats[id] = chat;
    chat.members.forEach(uid => { chatPref(chat, uid, true); });
    addMessage(chat, me.id, { type: 'system', text: 'Группа «' + title + '» создана' });
    saveDb();
    // каждому участнику — своё представление чата
    const cache = new Map();
    chat.members.forEach(uid => cache.set(uid, chatView(chat, uid)));
    conns.forEach(c => { const v = cache.get(c.userId); if (v) wsSend(c.socket, { type: 'chat:new', chat: v }); });
    return { chat: chatView(chat, me.id) };
  },

  'POST /api/channels': async (ctx) => {
    const me = ctx.user; const b = ctx.body;
    const title = String(b.title || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    const username = String(b.username || '').trim().toLowerCase().replace(/^@+/, '');
    const description = String(b.description || '').trim().slice(0, 160);
    const category = String(b.category || 'Другое').trim().slice(0, 30) || 'Другое';
    const emoji = String(b.emoji || '📣').slice(0, 8);
    if (title.length < 3) throw new HttpError(400, 'Название канала — хотя бы 3 символа', 'bad_title');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new HttpError(400, 'Имя пользователя: 3–20 символов, латиница, цифры и _', 'bad_username');
    if (usernameTaken(username)) throw new HttpError(409, 'Это имя пользователя уже занято', 'username_taken');
    const grads = ['violet', 'pink', 'ocean', 'sunset', 'emerald', 'candy', 'royal', 'mint'];
    const id = newId('ch', 6);
    const chat = {
      id: id, type: 'channel', title: title, username: username, avatar: { emoji: emoji, grad: grads[Math.floor(Math.random() * grads.length)] },
      verified: false, description: description || 'Новый канал в VinMair.', category: category, ownerId: me.id, members: [me.id],
      baseSubscribers: 0, createdAt: Date.now(), messages: []
    };
    db.chats[id] = chat;
    chatPref(chat, me.id, true);
    addMessage(chat, me.id, { type: 'system', text: 'Канал создан. Опубликуйте первый пост — его увидят подписчики!' });
    saveDb();
    // всем онлайн-пользователям: владельцу — полный чат, остальным — карточка каталога
    broadcastChat(chat, 'chat:new');
    return { chat: chatView(chat, me.id) };
  },

  'POST /api/chats/:id/subscribe': async (ctx) => {
    const chat = ctx.chat; const me = ctx.user;
    if (chat.type !== 'channel') throw new HttpError(400, 'Подписка доступна только для каналов', 'not_channel');
    if (chat.ownerId === me.id) throw new HttpError(400, 'Вы владелец этого канала', 'owner');
    const idx = chat.members.indexOf(me.id);
    let subscribed;
    if (idx >= 0) { chat.members.splice(idx, 1); delete ensurePrefs(me.id)[chat.id]; subscribed = false; }
    else { chat.members.push(me.id); const p = chatPref(chat, me.id, true); p.unread = 0; p.pinned = false; subscribed = true; }
    saveDb();
    // обновляем каталог/чат у всех онлайн-пользователей
    broadcastChat(chat, 'chat:update');
    return { subscribed: subscribed, chat: chatView(chat, me.id) };
  },

  'POST /api/chats/:id/mute': async (ctx) => {
    const chat = ctx.chat; const me = ctx.user;
    if (!isMember(chat, me.id)) throw new HttpError(403, 'Нет доступа к чату', 'forbidden');
    const p = chatPref(chat, me.id, true);
    p.muted = typeof ctx.body.muted === 'boolean' ? ctx.body.muted : !p.muted;
    saveDb();
    return { muted: !!p.muted };
  },

  'POST /api/chats/:id/read': async (ctx) => {
    const chat = ctx.chat; const me = ctx.user;
    if (!isMember(chat, me.id)) throw new HttpError(403, 'Нет доступа к чату', 'forbidden');
    const p = chatPref(chat, me.id, true);
    p.unread = 0; p.lastReadTs = Date.now();
    saveDb();
    if (chat.type === 'dm') {
      const peerId = chat.members.find(id => id !== me.id);
      if (peerId && !db.users[peerId].isBot) wsSendToUser(peerId, { type: 'peer:read', chatId: chat.id, by: me.id });
    }
    return { ok: true };
  },

  'POST /api/chats/:id/messages': async (ctx) => {
    const chat = ctx.chat; const me = ctx.user; const b = ctx.body;
    if (!checkRate(me.id)) throw new HttpError(429, 'Превышен лимит отправки сообщений. Попробуйте через минуту.', 'rate_limit');
    if (chat.type === 'channel' && chat.ownerId !== me.id) throw new HttpError(403, 'Публиковать посты в этом канале может только владелец', 'forbidden');
    if (!isMember(chat, me.id)) throw new HttpError(403, 'Сначала подпишитесь на канал', 'forbidden');
    const type = String(b.type || 'text');
    const data = { reactions: {}, edited: false };
    if (type === 'text') {
      const text = String(b.text == null ? '' : b.text).replace(/\s+$/, '');
      if (!text.trim()) throw new HttpError(400, 'Сообщение не может быть пустым', 'empty');
      if (text.length > 4000) throw new HttpError(400, 'Сообщение длиннее 4000 символов', 'too_long');
      data.type = 'text'; data.text = text;
    } else if (type === 'sticker') {
      const sid = String(b.stickerId || '').slice(0, 40);
      if (!/^[a-z0-9-]{2,40}$/i.test(sid)) throw new HttpError(400, 'Неизвестный стикер', 'bad_sticker');
      data.type = 'sticker'; data.stickerId = sid;
    } else if (type === 'image') {
      data.type = 'image'; data.media = validateMedia(b.media, 'image'); data.caption = String(b.caption || '').slice(0, 500);
      if (mediaUsage(me.id) + data.media.dataUrl.length > MEDIA_QUOTA) throw new HttpError(429, 'Закончилось место для медиафайлов на сервере', 'quota');
    } else if (type === 'file') {
      data.type = 'file'; data.media = validateMedia(b.media, 'file');
      if (mediaUsage(me.id) + data.media.dataUrl.length > MEDIA_QUOTA) throw new HttpError(429, 'Закончилось место для файлов на сервере', 'quota');
    } else if (type === 'voice') {
      data.type = 'voice'; data.media = validateMedia(b.media, 'voice');
      if (mediaUsage(me.id) + data.media.dataUrl.length > MEDIA_QUOTA) throw new HttpError(429, 'Закончилось место для голосовых на сервере', 'quota');
    } else throw new HttpError(400, 'Неподдерживаемый тип сообщения', 'bad_type');
    if (b.replyTo) {
      const target = chat.messages.find(m => m.id === b.replyTo);
      if (target) data.replyTo = target.id;
    }
    const msg = addMessage(chat, me.id, data);
    bumpUnread(chat, me.id);
    saveDb();
    notifyMessage(chat, msg, null);
    // ВинБот отвечает автоматически
    if (chat.type === 'dm' && chat.members.indexOf('vinbot') >= 0 && chat.members.indexOf(me.id) >= 0) {
      if (type === 'text') scheduleBotReply(chat, data.text, null);
      else if (type === 'sticker') scheduleBotReply(chat, '', 'какой классный стикер');
      else if (type === 'image') scheduleBotReply(chat, '', 'скриншот');
      else if (type === 'voice') scheduleBotReply(chat, '', 'голосовое');
    }
    return { message: mapMessage(msg, chat, me.id), chatId: chat.id };
  },

  'POST /api/chats/:id/calllog': async (ctx) => {
    const chat = ctx.chat; const me = ctx.user; const b = ctx.body;
    if (chat.type !== 'dm') throw new HttpError(400, 'Журнал звонков доступен только в личных чатах', 'not_dm');
    if (!isMember(chat, me.id)) throw new HttpError(403, 'Нет доступа к чату', 'forbidden');
    const c = b.call || {};
    const status = ['answered', 'missed', 'declined', 'canceled'].indexOf(c.status) >= 0 ? c.status : 'canceled';
    const call = { direction: 'out', video: !!c.video, status: status, duration: Math.max(0, Math.min(24 * 3600, Math.round(Number(c.duration) || 0))) };
    const msg = addMessage(chat, me.id, { type: 'call', call: call });
    bumpUnread(chat, me.id);
    saveDb();
    notifyMessage(chat, msg, null);
    return { message: mapMessage(msg, chat, me.id), chatId: chat.id };
  },

  'PATCH /api/messages/:id': async (ctx) => {
    const me = ctx.user; const loc = locateMessage(ctx.params.id);
    if (!loc) throw new HttpError(404, 'Сообщение не найдено', 'not_found');
    const chat = loc.chat, msg = loc.msg;
    if (chat.members.indexOf(me.id) < 0) throw new HttpError(403, 'Нет доступа', 'forbidden');
    if (msg.from !== me.id) throw new HttpError(403, 'Можно изменить только своё сообщение', 'forbidden');
    if (msg.type !== 'text') throw new HttpError(400, 'Можно изменить только текстовое сообщение', 'bad_type');
    const text = String(ctx.body.text == null ? '' : ctx.body.text).replace(/\s+$/, '');
    if (!text.trim()) throw new HttpError(400, 'Текст сообщения не может быть пустым', 'empty');
    if (text.length > 4000) throw new HttpError(400, 'Слишком длинное сообщение', 'too_long');
    msg.text = text; msg.edited = true;
    saveDb();
    notifyMessageUpdate(chat, msg);
    return { message: mapMessage(msg, chat, me.id), chatId: chat.id };
  },

  'DELETE /api/messages/:id': async (ctx) => {
    const me = ctx.user; const loc = locateMessage(ctx.params.id);
    if (!loc) throw new HttpError(404, 'Сообщение не найдено', 'not_found');
    const chat = loc.chat, msg = loc.msg;
    if (chat.members.indexOf(me.id) < 0) throw new HttpError(403, 'Нет доступа', 'forbidden');
    const canDelete = msg.from === me.id || (chat.type === 'channel' && chat.ownerId === me.id);
    if (!canDelete) throw new HttpError(403, 'Можно удалить только свои сообщения', 'forbidden');
    chat.messages.splice(loc.idx, 1);
    saveDb();
    notifyMessageDelete(chat, msg.id);
    return { ok: true, chatId: chat.id, msgId: msg.id };
  },

  'POST /api/messages/:id/react': async (ctx) => {
    const me = ctx.user; const loc = locateMessage(ctx.params.id);
    if (!loc) throw new HttpError(404, 'Сообщение не найдено', 'not_found');
    const chat = loc.chat, msg = loc.msg;
    if (chat.members.indexOf(me.id) < 0) throw new HttpError(403, 'Нет доступа', 'forbidden');
    const emoji = String(ctx.body.emoji || '').trim();
    if (!emoji || emoji.length > 16) throw new HttpError(400, 'Некорректная реакция', 'bad_emoji');
    msg.reactions = msg.reactions || {};
    const arr = msg.reactions[emoji] || (msg.reactions[emoji] = []);
    const i = arr.indexOf(me.id);
    if (i >= 0) arr.splice(i, 1); else arr.push(me.id);
    if (!arr.length) delete msg.reactions[emoji];
    saveDb();
    notifyMessageUpdate(chat, msg);
    return { message: mapMessage(msg, chat, me.id), chatId: chat.id };
  },

  'POST /api/messages/:id/forward': async (ctx) => {
    const me = ctx.user; const loc = locateMessage(ctx.params.id);
    if (!loc) throw new HttpError(404, 'Сообщение не найдено', 'not_found');
    const srcChat = loc.chat, src = loc.msg;
    if (srcChat.members.indexOf(me.id) < 0) throw new HttpError(403, 'Нет доступа к исходному чату', 'forbidden');
    const target = db.chats[String(ctx.body.chatId || '')];
    if (!target || !isMember(target, me.id)) throw new HttpError(404, 'Чат для пересылки не найден', 'no_chat');
    if (target.type === 'channel' && target.ownerId !== me.id) throw new HttpError(403, 'Публиковать в этот канал может только владелец', 'forbidden');
    if (src.type === 'call' || src.type === 'system') throw new HttpError(400, 'Такое сообщение нельзя переслать', 'bad_type');
    if (!checkRate(me.id)) throw new HttpError(429, 'Превышен лимит отправки сообщений. Попробуйте через минуту.', 'rate_limit');
    // «Переслано из «…»» — название исходного чата таким, каким его видит тот, кто пересылает
    // (у личных чатов и каналов в базе хранится не то же имя, что показывается собеседнику).
    const srcView = chatView(srcChat, me.id);
    const data = { type: src.type, reactions: {}, edited: false, fwdFrom: (srcView && srcView.title) || 'чата' };
    if (src.text != null) data.text = src.text;
    if (src.stickerId) data.stickerId = src.stickerId;
    if (src.media) data.media = src.media;
    if (src.caption) data.caption = src.caption;
    const msg = addMessage(target, me.id, data);
    bumpUnread(target, me.id);
    saveDb();
    notifyMessage(target, msg, null);
    return { message: mapMessage(msg, target, me.id), chatId: target.id };
  }
};

// сопоставление шаблонов маршрутов с параметрами
const routes = [];
Object.keys(api).forEach(key => {
  const m = key.split(' ');
  const method = m[0];
  const parts = m[1].split('/').filter(Boolean);
  routes.push({ method: method, parts: parts, handler: api[key] });
});
function matchRoute(method, pathname) {
  const segs = pathname.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.method !== method || r.parts.length !== segs.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < r.parts.length; i++) {
      const p = r.parts[i];
      if (p.charAt(0) === ':') params[p.slice(1)] = decodeURIComponent(segs[i]);
      else if (p !== segs[i]) { ok = false; break; }
    }
    if (ok) return { handler: r.handler, params: params };
  }
  return null;
}

async function handleApi(req, res, pathname, query) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, name: 'VinMair', version: 2, time: Date.now(), rateLimit: RATE_LIMIT, storage: REMOTE ? 'upstash' : 'file' });
    return;
  }
  const route = matchRoute(req.method, pathname);
  if (!route) { sendJson(res, 404, { error: 'Метод API не найден', code: 'not_found' }); return; }

  try {
    if ((pathname === '/api/login' || pathname === '/api/register') && !checkAuthRate((req.socket && req.socket.remoteAddress) || 'unknown')) {
      throw new HttpError(429, 'Слишком много попыток входа. Попробуйте через несколько минут.', 'rate_limit');
    }
    const body = (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') ? await readBody(req) : {};
    const token = bearer(req);
    const user = userByToken(token);
    // какие маршруты не требуют авторизации
    const open = (req.method === 'POST' && (pathname === '/api/register' || pathname === '/api/login' || pathname === '/api/logout'));
    if (!open && !user) throw new HttpError(401, 'Требуется вход в аккаунт', 'unauthorized');
    const ctx = { req: req, res: res, body: body, token: token, user: user, params: route.params, query: query };
    if (route.params.id && route.params.id !== undefined && pathname.indexOf('/api/chats/') === 0) {
      const chat = db.chats[route.params.id];
      if (!chat) throw new HttpError(404, 'Чат не найден', 'no_chat');
      ctx.chat = chat;
    }
    const out = await route.handler(ctx);
    sendJson(res, 200, out == null ? {} : out);
  } catch (e) {
    if (e instanceof HttpError) { sendJson(res, e.status, { error: e.message, code: e.code }); return; }
    console.error('[VinMair] API error', req.method, pathname, e);
    sendJson(res, 500, { error: 'Внутренняя ошибка сервера', code: 'server_error' });
  }
}

// =====================================================================
//  HTTP-СЕРВЕР
// =====================================================================
let server = null;
let shuttingDown = false;

async function boot() {
  try { await initDb(); }
  catch (e) {
    // Не запускаемся с пустой базой, чтобы случайно не затереть удалённые данные.
    console.error('[VinMair] КРИТИЧЕСКАЯ ОШИБКА: ' + e.message);
    console.error('[VinMair] Проверьте VINMAIR_REDIS_URL и VINMAIR_REDIS_TOKEN (Upstash Redis). Сервер остановлен.');
    process.exit(1);
  }

  server = http.createServer((req, res) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch (e) { sendJson(res, 400, { error: 'Bad request' }); return; }
    const pathname = url.pathname;
    if (pathname.startsWith('/api/')) { handleApi(req, res, pathname, url.searchParams).catch(e => { console.error(e); try { sendJson(res, 500, { error: 'server error' }); } catch (e2) {} }); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { sendJson(res, 405, { error: 'Method not allowed' }); return; }
    if (!serveStatic(req, res, pathname)) sendJson(res, 404, { error: 'Not found' });
  });
  server.on('upgrade', (req, socket, head) => { try { wsHandleUpgrade(req, socket, head); } catch (e) { console.error('upgrade', e); try { socket.destroy(); } catch (e2) {} } });

  server.listen(PORT, HOST, () => {
    const nets = require('os').networkInterfaces();
    const addrs = [];
    Object.values(nets).forEach(list => (list || []).forEach(n => { if (n.family === 'IPv4' && !n.internal) addrs.push(n.address); }));
    console.log('VinMair server: http://localhost:' + PORT);
    addrs.forEach(a => console.log('  в локальной сети: http://' + a + ':' + PORT));
    console.log('  база данных: ' + (REMOTE ? 'Upstash Redis, ключ ' + REDIS_KEY : DB_FILE));
    console.log('  лимит сообщений: ' + RATE_LIMIT + ' в минуту, медиа-квота: ' + Math.round(MEDIA_QUOTA / 1048576) + ' МБ');
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') console.error('Порт ' + PORT + ' уже занят. Запустите с другим портом: PORT=3001 node server/server.js');
    else console.error(e);
    process.exit(1);
  });
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const finish = function () { process.exit(0); };
  if (REMOTE) {
    flushRemoteNow(7000).then(finish, finish);
    setTimeout(finish, 8000).unref();
  } else {
    try { flushDb(); } catch (e) {}
    finish();
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', () => {
  try {
    clearTimeout(saveTimer);
    if (db && !REMOTE) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(DB_FILE, JSON.stringify(db)); }
  } catch (e) {}
});

boot();
