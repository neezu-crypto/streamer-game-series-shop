const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAZcjQPHphENs-Bb7IfdL2qTtOMhJrRP54',
  authDomain: 'soop-stock-market.firebaseapp.com',
  databaseURL: 'https://soop-stock-market-default-rtdb.firebaseio.com',
  projectId: 'soop-stock-market',
  storageBucket: 'soop-stock-market.firebasestorage.app',
  messagingSenderId: '997788925900',
  appId: '1:997788925900:web:cdddfe20075aa199a3a769'
};
const DISPLAY_MS = 5000;
const OWNED_EMOTE_CACHE_TTL_MS = 30000;
const moduleUrl = new URL(import.meta.url);
const gameId = moduleUrl.searchParams.get('game') || '';
const requestedSdkVersion = moduleUrl.searchParams.get('sdk') || '12.16.0';
const sdkVersion = ['10.7.0', '12.16.0'].includes(requestedSdkVersion) ? requestedSdkVersion : '12.16.0';
const allowedGames = new Set([
  'streamerLifeGame', 'soopStockMarket', 'streamBetMarket',
  'interior3dViewer', 'streamerJurumable', 'onyuVn', 'dontPressButton', 'streamerFanPage'
]);

if (!allowedGames.has(gameId)) {
  console.error('[게임시리즈 감정표현] 알 수 없는 게임 ID입니다.', gameId);
} else {
  const sdkRoot = `https://www.gstatic.com/firebasejs/${sdkVersion}`;
  const [appSdk, authSdk, databaseSdk, functionsSdk] = await Promise.all([
    import(`${sdkRoot}/firebase-app.js`),
    import(`${sdkRoot}/firebase-auth.js`),
    import(`${sdkRoot}/firebase-database.js`),
    import(`${sdkRoot}/firebase-functions.js`)
  ]);
  await install({ appSdk, authSdk, databaseSdk, functionsSdk });
}

