// 몽글월드 개인 서버 대여 화면(2026-12-25). 금액·기간·권한은 서버(functions/server-rental.js)가 정하고, 화면은 같은 계산으로 미리 보여 준다.
import { getApps, initializeApp } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import { ensureAppCheck } from './app-check.js?v=20261114-ac1';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-functions.js';
const app = getApps().find((item) => item.name === '[DEFAULT]') || initializeApp({
  apiKey: 'AIzaSyAZcjQPHphENs-Bb7IfdL2qTtOMhJrRP54',
  authDomain: 'soop-stock-market.firebaseapp.com',
  databaseURL: 'https://soop-stock-market-default-rtdb.firebaseio.com',
  projectId: 'soop-stock-market',
  storageBucket: 'soop-stock-market.firebasestorage.app',
  messagingSenderId: '997788925900',
  appId: '1:997788925900:web:cdddfe20075aa199a3a769',
});
ensureAppCheck(app);
const auth = getAuth(app);
const functions = getFunctions(app, 'us-central1');
const readFn = httpsCallable(functions, 'gameSeriesServerRental', { timeout: 20000 });
const actFn = httpsCallable(functions, 'gameSeriesServerRentalAction', { timeout: 40000 });
const searchFn = httpsCallable(functions, 'streamerFanPageVerifySearch');
const GAME = 'https://neezu-crypto.github.io/mongeul-world/';
const DAY = 86400000;
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };
const cashText = (c) => `${Number(c || 0).toLocaleString('ko-KR')}캐시`;
const when = (ms) => new Date(ms).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const errText = (e) => String(e?.message || '').replace(/^.*?: /, '') || '잠시 후 다시 시도해 주세요.';
const KIND = { open: '새로 열기', time: '시간 더하기', seats: '인원 더하기' };
const S = { list: null, me: null, target: null, kind: 'open', size: 10, days: 1, busy: false, req: null, skew: 0, seq: 0 };
const now = () => Date.now() + S.skew;
const serverOf = (id) => S.list?.list.find((s) => s.id === id && s.until > now()) || null;

// 사전 신청 중인가: 대여는 닫혀 있고 신청만 받는다. 결제가 없으므로 인원과 시간만 고른다
const wishing = () => !!S.list && !S.list.open && !!S.list.wish;
const won = (cash) => `${cashText(cash)}(${(cash * 100).toLocaleString('ko-KR')}원)`;
// 서버 quote()와 같은 계산
function quote() {
  const P = S.list.price; const s = serverOf(S.target.soopId);
  if (S.kind === 'seats') { const d = Math.ceil((s.until - now()) / DAY); return { cash: ((S.size - s.size) / P.seats) * d * P.cash, days: d, until: s.until }; }
  const size = s ? s.size : S.size;
  return { cash: (size / P.seats) * S.days * P.cash, days: S.days, until: (s ? s.until : now()) + S.days * DAY };
}
const maxDays = () => { const s = wishing() ? null : serverOf(S.target.soopId); return s ? Math.floor((now() + S.list.price.maxDays * DAY - s.until) / DAY) : S.list.price.maxDays; };

