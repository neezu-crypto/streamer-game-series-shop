// 훈련소 패널(월드맵 장소). 내 다마고치 고르기 → 무대에서 체험 → 배울 재주 고르기 → 합계·환불 불가 확인 → 결제.
// 가격·판매 여부·배운 목록은 서버 응답만 믿는다. 체험은 서버를 부르지 않는다.
import { createToolController, TOOLS } from './tamagotchi-tools.js?v=20261130-hold1';
import { createSound, SOUNDS } from './tamagotchi-sound.js?v=20261113-tg-opt1';
import { createMongsil } from './tamagotchi-pet.js?v=20261202-ribbon1';
import { createScene } from './tamagotchi-scene.js?v=20261113-tg-walkfix2';
import {
  resolveTrainState, trainTotal, learnableIds, trainSignature, getTrainRequestId, clearRequestId,
  shouldDiscardRequestId, trainErrorMessage, renameErrorMessage, farmUrl, COLOR_LABELS,
} from './tamagotchi-logic.mjs?v=20261115-tg-rename1';
import { petEmptyCard, previewPet, lockPreview, previewNote, PREVIEW_PET_ID, noPet } from './tamagotchi-empty.js?v=20261130-guest1';

const REQUEST_KEY = 'tamagotchiTrainRequest';
const RENAME_PARAM_RE = /^p_[0-9a-f]{20}$/;
const RENAME_KEY = 'tamagotchiRenameRequest';
const NAME_MAX = 12;
const ADMIN_TARGET_KEY = 'tamagotchiTrainAdminTarget';
const STREAMER_RE = /^[a-z0-9_-]{1,64}$/;
const SHOW_EVERY = 4000; // 훈련 중 연출(동작) 간격
const mmss = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function randomBytes(n) { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 받침 유무로 조사 고르기(을/를, 은/는)
function josa(word, withFinal, withoutFinal) {
  const c = String(word || '').trim().slice(-1).charCodeAt(0);
  if (c < 0xac00 || c > 0xd7a3) return withoutFinal;
  return (c - 0xac00) % 28 ? withFinal : withoutFinal;
}

export function mountTrainPanel(host, ctx) {
  const { reduced, cashText } = ctx;
  const st = { flow: '', streamerId: '', pets: [], petId: '', selected: new Set(), busy: false, loading: false, error: '', destroyed: false, skew: 0, celebrating: false };
  // 미리보기(펫 없음)에서는 조회 외 서버 호출을 막는다(버튼 비활성의 이중 안전장치)
  const shopCall = (p) => (st.preview && p?.action !== 'pets' ? Promise.reject(Object.assign(new Error('미리보기에서는 쓸 수 없어요. 다마고치가 생기면 이용할 수 있어요.'), { code: 'preview' })) : ctx.shopCall(p));
  let ticker = 0; let lastShow = 0; let showing = '';
  let petApi = null; let toolCtl = null; let scene = null; let sound = null; let stagePreview = false;

  const root = el('div', 'tw-train');
  const who = el('div', 'tw-train-who');
  const petsRow = el('div', 'tw-train-pets'); petsRow.setAttribute('role', 'radiogroup'); petsRow.setAttribute('aria-label', '훈련할 다마고치');
  const renameRow = el('div', 'tw-rename'); renameRow.hidden = true;
  const stage = el('section', 'tg-stage tw-train-stage'); stage.setAttribute('aria-label', '훈련소 무대');
  const petBox = el('div', 'tg-stage-pet');
  const bubble = el('p', 'tg-bubble'); bubble.setAttribute('role', 'status'); bubble.setAttribute('aria-live', 'polite');
  const soundBtn = el('button', 'tg-sound-btn'); soundBtn.type = 'button';
  const medal = el('div', 'tw-medal'); medal.setAttribute('aria-hidden', 'true'); medal.hidden = true;
  const medalImg = document.createElement('img'); medalImg.alt = ''; medalImg.src = new URL('assets/tamagotchi/train/train-medal.webp', import.meta.url).href;
  medalImg.addEventListener('error', () => { medalImg.replaceWith(el('span', 'tw-medal-emoji', '🏅')); }, { once: true });
  medal.append(medalImg);
  stage.append(petBox, medal, soundBtn, bubble);
  const learnedRow = el('div', 'tw-train-learned');
  const grid = el('div', 'tw-train-grid'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', '배울 수 있는 재주');
  const summary = el('div', 'tw-train-summary');
  const status = el('p', 'tg-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const adminBox = el('div', 'tw-train-admin'); adminBox.hidden = true;
  root.append(who, petsRow, renameRow, stage, learnedRow, grid, summary, status, adminBox);
  host.append(root);

  // ---------- 공용 ----------
  const viewer = () => ctx.server?.viewer || {};
  // 선물 모드: 팬페이지 "🎁 선물"에서 ?gift=<스트리머 아이디>#train 으로 들어오면, 로그인한 팬이 자기 캐시로
  // 그 스트리머의 다마고치에게 재주를 가르치거나 이름을 지어 준다(선물). 실제 권한·결제는 서버가 다시 확인한다.
  const giftId = (() => { const id = String(new URLSearchParams(location.search).get('gift') || '').trim().toLowerCase(); return STREAMER_RE.test(id) ? id : ''; })();
  let giftName = '';
  const flowNow = () => {
    if (giftId) return viewer().canGift === true ? 'ready' : 'login';
    return resolveTrainState({ isAnonymous: ctx.user?.isAnonymous !== false, viewer: viewer() });
  };
  const targetStreamer = () => (giftId ? { id: giftId, nickname: giftName || giftId } : viewer().streamer);
  const species = (id) => (ctx.server?.species || []).find((s) => s.id === id) || null;
  const pubSpecies = (id) => (ctx.publicSpecies || []).find((s) => s.id === id) || null;
  const currentPet = () => st.pets.find((p) => p.petId === st.petId) || null;
  const interactionOf = (pet, id) => (pubSpecies(pet?.speciesId)?.interactions || []).find((i) => i.id === id) || null;
  const label = (pet, id) => interactionOf(pet, id)?.label || TOOLS[id]?.label || id;
  const setBubble = (text) => { bubble.textContent = text; };
  const IDLE = '재주 카드를 누르면 미리 해 볼 수 있어요';
  const serverNow = () => Date.now() + st.skew;
  const trainingOf = (pet) => (pet && pet.training && typeof pet.training === 'object' ? pet.training : {});
  // 훈련 중인 것까지 포함한 재주(다시 고를 수 없음)
  const knownIds = (pet) => [...(pet?.learned || []), ...Object.keys(trainingOf(pet))];
  const queueOf = (pet) => Object.entries(trainingOf(pet)).map(([id, t]) => ({ id, startAt: Number(t.startAt) || 0, endAt: Number(t.endAt) || 0 })).sort((a, b) => a.endAt - b.endAt);
  const setSkew = (n) => { if (Number(n) > 0) st.skew = Number(n) - Date.now(); };

  // ---------- 무대(펫·도구 체험) ----------
  function ensureStage(pet) {
    if (!pet) return;
    if (petApi && stagePreview !== !!pet.preview) { // 미리보기 ↔ 실제 펫이 바뀌면 무대를 다시 만든다
      toolCtl?.destroy(); petApi?.destroy?.(); scene?.destroy?.(); toolCtl = null; petApi = null; scene = null;
      petBox.replaceChildren(); stage.style.removeProperty('--home-size'); stage.style.removeProperty('--home-pos');
    }
    stagePreview = !!pet.preview;
    if (!petApi) {
      const firstStage = !sound;
      if (firstStage) sound = createSound();
      petApi = pet.preview ? noPet() : createMongsil(petBox, { color: pet.color, reduced });
      // 좁은 무대는 세로형 훈련실(1200×1000) 그림·좌표를 쓴다. petUnits는 매트 폭 대비 데스크탑과 같은 비율.
      const TRAIN_M = { w: 1200, h: 1000, seat: [600, 800], petUnits: 510 };
      const narrow = () => { const r = stage.getBoundingClientRect(); const m = r.width > 0 && r.width / Math.max(1, r.height) < 1.4; stage.classList.toggle('is-narrow', m); return m; };
      // 미리보기(펫 없음)는 펫 위치에 배경을 맞추지 않고 방 전체를 기본 배치(cover)로 보여 준다.
      scene = pet.preview ? (narrow(), null) : createScene({ stage, pet: petBox, reduced, maxPetRatio: 0.5, home: () => (narrow() ? TRAIN_M : null) });
      toolCtl = createToolController({ stage, petApi, petEl: petBox, ignoreOutside: [grid], reduced, sound, onChange: onTool });
      stage.classList.add('has-home');
      renderSound();
      if (firstStage) soundBtn.addEventListener('click', () => { sound.setEnabled(!sound.enabled()); renderSound(); });
    } else petApi.setColor(pet.color);
    petApi.setWear?.(pet.wear || {}); // 보석 상점 꾸미기
    requestAnimationFrame(() => scene?.alignHome());
  }
  function renderSound() { const on = sound?.enabled(); soundBtn.textContent = on ? '🔊 소리' : '🔇 소리'; soundBtn.setAttribute('aria-pressed', String(!!on)); }
  function onTool(event) {
    const pet = currentPet();
    if (event.type === 'select') setBubble(`${label(pet, event.tool)} 체험 중 — ${TOOLS[event.tool]?.hint || ''}`);
    if (event.type === 'clear') { setBubble(IDLE); scene?.setBath(false); }
    if (event.type === 'select') scene?.setBath(event.tool === 'bath');
    if (event.type === 'act') setBubble(`${TOOLS[event.tool]?.done || label(pet, event.tool)} ${event.count}`);
    if (event.type === 'hold') setBubble(`${TOOLS[event.tool]?.done || ''} (${Math.floor(event.total / 1000)}초)`);
    if (event.type === 'holdDone') setBubble('😊');
    if (event.type === 'phase') { setBubble(event.tip); scene?.setBath(event.phase === 'shower'); } // 샤워는 욕실, 수건·드라이기는 방에서
    if (event.type === 'dried') setBubble(event.text);
    if (event.type === 'walk' && event.meters > 0) setBubble(`산책 체험 중… ${event.meters}m`);
    syncTrial();
  }
  function syncTrial() {
    const sel = toolCtl?.selected() || '';
    grid.querySelectorAll('[data-try]').forEach((b) => { const on = b.dataset.try === sel; b.classList.toggle('is-trying', on); b.setAttribute('aria-pressed', String(on)); });
  }
  const onResize = () => requestAnimationFrame(() => scene?.alignHome());
  window.addEventListener('resize', onResize);

  // ---------- 그리기 ----------
  //  2026-12-07: 입원 중인 펫은 훈련소로 부를 수 없다. 고를 때마다 돌봄 상태를 한 번 확인한다(펫별 1분 캐시).
  const hospitalCheck = new Map();
  function hospitalOf(pet) {
    if (!pet || pet.preview || typeof ctx.careCall !== 'function') return null;
    const hit = hospitalCheck.get(pet.petId);
    if (hit && (hit.pending || Date.now() - hit.at < 60000)) return hit;
    const entry = { pending: true, at: Date.now(), until: 0 }; hospitalCheck.set(pet.petId, entry);
    ctx.careCall({ action: 'status', streamerId: st.streamerId, petId: pet.petId })
      .then((res) => { const d = res?.data || {}; entry.until = d.condition === 'hospital' ? Number(d.hospitalUntil) || 1 : 0; })
      .catch(() => { entry.until = 0; })
      .finally(() => { entry.pending = false; entry.at = Date.now(); render(); });
    return entry;
  }
  const hospitalNote = el('div', 'tw-train-hospital'); hospitalNote.hidden = true;
  function render() {
    if (st.destroyed) return;
    st.flow = flowNow();
    renderWho();
    const pet = currentPet();
    const hosp = !st.loading && !st.error ? hospitalOf(pet) : null;
    const inHospital = !!hosp && !hosp.pending && hosp.until > 0;
    if (!hospitalNote.isConnected) stage.before(hospitalNote);
    hospitalNote.hidden = !inHospital && !(hosp && hosp.pending);
    if (hosp && hosp.pending) hospitalNote.replaceChildren(el('p', 'tg-status', '다마고치 상태를 확인하고 있어요…'));
    else if (inHospital) {
      const h = hosp.until > 1 ? Math.max(1, Math.ceil((hosp.until - Date.now()) / 3600000)) : 0;
      const name = pet.name || '다마고치';
      const link = el('a', 'tg-button tg-button-primary', '🏥 펫 병원으로 가기'); link.href = `tamagotchi-world.html?s=${encodeURIComponent(st.streamerId)}&p=${encodeURIComponent(pet.petId)}#hospital`;
      hospitalNote.replaceChildren(el('strong', '', `🏥 ${name}${josa(name, '은', '는')} 입원 중이라 훈련소에 올 수 없어요.`), el('p', '', h ? `${h}시간 뒤 퇴원하면 다시 훈련할 수 있어요.` : '퇴원하면 다시 훈련할 수 있어요.'), link);
    }
    const ready = !!pet && !st.loading && !st.error && !inHospital && !(hosp && hosp.pending);
    stage.hidden = !ready; learnedRow.hidden = !ready; grid.hidden = !ready; summary.hidden = !ready;
    renderRename(ready ? pet : null);
    if (ready) { ensureStage(pet); renderPets(); renderLearned(pet); renderGrid(pet); renderSummary(pet); } else { petsRow.replaceChildren(); if (st.pets.length) renderPets(); }
    renderAdmin(pet);
  }

  function renderWho() {
    const box = [];
    if (st.flow === 'login') {
      const go = el('button', 'tg-button tg-button-primary tw-preview-keep', '로그인하기'); go.type = 'button';
      go.addEventListener('click', () => ctx.openLogin());
      box.push(el('p', 'tw-train-lead', giftId ? '훈련·이름 선물은 로그인한 팬이 할 수 있어요. 로그인하면 이어서 진행할게요.' : '훈련은 다마고치를 분양받은 인증 스트리머가 할 수 있어요. 로그인하면 이어서 진행할게요.'), go);
    } else if (st.flow === 'verify') {
      const go = el('button', 'tg-button tg-button-primary tw-preview-keep', '스트리머 인증하기'); go.type = 'button';
      go.addEventListener('click', () => ctx.openLogin({ streamer: true }));
      box.push(el('p', 'tw-train-lead', '훈련은 펫을 분양받은 인증 스트리머가 할 수 있어요. 스트리머 인증을 마치면 이어서 진행할게요. 팬이라면 응원하는 스트리머 팬페이지의 "🎁 스트리머에게 선물"에서 훈련을 선물할 수 있어요.'), go);
    } else if (st.flow === 'admin') {
      const form = el('form', 'tw-train-admin-target');
      const input = el('input', 'tg-input'); input.type = 'text'; input.maxLength = 20; input.placeholder = '팬페이지 ID(SOOP 아이디)'; input.autocomplete = 'off'; input.spellcheck = false;
      input.value = st.streamerId || (() => { try { return sessionStorage.getItem(ADMIN_TARGET_KEY) || ''; } catch (_) { return ''; } })();
      const btn = el('button', 'tg-button', '불러오기'); btn.type = 'submit';
      form.append(el('span', 'tw-train-lead', '관리자 미리보기 · 팬페이지의 다마고치를 불러와 체험하고, 테스트 펫에는 테스트 훈련을 줄 수 있어요(결제는 인증 스트리머만).'), input, btn);
      form.addEventListener('submit', (e) => { e.preventDefault(); const id = input.value.trim().toLowerCase(); if (!STREAMER_RE.test(id)) { setStatus('팬페이지 ID를 확인해 주세요.', true); return; } try { sessionStorage.setItem(ADMIN_TARGET_KEY, id); } catch (_) { /* 무시 */ } void loadPets(id); });
      box.push(form);
    } else {
      const s = targetStreamer();
      box.push(el('p', 'tw-train-lead', giftId
        ? `🎁 선물 모드 · 내 통합 캐시로 ${s?.nickname || s?.id}님 다마고치에게 새 재주를 가르치거나 이름을 지어 줘요. 선물한 사람은 공개되지 않고, 스트리머에게 선물 알림이 가요.`
        : `${s?.nickname || s?.id} 팬페이지의 다마고치에게 새 재주를 가르쳐요. 배운 재주는 팬들도 바로 쓸 수 있어요.`));
    }
    if (st.loading) box.push(el('div', 'loading-card loading-bar', '다마고치를 불러오는 중…'));
    if (!st.loading && st.error) box.push(el('p', 'tg-status is-error', st.error));
    if (!st.loading && !st.error && st.streamerId && st.preview && (st.flow === 'ready' || st.flow === 'admin')) {
      box.push(petEmptyCard({ place: '훈련소', streamerName: targetStreamer()?.nickname || '', own: st.flow === 'ready' && !giftId, admin: st.flow === 'admin', giftId }), previewNote());
    }
    else if (!st.loading && st.preview && !st.streamerId) box.push(previewNote());
    who.replaceChildren(...box);
  }

  function renderPets() {
    petsRow.replaceChildren(...st.pets.map((p) => {
      const b = el('button', 'tw-pet-chip'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(p.petId === st.petId));
      b.append(el('strong', '', p.nickname || '이름 없음'), el('small', '', `${COLOR_LABELS[p.color] || p.color}${p.test ? ' · 테스트' : ''}`));
      b.addEventListener('click', () => { if (st.busy || p.petId === st.petId) return; stopShow(); st.petId = p.petId; st.selected.clear(); toolCtl?.clear(); setStatus(''); setBubble(IDLE); render(); startShow(); });
      return b;
    }));
  }

  // 이름 바꾸기: 인증 스트리머 본인만(서버가 다시 확인). 2026-12-02부터 매번 유료(가격은 서버 응답 nextRenameCash).
  function renderRename(pet) {
    const show = !!pet && st.flow === 'ready';
    renameRow.hidden = !show; if (!show) { renameRow.replaceChildren(); return; }
    const cash = Number(pet.nextRenameCash) || 0;
    const giftLocked = !!giftId && !cash; // 첫 무료 이름 바꾸기는 스트리머 몫
    const btn = el('button', 'tg-button', giftId ? '🎁 이름 지어 주기' : '✏️ 이름 바꾸기'); btn.type = 'button'; btn.disabled = st.busy || giftLocked;
    btn.title = giftLocked ? '첫 이름 바꾸기(무료)는 스트리머가 직접 할 수 있게 남겨 두었어요' : '';
    btn.addEventListener('click', () => startRename(pet));
    renameRow.replaceChildren(el('span', 'tw-train-caption', `이름 · ${pet.nickname || '이름 없음'}`), btn,
      el('small', 'tw-rename-price', giftLocked ? '첫 무료 1회는 스트리머 몫이에요' : cash ? cashText(cash) : '첫 1회 무료'));
  }

  function startRename(pet) {
    if (st.busy) return;
    const dialog = document.getElementById('tgDialog'); const body = document.getElementById('tgDialogBody'); const closeBtn = document.getElementById('tgDialogClose');
    const cash = Number(pet.nextRenameCash) || 0;
    const balance = Number(ctx.server?.balanceCash) || 0;
    const input = el('input', 'tg-input'); input.type = 'text'; input.maxLength = 40; input.value = pet.nickname || ''; input.autocomplete = 'off'; input.setAttribute('aria-label', '새 이름');
    const count = el('small', 'tw-rename-count');
    const st2 = el('p', 'tg-status'); st2.setAttribute('role', 'status'); st2.setAttribute('aria-live', 'polite');
    const nodes = [el('p', 'eyebrow section-eyebrow', 'RENAME'), el('h2', 'tg-dialog-title', giftId ? `${pet.nickname || '다마고치'}에게 새 이름 선물하기` : `${pet.nickname || '다마고치'} 이름 바꾸기`),
      el('p', 'tg-dialog-text', `새 이름은 ${NAME_MAX}자까지 쓸 수 있어요. 팬페이지와 방송 화면에 바로 보여요.${giftId ? ' 내 통합 캐시로 결제하고, 스트리머에게 선물 알림이 가요.' : ''}`), input, count];
    let agree = null;
    if (cash) {
      const sum = el('p', 'tg-summary'); sum.append('이름 변경 ', el('strong', '', cashText(cash)), ` · 결제 후 ${cashText(balance - cash)}`);
      const agreeLabel = el('label', 'tg-agree'); agree = el('input'); agree.type = 'checkbox';
      agreeLabel.append(agree, el('span', '', '이름 변경 비용은 환불되지 않는다는 안내를 확인했어요(결제 오류·이중 차감은 자동 환불)'));
      nodes.push(sum, agreeLabel);
      if (balance < cash) { const charge = el('a', 'tw-train-charge', `${cashText(cash - balance)} 부족해요 · 캐시 충전하기`); charge.href = 'customer-center.html#charge'; nodes.push(charge); }
    } else nodes.push(el('p', 'tg-notice', `분양 후 첫 이름 변경은 무료예요. 다음부터는 ${cashText(10)}가 들어요.`));
    const go = el('button', 'tg-button tg-button-primary', cash ? `${cashText(cash)} 결제하고 바꾸기` : '무료로 바꾸기'); go.type = 'button';
    const nameOf = () => input.value.replace(/\s+/g, ' ').trim();
    const sync = () => {
      const name = nameOf(); const len = Array.from(name).length;
      count.textContent = `${len}/${NAME_MAX}자`;
      go.disabled = st.busy || !name || len > NAME_MAX || name === pet.nickname || (agree && !agree.checked) || (cash > 0 && balance < cash);
    };
    input.addEventListener('input', sync); agree?.addEventListener('change', sync);
    go.addEventListener('click', async () => {
      const name = nameOf();
      if (go.disabled) return;
      st.busy = true; go.disabled = true; input.disabled = true; if (agree) agree.disabled = true; closeBtn.disabled = true;
      st2.className = 'tg-status loading-bar'; st2.textContent = '이름을 바꾸는 중이에요…';
      const requestId = getTrainRequestId(sessionStorage, RENAME_KEY, `rename|${pet.petId}|${name}|${cash}`, randomBytes);
      try {
        const result = (await shopCall({ action: 'rename', streamerId: st.streamerId, petId: pet.petId, nickname: name, requestId })).data || {};
        if (result.status !== 'renamed') throw new Error('이름 변경 결과를 확인하지 못했어요.');
        clearRequestId(sessionStorage, RENAME_KEY);
        if (Number.isFinite(Number(result.remainingCash))) ctx.setBalance(result.remainingCash);
        pet.nickname = result.nickname; pet.nextRenameCash = Number(result.nextRenameCash) || 0;
        st.busy = false; closeBtn.disabled = false; dialog.close();
        render(); setStatus(`이름을 '${result.nickname}'(으)로 바꿨어요.`);
      } catch (error) {
        if (shouldDiscardRequestId(error)) clearRequestId(sessionStorage, RENAME_KEY);
        st.busy = false; closeBtn.disabled = false; input.disabled = false; if (agree) agree.disabled = false; sync();
        st2.className = 'tg-status is-error'; st2.textContent = renameErrorMessage(error);
        void ctx.reload();
      }
    });
    nodes.push(st2, go);
    body.replaceChildren(...nodes); sync();
    if (!dialog.open) dialog.showModal();
    input.focus(); input.select();
  }

  function renderLearned(pet) {
    const order = (pubSpecies(pet.speciesId)?.interactions || []).map((i) => i.id);
    const sorted = [...pet.learned].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    learnedRow.replaceChildren(el('span', 'tw-train-caption', '배운 재주'), ...sorted.map((id) => {
      const chip = el('span', 'tw-learned-chip'); const icon = TOOLS[id]?.src;
      if (icon) { const i = document.createElement('img'); i.src = icon; i.alt = ''; chip.append(i); }
      chip.append(el('span', '', label(pet, id)), el('b', '', '✓')); return chip;
    }), ...queueOf(pet).map((t) => {
      const chip = el('span', 'tw-learned-chip is-training'); chip.dataset.training = t.id; const icon = TOOLS[t.id]?.src;
      if (icon) { const i = document.createElement('img'); i.src = icon; i.alt = ''; chip.append(i); }
      chip.append(el('span', '', label(pet, t.id)), el('b', 'tw-train-left', '⏳')); return chip;
    }));
    tickChips(pet);
  }
  function tickChips(pet) {
    const now = serverNow();
    learnedRow.querySelectorAll('[data-training]').forEach((chip) => {
      const t = trainingOf(pet)[chip.dataset.training]; if (!t) return;
      const left = chip.querySelector('.tw-train-left');
      left.textContent = now < t.startAt ? `${mmss(t.startAt - now)} 뒤 시작` : `⏳ ${mmss(t.endAt - now)}`;
    });
  }

  function renderGrid(pet) {
    const sp = species(pet.speciesId);
    const trainable = sp?.trainable || [];
    const open = learnableIds(trainable, knownIds(pet));
    if (!open.length) { grid.replaceChildren(el('p', 'tw-train-done', Object.keys(trainingOf(pet)).length ? '남은 재주를 모두 훈련하고 있어요. 끝나면 팬페이지에서 바로 쓸 수 있어요.' : '모든 재주를 배웠어요 🎉 팬페이지에서 마음껏 함께 놀아 주세요.')); return; }
    grid.replaceChildren(...trainable.filter((t) => open.includes(t.id)).map((t) => {
      const card = el('div', 'tw-skill'); card.dataset.skill = t.id;
      const tryBtn = el('button', 'tw-skill-try'); tryBtn.type = 'button'; tryBtn.dataset.try = t.id; tryBtn.setAttribute('aria-pressed', 'false');
      tryBtn.setAttribute('aria-label', `${label(pet, t.id)} 체험하기`);
      const icon = TOOLS[t.id]?.src; if (icon) { const i = document.createElement('img'); i.src = icon; i.alt = ''; tryBtn.append(i); }
      tryBtn.append(el('strong', '', label(pet, t.id)), el('small', '', interactionOf(pet, t.id)?.desc || '눌러서 체험'));
      tryBtn.addEventListener('click', () => { if (!toolCtl) return; if (toolCtl.selected() === t.id) toolCtl.clear(); else toolCtl.select(t.id); });
      const pick = el('label', 'tw-skill-pick'); const box = el('input'); box.type = 'checkbox'; box.checked = st.selected.has(t.id); box.disabled = st.busy;
      box.addEventListener('change', () => { if (box.checked) st.selected.add(t.id); else st.selected.delete(t.id); card.classList.toggle('is-picked', box.checked); renderSummary(pet); renderAdmin(pet); });
      pick.append(box, el('span', '', `배우기 · ${cashText(t.cash)}`));
      card.classList.toggle('is-picked', box.checked);
      card.append(tryBtn, pick); return card;
    }));
    syncTrial();
  }

  function renderSummary(pet) {
    const sp = species(pet.speciesId); const trainable = sp?.trainable || [];
    const open = learnableIds(trainable, knownIds(pet));
    if (!open.length) { summary.replaceChildren(); return; }
    const picked = [...st.selected].filter((id) => open.includes(id));
    const total = trainTotal(trainable, picked);
    const balance = Number(ctx.server?.balanceCash) || 0;
    const line = el('p', 'tw-train-total');
    line.append(`선택 ${picked.length}개 · 합계 `, el('strong', '', cashText(total)));
    if (st.flow === 'ready') line.append(` · 내 캐시 ${cashText(balance)}`);
    const buy = el('button', 'tg-button tg-button-primary', st.flow === 'admin' ? '결제 훈련은 인증 스트리머만 할 수 있어요' : giftId ? '🎁 훈련 선물하기' : '훈련하기'); buy.type = 'button';
    buy.disabled = st.busy || !picked.length || st.flow !== 'ready';
    buy.addEventListener('click', () => startTrain(pet, picked, total));
    const nodes = [line, buy];
    if (st.flow === 'ready' && picked.length && balance < total) {
      const charge = el('a', 'tw-train-charge', `${cashText(total - balance)} 부족해요 · 캐시 충전하기`); charge.href = 'customer-center.html#charge';
      nodes.push(charge); buy.disabled = true;
    }
    summary.replaceChildren(...nodes);
  }

  function renderAdmin(pet) {
    const show = st.flow === 'admin' && !!pet && pet.test === true;
    adminBox.hidden = !show; if (!show) { adminBox.replaceChildren(); return; }
    const b = el('button', 'tg-button', '고른 재주를 테스트 훈련으로 주기(캐시 없음)'); b.type = 'button';
    b.disabled = st.busy || !st.selected.size;
    b.addEventListener('click', () => void adminTrain(pet));
    adminBox.replaceChildren(el('p', 'tw-train-caption', '관리자 도구 · 테스트 펫 전용'), b);
  }

  function setStatus(text, isError = false) { status.textContent = text; status.className = `tg-status${isError ? ' is-error' : ''}`; }

  // ---------- 결제 ----------
  function startTrain(pet, picked, total) {
    if (st.busy || !picked.length) return;
    const dialog = document.getElementById('tgDialog'); const body = document.getElementById('tgDialogBody'); const closeBtn = document.getElementById('tgDialogClose');
    const sp = species(pet.speciesId);
    const list = el('ul', 'tw-confirm-list');
    for (const id of picked) {
      const li = el('li'); li.append(el('span', '', label(pet, id)), el('strong', '', cashText(sp.trainable.find((t) => t.id === id)?.cash)));
      list.append(li);
    }
    const balance = Number(ctx.server?.balanceCash) || 0;
    const sum = el('p', 'tg-summary'); sum.append('합계 ', el('strong', '', cashText(total)), ` · 결제 후 ${cashText(balance - total)}`);
    const notice = el('p', 'tg-notice', `결제하면 바로 훈련이 시작되고 취소할 수 없어요. 재주 하나에 5분씩 차례로 훈련해요(이번 훈련 약 ${picked.length * 5}분). 훈련비는 환불되지 않아요. 결제 오류나 이중 차감은 자동으로 환불돼요. 배운 재주는 이 다마고치에게만 적용돼요.`);
    const agreeLabel = el('label', 'tg-agree'); const agree = el('input'); agree.type = 'checkbox';
    agreeLabel.append(agree, el('span', '', '훈련은 취소할 수 없고 훈련비는 환불되지 않는다는 안내를 확인했어요'));
    const st2 = el('p', 'tg-status'); st2.setAttribute('role', 'status'); st2.setAttribute('aria-live', 'polite');
    const pay = el('button', 'tg-button tg-button-primary', giftId ? `내 캐시 ${cashText(total)}로 훈련 선물하기` : `${cashText(total)} 결제하고 훈련하기`); pay.type = 'button'; pay.disabled = true;
    agree.addEventListener('change', () => { pay.disabled = st.busy || !agree.checked; });
    pay.addEventListener('click', async () => {
      if (st.busy || !agree.checked) return;
      st.busy = true; pay.disabled = true; agree.disabled = true; closeBtn.disabled = true;
      st2.className = 'tg-status loading-bar'; st2.textContent = '훈련을 시작하는 중이에요…';
      const requestId = getTrainRequestId(sessionStorage, REQUEST_KEY, trainSignature(pet.petId, picked), randomBytes);
      try {
        const result = (await shopCall({ action: 'train', streamerId: st.streamerId, petId: pet.petId, interactions: picked, requestId })).data || {};
        if (result.status !== 'trained') throw new Error('훈련 결과를 확인하지 못했어요.');
        clearRequestId(sessionStorage, REQUEST_KEY);
        ctx.setBalance(result.remainingCash);
        applyResult(pet, result);
        st.selected.clear(); st.busy = false; closeBtn.disabled = false;
        dialog.close();
        render(); startShow();
      } catch (error) {
        if (shouldDiscardRequestId(error)) clearRequestId(sessionStorage, REQUEST_KEY);
        st.busy = false; closeBtn.disabled = false; agree.disabled = false; pay.disabled = !agree.checked;
        st2.className = 'tg-status is-error'; st2.textContent = trainErrorMessage(error);
        const already = error?.details?.learned;
        if (Array.isArray(already) && already.length) { void loadPets(st.streamerId, { keepPet: true }); }
        void ctx.reload();
      }
    });
    body.replaceChildren(el('p', 'eyebrow section-eyebrow', 'TRAIN'), el('h2', 'tg-dialog-title', `${pet.nickname} 훈련하기`),
      el('p', 'tg-dialog-text', '고른 재주와 가격을 확인해 주세요.'), list, sum, notice, agreeLabel, st2, pay);
    if (!dialog.open) dialog.showModal();
  }

  async function adminTrain(pet) {
    if (st.busy || !st.selected.size) return;
    st.busy = true; render(); setStatus('테스트 훈련을 주는 중…');
    try {
      const picked = [...st.selected];
      const requestId = `at_${Array.from(randomBytes(18), (b) => b.toString(16).padStart(2, '0')).join('')}`;
      const result = (await shopCall({ action: 'admin-train', streamerId: st.streamerId, petId: pet.petId, interactions: picked, requestId })).data || {};
      applyResult(pet, result); st.selected.clear(); st.busy = false;
      setStatus(`테스트 훈련 시작: ${(result.items || []).map((id) => label(pet, id)).join(', ') || '새로 배울 재주 없음'}`);
      render(); startShow();
    } catch (error) { st.busy = false; render(); setStatus(trainErrorMessage(error), true); }
  }

  function applyResult(pet, result) {
    setSkew(result.serverNow);
    if (Array.isArray(result.learned)) pet.learned = result.learned;
    if (result.training && typeof result.training === 'object') pet.training = result.training;
  }

  // ---------- 훈련 시간(재주당 5분): 무대에서 그 재주를 연습하는 모습을 보여 주고, 끝나면 메달 ----------
  function startShow() {
    if (ticker || st.destroyed) return;
    lastShow = 0; tick(); ticker = setInterval(tick, 1000);
  }
  function stopShow() {
    clearInterval(ticker); ticker = 0;
    if (showing) { sound?.stop(showing); showing = ''; }
  }
  function tick() {
    const pet = currentPet();
    if (st.destroyed || !pet) { stopShow(); return; }
    const now = serverNow();
    // 끝난 훈련은 배운 재주로 옮기고 축하
    const done = queueOf(pet).filter((t) => t.endAt <= now);
    if (done.length) {
      done.forEach((t) => { delete pet.training[t.id]; if (!pet.learned.includes(t.id)) pet.learned = [...pet.learned, t.id]; });
      if (showing) { sound?.stop(showing); showing = ''; }
      render(); void celebrate(pet, done.map((t) => t.id));
    }
    const queue = queueOf(pet);
    if (!queue.length) { stopShow(); return; }
    tickChips(pet);
    if (st.celebrating || toolCtl?.selected()) return; // 축하 중이거나 체험 중이면 연출을 잠시 쉰다
    const cur = queue.find((t) => t.startAt <= now) || queue[0];
    const next = queue.filter((t) => t !== cur);
    setBubble(`🎓 ${label(pet, cur.id)} 훈련 중 · ${mmss(cur.endAt - now)} 남음${next.length ? ` · 다음: ${next.map((t) => label(pet, t.id)).join(', ')}` : ''}`);
    if (showing !== cur.id) { if (showing) sound?.stop(showing); showing = cur.id; lastShow = 0; }
    if (SOUNDS[cur.id]?.loop) sound?.keep(cur.id, 2500);
    if (now - lastShow >= SHOW_EVERY) {
      lastShow = now;
      const it = interactionOf(pet, cur.id);
      if (!reduced && it?.preset) petApi?.play(it.preset, { hop: it.hop === true });
      if (SOUNDS[cur.id] && !SOUNDS[cur.id].loop) sound?.once(cur.id);
    }
  }

  // 훈련이 끝난 재주를 메달과 함께 보여 준다(모션 줄이기면 문구만)
  async function celebrate(pet, items) {
    st.celebrating = true; toolCtl?.clear();
    medal.hidden = false; medal.classList.remove('is-in'); void medal.offsetWidth; medal.classList.add('is-in');
    sound?.once('bonus'); // 메달이 붙을 때 축하 소리(펫 소리 버튼 설정을 따른다)
    for (const id of items) {
      if (st.destroyed) return;
      const it = interactionOf(pet, id);
      setBubble(`✨ ${label(pet, id)}${josa(label(pet, id), '을', '를')} 배웠어요!`);
      if (!reduced && it?.preset) petApi?.play(it.preset, { hop: it.hop === true });
      await sleep(reduced ? 900 : 1800);
    }
    medal.hidden = true; st.celebrating = false;
    const link = el('a', 'tw-train-link', '팬페이지에서 바로 쓸 수 있어요 →'); link.href = farmUrl(st.streamerId);
    setStatus(''); status.replaceChildren(link);
    if (!queueOf(pet).length) setBubble(IDLE);
  }

  // ---------- 불러오기 ----------
  let unlockPreview = null;
  function setPreview(on) { st.preview = on; unlockPreview?.(); unlockPreview = on ? lockPreview(root) : null; }
  async function loadPets(streamerId, { keepPet = false } = {}) {
    st.streamerId = streamerId; st.loading = true; st.error = ''; render();
    try {
      const data = (await shopCall({ action: 'pets', streamerId })).data || {};
      setSkew(data.serverNow);
      if (giftId && data.streamer && data.streamer.id === giftId) giftName = String(data.streamer.nickname || '');
      st.pets = Array.isArray(data.pets) ? data.pets : [];
      setPreview(!st.pets.length);
      if (!st.pets.length) st.pets = [previewPet()]; // 펫이 없으면 내부 미리보기(기능 비활성)
      if (!keepPet || !st.pets.some((p) => p.petId === st.petId)) st.petId = st.pets.some((p) => p.petId === st.wantPet) ? st.wantPet : st.pets[0]?.petId || '';
    } catch (error) {
      st.pets = []; st.petId = ''; setPreview(false);
      st.error = error?.code === 'functions/not-found' ? '인증된 스트리머 팬페이지를 찾을 수 없어요.' : '다마고치를 불러오지 못했어요.';
    }
    st.loading = false; setBubble(IDLE); render(); startShow();
    openPendingRename();
  }
  // 팬페이지 "이름 바꾸기" 링크(?rename=펫ID)로 들어오면 그 펫을 고르고 이름 바꾸기 창을 한 번 연다.
  let pendingRename = (() => { const id = new URLSearchParams(location.search).get('rename') || ''; return RENAME_PARAM_RE.test(id) ? id : ''; })();
  function openPendingRename() {
    if (!pendingRename || st.flow !== 'ready') return;
    const pet = st.pets.find((p) => p.petId === pendingRename);
    pendingRename = '';
    try { const u = new URL(location.href); u.searchParams.delete('rename'); history.replaceState(history.state, '', u); } catch (_) { /* 주소 정리 실패는 무시 */ }
    if (!pet) { setStatus('이름을 바꿀 다마고치를 찾지 못했어요. 아래에서 골라 주세요.', true); return; }
    if (pet.petId !== st.petId) { stopShow(); st.petId = pet.petId; st.selected.clear(); render(); startShow(); }
    startRename(pet);
  }
  function start() {
    const flow = flowNow();
    if (flow === 'ready') { const id = targetStreamer().id; if (id !== st.streamerId || !st.pets.length || st.preview) void loadPets(id); else render(); return; }
    if (flow === 'admin') {
      // 팬페이지·병원·보석 상점에서 ?s=스트리머(&p=펫)로 들어오면 그 팬페이지를 바로 불러온다.
      const q = new URLSearchParams(location.search); const sid = String(q.get('s') || '').trim().toLowerCase();
      if (STREAMER_RE.test(sid)) {
        const pid = String(q.get('p') || ''); if (/^[A-Za-z0-9_-]{1,64}$/.test(pid)) st.wantPet = pid;
        try { sessionStorage.setItem(ADMIN_TARGET_KEY, sid); } catch (_) { /* 무시 */ }
        if (sid !== st.streamerId || !st.pets.length || st.preview) { void loadPets(sid); return; }
        render(); return;
      }
      let saved = ''; try { saved = sessionStorage.getItem(ADMIN_TARGET_KEY) || ''; } catch (_) { /* 무시 */ } if (saved && saved !== st.streamerId) { void loadPets(saved); return; } }
    // 스트리머 없이 마을에서 들어오면 펫 없이 내부만 미리보기(기능 비활성)
    st.streamerId = ''; st.error = ''; st.pets = [previewPet()]; st.petId = PREVIEW_PET_ID; setPreview(true);
    render();
  }
  setBubble(IDLE);
  start();

  return {
    busy: () => st.busy,
    onAuthChange() { if (!st.busy) start(); },
    destroy() {
      st.destroyed = true; stopShow(); window.removeEventListener('resize', onResize);
      toolCtl?.destroy(); petApi?.destroy(); scene?.destroy?.(); sound?.stopAll?.();
      root.remove();
    },
  };
}