async function install({ appSdk, authSdk, databaseSdk, functionsSdk }) {
  const { getApps, initializeApp } = appSdk;
  const { getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider } = authSdk;
  const { getDatabase, onChildAdded, ref } = databaseSdk;
  const { getFunctions, httpsCallable } = functionsSdk;
  let app = getApps().find((item) => item.name === '[DEFAULT]');
  if (!app && moduleUrl.searchParams.get('standalone') === '1') app = initializeApp(FIREBASE_CONFIG);
  for (let attempt = 0; !app && attempt < 60; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    app = getApps().find((item) => item.name === '[DEFAULT]');
  }
  if (!app) {
    console.error('[게임시리즈 감정표현] 페이지 Firebase 앱이 준비되지 않았습니다.');
    return;
  }
  const auth = getAuth(app);
  const db = getDatabase(app);
  const functions = getFunctions(app, 'us-central1');
  const getOwnedEmotes = httpsCallable(functions, 'gameSeriesShopGetOwnedEmotes');
  const sendEmote = httpsCallable(functions, 'gameSeriesShopSendEmote');
  const mutateFanpageDecoration = httpsCallable(functions, 'gameSeriesFanPageDecoration');
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  const stylesheetUrl = new URL('./game-series-emotes.css', import.meta.url);
  stylesheetUrl.searchParams.set('v', moduleUrl.searchParams.get('v') || '20261028-emote-modal-bottom-right');
  stylesheet.href = stylesheetUrl.href;
  document.head.append(stylesheet);

  const launcher = document.createElement('div');
  launcher.id = 'game-series-emote-launcher';
  launcher.innerHTML = '<button id="game-series-emote-button" type="button" aria-haspopup="dialog" aria-expanded="false">감정표현</button><span id="game-series-emote-tooltip" role="tooltip">단축키 E · ㄷ</span>';
  const picker = document.createElement('div');
  picker.id = 'game-series-emote-picker';
  picker.hidden = true;
  picker.setAttribute('role', 'dialog');
  picker.setAttribute('aria-modal', 'true');
  picker.setAttribute('aria-labelledby', 'gs-emote-title');
  const dialog = document.createElement('section');
  dialog.className = 'gs-emote-dialog';
  const dialogHead = document.createElement('div');
  dialogHead.className = 'gs-emote-dialog-head';
  const title = document.createElement('h2');
  title.className = 'gs-emote-dialog-title';
  title.id = 'gs-emote-title';
  title.textContent = '감정표현';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'gs-emote-close';
  closeButton.setAttribute('aria-label', '감정표현 닫기');
  closeButton.textContent = '×';
  dialogHead.append(title, closeButton);
  const hint = document.createElement('p');
  hint.className = 'gs-emote-dialog-hint';
  hint.textContent = '사용할 스티커를 끌어 원하는 곳에 놓아 주세요.';
  const grid = document.createElement('div');
  grid.className = 'gs-emote-grid';
  grid.setAttribute('aria-live', 'polite');
  dialog.append(dialogHead, hint, grid);
  picker.append(dialog);
  const stage = document.createElement('div');
  stage.id = 'game-series-emote-stage';
  stage.setAttribute('aria-hidden', 'true');
  const decorationStage = document.createElement('div');
  decorationStage.id = 'game-series-fanpage-decoration-stage';
  decorationStage.setAttribute('aria-label', '팬페이지 장식 스티커');
  decorationStage.hidden = true;
  const loginGate = document.createElement('div');
  loginGate.id = 'game-series-emote-login';
  loginGate.hidden = true;
  loginGate.setAttribute('role', 'dialog');
  loginGate.setAttribute('aria-modal', 'true');
  loginGate.setAttribute('aria-labelledby', 'gs-emote-login-title');
  loginGate.innerHTML = '<section class="gs-emote-login-card"><button class="gs-emote-close" type="button" aria-label="로그인 안내 닫기">×</button><h2 id="gs-emote-login-title">다이스 스티커 무료 이용</h2><p>로그인 유저와 인증 스트리머는 주사위 스티커를 무료로 사용할 수 있어요. 로그인해 주세요.</p><div class="gs-emote-login-actions"></div></section>';
  document.body.append(launcher, picker, loginGate, stage, decorationStage);

  const launchButton = launcher.querySelector('button');
  const loginActions = loginGate.querySelector('.gs-emote-login-actions');
  const loginCloseButton = loginGate.querySelector('.gs-emote-close');
  let owned = [];
  let ownedCacheUid = '';
  let ownedLoadedAt = 0;
  let catalog = null;
  let catalogPromise = null;
  let loadPromise = null;
  let loadPromiseUid = '';
  let unsubscribe = null;
  let subscriptionVersion = 0;
  const activePops = new Map();
  const pendingClientEvents = new Map();
  const pendingFanpageAdds = new Map();
  let dragState = null;
  let currentRoom = initialRoomId();
  let currentUser = auth.currentUser || null;
  let authInitialized = false;
  let authReadyResolve;
  let pendingLogin = false;
  let fanpageContext = readFanpageContext();
  const fanpageDecorations = new Map();
  let decorationDragState = null;
  const authReady = new Promise((resolve) => { authReadyResolve = resolve; });

  onAuthStateChanged(auth, (user) => {
    const wasInitialized = authInitialized;
    const previousUid = currentUser?.uid || '';
    currentUser = user || null;
    if (wasInitialized && previousUid !== (currentUser?.uid || '')) {
      owned = [];
      ownedCacheUid = '';
      ownedLoadedAt = 0;
      loadPromise = null;
      loadPromiseUid = '';
    }
    if (!authInitialized) {
      authInitialized = true;
      authReadyResolve(user || null);
    }
    if (pendingLogin && user && !user.isAnonymous) {
      pendingLogin = false;
      closeLoginGate();
      openPicker();
      return;
    }
    if (wasInitialized && !picker.hidden) {
      if (!user) {
        closePicker();
        showLoginGate();
        return;
      }
      loadOwned().catch(() => {});
    }
  }, (error) => {
    console.error('[게임시리즈 감정표현] 로그인 상태 확인 실패:', error);
    if (!authInitialized) {
      authInitialized = true;
      authReadyResolve(null);
    }
  });

  function initialRoomId() {
    const query = moduleUrl.searchParams.get('roomParam');
    const params = new URLSearchParams(location.search);
    const candidate = window.__gameSeriesEmoteRoomId
      || (query && params.get(query))
      || params.get('room')
      || params.get('roomId')
      || params.get('roomCode')
      || params.get('code')
      || 'public';
    return String(candidate || 'public');
  }

  function readFanpageContext(value = window.__streamerFanPageEmotes) {
    if (gameId !== 'streamerFanPage' || !value || typeof value !== 'object') {
      return { streamerId: '', isStreamerOwner: false, decorations: [], layout: 0, previewing: false };
    }
    return {
      streamerId: String(value.streamerId || '').trim().toLowerCase(),
      isStreamerOwner: value.isStreamerOwner === true,
      decorations: Array.isArray(value.decorations) ? value.decorations : [],
      layout: [1, 2, 3, 4, 5].includes(Number(value.layout)) ? Number(value.layout) : 0,
      previewing: value.previewing === true
    };
  }

  function setFanpageContext(value) {
    if (gameId !== 'streamerFanPage') return;
    const next = readFanpageContext(value);
    fanpageContext = next;
    fanpageDecorations.clear();
    clearDecorationDrag();
    for (const pending of pendingFanpageAdds.values()) {
      if (pending.cleanupTimer) window.clearTimeout(pending.cleanupTimer);
    }
    pendingFanpageAdds.clear();
    for (const item of next.decorations) {
      if (item && typeof item.id === 'string' && typeof item.stickerId === 'string') {
        fanpageDecorations.set(item.id, {
          id: item.id,
          stickerId: item.stickerId,
          x: clampUnit(item.x),
          y: clampUnit(item.y),
          updatedAt: Number(item.updatedAt) || 0
        });
      }
    }
    launcher.hidden = !next.streamerId || !!window.obsstudio || new URLSearchParams(location.search).get('view') === '1';
    decorationStage.hidden = !next.streamerId;
    fanStickers.onContext();
    updatePickerHint();
    renderFanpageDecorations();
    window.requestAnimationFrame(updateFanpageDecorationPositions);
    setRoom(next.streamerId || 'public');
  }

  function updatePickerHint() {
    hint.textContent = gameId === 'streamerFanPage' && fanpageContext.isStreamerOwner
      ? '스티커를 끌어 놓으면 내 팬페이지에 계속 붙어 있어요. 다시 끌어 이동할 수 있어요.'
      : fanStickers.accepting()
        ? '스티커를 끌어 놓으면 지금 보는 곳에 내 스티커 1장이 붙어요. 다시 놓으면 옮겨져요.'
        : '사용할 스티커를 끌어 원하는 곳에 놓아 주세요.';
  }

  function clampUnit(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0.5;
  }

  function setRoom(roomId) {
    const nextRoom = String(roomId || 'public');
    if (nextRoom === currentRoom) return;
    currentRoom = nextRoom;
    clearActivePops();
    if (catalog) subscribeToCurrentRoom();
    else loadCatalog().then(subscribeToCurrentRoom).catch((error) => {
      console.error('[게임시리즈 감정표현] 카탈로그를 불러오지 못했습니다:', error);
    });
  }

  function subscribeToCurrentRoom() {
    const version = ++subscriptionVersion;
    if (unsubscribe) unsubscribe();
    unsubscribe = null;
    roomPathKey(currentRoom).then((roomKey) => {
      if (version !== subscriptionVersion) return;
      const path = `gameSeriesShop/emoteEvents/${gameId}/${roomKey}/events`;
      unsubscribe = onChildAdded(ref(db, path), (snapshot) => {
        const event = snapshot.val();
        if (!event || !event.eventId) return;
        const ageMs = Date.now() - Number(event.createdAt || 0);
        if (ageMs < 0 || ageMs >= Number(event.durationMs || DISPLAY_MS)) return;
        if (event.type === 'fan-sticker') {
          fanStickers.onEvent(event);
          return;
        }
        if (event.type === 'fanpage-decoration') {
          if (gameId === 'streamerFanPage') {
            const pending = pendingFanpageAdds.get(String(event.clientMutationId || ''));
            if (pending) {
              pending.serverObserved = true;
              settlePendingFanpageAdd(String(event.clientMutationId), pending);
            }
            applyFanpageDecorationEvent(event);
          }
          return;
        }
        if (activePops.has(event.eventId)) return;
        const sticker = findSticker(event.stickerId);
        if (sticker) {
          const pending = pendingClientEvents.get(String(event.clientEventId || ''));
          if (pending) {
            pending.serverObserved = true;
            settlePendingClientEvent(String(event.clientEventId), pending, event.eventId, sticker, event, Number(event.durationMs || DISPLAY_MS) - ageMs);
          } else {
            showPop(event.eventId, sticker, Number(event.x), Number(event.y), Number(event.durationMs || DISPLAY_MS) - ageMs);
          }
        }
      }, (error) => console.error('[게임시리즈 감정표현] 실시간 구독 실패:', error));
    }).catch((error) => console.error('[게임시리즈 감정표현] 방 식별자 처리 실패:', error));
  }

  async function roomPathKey(roomId) {
    const bytes = new TextEncoder().encode(String(roomId || 'public').trim());
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function findSticker(stickerId) {
    for (const product of catalog?.products || []) {
      const index = (product.preview?.stickers || []).findIndex((item) => item.id === stickerId);
      if (index >= 0) return makeOwnedSticker(product, product.preview.stickers[index], index);
    }
    return null;
  }

  function makeOwnedSticker(product, sticker, index) {
    const columns = Math.max(1, Number(product.preview?.columns) || 1);
    const rows = Math.max(1, Number(product.preview?.rows) || 1);
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = columns === 1 ? 0 : (column / (columns - 1)) * 100;
    const y = rows === 1 ? 0 : (row / (rows - 1)) * 100;
    return {
      id: sticker.id,
      label: sticker.label,
      alt: sticker.alt,
      asset: new URL(product.preview.asset, import.meta.url).href,
      backgroundSize: `${columns * 100}% ${rows * 100}%`,
      backgroundPosition: `${x}% ${y}%`
    };
  }

  function styleArt(element, sticker) {
    element.style.backgroundImage = `url("${sticker.asset}")`;
    element.style.backgroundSize = sticker.backgroundSize;
    element.style.backgroundPosition = sticker.backgroundPosition;
  }

  function renderOwned() {
    grid.replaceChildren();
    if (!owned.length) {
      const empty = document.createElement('p');
      empty.className = 'gs-emote-empty';
      empty.textContent = '현재 사용할 수 있는 스티커가 없어요.';
      grid.append(empty);
      return;
    }

    for (const sticker of owned) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'gs-emote-tile';
      tile.setAttribute('aria-label', `${sticker.label} 스티커를 끌어 놓기`);
      const art = document.createElement('span');
      art.className = 'gs-emote-art';
      art.setAttribute('role', 'img');
      art.setAttribute('aria-label', sticker.alt || sticker.label);
      styleArt(art, sticker);
      const label = document.createElement('span');
      label.className = 'gs-emote-label';
      label.textContent = sticker.label;
      tile.append(art, label);
      tile.addEventListener('pointerdown', (event) => startDrag(event, sticker, tile));
      grid.append(tile);
    }
  }

  async function loadOwned() {
    const user = auth.currentUser || currentUser || (!authInitialized ? await authReady : null);
    if (!user) throw new Error('로그인이 필요합니다.');
    if (ownedCacheUid === user.uid && Date.now() - ownedLoadedAt < OWNED_EMOTE_CACHE_TTL_MS) {
      renderOwned();
      subscribeToCurrentRoom();
      return;
    }
    if (loadPromise && loadPromiseUid === user.uid) return loadPromise;
    const requestUid = user.uid;
    loadPromiseUid = requestUid;
    loadPromise = (async () => {
      await loadCatalog();
      const result = await getOwnedEmotes();
      if ((auth.currentUser?.uid || currentUser?.uid || '') !== requestUid) return;
      if (!result.data?.eligible && user.isAnonymous) {
        closePicker();
        showLoginGate();
        if (loadPromiseUid === requestUid) {
          loadPromise = null;
          loadPromiseUid = '';
        }
        return;
      }
      owned = Array.isArray(result.data?.stickers) ? result.data.stickers
        .map((item) => findSticker(item.id))
        .filter(Boolean) : [];
      ownedCacheUid = requestUid;
      ownedLoadedAt = Date.now();
      renderOwned();
      subscribeToCurrentRoom();
    })().catch((error) => {
      if (loadPromiseUid === requestUid) {
        loadPromise = null;
        loadPromiseUid = '';
        ownedCacheUid = '';
        ownedLoadedAt = 0;
      }
      if ((auth.currentUser?.uid || currentUser?.uid || '') !== requestUid) return;
      grid.replaceChildren();
      const message = document.createElement('p');
      message.className = 'gs-emote-error';
      message.textContent = error?.code === 'functions/unauthenticated'
        ? '로그인 후 무료로 사용할 수 있어요.'
        : '스티커 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
      grid.append(message);
      console.error('[게임시리즈 감정표현] 보유 목록 조회 실패:', error);
      throw error;
    }).finally(() => {
      if (loadPromiseUid === requestUid && ownedCacheUid === requestUid) {
        loadPromise = null;
        loadPromiseUid = '';
      }
    });
    return loadPromise;
  }

  function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch(new URL('./catalog/stickers.json', import.meta.url), { cache: 'no-cache' })
        .then((response) => {
          if (!response.ok) throw new Error('스티커 목록을 불러오지 못했습니다.');
          return response.json();
        })
        .then((data) => { catalog = data; return catalog; })
        .catch((error) => { catalogPromise = null; throw error; });
    }
    return catalogPromise;
  }

  function openPicker() {
    if (!picker.hidden) {
      closePicker();
      return;
    }
    openPickerForCurrentUser().catch((error) => {
      console.error('[게임시리즈 감정표현] 스티커 창을 열지 못했습니다:', error);
      showLoginGate();
    });
  }

  function showPicker() {
    fanStickers.refreshControls();
    picker.hidden = false;
    loginGate.hidden = true;
    launchButton.setAttribute('aria-expanded', 'true');
    closeButton.focus();
    const loading = document.createElement('p');
    loading.className = 'gs-emote-loading';
    loading.textContent = '무료 사용 자격을 확인하고 있어요…';
    grid.replaceChildren(loading);
  }

  async function openPickerForCurrentUser() {
    const user = auth.currentUser || currentUser || (!authInitialized ? await authReady : null);
    showPicker();
    if (!user) {
      closePicker();
      showLoginGate();
      return;
    }
    try {
      await loadOwned();
    } catch (error) {
      if (error?.code === 'functions/unauthenticated') {
        closePicker();
        showLoginGate();
        return;
      }
      const message = document.createElement('p');
      message.className = 'gs-emote-error';
      message.textContent = '스티커 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
      grid.replaceChildren(message);
      console.error('[게임시리즈 감정표현] 무료 스티커 조회 실패:', error);
    }
  }

  function closePicker() {
    picker.hidden = true;
    launchButton.setAttribute('aria-expanded', 'false');
    launchButton.focus({ preventScroll: true });
  }

  function showLoginGate() {
    picker.hidden = true;
    loginGate.hidden = false;
    loginActions.replaceChildren();
    const existingLoginModal = window.streamerFanPageOpenLoginModal || window.sbmOpenLoginModal || window.onyuOpenLoginModal;
    const googleButton = document.createElement('button');
    googleButton.type = 'button';
    googleButton.className = 'gs-emote-login-button';
    googleButton.textContent = existingLoginModal ? '로그인 방법 선택' : 'Google 로그인';
    googleButton.addEventListener('click', () => {
      pendingLogin = true;
      closeLoginGate();
      if (window.streamerFanPageOpenLoginModal) return window.streamerFanPageOpenLoginModal();
      if (window.sbmOpenLoginModal) return window.sbmOpenLoginModal();
      if (window.onyuOpenLoginModal) return window.onyuOpenLoginModal();
      if (window.__firebaseAuth?.signIn) return window.__firebaseAuth.signIn();
      if (typeof window.loginWithGoogle === 'function') return window.loginWithGoogle();
      if (typeof window.sbmSignIn === 'function') return window.sbmSignIn();
      if (document.getElementById('authBtn')) {
        document.getElementById('authBtn').click();
        return;
      }
      return signInWithPopup(auth, new GoogleAuthProvider()).catch((error) => {
        pendingLogin = false;
        console.error('[게임시리즈 감정표현] Google 로그인 실패:', error);
        showLoginGate();
      });
    });
    loginActions.append(googleButton);
    if (typeof window.loginWithKakao === 'function') {
      const kakaoButton = document.createElement('button');
      kakaoButton.type = 'button';
      kakaoButton.className = 'gs-emote-login-button gs-emote-login-secondary';
      kakaoButton.textContent = '카카오 로그인';
      kakaoButton.addEventListener('click', () => {
        pendingLogin = true;
        closeLoginGate();
        window.loginWithKakao();
      });
      loginActions.append(kakaoButton);
    }
    loginCloseButton.focus();
  }

  function closeLoginGate() {
    loginGate.hidden = true;
  }

  function setGhostPosition(ghost, x, y) {
    ghost.style.left = `${x}px`;
    ghost.style.top = `${y}px`;
  }

  function startDrag(event, sticker, tile) {
    if (event.button !== 0) return;
    event.preventDefault();
    const ghost = document.createElement('span');
    ghost.className = 'gs-emote-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    styleArt(ghost, sticker);
    document.body.append(ghost);
    setGhostPosition(ghost, event.clientX, event.clientY);
    dragState = { pointerId: event.pointerId, sticker, ghost, moved: false, startX: event.clientX, startY: event.clientY };
    try { tile.setPointerCapture(event.pointerId); } catch (_) { /* Pointer capture may be unavailable in older browsers. */ }
    document.addEventListener('pointermove', onDragMove, true);
    document.addEventListener('pointerup', onDragEnd, true);
    document.addEventListener('pointercancel', onDragCancel, true);
  }

  function onDragMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    if (Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY) > 5) dragState.moved = true;
    setGhostPosition(dragState.ghost, event.clientX, event.clientY);
  }

  function finishDrag(event, cancel) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    const current = dragState;
    dragState = null;
    current.ghost.remove();
    document.removeEventListener('pointermove', onDragMove, true);
    document.removeEventListener('pointerup', onDragEnd, true);
    document.removeEventListener('pointercancel', onDragCancel, true);
    if (cancel) return;
    if (!current.moved) return;
    closePicker();
    if (gameId === 'streamerFanPage' && fanpageContext.isStreamerOwner && fanpageContext.streamerId) {
      const position = fanpagePosition(event.clientX, event.clientY);
      addFanpageDecorationOptimistically(current.sticker, position);
      return;
    }
    if (gameId === 'streamerFanPage' && fanpageContext.streamerId && fanStickers.accepting() && fanStickers.place(current.sticker, event.clientX, event.clientY)) return;
    const x = Math.min(1, Math.max(0, event.clientX / Math.max(1, window.innerWidth)));
    const y = Math.min(1, Math.max(0, event.clientY / Math.max(1, window.innerHeight)));
    sendAt(current.sticker, x, y).catch(() => {});
  }

  function onDragEnd(event) { finishDrag(event, false); }
  function onDragCancel(event) { finishDrag(event, true); }

  async function sendAt(sticker, x, y) {
    const clientEventId = createClientEventId();
    const pending = { localEventId: `pending-${clientEventId}`, serverObserved: false, cleanupTimer: 0 };
    pendingClientEvents.set(clientEventId, pending);
    pending.cleanupTimer = window.setTimeout(() => {
      if (pendingClientEvents.get(clientEventId) === pending) pendingClientEvents.delete(clientEventId);
    }, DISPLAY_MS + 10000);
    showPop(pending.localEventId, sticker, x, y, DISPLAY_MS);
    try {
      if (!auth.currentUser) throw new Error('로그인이 필요합니다.');
      const result = await sendEmote({ gameId, roomId: currentRoom, stickerId: sticker.id, x, y, clientEventId });
      pending.serverEventId = result.data?.eventId || '';
    } catch (error) {
      if (!pending.serverObserved) {
        clearPendingClientEvent(clientEventId, pending);
        removeActivePop(pending.localEventId);
      }
      console.error('[게임시리즈 감정표현] 전송 실패:', error);
      if (error?.code === 'functions/permission-denied' || error?.code === 'functions/unauthenticated') showLoginGate();
    }
  }

  function createClientEventId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function clearPendingClientEvent(clientEventId, pending) {
    if (pending.cleanupTimer) window.clearTimeout(pending.cleanupTimer);
    if (pendingClientEvents.get(clientEventId) === pending) pendingClientEvents.delete(clientEventId);
  }

  function settlePendingClientEvent(clientEventId, pending, eventId, sticker, event, remainingMs) {
    clearPendingClientEvent(clientEventId, pending);
    const local = activePops.get(pending.localEventId);
    if (!local) {
      showPop(eventId, sticker, Number(event.x), Number(event.y), remainingMs);
      return;
    }
    window.clearTimeout(local.timer);
    activePops.delete(pending.localEventId);
    local.pop.style.left = `${Math.min(1, Math.max(0, Number(event.x))) * 100}%`;
    local.pop.style.top = `${Math.min(1, Math.max(0, Number(event.y))) * 100}%`;
    local.timer = window.setTimeout(() => {
      local.pop.remove();
      activePops.delete(eventId);
    }, Math.max(0, remainingMs));
    activePops.set(eventId, local);
  }

  function removeActivePop(eventId) {
    const active = activePops.get(eventId);
    if (!active) return;
    window.clearTimeout(active.timer);
    active.pop.remove();
    activePops.delete(eventId);
  }

  function showPop(eventId, sticker, x, y, remainingMs) {
    if (activePops.has(eventId)) return;
    const pop = document.createElement('span');
    pop.className = 'gs-emote-pop';
    pop.setAttribute('role', 'img');
    pop.setAttribute('aria-label', sticker.alt || sticker.label);
    styleArt(pop, sticker);
    pop.style.left = `${Math.min(1, Math.max(0, x)) * 100}%`;
    pop.style.top = `${Math.min(1, Math.max(0, y)) * 100}%`;
    stage.append(pop);
    const timer = window.setTimeout(() => {
      pop.remove();
      activePops.delete(eventId);
    }, Math.max(0, remainingMs));
    activePops.set(eventId, { pop, timer });
  }

  function clearActivePops() {
    for (const { pop, timer } of activePops.values()) {
      window.clearTimeout(timer);
      pop.remove();
    }
    activePops.clear();
    for (const [clientEventId, pending] of pendingClientEvents) clearPendingClientEvent(clientEventId, pending);
  }

  function pageDimensions() {
    return {
      width: Math.max(1, document.documentElement.clientWidth || window.innerWidth),
      height: Math.max(1, document.body.scrollHeight)
    };
  }

  function fanpagePosition(clientX, clientY) {
    const dimensions = pageDimensions();
    return {
      x: clampUnit(clientX / dimensions.width),
      y: clampUnit((clientY + window.scrollY) / dimensions.height)
    };
  }

  function setDecorationPosition(element, decoration, dimensions = pageDimensions()) {
    const halfWidth = element.offsetWidth / 2;
    const halfHeight = element.offsetHeight / 2;
    const x = clampUnit(decoration.x) * dimensions.width;
    const y = clampUnit(decoration.y) * dimensions.height;
    element.style.left = `${Math.min(Math.max(halfWidth, x), Math.max(halfWidth, dimensions.width - halfWidth))}px`;
    element.style.top = `${Math.min(Math.max(halfHeight, y), Math.max(halfHeight, dimensions.height - halfHeight))}px`;
  }

  function renderFanpageDecorations() {
    if (gameId !== 'streamerFanPage') return;
    decorationStage.replaceChildren();
    if (decorationStage.hidden) return;
    const dimensions = pageDimensions();
    for (const decoration of fanpageDecorations.values()) {
      const sticker = findSticker(decoration.stickerId);
      if (!sticker) continue;
      const item = document.createElement('div');
      item.className = 'gs-fanpage-decoration';
      item.dataset.decorationId = decoration.id;
      item.setAttribute('role', 'img');
      item.setAttribute('aria-label', sticker.alt || sticker.label);
      item.title = sticker.label;
      item.dataset.owner = fanpageContext.isStreamerOwner ? 'true' : 'false';
      const art = document.createElement('span');
      art.className = 'gs-fanpage-decoration-art';
      styleArt(art, sticker);
      item.append(art);
      if (fanpageContext.isStreamerOwner) {
        item.setAttribute('role', 'group');
        item.setAttribute('aria-label', `${sticker.label} 스티커, 끌어 이동하거나 삭제할 수 있어요`);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'gs-fanpage-decoration-remove';
        remove.setAttribute('aria-label', `${sticker.label} 스티커 삭제`);
        remove.title = '스티커 삭제';
        remove.textContent = '×';
        remove.addEventListener('pointerdown', (event) => event.stopPropagation());
        remove.addEventListener('click', (event) => {
          event.stopPropagation();
          mutateDecoration('delete', { decorationId: decoration.id }).catch(showDecorationError);
        });
        item.append(remove);
        item.addEventListener('pointerdown', (event) => startDecorationDrag(event, decoration, item));
      }
      decorationStage.append(item);
      setDecorationPosition(item, decoration, dimensions);
    }
  }

  function updateFanpageDecorationPositions() {
    if (gameId !== 'streamerFanPage' || decorationStage.hidden) return;
    const dimensions = pageDimensions();
    for (const item of decorationStage.children) {
      const decoration = fanpageDecorations.get(item.dataset.decorationId);
      if (decoration) setDecorationPosition(item, decoration, dimensions);
    }
  }

  function applyFanpageDecorationEvent(event) {
    if (!fanpageContext.streamerId) return;
    if (event.action === 'delete' && typeof event.decorationId === 'string') {
      fanpageDecorations.delete(event.decorationId);
    } else if (event.action === 'upsert' && event.decoration && typeof event.decoration.id === 'string') {
      const item = event.decoration;
      fanpageDecorations.set(item.id, {
        id: item.id,
        stickerId: String(item.stickerId || ''),
        x: clampUnit(item.x),
        y: clampUnit(item.y),
        updatedAt: Number(item.updatedAt) || 0
      });
    } else if (event.action === 'upsert-many' && Array.isArray(event.decorations)) {
      for (const item of event.decorations) {
        if (!item || typeof item.id !== 'string') continue;
        const current = fanpageDecorations.get(item.id);
        fanpageDecorations.set(item.id, {
          id: item.id,
          stickerId: String(item.stickerId || current?.stickerId || ''),
          x: clampUnit(item.x),
          y: clampUnit(item.y),
          updatedAt: Number(item.updatedAt) || 0
        });
      }
    } else return;
    const decorations = [...fanpageDecorations.values()];
    if (window.__streamerFanPageEmotes?.streamerId === fanpageContext.streamerId) {
      window.__streamerFanPageEmotes.decorations = decorations;
    }
    window.dispatchEvent(new CustomEvent('streamer-fanpage-emotes-updated', {
      detail: { streamerId: fanpageContext.streamerId, decorations }
    }));
    renderFanpageDecorations();
  }

  async function mutateDecoration(action, values) {
    const streamerId = String(values.streamerId || fanpageContext.streamerId);
    if (!fanpageContext.isStreamerOwner || !streamerId) {
      throw new Error('본인 인증 팬페이지에서만 스티커를 붙일 수 있어요.');
    }
    const result = await mutateFanpageDecoration({
      action,
      ...values,
      streamerId
    });
    const data = result.data || {};
    if (action === 'delete') {
      applyFanpageDecorationEvent({ action: 'delete', decorationId: values.decorationId });
    } else if (Array.isArray(data.decorations)) {
      applyFanpageDecorationEvent({ action: 'upsert-many', decorations: data.decorations });
    } else if (data.decoration) {
      applyFanpageDecorationEvent({ action: 'upsert', decoration: data.decoration });
    }
    return data;
  }

  function settlePendingFanpageAdd(clientMutationId, pending, decoration = null) {
    if (pending.cleanupTimer) window.clearTimeout(pending.cleanupTimer);
    if (pendingFanpageAdds.get(clientMutationId) === pending) pendingFanpageAdds.delete(clientMutationId);
    fanpageDecorations.delete(pending.localDecorationId);
    if (decoration) applyFanpageDecorationEvent({ action: 'upsert', decoration });
    else renderFanpageDecorations();
  }

  function addFanpageDecorationOptimistically(sticker, position) {
    const streamerId = fanpageContext.streamerId;
    const clientMutationId = createClientEventId();
    const optimistic = {
      id: `pending-${clientMutationId}`,
      stickerId: sticker.id,
      x: clampUnit(position.x),
      y: clampUnit(position.y),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    const pending = { localDecorationId: optimistic.id, serverObserved: false, cleanupTimer: 0 };
    pendingFanpageAdds.set(clientMutationId, pending);
    pending.cleanupTimer = window.setTimeout(() => {
      if (pendingFanpageAdds.get(clientMutationId) !== pending) return;
      pendingFanpageAdds.delete(clientMutationId);
      fanpageDecorations.delete(pending.localDecorationId);
      renderFanpageDecorations();
      showDecorationError(new Error('스티커 저장이 늦어지고 있어요. 페이지를 새로고침해 상태를 확인해 주세요.'));
    }, 15000);
    fanpageDecorations.set(optimistic.id, optimistic);
    renderFanpageDecorations();
    mutateDecoration('add', { stickerId: sticker.id, ...position, clientMutationId })
      .then((data) => {
        if (fanpageContext.streamerId !== streamerId || !fanpageContext.isStreamerOwner) return;
        settlePendingFanpageAdd(clientMutationId, pending, data.decoration || null);
      })
      .catch((error) => {
        if (fanpageContext.streamerId !== streamerId || !fanpageContext.isStreamerOwner) return;
        if (pending.serverObserved) return;
        settlePendingFanpageAdd(clientMutationId, pending);
        showDecorationError(error);
      });
  }

  function startDecorationDrag(event, decoration, element) {
    if (!fanpageContext.isStreamerOwner || event.button !== 0 || event.target.closest('.gs-fanpage-decoration-remove')) return;
    event.preventDefault();
    event.stopPropagation();
    decorationDragState = {
      pointerId: event.pointerId,
      id: decoration.id,
      element,
      original: { ...decoration },
      startX: event.clientX,
      startY: event.clientY,
      moved: false
    };
    try { element.setPointerCapture(event.pointerId); } catch (_) { /* Pointer capture can be unavailable in older browsers. */ }
    document.addEventListener('pointermove', onDecorationDragMove, true);
    document.addEventListener('pointerup', onDecorationDragEnd, true);
    document.addEventListener('pointercancel', onDecorationDragCancel, true);
  }

  function onDecorationDragMove(event) {
    if (!decorationDragState || event.pointerId !== decorationDragState.pointerId) return;
    if (Math.hypot(event.clientX - decorationDragState.startX, event.clientY - decorationDragState.startY) > 4) {
      decorationDragState.moved = true;
    }
    if (!decorationDragState.moved) return;
    const position = fanpagePosition(event.clientX, event.clientY);
    const updated = { ...fanpageDecorations.get(decorationDragState.id), ...position };
    fanpageDecorations.set(updated.id, updated);
    setDecorationPosition(decorationDragState.element, updated);
  }

  function finishDecorationDrag(event, cancel) {
    if (!decorationDragState || event.pointerId !== decorationDragState.pointerId) return;
    const current = decorationDragState;
    decorationDragState = null;
    document.removeEventListener('pointermove', onDecorationDragMove, true);
    document.removeEventListener('pointerup', onDecorationDragEnd, true);
    document.removeEventListener('pointercancel', onDecorationDragCancel, true);
    if (cancel) {
      if (current.moved) {
        fanpageDecorations.set(current.id, current.original);
        setDecorationPosition(current.element, current.original);
      }
      return;
    }
    if (!current.moved) return;
    const updated = fanpageDecorations.get(current.id);
    mutateDecoration('move', { decorationId: current.id, x: updated.x, y: updated.y })
      .catch((error) => {
        fanpageDecorations.set(current.id, current.original);
        renderFanpageDecorations();
        showDecorationError(error);
      });
  }

  function onDecorationDragEnd(event) { finishDecorationDrag(event, false); }
  function onDecorationDragCancel(event) { finishDecorationDrag(event, true); }

  function clearDecorationDrag() {
    if (!decorationDragState) return;
    document.removeEventListener('pointermove', onDecorationDragMove, true);
    document.removeEventListener('pointerup', onDecorationDragEnd, true);
    document.removeEventListener('pointercancel', onDecorationDragCancel, true);
    decorationDragState = null;
  }

  function showDecorationError(error) {
    console.error('[게임시리즈 감정표현] 팬페이지 스티커 저장 실패:', error);
    window.dispatchEvent(new CustomEvent('streamer-fanpage-emotes-error', {
      detail: { message: error?.message || '스티커를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.' }
    }));
  }

  function isTextEntry(event) {
    const candidates = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
    return candidates.some((node) => {
      if (!(node instanceof Element)) return false;
      return node.matches('input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"]), [data-lexical-editor="true"]')
        || node.isContentEditable;
    });
  }

  launchButton.addEventListener('click', openPicker);
  closeButton.addEventListener('click', closePicker);
  loginCloseButton.addEventListener('click', closeLoginGate);
  loginGate.addEventListener('click', (event) => {
    if (event.target === loginGate) closeLoginGate();
  });
  picker.addEventListener('click', (event) => {
    if (event.target === picker) closePicker();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !picker.hidden) {
      closePicker();
      return;
    }
    if (event.key === 'Escape' && !loginGate.hidden) {
      closeLoginGate();
      return;
    }
    if (launcher.hidden) return;
    if (event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || isTextEntry(event)) return;
    const key = String(event.key || '').toLowerCase();
    if (event.code === 'KeyE' || key === 'e' || key === 'ㄷ') {
      event.preventDefault();
      event.stopPropagation();
      openPicker();
    }
  }, true);

  // ── 팬 감정표현 스티커 붙이기(2026-12-12) ─────────────────────────────────
  // 로그인한 팬이 스티커 1장을 디자인마다 탭 화면에 붙인다(탭당 최대 10장, 넘치면 오래된 것부터 떨어짐).
  // 내 화면에는 놓는 순간 바로 붙고(서버 응답을 기다리지 않음), 저장은 뒤에서 한다. 공개 목록은 CDN 파일 + 실시간 이벤트.
  const fanStickers = (() => {
    if (gameId !== 'streamerFanPage') {
      return { accepting: () => false, place: () => false, onContext() {}, onEvent() {}, render() {}, refreshControls() {} };
    }
    const FILE_BASE = 'https://storage.googleapis.com/soop-stock-market-fanpage-public/fanpage/v1/';
    const HIDE_KEY = 'gs:fanpage:hideFanStickers';
    const PER_TAB = 10;
    const SEND_GAP_MS = 4500;
    const TAB_LABELS = { home: '홈', intro: 'PPT', schedule: '주간일정표', activity: '팬 활동', content: '콘텐츠', 'video-library': '즐겨찾기', 'rolling-paper': '롤링페이퍼', memories: '기억의 순간', 'comment-up': '댓글 UP 체크', tamagotchi: '다마고치' };
    const stage = document.createElement('div');
    stage.id = 'game-series-fanpage-fan-stage';
    stage.setAttribute('aria-hidden', 'true');
    stage.hidden = true;
    document.body.append(stage);

    const boards = { 1: new Map(), 2: new Map(), 3: new Map(), 4: new Map(), 5: new Map() };
    let enabled = true;
    let loadedFor = '';
    let loadToken = 0;
    let ownKey = '';
    let ownKeyFor = '';
    let confirmed = null;       // 서버에 저장된 내 스티커(되돌릴 때 사용)
    let pendingSend = null;     // { item, layout, streamerId }
    let sendTimer = 0;
    let lastSentAt = 0;
    let lastMutationId = '';
    let hidePref = false;
    try { hidePref = localStorage.getItem(HIDE_KEY) === '1'; } catch (_) { hidePref = false; }
    let drag = null;

    // 안내·설정 칸(감정표현 창 안)
    const controls = document.createElement('div');
    controls.className = 'gs-fan-controls';
    controls.hidden = true;
    const statusLine = document.createElement('p');
    statusLine.className = 'gs-fan-status';
    const removeButton = document.createElement('button');
    removeButton.type = 'button'; removeButton.className = 'gs-fan-remove-own'; removeButton.textContent = '내 스티커 떼기';
    const hideLabel = document.createElement('label');
    hideLabel.className = 'gs-fan-check';
    const hideBox = document.createElement('input'); hideBox.type = 'checkbox';
    hideLabel.append(hideBox, document.createTextNode(' 다른 팬 스티커 숨기기 (내 화면만)'));
    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'gs-fan-check';
    const toggleBox = document.createElement('input'); toggleBox.type = 'checkbox';
    toggleLabel.append(toggleBox, document.createTextNode(' 팬 스티커 받기'));
    controls.append(statusLine, removeButton, hideLabel, toggleLabel);
    hint.after(controls);

    hideBox.checked = hidePref;
    hideBox.addEventListener('change', () => {
      hidePref = hideBox.checked;
      try { localStorage.setItem(HIDE_KEY, hidePref ? '1' : '0'); } catch (_) { /* 저장 불가 시 이번 화면에만 */ }
      render();
    });
    toggleBox.addEventListener('change', async () => {
      const next = toggleBox.checked;
      toggleBox.disabled = true;
      try {
        await mutateFanpageDecoration({ action: 'fan-toggle', streamerId: fanpageContext.streamerId, layout: currentLayout() || 1, enabled: next });
        enabled = next;
        render();
      } catch (error) {
        toggleBox.checked = enabled;
        showDecorationError(error);
      } finally { toggleBox.disabled = false; refreshControls(); }
    });
    removeButton.addEventListener('click', () => removeOwn());

    const currentLayout = () => fanpageContext.layout || 0;
    const currentBoard = () => boards[currentLayout()] || new Map();
    const visibleNow = () => !!fanpageContext.streamerId && enabled && !fanpageContext.previewing && currentLayout() > 0 && !(hidePref && !fanpageContext.isStreamerOwner);
    const accepting = () => !!fanpageContext.streamerId && !fanpageContext.isStreamerOwner && enabled && !fanpageContext.previewing && currentLayout() > 0;

    async function computeOwnKey() {
      const uid = auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.uid : '';
      const streamerId = fanpageContext.streamerId;
      if (!uid || !streamerId) { ownKey = ''; ownKeyFor = ''; return; }
      const tag = `${streamerId}:${uid}`;
      if (ownKeyFor === tag && ownKey) return;
      const bytes = new TextEncoder().encode(`fanEmote:${streamerId}:${uid}`);
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      ownKey = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
      ownKeyFor = tag;
      confirmed = currentBoard().get(ownKey) || confirmed;
      render(); refreshControls();
    }
    onAuthStateChanged(auth, () => { computeOwnKey().catch(() => {}); });

    async function loadFile() {
      const streamerId = fanpageContext.streamerId;
      if (!streamerId || loadedFor === streamerId) return;
      loadedFor = streamerId;
      const token = ++loadToken;
      for (const board of Object.values(boards)) board.clear();
      enabled = true; confirmed = null;
      try {
        const response = await fetch(`${FILE_BASE}${encodeURIComponent(streamerId)}/fan-emotes.json`, { signal: AbortSignal.timeout(4000) });
        if (token !== loadToken) return;
        if (response.ok) {
          const body = await response.json();
          if (token !== loadToken) return;
          enabled = body.enabled !== false;
          for (const layout of [1, 2, 3, 4, 5]) {
            for (const item of Array.isArray(body.boards && body.boards[layout]) ? body.boards[layout] : []) {
              if (item && typeof item.fanKey === 'string') boards[layout].set(item.fanKey, item);
            }
          }
        }
      } catch (_) { /* 파일이 없거나 못 읽으면 빈 판으로 둔다 */ }
      if (token !== loadToken) return;
      confirmed = ownKey ? (currentBoard().get(ownKey) || null) : null;
      render(); refreshControls(); updatePickerHint();
    }

    function onContext() {
      if (loadedFor !== fanpageContext.streamerId) {
        if (!fanpageContext.streamerId) { loadedFor = ''; loadToken += 1; }
        loadFile();
      }
      computeOwnKey().catch(() => {});
      render(); refreshControls(); updatePickerHint();
    }

    // ── 탭 화면 기준 좌표 ──
    function panelRects() {
      const out = [];
      document.querySelectorAll('#fanPageView [id^="fanpagePanel-"]').forEach((el) => {
        const tab = el.id.slice('fanpagePanel-'.length);
        if (!TAB_LABELS[tab] || el.hidden || el.closest('[hidden]') || getComputedStyle(el).visibility === 'hidden') return;
        const rect = el.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 40) return;
        out.push({ tab, el, rect });
      });
      return out;
    }
    function locate(clientX, clientY) {
      const panels = panelRects();
      if (!panels.length) return null;
      let hit = panels.find((p) => clientX >= p.rect.left && clientX <= p.rect.right && clientY >= p.rect.top && clientY <= p.rect.bottom);
      if (!hit) {
        const activeTab = document.getElementById('fanPageView')?.dataset.fanpageActiveTab;
        hit = panels.find((p) => p.tab === activeTab) || panels[0];
      }
      return {
        tab: hit.tab,
        x: Math.round(clampUnit((clientX - hit.rect.left) / hit.rect.width) * 10000) / 10000,
        y: Math.round(clampUnit((clientY - hit.rect.top) / hit.rect.height) * 10000) / 10000
      };
    }

    // ── 화면 그리기: 스티커 판을 각 탭 화면 안에 넣어 화면과 함께 움직이게 한다(넘김·숨김·스크롤을 그대로 따름) ──
    function clearLayers() { document.querySelectorAll('.gs-fan-panel-layer').forEach((el) => el.remove()); }
    function render() {
      if (drag) return;
      clearLayers();
      const show = visibleNow();
      if (!show) return;
      const onlyOwn = hidePref && !fanpageContext.isStreamerOwner;
      const byTab = new Map();
      for (const item of currentBoard().values()) {
        if (onlyOwn && item.fanKey !== ownKey) continue;
        if (!byTab.has(item.tab)) byTab.set(item.tab, []);
        byTab.get(item.tab).push(item);
      }
      for (const [tab, items] of byTab) {
        const panel = document.getElementById(`fanpagePanel-${tab}`);
        if (!panel || !panel.closest('#fanPageView')) continue;
        if (getComputedStyle(panel).position === 'static') panel.style.position = 'relative';
        const layer = document.createElement('div');
        layer.className = 'gs-fan-panel-layer';
        layer.setAttribute('aria-label', '팬 감정표현 스티커');
        for (const item of items) {
          const el = buildItem(item);
          if (el) layer.append(el);
        }
        panel.append(layer);
      }
    }
    function buildItem(item) {
      const sticker = findSticker(item.stickerId);
      if (!sticker) return null;
      const own = !!ownKey && item.fanKey === ownKey;
      const el = document.createElement('div');
      el.className = 'gs-fan-sticker';
      el.dataset.fanKey = item.fanKey;
      el.dataset.own = own ? 'true' : 'false';
      el.style.left = `${(clampUnit(item.x) * 100).toFixed(2)}%`;
      el.style.top = `${(clampUnit(item.y) * 100).toFixed(2)}%`;
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', `${sticker.alt || sticker.label}${own ? ' (내 스티커)' : ''}`);
      el.title = own ? '내 스티커 · 끌어서 옮길 수 있어요' : sticker.label;
      const art = document.createElement('span');
      art.className = 'gs-fan-sticker-art';
      styleArt(art, sticker);
      el.append(art);
      if (own) el.addEventListener('pointerdown', (event) => startOwnDrag(event, item, el));
      if (fanpageContext.isStreamerOwner) {
        el.dataset.manage = 'true';
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'gs-fan-sticker-remove';
        del.setAttribute('aria-label', `${sticker.label} 팬 스티커 삭제`); del.title = '이 팬 스티커 삭제'; del.textContent = '×';
        del.addEventListener('click', (event) => { event.stopPropagation(); deleteAsStreamer(item); });
        el.append(del);
      }
      return el;
    }
    // 팬페이지가 탭 화면을 다시 그리면 판이 사라지므로, 스티커가 있을 때만 가끔 확인해 다시 붙인다(탭 숨김 시 쉼).
    window.setInterval(() => {
      if (document.hidden || drag || !visibleNow() || !currentBoard().size) return;
      const tabs = new Set([...currentBoard().values()].map((v) => v.tab));
      for (const tab of tabs) {
        const panel = document.getElementById(`fanpagePanel-${tab}`);
        if (panel && !panel.querySelector(':scope > .gs-fan-panel-layer')) { render(); return; }
      }
    }, 600);

    // ── 붙이기(내 화면 즉시, 저장은 뒤에서) ──
    function place(sticker, clientX, clientY) {
      if (!auth.currentUser || auth.currentUser.isAnonymous) { showLoginGate(); return true; }
      const loc = locate(clientX, clientY);
      if (!loc || !ownKey) return false;
      applyOwn({ fanKey: ownKey, stickerId: sticker.id, tab: loc.tab, x: loc.x, y: loc.y, placedAt: Date.now() });
      return true;
    }

    function applyOwn(item) {
      const board = currentBoard();
      const evicted = [];
      board.set(item.fanKey, item);
      const sameTab = [...board.values()].filter((v) => v.tab === item.tab && v.fanKey !== item.fanKey).sort((a, b) => a.placedAt - b.placedAt);
      while (sameTab.length > PER_TAB - 1) { const old = sameTab.shift(); board.delete(old.fanKey); evicted.push(old); }
      render(); refreshControls();
      pendingSend = { item, layout: currentLayout(), streamerId: fanpageContext.streamerId, evicted: [...(pendingSend?.evicted || []), ...evicted] };
      const wait = Math.max(0, lastSentAt + SEND_GAP_MS - Date.now());
      window.clearTimeout(sendTimer);
      sendTimer = window.setTimeout(flush, wait);
    }

    async function flush() {
      const job = pendingSend;
      if (!job) return;
      pendingSend = null;
      lastSentAt = Date.now();
      lastMutationId = createClientEventId();
      try {
        await mutateFanpageDecoration({
          action: 'fan-place', streamerId: job.streamerId, layout: job.layout, stickerId: job.item.stickerId,
          tab: job.item.tab, x: job.item.x, y: job.item.y, clientMutationId: lastMutationId
        });
        confirmed = job.item;
      } catch (error) {
        if (error && error.code === 'functions/resource-exhausted' && !pendingSend) {
          pendingSend = job; sendTimer = window.setTimeout(flush, SEND_GAP_MS); return;
        }
        if (pendingSend) return; // 더 새로운 요청이 대기 중이면 그쪽이 결과를 정한다
        if (fanpageContext.streamerId === job.streamerId && currentLayout() === job.layout) {
          const board = currentBoard();
          if (confirmed) board.set(ownKey, confirmed); else board.delete(ownKey);
          for (const old of job.evicted) board.set(old.fanKey, old);
          render(); refreshControls();
        }
        showDecorationError(error);
      }
    }
    window.addEventListener('pagehide', () => { if (pendingSend) { window.clearTimeout(sendTimer); flush(); } });

    async function removeOwn() {
      if (!ownKey || !currentBoard().has(ownKey)) return;
      const streamerId = fanpageContext.streamerId; const layout = currentLayout();
      const previous = currentBoard().get(ownKey);
      pendingSend = null; window.clearTimeout(sendTimer);
      currentBoard().delete(ownKey); confirmed = null; render(); refreshControls();
      try {
        lastMutationId = createClientEventId();
        await mutateFanpageDecoration({ action: 'fan-remove', streamerId, layout, clientMutationId: lastMutationId });
      } catch (error) {
        if (fanpageContext.streamerId === streamerId && currentLayout() === layout) { currentBoard().set(ownKey, previous); confirmed = previous; render(); refreshControls(); }
        showDecorationError(error);
      }
    }

    async function deleteAsStreamer(item) {
      const streamerId = fanpageContext.streamerId; const layout = currentLayout();
      currentBoard().delete(item.fanKey); render();
      try {
        await mutateFanpageDecoration({ action: 'fan-delete', streamerId, layout, fanKey: item.fanKey });
      } catch (error) {
        if (fanpageContext.streamerId === streamerId && currentLayout() === layout) { currentBoard().set(item.fanKey, item); render(); }
        showDecorationError(error);
      }
    }

    // 내 스티커 끌어서 옮기기(끄는 동안은 화면 고정 위치 복사본을 움직인다)
    function startOwnDrag(event, item, el) {
      if (event.button !== 0) return;
      event.preventDefault();
      const ghost = el.cloneNode(true);
      ghost.classList.add('is-dragging');
      ghost.style.left = `${event.clientX}px`; ghost.style.top = `${event.clientY}px`;
      drag = { pointerId: event.pointerId, item, el, ghost, moved: false, startX: event.clientX, startY: event.clientY };
      document.addEventListener('pointermove', onOwnMove, true);
      document.addEventListener('pointerup', onOwnEnd, true);
      document.addEventListener('pointercancel', onOwnCancel, true);
    }
    function onOwnMove(event) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) {
        drag.moved = true; stage.hidden = false; stage.append(drag.ghost); drag.el.style.visibility = 'hidden';
      }
      if (!drag.moved) return;
      drag.ghost.style.left = `${event.clientX}px`;
      drag.ghost.style.top = `${event.clientY}px`;
    }
    function finishOwn(event, cancel) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const current = drag; drag = null;
      current.ghost.remove(); stage.hidden = true; current.el.style.visibility = '';
      document.removeEventListener('pointermove', onOwnMove, true);
      document.removeEventListener('pointerup', onOwnEnd, true);
      document.removeEventListener('pointercancel', onOwnCancel, true);
      if (!cancel && current.moved) {
        const loc = locate(event.clientX, event.clientY);
        if (loc) { applyOwn({ ...current.item, tab: loc.tab, x: loc.x, y: loc.y, placedAt: Date.now() }); return; }
      }
      render();
    }
    const onOwnEnd = (event) => finishOwn(event, false);
    const onOwnCancel = (event) => finishOwn(event, true);

    // 실시간 이벤트(다른 사람의 변경)
    function onEvent(event) {
      const layout = Number(event.layout);
      if (event.action === 'toggle') { enabled = event.enabled !== false; render(); refreshControls(); updatePickerHint(); return; }
      if (!boards[layout] || typeof event.fanKey !== 'string') return;
      const mine = !!event.clientMutationId && event.clientMutationId === lastMutationId;
      if (event.action === 'delete') {
        boards[layout].delete(event.fanKey);
        if (event.fanKey === ownKey && !mine) confirmed = null;
      } else if (event.action === 'upsert' && event.item) {
        if (mine) { return; }
        boards[layout].set(event.fanKey, { ...event.item, fanKey: event.fanKey });
        for (const key of Array.isArray(event.removedKeys) ? event.removedKeys : []) boards[layout].delete(key);
        if (event.fanKey === ownKey) confirmed = boards[layout].get(ownKey);
      } else return;
      if (layout === currentLayout()) { render(); refreshControls(); }
    }

    function refreshControls() {
      const show = !!fanpageContext.streamerId;
      controls.hidden = !show;
      if (!show) return;
      const own = ownKey ? currentBoard().get(ownKey) : null;
      const owner = fanpageContext.isStreamerOwner;
      toggleLabel.hidden = !owner;
      toggleBox.checked = enabled;
      hideLabel.hidden = owner;
      hideBox.checked = hidePref;
      removeButton.hidden = !own || owner;
      if (owner) statusLine.textContent = enabled ? '팬이 붙인 스티커는 스티커 위의 ×로 지울 수 있어요.' : '팬 스티커 받기가 꺼져 있어요. 다시 켜면 붙어 있던 스티커가 보여요.';
      else if (fanpageContext.previewing) statusLine.textContent = '디자인 미리보기 중에는 팬 스티커를 붙일 수 없어요.';
      else if (!enabled) statusLine.textContent = '이 스트리머는 팬 스티커 붙이기를 꺼 두었어요. 스티커는 5초 동안만 떠요.';
      else if (own) statusLine.textContent = `내 스티커: ${TAB_LABELS[own.tab] || own.tab} 화면에 붙어 있어요. 다시 놓으면 옮겨져요.`;
      else statusLine.textContent = '디자인마다 내 스티커 1장을 붙일 수 있어요(한 화면에 최대 10장, 넘치면 오래된 것부터 떨어져요).';
    }

    return { accepting, place, onContext, onEvent, render, refreshControls };
  })();

  window.addEventListener('game-series-emote-room-change', (event) => setRoom(event.detail?.roomId));
  window.addEventListener('streamer-fanpage-emotes-context-change', (event) => setFanpageContext(event.detail));
  window.addEventListener('resize', updateFanpageDecorationPositions);
  if (gameId === 'streamerFanPage' && 'ResizeObserver' in window) {
    const fanpageView = document.getElementById('fanPageView');
    if (fanpageView) {
      let positionFrame = 0;
      const decorationPositionObserver = new ResizeObserver(() => {
        if (positionFrame) return;
        positionFrame = window.requestAnimationFrame(() => {
          positionFrame = 0;
          updateFanpageDecorationPositions();
        });
      });
      decorationPositionObserver.observe(fanpageView);
    }
  }
  if (gameId === 'streamerFanPage') setFanpageContext(window.__streamerFanPageEmotes);
  else if (window.__gameSeriesEmoteRoomId) setRoom(window.__gameSeriesEmoteRoomId);
  loadCatalog().then(() => {
    renderFanpageDecorations();
    fanStickers.render();
    subscribeToCurrentRoom();
  }).catch((error) => {
    console.error('[게임시리즈 감정표현] 카탈로그를 불러오지 못했습니다:', error);
  });
  if (gameId !== 'streamerFanPage' && (window.obsstudio || new URLSearchParams(location.search).get('view') === '1')) launcher.hidden = true;

  window.gameSeriesEmotes = Object.freeze({
    open: openPicker,
    get currentUid() { return auth.currentUser?.uid || null; },
    appName: app.name
  });
}