function draw() {
  const L = S.list; if (!L) return;
  const W = wishing();
  $('srClosed').hidden = L.open; if (!L.open) $('srClosed').textContent = W ? '지금은 대여를 준비하면서 사전 신청을 받고 있어요. 신청할 때는 캐시가 빠지지 않아요. 서버가 바로 열리거나 자리가 확정되는 것은 아니에요.' : '지금은 개인 서버 대여를 준비하고 있어요. 열리면 이 화면에서 바로 빌릴 수 있어요.';
  $('srForm').hidden = !L.open && !W;
  wishCard();
  $('srBalance').hidden = !S.me; if (S.me) $('srBalance').textContent = `내 캐시 ${cashText(S.me.balanceCash)}`;
  const my = S.me?.streamer; $('srSelf').hidden = !my || S.target?.soopId === my.soopId;
  $('srPicked').textContent = S.target ? `${S.target.nickname}님의 서버` : '스트리머 인증을 마친 분의 서버를 고를 수 있어요. 검색해서 골라 주세요.';
  $('srOptions').hidden = !S.target;
  if (S.target && (L.open || W)) options();
  $('srList').replaceChildren(...(L.list.filter((s) => s.until > now()).map(card)));
  if (!$('srList').children.length) $('srList').append(el('p', { className: 'cm-note', textContent: '지금 열린 개인 서버가 없어요.' }));
  $('srMine').hidden = !S.me?.orders.length;
  $('srOrders').replaceChildren(...(S.me?.orders || []).map((o) => el('article', { className: 'cm-card' }, el('h3', { textContent: `${o.nickname}님의 서버` }),
    el('p', { textContent: `${KIND[o.kind]} · ${o.size}명${o.kind === 'seats' ? '까지' : ` · ${o.days * 24}시간`} · ${cashText(o.cash)}` }), el('p', { className: 'cm-note', textContent: `${when(o.at)} 결제${o.refunded ? ` · ${cashText(o.refunded)} 돌려받음` : ''}` }))));
  $('srWishToggle').textContent = !L.wish ? '사전 신청 받기' : '사전 신청 받지 않기'; $('srWishToggle').hidden = L.open;
  wishes();
  $('srAdmin').hidden = !S.me?.isAdmin; $('srToggle').textContent = L.open ? '대여 받지 않기' : '대여 받기 시작';
  if (S.me?.isAdmin && !$('srAdminState').textContent) $('srAdminState').textContent = '대여를 받기 전에 Cloudflare 유료 요금제와 게임 서버 설정(PLAN)을 먼저 켜야 해요.';
}
/** 내 사전 신청. 대여가 열리면 신청했던 내용이 아래에 채워져 있다고 알려 준다 */
function wishCard() {
  const w = S.me?.wish; const box = $('srWish'); box.hidden = !w; if (!w) { box.replaceChildren(); return; }
  const no = el('button', { type: 'button', className: 'cm-ghost', textContent: '신청 취소하기', onclick: async () => {
    no.disabled = true;
    try { await actFn({ action: 'unwish' }); S.me.wish = null; $('srDone').hidden = false; $('srDone').replaceChildren(el('p', { className: 'cm-done-title', textContent: '사전 신청을 취소했어요.' })); draw(); $('srDone').focus(); } catch (e) { no.disabled = false; $('srError').textContent = errText(e); note.textContent = errText(e); }
  } });
  const note = el('p', { className: 'cm-note', role: 'status', textContent: S.list.open ? '이제 빌릴 수 있어요. 신청했던 내용을 아래에 채워 두었으니 확인하고 대여해 주세요.' : S.list.wish ? '대여가 열리면 이 화면에서 바로 빌릴 수 있어요. 따로 연락을 드리지는 않아요. 아래에서 고칠 수도 있어요.' : '대여가 열리면 이 화면에서 바로 빌릴 수 있어요. 따로 연락을 드리지는 않아요.' });
  const row = el('div', { className: 'cm-submit-row' }, no); row.style.marginTop = '12px';
  box.replaceChildren(el('p', { className: 'cm-done-title', textContent: `내 사전 신청: ${w.nickname}님의 서버 · ${w.size}명 · ${w.days * 24}시간` }), note, row);
}
/** 관리자: 스트리머별로 묶은 신청 수. 누가 신청했는지는 서버가 보내지 않는다 */
function wishes() {
  const r = S.me?.wishes; $('srWishCount').textContent = r ? `사전 신청 ${r.total}건` : ''; const tell = (o, f) => Object.entries(o).map(([k, n]) => `${f(Number(k))} ${n}건`).join(', ');
  $('srWishes').replaceChildren(...(r?.list || []).map((s) => el('article', { className: 'cm-card' }, el('h3', { textContent: `${s.nickname}님의 서버 · ${s.count}건` }), el('p', { textContent: `인원: ${tell(s.sizes, (k) => `${k}명`)}` }), el('p', { textContent: `시간: ${tell(s.days, (k) => `${k * 24}시간`)}` }))));
}
function options() {
  const W = wishing(); const s = W ? null : serverOf(S.target.soopId); const P = S.list.price; const kinds = s ? ['time', ...(s.size < P.maxSeats ? ['seats'] : [])] : ['open'];
  if (!kinds.includes(S.kind)) S.kind = kinds[0];
  const top = maxDays(); S.days = Math.max(1, Math.min(S.days, Math.max(1, top)));
  S.size = S.kind === 'seats' ? Math.max(s.size + P.seats, Math.min(S.size, P.maxSeats)) : Math.min(Math.max(S.size, P.seats), P.maxSeats);
  $('srKinds').hidden = $('srAgreeRow').hidden = W; $('srStep').textContent = W ? '얼마나 쓰고 싶으세요?' : '무엇을 할까요?';
  $('srKinds').replaceChildren(...kinds.map((k) => { const b = el('button', { type: 'button', className: `cm-style-chip${k === S.kind ? ' active' : ''}`, textContent: KIND[k], onclick: () => { S.kind = k; draw(); $('srKinds').querySelector('.active')?.focus(); } }); b.setAttribute('aria-pressed', String(k === S.kind)); return b; }));
  $('srSizeRow').hidden = S.kind === 'time'; $('srDaysRow').hidden = S.kind === 'seats';
  $('srSize').textContent = `${S.size}명`; $('srDays').textContent = `${S.days * 24}시간`;
  $('srSizeMinus').disabled = S.size <= (S.kind === 'seats' ? s.size + P.seats : P.seats); $('srSizePlus').disabled = S.size >= P.maxSeats;
  $('srDaysMinus').disabled = S.days <= 1; $('srDaysPlus').disabled = S.days >= top;
  if (W) {
    const cash = (S.size / P.seats) * S.days * P.cash; const w = S.me?.wish; const same = !!w && w.server === S.target.soopId && w.size === S.size && w.days === S.days;
    $('srNote').textContent = `대여할 때의 예상 요금은 ${won(cash)}이에요. 지금은 캐시가 빠지지 않아요. 신청은 한 계정에 하나이고, 마지막으로 고친 뒤 90일이 지나면 지워져요.`;
    $('srCharge').hidden = true; $('srBuy').disabled = S.busy || same;
    $('srBuy').textContent = S.busy ? '신청하고 있어요…' : same ? '신청했어요' : w ? '이 내용으로 신청 고치기' : S.me ? '사전 신청하기' : '로그인하고 사전 신청하기';
    return;
  }
  const q = quote(); const full = S.kind === 'time' && top < 1; const short = !!S.me && S.me.balanceCash < q.cash;
  $('srNote').textContent = full ? '이미 30일 뒤까지 빌려 두어서 시간을 더할 수 없어요.'
    : S.kind === 'seats' ? `지금 ${s.size}명에서 ${S.size}명으로 늘려요. 끝나는 때는 ${when(q.until)} 그대로이고, 남은 시간은 24시간 단위로 올려서 계산해요(${q.days * 24}시간).`
      : `${s ? `지금 ${s.size}명 서버예요. ` : ''}${when(q.until)}까지 쓸 수 있어요.${short ? ` 캐시가 ${cashText(q.cash - S.me.balanceCash)} 모자라요.` : ''}`;
  $('srCharge').hidden = !short; $('srBuy').disabled = S.busy || full || short;
  $('srBuy').textContent = S.busy ? '결제하고 있어요…' : S.me ? `${cashText(q.cash)}로 대여하기` : `로그인하고 ${cashText(q.cash)}로 대여하기`;
}
function card(s) {
  const kids = [el('h3', { textContent: `${s.nickname}님의 서버` }), el('p', { textContent: `최대 ${s.size}명 · ${when(s.until)}까지` })]; const row = el('div', { className: 'cm-submit-row' });
  row.append(el('a', { className: 'cm-ghost', href: `${GAME}?multi=1&server=${s.id}`, textContent: '들어가기' }));
  if (S.list.open) row.append(el('button', { type: 'button', className: 'cm-ghost', textContent: '시간·인원 더하기', onclick: () => { S.target = { soopId: s.id, nickname: s.nickname }; S.kind = 'time'; $('srDone').hidden = true; draw(); $('srOptions').scrollIntoView({ block: 'center' }); } }));
  if (S.me?.streamer?.soopId === s.id) row.append(el('a', { className: 'cm-ghost', href: `${GAME}admin.html?server=${s.id}`, textContent: '권한 설정' }));
  if (S.me?.isAdmin) { let armed = false; const b = el('button', { type: 'button', className: 'cm-ghost', textContent: '서버 닫고 환불', onclick: async () => {
    if (!armed) { armed = true; b.textContent = '한 번 더 누르면 닫아요'; setTimeout(() => { armed = false; b.textContent = '서버 닫고 환불'; }, 4000); return; }
    b.disabled = true; await admin({ action: 'close', server: s.id }, (r) => `${s.nickname}님의 서버를 닫고 ${cashText(r.refundedCash)}를 돌려줬어요.`); } }); row.append(b); }
  return el('article', { className: 'cm-card' }, ...kids, row);
}
async function admin(data, text) {
  try { const r = (await actFn(data)).data; await load(); $('srAdminState').textContent = text(r); } catch (e) { $('srAdminState').textContent = errText(e); draw(); }
}
async function load() {
  const my = ++S.seq;
  const [list, me] = await Promise.all([readFn({ action: 'list' }).then((r) => r.data).catch(() => null), auth.currentUser && !auth.currentUser.isAnonymous ? readFn({ action: 'me' }).then((r) => r.data).catch(() => null) : null]);
  if (my !== S.seq) return;
  S.me = me;
  if (list) { S.list = list; S.skew = list.now - Date.now(); }
  if (!S.list) { $('srClosed').hidden = false; $('srClosed').textContent = '대여 정보를 불러오지 못했어요. 새로고침해 주세요.'; $('srList').replaceChildren(); return; }
  if (me?.wish && !S.filled) { S.filled = true; S.size = me.wish.size; S.days = me.wish.days; if (!S.target) S.target = { soopId: me.wish.server, nickname: me.wish.nickname }; }
  if (!S.target) { const want = new URLSearchParams(location.search).get('server'); const s = want && serverOf(want); if (s) S.target = { soopId: s.id, nickname: s.nickname }; else if (me?.streamer) S.target = me.streamer; }
  draw();
}
const login = (then) => window.openShopLoginModal?.({ then });
async function choose() {
  const id = $('srId').value.trim().toLowerCase(); $('srError').textContent = '';
  if (!/^[a-z0-9]{2,20}$/.test(id)) { $('srError').textContent = '스트리머를 검색해서 골라 주세요.'; return; }
  if (!S.me) { login(() => load().then(choose)); return; }
  if ($('srCheck').disabled) return;
  $('srCheck').disabled = true;
  try { const t = (await readFn({ action: 'me', server: id })).data.target; if (t) { S.target = t; $('srDone').hidden = true; draw(); } else $('srError').textContent = '아직 스트리머 인증을 마치지 않은 분이에요. 인증을 마치면 서버를 열 수 있어요.'; } catch (e) { $('srError').textContent = errText(e); }
  $('srCheck').disabled = false;
}
/** 사전 신청: 결제 없음. 로그인 전이면 로그인한 뒤 이어서 보낸다 */
async function apply() {
  if (!S.me) { login(() => load().then(() => { if (S.me && S.target && wishing()) return apply(); return null; })); return; }
  S.busy = true; draw();
  try {
    S.me.wish = (await actFn({ action: 'wish', server: S.target.soopId, size: S.size, days: S.days })).data.wish; S.filled = true; S.busy = false; $('srDone').hidden = false;
    $('srDone').replaceChildren(el('p', { className: 'cm-done-title', textContent: '사전 신청을 받았어요. 캐시는 빠지지 않았어요.' })); draw(); $('srDone').focus(); $('srWish').scrollIntoView({ block: 'center' });
    if (S.me.isAdmin) void load();
  } catch (e) { S.busy = false; await load(); $('srError').textContent = errText(e); }
}
async function buy() {
  $('srError').textContent = '';
  if (S.busy) return;
  if (wishing()) { await apply(); return; }
  if (!$('srAgree').checked) { $('srError').textContent = '확인 칸에 표시해 주세요.'; $('srAgree').focus(); return; }
  if (!S.me) { login(() => load()); return; } // 로그인하면 잔액과 금액을 보고 다시 누른다
  const q = quote(); const s = serverOf(S.target.soopId);
  const want = { server: S.target.soopId, kind: S.kind, size: S.kind === 'time' ? s.size : S.size, days: S.kind === 'seats' ? 0 : S.days, cash: q.cash };
  // 응답을 못 받고 다시 누르면 같은 번호로 보내 두 번 빠지지 않게 한다
  const key = JSON.stringify([auth.currentUser?.uid, want]); if (S.req?.key !== key) S.req = { key, id: `sr${crypto.randomUUID().replace(/-/g, '')}` };
  S.busy = true; draw();
  try {
    const r = (await actFn({ action: 'rent', requestId: S.req.id, agree: true, ...want })).data;
    S.req = null; S.busy = false; if (S.me.wish?.server === r.server.id) S.me.wish = null; $('srAgree').checked = false; S.list.list = [...S.list.list.filter((x) => x.id !== r.server.id), r.server]; S.me.balanceCash = r.remainingCash; S.kind = 'time'; S.days = 1; draw();
    const own = S.me.streamer?.soopId === r.server.id; const D = $('srDone'); D.hidden = false;
    D.replaceChildren(el('p', { className: 'cm-done-title', textContent: `${r.server.nickname}님의 서버가 열렸어요. 최대 ${r.server.size}명이 ${when(r.server.until)}까지 쓸 수 있어요. ${cashText(r.cash)}를 썼고 ${cashText(r.remainingCash)} 남았어요.` }),
      el('div', { className: 'cm-submit-row' }, el('a', { className: 'cm-primary', href: `${GAME}?multi=1&server=${r.server.id}`, textContent: '서버 들어가기' }), own && el('a', { className: 'cm-ghost', href: `${GAME}admin.html?server=${r.server.id}`, textContent: '권한 설정' })), el('p', { className: 'cm-note', textContent: '게임은 PC에서 할 수 있어요.' }));
    D.focus(); D.scrollIntoView({ block: 'center' }); setTimeout(load, 6000);
  } catch (e) {
    S.busy = false; const lost = /internal|unavailable|deadline|unknown|aborted/.test(String(e?.code)); if (!lost) S.req = null;
    $('srError').textContent = lost ? '결과를 확인하지 못했어요. 다시 누르면 이어서 확인하고, 캐시는 두 번 빠지지 않아요.' : errText(e);
    if (lost) draw(); else await load();
  }
}
$('srBuy').addEventListener('click', () => void buy());
$('srId').addEventListener('change', () => { if (S.me && $('srId').value) void choose(); }); // 검색에서 고르면 바로 이어진다
$('srCheck').addEventListener('click', () => void choose()); $('srSelf').addEventListener('click', () => { S.target = S.me.streamer; draw(); });
for (const [id, k, d] of [['srSizeMinus', 'size', -10], ['srSizePlus', 'size', 10], ['srDaysMinus', 'days', -1], ['srDaysPlus', 'days', 1]]) $(id).addEventListener('click', () => { S[k] += d; draw(); });
$('srWishToggle').addEventListener('click', () => void admin({ action: 'setWish', open: !S.list.wish }, (r) => (r.open ? '사전 신청을 받기 시작했어요.' : '사전 신청을 닫았어요. 이미 받은 신청은 남아 있고, 본인이 취소할 수 있어요.')));
let sure = 0; // 여는 단추는 두 번 눌러야 한다: 게임 서버 설정 전에 열면 결제만 되고 들어갈 수 없다
$('srToggle').addEventListener('click', () => { if (!S.list.open && Date.now() - sure > 6000) { sure = Date.now(); $('srAdminState').textContent = 'Cloudflare 유료 요금제와 게임 서버 설정(PLAN)을 마쳤나요? 마쳤으면 6초 안에 한 번 더 눌러 주세요.'; return; } sure = 0; void admin({ action: 'setOpen', open: !S.list.open }, (r) => (r.open ? '대여를 받기 시작했어요.' : '대여를 닫았어요. 이미 빌린 서버는 끝까지 쓸 수 있어요.')); });
(function attach(tries = 0) {
  if (!window.attachSoopVerifySearch) { if (tries < 40) setTimeout(() => attach(tries + 1), 250); return; }
  window.attachSoopVerifySearch({ nicknameInput: 'srNick', soopIdInput: 'srId', search: async (query) => { if (!S.me) { login(() => load()); throw new Error('로그인 후 검색할 수 있어요.'); } return (await searchFn({ query })).data?.streamers || []; } });
})();
let lastUid = null;
onAuthStateChanged(auth, (user) => { const uid = user ? user.uid : ''; if (uid !== lastUid) { lastUid = uid; void load(); } });
window.addEventListener('shop-auth-changed', () => void load());
