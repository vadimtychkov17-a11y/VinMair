/* VinMair · calls.js — WebRTC-звонки между вкладками и демо-режим */
(function () {
  'use strict';

  const VM = window.VM, ICON = window.VMIcon;
  const { esc, uid, fmtDuration, avatarHtml } = VM;
  const CHANNEL_NAME = 'vinmair-calls-v1';
  const DEMO_FALLBACK_MS = 1800, INCOMING_TIMEOUT_MS = 25000, OFFER_WAIT_MS = 6500;
  const REAL_RING_TIMEOUT_MS = 30000, BOT_DEMO_DELAY_MS = 700;
  VM.tabId = VM.tabId || uid('tab');

  function realMode() { return !!(VM.net && VM.net.ready); }

  // ===== СИГНАЛИЗАЦИЯ =====
  // В серверном режиме сигналы (invite/accept/offer/answer/ice/hangup) идут через WebSocket сервера.
  // Старый BroadcastChannel остаётся только для локального демо-режима без сервера.
  VM.initCallSignaling = function () {
    if (realMode()) return;
    if (VM.callChannel || typeof BroadcastChannel === 'undefined') return;
    try {
      VM.callChannel = new BroadcastChannel(CHANNEL_NAME);
      VM.callChannel.onmessage = function (ev) { try { handleSignal(ev.data || {}, null); } catch (e) { console.warn('call signal', e); } };
    } catch (e) { VM.callChannel = null; }
  };
  function post(msg) {
    if (realMode()) {
      const to = msg.to || (VM.call && VM.call.peerId);
      if (!to) return false;
      const data = Object.assign({}, msg);
      delete data.to; delete data.sender;
      return VM.net.callSignal(to, data);
    }
    if (!VM.callChannel) return false;
    try { msg.sender = VM.tabId; VM.callChannel.postMessage(msg); return true; } catch (e) { return false; }
  }
  // Сигнал от другого пользователя через сервер
  VM.onCallSignal = function (fromId, data) {
    if (!fromId || !data || !data.type) return;
    handleSignal(Object.assign({}, data, { sender: 'srv:' + fromId }), fromId);
  };
  // Сервер сообщил, что у абонента нет активного подключения (не в сети) — включаем демо-режим
  VM.callPeerOffline = function (callId) {
    const call = VM.call;
    if (!call || call.ended || call.id !== callId || call.direction !== 'out' || call.state !== 'ringing' || call.mode !== 'pending') return;
    enterDemo(call, 'Собеседник не в сети — включён демо-режим');
  };
  function handleSignal(msg, fromId) {
    if (!msg || !msg.type) return;
    if (msg.sender && msg.sender === VM.tabId) return;
    const call = VM.call;
    if (msg.type === 'invite') { onInvite(msg, fromId); return; }
    if (!call || call.id !== msg.callId) return;
    if (msg.type === 'cancel' || msg.type === 'hangup') {
      if (call.direction === 'in') {
        if (call.state === 'ringing') {
          finalizeCall(call, 'missed', null, { toastText: msg.type === 'cancel' ? 'Звонок отменён' : `Пропущенный звонок от ${VM.firstName(call.peerName)}` });
        } else if (call.state === 'connecting' || call.state === 'active') {
          const dur = call.state === 'active' && call.startedAt ? Math.max(0, Math.floor((Date.now() - call.startedAt) / 1000)) : 0;
          finalizeCall(call, call.state === 'active' ? 'answered' : 'missed', dur, { toastText: call.state === 'active' ? 'Звонок завершён' : 'Звонок отменён' });
        }
      } else if (call.direction === 'out') {
        if (call.state === 'connecting') finalizeCall(call, 'declined', null, { toastText: 'Собеседник завершил звонок' });
        else if (call.state === 'active') {
          const dur = call.startedAt ? Math.max(0, Math.floor((Date.now() - call.startedAt) / 1000)) : 0;
          finalizeCall(call, 'answered', dur, { toastText: `Звонок завершён · ${fmtDuration(dur)}` });
        }
      }
      return;
    }
    if (msg.type === 'decline') {
      if (call.direction === 'out' && call.state === 'ringing') {
        finalizeCall(call, 'declined', null, { toastText: msg.reason === 'busy' ? 'Собеседник сейчас в другом звонке' : `${call.peerName} отклонил(а) звонок` });
      }
      return;
    }
    if (msg.type === 'accept') { onAccepted(call); return; }
    if (msg.type === 'offer') { onOffer(call, msg); return; }
    if (msg.type === 'answer') { onAnswer(call, msg); return; }
    if (msg.type === 'ice') { onRemoteIce(call, msg.candidate); return; }
  }

  function onInvite(msg, fromId) {
    if (VM.call) {
      // занято — вежливо отклоняем, отвечая именно звонящему
      post({ type: 'decline', to: fromId || undefined, callId: msg.callId, reason: 'busy' });
      return;
    }
    const real = realMode();
    const peerId = real ? (fromId || msg.peerId) : msg.peerId;
    if (real && msg.chatId && peerId && !VM.getChat(msg.chatId) && VM.state) {
      // личный чат с звонящим мог ещё не прийти по WebSocket — создаём временную запись и обновляем состояние
      VM.state.chats[msg.chatId] = {
        id: msg.chatId, type: 'dm', peerId: peerId, title: msg.fromName || 'Собеседник', username: msg.fromUsername || '',
        avatar: msg.fromAvatar || { text: VM.initials(msg.fromName || '?'), grad: 'violet' }, online: true, lastSeen: Date.now(), bio: '',
        pinned: false, muted: false, unread: 0, messages: []
      };
      if (VM.net && VM.net.sync) VM.net.sync().catch(function () {});
    }
    const call = {
      id: msg.callId, direction: 'in', state: 'ringing', mode: 'pending', video: !!msg.video,
      chatId: msg.chatId, chatType: msg.chatType || 'dm', chatTitle: msg.chatTitle || msg.fromName,
      peerId: peerId, peerName: msg.fromName || 'Собеседник', peerUsername: msg.fromUsername || '',
      peerAvatar: msg.fromAvatar || { text: VM.initials(msg.fromName || '?'), grad: 'violet' },
      startedAt: 0, duration: 0, muted: false, camOff: false, screenSharing: false,
      localStream: null, remoteStream: null, pc: null, pendingIce: [], pendingOffer: null, remoteDescSet: false, remoteHasVideo: false, ended: false
    };
    VM.call = call;
    VM.closePopMenu(); if (VM.closeOverlay) VM.closeOverlay();
    if (VM.stopVoice) VM.stopVoice();
    VM.sfx('call');
    call.ringInterval = setInterval(() => { if (VM.call === call && call.state === 'ringing') VM.sfx('call'); }, 2400);
    call.incomingTimer = setTimeout(() => {
      if (VM.call === call && call.state === 'ringing' && call.direction === 'in') {
        finalizeCall(call, 'missed', null, { toastText: `Пропущенный звонок от ${VM.firstName(call.peerName)}` });
      }
    }, INCOMING_TIMEOUT_MS);
    renderCall();
  }

  // ===== ЛОКАЛЬНЫЕ МЕДИА =====
  function acquireLocalMedia(call) {
    if (call.localReady) return call.localReady;
    call.localReady = (async function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return null;
      let stream = null;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: !!call.video }); }
      catch (e) {
        if (call.video) { try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e2) { stream = null; } }
      }
      if (call.ended) { if (stream) { try { stream.getTracks().forEach(t => t.stop()); } catch (e) {} } return null; }
      if (stream) {
        call.localStream = stream;
        call.camTrack = stream.getVideoTracks()[0] || null;
        if (call.camTrack && call.camOff) call.camTrack.enabled = false;
        if (call.muted) stream.getAudioTracks().forEach(t => { t.enabled = false; });
        bindMedia(call);
        if (VM.call === call) renderCall();
      } else if (call.video) {
        call.camOff = true;
        if (VM.call === call) renderCall();
      }
      return stream;
    })();
    return call.localReady;
  }
  function bindMedia(call) {
    const remote = document.getElementById('remoteVideo');
    if (remote && call.remoteStream && remote.srcObject !== call.remoteStream) { remote.srcObject = call.remoteStream; const p = remote.play(); if (p && p.catch) p.catch(() => {}); }
    const local = document.getElementById('localVideo');
    const preview = call.screenSharing && call.screenStream ? call.screenStream : call.localStream;
    if (local && preview && local.srcObject !== preview) { local.srcObject = preview; const p = local.play(); if (p && p.catch) p.catch(() => {}); }
  }

  // ===== ИСХОДЯЩИЙ ЗВОНОК =====
  VM.startCall = function (chat, video) {
    if (!chat) return;
    if (chat.type !== 'dm' && chat.type !== 'bot') { VM.toast('Звонки доступны только в личных чатах', 'info', 2400); return; }
    if (VM.call) { VM.toast('Вы уже в звонке', 'info', 2200); return; }
    const call = {
      id: uid('call'), direction: 'out', state: 'ringing', mode: 'pending', video: !!video,
      chatId: chat.id, chatType: chat.type, chatTitle: chat.title, peerId: chat.peerId || chat.id,
      peerName: chat.title, peerUsername: chat.username || '',
      peerAvatar: chat.avatar || { text: VM.initials(chat.title), grad: 'violet' },
      startedAt: 0, duration: 0, muted: false, camOff: false, screenSharing: false,
      localStream: null, remoteStream: null, pc: null, pendingIce: [], pendingOffer: null, remoteDescSet: false, remoteHasVideo: false, ended: false
    };
    VM.call = call;
    VM.closePopMenu(); if (VM.closeOverlay) VM.closeOverlay();
    if (VM.stopVoice) VM.stopVoice();
    renderCall();
    const real = realMode();
    const isBot = call.chatType === 'bot' || call.peerId === 'vinbot';
    if (real && !isBot) {
      // настоящий вызов через сервер: ждём ответа до 30 секунд
      call.fallbackTimer = setTimeout(() => {
        if (VM.call === call && call.direction === 'out' && call.state === 'ringing' && call.mode === 'pending') {
          post({ type: 'cancel', callId: call.id });
          finalizeCall(call, 'canceled', null, { toastText: 'Собеседник не отвечает' });
        }
      }, REAL_RING_TIMEOUT_MS);
    } else {
      // ВинБот или демо-режим без сервера: через пару мгновений включаем наглядный демо-режим
      call.fallbackTimer = setTimeout(() => {
        if (VM.call === call && call.direction === 'out' && call.state === 'ringing' && call.mode === 'pending') {
          post({ type: 'cancel', callId: call.id });
          enterDemo(call, isBot ? 'ВинБот не отвечает на звонки — включён демо-режим' : '');
        }
      }, real ? BOT_DEMO_DELAY_MS : DEMO_FALLBACK_MS);
    }
    acquireLocalMedia(call);
    if (!(real && isBot)) {
      post({
        type: 'invite', callId: call.id, chatId: chat.id, chatType: chat.type, chatTitle: chat.title, chatUsername: chat.username,
        chatAvatar: chat.avatar, video: !!video, fromName: VM.state.user.name, fromUsername: VM.state.user.username,
        fromAvatar: VM.userAvatarData(), peerId: call.peerId
      });
    }
    VM.sfx('call');
  };

  function enterDemo(call, text) {
    if (VM.call !== call || call.ended) return;
    clearTimeout(call.fallbackTimer);
    call.mode = 'demo'; call.state = 'active'; call.startedAt = Date.now(); call.duration = 0;
    startTimer(call);
    renderCall();
    VM.sfx('call');
    VM.toast(text || 'Собеседник не ответил — включён демо-режим', 'info', 3000);
  }

  function startTimer(call) {
    clearInterval(call.timerId);
    call.timerId = setInterval(() => {
      if (VM.call !== call || call.ended) return;
      call.duration = Math.max(0, Math.floor((Date.now() - call.startedAt) / 1000));
      const el = document.getElementById('callTimer');
      if (el) el.textContent = fmtDuration(call.duration);
    }, 500);
    const el = document.getElementById('callTimer');
    if (el) el.textContent = fmtDuration(0);
  }
  function activateCall(call) {
    if (call.ended || call.state === 'active') return;
    call.state = 'active';
    if (!call.startedAt) call.startedAt = Date.now();
    startTimer(call);
    renderCall();
  }

  // ===== WEBRTC =====
  function createPeer(call) {
    if (call.pc) return call.pc;
    let pc;
    try { pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }); }
    catch (e) { pc = new RTCPeerConnection(); }
    call.pc = pc;
    pc.onicecandidate = function (e) { if (e.candidate) post({ type: 'ice', callId: call.id, candidate: e.candidate }); };
    pc.ontrack = function (e) {
      let stream = e.streams && e.streams[0];
      if (!stream) { if (!call.remoteStream) call.remoteStream = new MediaStream(); call.remoteStream.addTrack(e.track); stream = call.remoteStream; }
      call.remoteStream = stream;
      call.remoteHasVideo = !!(stream.getVideoTracks && stream.getVideoTracks().length);
      if (call.state === 'connecting') activateCall(call);
      bindMedia(call);
      if (VM.call === call) renderCall();
    };
    pc.onconnectionstatechange = function () {
      if (call.ended || call.pc !== pc) return;
      const s = pc.connectionState;
      if (s === 'connected') { if (call.state === 'connecting') activateCall(call); }
      else if (s === 'failed') { degradeToDemo(call); }
    };
    return pc;
  }
  function addLocalTracks(call) {
    const pc = call.pc, stream = call.localStream;
    if (stream) {
      stream.getTracks().forEach(t => { try { pc.addTrack(t, stream); } catch (e) {} });
    } else {
      try { pc.addTransceiver('audio', { direction: 'recvonly' }); if (call.video) pc.addTransceiver('video', { direction: 'recvonly' }); } catch (e) {}
    }
  }
  function flushIce(call) {
    if (!call.pc) return Promise.resolve();
    const list = call.pendingIce || []; call.pendingIce = [];
    return Promise.all(list.map(c => call.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {})));
  }
  function onRemoteIce(call, cand) {
    if (!cand) return;
    if (call.pc && call.remoteDescSet) call.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    else (call.pendingIce = call.pendingIce || []).push(cand);
  }

  function onAccepted(call) {
    if (VM.call !== call || call.ended || call.direction !== 'out') return;
    if (call.mode !== 'pending' || call.state !== 'ringing') return;
    clearTimeout(call.fallbackTimer);
    call.mode = 'webrtc'; call.state = 'connecting'; call.startedAt = Date.now(); call.duration = 0;
    renderCall();
    (async function () {
      await acquireLocalMedia(call);
      if (VM.call !== call || call.ended) return;
      const pc = createPeer(call);
      addLocalTracks(call);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        post({ type: 'offer', callId: call.id, sdp: pc.localDescription });
      } catch (e) { console.warn(e); degradeToDemo(call); }
    })();
  }

  VM.acceptCall = function () {
    const call = VM.call; if (!call || call.direction !== 'in' || call.state !== 'ringing') return;
    clearTimeout(call.incomingTimer); clearInterval(call.ringInterval);
    call.state = 'connecting'; call.mode = 'webrtc'; call.startedAt = Date.now(); call.duration = 0;
    post({ type: 'accept', callId: call.id });
    renderCall();
    (async function () {
      await acquireLocalMedia(call);
      if (VM.call !== call || call.ended) return;
      createPeer(call);
      addLocalTracks(call);
      renderCall();
      if (call.pendingOffer) { const sdp = call.pendingOffer; call.pendingOffer = null; applyOffer(call, sdp); }
      call.offerWait = setTimeout(() => {
        if (VM.call === call && !call.ended && call.state === 'connecting' && !call.remoteDescSet) degradeToDemo(call);
      }, OFFER_WAIT_MS);
    })();
  };
  function onOffer(call, msg) {
    if (call.direction !== 'in' || call.ended) return;
    if (!call.pc) { call.pendingOffer = msg.sdp; return; }
    applyOffer(call, msg.sdp);
  }
  function applyOffer(call, sdp) {
    (async function () {
      try {
        if (!call.pc || call.ended) return;
        clearTimeout(call.offerWait);
        await call.pc.setRemoteDescription(sdp);
        call.remoteDescSet = true;
        await flushIce(call);
        const answer = await call.pc.createAnswer();
        await call.pc.setLocalDescription(answer);
        post({ type: 'answer', callId: call.id, sdp: call.pc.localDescription });
      } catch (e) { console.warn(e); degradeToDemo(call); }
    })();
  }
  function onAnswer(call, msg) {
    (async function () {
      try {
        if (!call.pc || call.ended) return;
        await call.pc.setRemoteDescription(msg.sdp);
        call.remoteDescSet = true;
        await flushIce(call);
        activateCall(call);
      } catch (e) { console.warn(e); degradeToDemo(call); }
    })();
  }
  function closePeer(call) {
    clearTimeout(call.offerWait);
    if (call.pc) {
      const pc = call.pc; call.pc = null;
      try { pc.onicecandidate = null; pc.ontrack = null; pc.onconnectionstatechange = null; pc.close(); } catch (e) {}
    }
    call.remoteDescSet = false; call.pendingIce = []; call.remoteStream = null; call.remoteHasVideo = false;
  }
  function degradeToDemo(call) {
    if (VM.call !== call || call.ended) return;
    closePeer(call);
    call.mode = 'demo';
    if (call.state !== 'active') { call.state = 'active'; if (!call.startedAt) call.startedAt = Date.now(); call.duration = 0; startTimer(call); }
    renderCall();
    VM.toast('WebRTC-соединение не установилось — включён демо-режим', 'info', 3200);
  }
  // ===== ЗАВЕРШЕНИЕ ЗВОНКА =====
  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} }); } catch (e) {}
  }
  function cleanupCall(call) {
    call.ended = true;
    clearTimeout(call.fallbackTimer); clearTimeout(call.incomingTimer); clearTimeout(call.offerWait);
    clearInterval(call.ringInterval); clearInterval(call.timerId);
    closePeer(call);
    stopStream(call.localStream); stopStream(call.screenStream);
    call.localStream = null; call.screenStream = null; call.camTrack = null;
    call.screenSharing = false;
  }
  function logCall(call, status, duration) {
    if (realMode()) {
      // В серверном режиме запись о звонке создаёт только звонящий (direction:'out').
      // Собеседнику она приходит по WebSocket с обратным направлением.
      if (call.direction !== 'out') { if (VM.state.ui.nav === 'calls' && VM.refreshPage) VM.refreshPage(); return; }
      const chat = VM.getChat(call.chatId);
      if (!chat) { if (VM.state.ui.nav === 'calls' && VM.refreshPage) VM.refreshPage(); return; }
      VM.net.logCall(chat.id, { video: !!call.video, status: status, duration: Math.max(0, Math.round(duration || 0)) }).catch(function () {});
      return;
    }
    const chat = VM.getChat(call.chatId);
    if (!chat) return;
    const msg = {
      id: uid('m'), from: call.direction === 'out' ? 'me' : (chat.peerId || 'me'), ts: Date.now(), type: 'call',
      call: { direction: call.direction, video: !!call.video, status: status, duration: Math.max(0, Math.round(duration || 0)) },
      reactions: {}, status: 'read', read: true
    };
    chat.messages.push(msg);
    VM.saveState();
    if (VM.isActiveChat(chat.id)) { if (VM.renderMessages) VM.renderMessages(true); }
    if (VM.renderChatListOnly) VM.renderChatListOnly();
    if (VM.renderRailOnly) VM.renderRailOnly();
    if (VM.state.ui.infoOpen) { const d = document.getElementById('infoDrawer'); if (d && VM.infoDrawerHtml) d.innerHTML = VM.infoDrawerHtml(); }
    if (VM.state.ui.nav === 'calls' && VM.refreshPage) VM.refreshPage();
  }
  function finalizeCall(call, status, durationOverride, opts) {
    if (!call || call.ended || VM.call !== call) return;
    opts = opts || {};
    const wasActive = call.state === 'active' || call.mode === 'webrtc';
    const duration = status === 'answered' ? (durationOverride != null ? durationOverride : Math.max(0, Math.round(call.duration || 0))) : 0;
    cleanupCall(call);
    VM.call = null;
    if (VM.els.callRoot) VM.els.callRoot.innerHTML = '';
    document.body.classList.remove('in-call');
    if (!opts.silent) {
      logCall(call, status, duration);
      VM.sfx(status === 'answered' ? 'end' : 'error');
      if (opts.toastText) VM.toast(opts.toastText, status === 'answered' ? 'success' : 'call', 3000);
    }
  }
  VM.endCall = function (reason, silent) {
    const call = VM.call; if (!call) return;
    const r = reason || 'hangup';
    if (call.state === 'ringing') {
      if (call.direction === 'out') {
        post({ type: 'cancel', callId: call.id });
        finalizeCall(call, 'canceled', null, { silent: silent, toastText: 'Звонок отменён' });
      } else {
        if (r === 'decline') { post({ type: 'decline', callId: call.id, reason: 'declined' }); finalizeCall(call, 'declined', null, { silent: silent, toastText: 'Звонок отклонён' }); }
        else { finalizeCall(call, 'missed', null, { silent: silent, toastText: `Пропущенный звонок от ${VM.firstName(call.peerName)}` }); }
      }
      return;
    }
    // соединяется или идёт разговор
    let dur = null;
    if (call.state === 'active' || call.startedAt) dur = Math.max(0, Math.floor((Date.now() - (call.startedAt || Date.now())) / 1000));
    if (call.direction === 'in' && call.state === 'connecting' && call.mode !== 'webrtc') dur = null;
    const status = (call.state === 'active' || (dur != null && call.mode === 'webrtc')) ? 'answered' : (call.direction === 'out' ? 'canceled' : 'missed');
    post({ type: 'hangup', callId: call.id });
    finalizeCall(call, status, dur, { silent: silent, toastText: status === 'answered' ? `Звонок завершён · ${fmtDuration(dur || 0)}` : (call.direction === 'out' ? 'Звонок отменён' : 'Звонок завершён') });
  };

  // ===== УПРАВЛЕНИЕ ЗВОНКОМ =====
  VM.callToggleMute = function () {
    const call = VM.call; if (!call) return;
    call.muted = !call.muted;
    if (call.localStream) call.localStream.getAudioTracks().forEach(t => { t.enabled = !call.muted; });
    renderCall();
    VM.toast(call.muted ? 'Микрофон выключен' : 'Микрофон включён', 'info', 1400);
  };
  VM.callToggleCam = function () {
    const call = VM.call; if (!call) return;
    if (!call.video) { VM.toast('Это аудиозвонок — камера выключена', 'info', 1600); return; }
    call.camOff = !call.camOff;
    if (call.localStream) call.localStream.getVideoTracks().forEach(t => { t.enabled = !call.camOff; });
    renderCall();
    VM.toast(call.camOff ? 'Камера выключена' : 'Камера включена', 'info', 1400);
  };
  function stopScreenShare(call) {
    stopStream(call.screenStream); call.screenStream = null; call.screenSharing = false;
    renderCall();
  }
  VM.callToggleScreen = async function () {
    const call = VM.call; if (!call || call.state !== 'active') return;
    if (call.screenSharing) { stopScreenShare(call); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { VM.toast('Демонстрация экрана не поддерживается этим браузером', 'info', 2600); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      if (VM.call !== call || call.ended) { stopStream(stream); return; }
      call.screenStream = stream; call.screenSharing = true;
      const tr = stream.getVideoTracks()[0];
      if (tr) tr.addEventListener('ended', () => { if (VM.call === call && call.screenSharing) stopScreenShare(call); });
      renderCall();
      VM.toast('Экран показывается в мини-окне (предпросмотр)', 'info', 2400);
    } catch (e) { /* пользователь отменил выбор */ }
  };

  // ===== ОТРИСОВКА ЭКРАНА ЗВОНКА =====
  function callStatusText(call) {
    if (call.state === 'ringing') return call.direction === 'out' ? 'Вызываем…' : (call.video ? 'Входящий видеозвонок…' : 'Входящий звонок…');
    if (call.state === 'connecting') return 'Соединение…';
    if (call.mode === 'demo') return 'Демо-режим · собеседник не в сети';
    return 'Соединено';
  }
  function callChipsHtml(call) {
    const chips = [];
    if (call.state === 'ringing') {
      chips.push(`<span class="call-chip">${ICON(call.video ? 'video' : 'phone', 12)} ${call.video ? 'Видеозвонок' : 'Аудиозвонок'}</span>`);
    } else if (call.state === 'connecting') {
      chips.push(`<span class="call-chip">${ICON('refresh', 12)} Устанавливаем соединение</span>`);
    } else if (call.mode === 'webrtc') {
      chips.push(`<span class="call-chip live">${ICON('shield', 12)} WebRTC · P2P</span>`);
      chips.push(`<span class="call-chip">${ICON(call.video ? 'video' : 'phone', 12)} ${call.video ? 'Видео' : 'Аудио'}</span>`);
    } else if (call.mode === 'demo') {
      chips.push(`<span class="call-chip demo">${ICON('sparkles', 12)} Демо-режим</span>`);
      chips.push(`<span class="call-chip">${ICON(call.video ? 'video' : 'phone', 12)} ${call.video ? 'Видео' : 'Аудио'}</span>`);
    }
    return chips.join('');
  }
  function callControlsHtml(call) {
    if (call.state === 'ringing' && call.direction === 'in') {
      return `<div class="call-controls">
        <button class="call-ctrl end" data-action="call-decline" data-tip="Отклонить" aria-label="Отклонить звонок">${ICON('phoneOff', 22)}</button>
        <button class="call-ctrl accept" data-action="call-accept" data-tip="Ответить" aria-label="Ответить на звонок">${ICON(call.video ? 'video' : 'phone', 22)}</button>
      </div>`;
    }
    const active = call.state === 'active';
    const btns = [];
    btns.push(`<button class="call-ctrl ${call.muted ? 'off' : ''}" data-action="call-mute" data-tip="${call.muted ? 'Включить микрофон' : 'Выключить микрофон'}" aria-label="${call.muted ? 'Включить микрофон' : 'Выключить микрофон'}" aria-pressed="${call.muted}">${ICON(call.muted ? 'micOff' : 'mic', 21)}</button>`);
    if (call.video) btns.push(`<button class="call-ctrl ${call.camOff ? 'off' : ''}" data-action="call-cam" data-tip="${call.camOff ? 'Включить камеру' : 'Выключить камеру'}" aria-label="${call.camOff ? 'Включить камеру' : 'Выключить камеру'}" aria-pressed="${call.camOff}">${ICON(call.camOff ? 'videoOff' : 'video', 21)}</button>`);
    if (active) btns.push(`<button class="call-ctrl ${call.screenSharing ? 'active' : ''}" data-action="call-screen" data-tip="${call.screenSharing ? 'Остановить показ экрана' : 'Показать экран'}" aria-label="Показать экран" aria-pressed="${call.screenSharing}">${ICON(call.screenSharing ? 'screenOff' : 'screen', 21)}</button>`);
    btns.push(`<button class="call-ctrl end" data-action="call-end" data-tip="${call.state === 'ringing' ? 'Отменить звонок' : 'Завершить звонок'}" aria-label="Завершить звонок">${ICON('phoneOff', 22)}</button>`);
    return `<div class="call-controls">${btns.join('')}</div>`;
  }
  function roundLabelHtml(call) {
    if (call.state === 'ringing' && call.direction === 'out') return `<div class="call-round-label">Ожидание ответа…</div>`;
    if (call.state === 'connecting') return `<div class="call-round-label">Секунду, соединяем…</div>`;
    const notes = [];
    if (call.muted) notes.push('Микрофон выключен');
    if (call.screenSharing) notes.push('Вы показываете экран');
    return notes.length ? `<div class="call-round-label">${esc(notes.join(' · '))}</div>` : '';
  }
  function renderCall() {
    const root = VM.els.callRoot; if (!root) return;
    const call = VM.call;
    document.body.classList.toggle('in-call', !!call);
    if (!call) { root.innerHTML = ''; return; }
    const ringing = call.state === 'ringing';
    const hasRemote = call.mode === 'webrtc' && (call.remoteHasVideo || (call.remoteStream && call.remoteStream.getVideoTracks && call.remoteStream.getVideoTracks().length > 0));
    const active = call.state === 'active';
    const squircle = call.chatType === 'bot';
    const pipVisible = call.video || call.screenSharing;
    const pipHasVideo = call.screenSharing ? !!call.screenStream : (call.localStream && call.localStream.getVideoTracks && call.localStream.getVideoTracks().length > 0 && !call.camOff);
    let pipText = 'Камера выключена';
    if (call.screenSharing) pipText = 'Показ экрана';
    else if (call.camOff) pipText = call.video ? 'Камера выключена' : 'Нет камеры';
    else if (call.video && !pipHasVideo) pipText = 'Камера недоступна';
    else if (!call.video) pipText = 'Аудиозвонок';
    const pip = pipVisible ? `<div class="call-pip ${call.screenSharing ? 'screenshare' : ''} ${pipHasVideo ? 'has-video' : ''}">
        <video id="localVideo" autoplay playsinline muted aria-label="Ваше видео"></video>
        <div class="pip-fallback">${ICON(call.video ? (call.camOff ? 'videoOff' : 'video') : 'mic', 22)}<span>${pipsafe(pipText)}</span></div>
      </div>` : '';
    const timer = active ? `<span class="call-timer" id="callTimer">${fmtDuration(call.duration || 0)}</span>` : (ringing || call.state === 'connecting' ? `<span class="call-timer" id="callTimer">${call.state === 'connecting' ? '•••' : '00:00'}</span>` : '');
    root.innerHTML = `<div class="call-overlay" role="dialog" aria-modal="true" aria-label="Звонок ${esc(call.peerName)}">
      <div class="call-card ${ringing ? 'is-ringing' : ''} ${hasRemote ? 'has-remote' : ''}">
        <div class="call-remote">
          <div class="call-ambient"><span class="amb-blob b1"></span><span class="amb-blob b2"></span><span class="amb-blob b3"></span></div>
          <video id="remoteVideo" class="call-remote-video" autoplay playsinline aria-label="Видео собеседника"></video>
          <div class="call-person">
            <div class="call-avatar-ring"><span class="call-ring"></span><span class="call-ring r2"></span><span class="call-ring r3"></span>${avatarHtml(call.peerAvatar, '', { squircle: squircle })}</div>
            <div class="call-name">${esc(call.peerName)}</div>
            <div class="call-status">${esc(callStatusText(call))}</div>
            <div class="call-chips">${callChipsHtml(call)}</div>
          </div>
          <div class="call-topbar">
            <div class="call-brand"><span class="call-brand-mark">V</span><div><b>VinMair</b><span>${call.video ? 'Видеозвонок' : 'Аудиозвонок'}</span></div></div>
            ${timer}
            <span class="call-secure">${ICON('shield', 13)} ${call.mode === 'demo' ? 'Демо-режим' : 'Защищённое соединение'}</span>
          </div>
          ${pip}
          ${roundLabelHtml(call)}
          ${callControlsHtml(call)}
        </div>
      </div>
    </div>`;
    bindMedia(call);
  }
  function pipsafe(s) { return esc(s); }
  VM.renderCall = renderCall;
})();
