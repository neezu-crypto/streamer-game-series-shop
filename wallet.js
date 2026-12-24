import { getApps, initializeApp } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import { ensureAppCheck } from './app-check.js?v=20261114-ac1';
import { getAuth, onAuthStateChanged, signInAnonymously, signOut } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-functions.js';
import { setupBugReport } from './bug-report.js?v=20261121-bug1';
import { createSeriesLogin } from './series-login.js?v=20261223-kit9';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAZcjQPHphENs-Bb7IfdL2qTtOMhJrRP54',
  authDomain: 'soop-stock-market.firebaseapp.com',
  databaseURL: 'https://soop-stock-market-default-rtdb.firebaseio.com',
  projectId: 'soop-stock-market',
  storageBucket: 'soop-stock-market.firebasestorage.app',
  messagingSenderId: '997788925900',
  appId: '1:997788925900:web:cdddfe20075aa199a3a769',
};

const app = getApps().find((item) => item.name === '[DEFAULT]') || initializeApp(FIREBASE_CONFIG);
ensureAppCheck(app);
const auth = getAuth(app);
const functions = getFunctions(app, 'us-central1');

const callable = (name, options) => httpsCallable(functions, name, options);
const getWalletState = callable('gameSeriesWalletGetAdminState');
const submitCharge = callable('gameSeriesWalletSubmitCharge');
const getDepositQr = callable('gameSeriesWalletGetDepositQr');
let depositQrDataUrl = '';
const markDonationComplete = callable('gameSeriesWalletMarkDonationComplete', { timeout: 20000 });
const cancelCharge = callable('gameSeriesWalletCancelCharge');
const submitRefund = callable('gameSeriesWalletSubmitRefund');
const submitSupport = callable('gameSeriesWalletSubmitSupport');
const getWalletAdminList = callable('gameSeriesWalletAdminList');
const reviewWalletRequest = callable('gameSeriesWalletAdminReview');

const $ = (id) => document.getElementById(id);
const authStatus = $('walletAuthStatus');
const authButton = $('walletAuthButton');
const gate = $('walletGate');
const gateTitle = $('walletGateTitle');
const gateMessage = $('walletGateMessage');
const walletApp = $('walletApp');
const chargeStatus = $('walletChargeStatus');
const supportStatus = $('walletSupportStatus');
let currentUser = null;
let walletState = null;
let busy = false;
let isVerifiedStreamer = false;

const walletTabs = Array.from(document.querySelectorAll('[role="tab"][aria-controls^="walletPanel"]'));
const walletQuery = new URLSearchParams(window.location.search);
const shouldOpenWalletReview = walletQuery.get('tab') === 'requests' && walletQuery.get('focus') === 'walletReviewQueue';
let pendingChargeDeepLink = walletQuery.get('open') === 'charge';

function activateWalletTab(tab, focus = false) {
  walletTabs.forEach((item) => {
    const selected = item === tab;
    item.setAttribute('aria-selected', String(selected));
    item.tabIndex = selected ? 0 : -1;
    $(item.getAttribute('aria-controls')).hidden = !selected;
  });
  if (focus) tab.focus();
}

function applyWalletReviewDeepLink() {
  if (!shouldOpenWalletReview) return;
  const requestTab = $('walletTabRequests');
  if (requestTab) activateWalletTab(requestTab);
  requestAnimationFrame(() => {
    const reviewQueue = $('walletReviewQueue');
    if (!reviewQueue || reviewQueue.hidden) return;
    reviewQueue.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
}

walletTabs.forEach((tab, index) => {
  tab.addEventListener('click', () => activateWalletTab(tab));
  tab.addEventListener('keydown', (event) => {
    let nextIndex = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % walletTabs.length;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + walletTabs.length) % walletTabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = walletTabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    activateWalletTab(walletTabs[nextIndex], true);
  });
});

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function formatDate(value) {
  const date = new Date(Number(value) || 0);
  return Number.isFinite(date.getTime()) && date.getTime() > 0
    ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(date)
    : '시간 정보 없음';
}

function createRequestId() {
  return `${Date.now()}_${crypto.randomUUID()}`;
}

const STATUS_LABELS = {
  awaitingDonation: '이체(후원) 대기', donationCompleted: '완료 알림 · 관리자 확인 대기', processing: '지급 처리 중', approved: '승인 · 캐시 지급 완료',
  rejected: '신청 거절', cancelled: '신청 취소', refundRequested: '환불 검수 대기',
  refundProcessing: '환불 처리 중', refundRejecting: '환불 거절 처리 중', refunded: '환불 완료', open: '답변 대기', closed: '처리 완료',
};

function setGate(message, title = '로그인이 필요합니다') {
  gate.hidden = false;
  walletApp.hidden = true;
  gateTitle.textContent = title;
  gateMessage.textContent = message;
}

function setBusy(value) {
  busy = value;
  $('walletChargeSubmit').disabled = value;
  $('walletRefresh').disabled = value;
  $('walletSupportForm').querySelector('button[type="submit"]').disabled = value;
  document.querySelectorAll('[data-wallet-review]').forEach((button) => { button.disabled = value; });
}

function renderChargeRequests(items) {
  const host = $('walletRequestList');
  if (!items.length) {
    host.innerHTML = '<div class="wallet-empty">아직 충전 신청 내역이 없습니다.</div>';
    return;
  }
  host.innerHTML = items.map((item) => {
    const action = ['awaitingDonation', 'donationCompleted'].includes(item.status)
      ? `${item.paymentMethod === 'baeminVoucher' ? `<button class="wallet-small-action" type="button" data-wallet-voucher-resume="${escapeHtml(item.requestId)}" data-wallet-voucher-code="${escapeHtml(item.verifyCode || '')}" data-wallet-voucher-amount="${Number(item.amountKrw) || 0}" title="SOOP 쪽지 보내기 안내를 다시 엽니다">쪽지 안내</button>` : ''}${item.status === 'awaitingDonation' && item.paymentMethod === 'bankTransfer' ? `<button class="wallet-small-action" type="button" data-wallet-resume="${escapeHtml(item.requestId)}" title="입금 QR을 다시 열고 이체 완료를 알립니다">QR 보기</button>` : ''}<button class="wallet-small-action" type="button" data-wallet-cancel="${escapeHtml(item.requestId)}">신청 취소</button>`
      : item.status === 'approved' && item.paymentMethod !== 'baeminVoucher'
        ? `<button class="wallet-small-action" type="button" data-wallet-refund="${escapeHtml(item.requestId)}" data-wallet-refund-cash="${Number(item.cashAmount) || 0}">환불 신청</button>`
        : '';
    const showRefund = ['refundRequested', 'refundProcessing', 'refundRejecting', 'refunded'].includes(item.status);
    const refundCash = showRefund ? Number(item.refundCashAmount) || (item.status === 'refunded' ? Number(item.cashAmount) || 0 : 0) : 0;
    const refundStars = showRefund ? Number(item.refundStarCount) || refundCash : 0;
    const refundDetail = refundCash > 0
      ? (item.paymentMethod === 'bankTransfer'
        ? `<small>환불 요청 ${(refundCash * 100).toLocaleString('ko-KR')}원 · ${refundCash.toLocaleString('ko-KR')}캐시</small>`
        : `<small>SOOP 반환 요청 ${refundStars.toLocaleString('ko-KR')}개 · ${refundCash.toLocaleString('ko-KR')}캐시</small>`) : '';
    const viewerSupport = item.chargeType !== 'selfCharge';
    const won = `${Number(item.amountKrw || 0).toLocaleString('ko-KR')}원`;
    const donationInfo = item.paymentMethod === 'baeminVoucher'
      ? `배민상품권 · SOOP ${escapeHtml(item.soopSenderId || '-')} · 코드 ${escapeHtml(item.verifyCode || '-')} · ${won}`
      : item.paymentMethod === 'bankTransfer'
      ? viewerSupport
        ? `시청자 이체 · SOOP ${escapeHtml(item.soopDonorNickname || '-')} (${escapeHtml(item.soopDonorId || '-')}) · 입금자 ${escapeHtml(item.depositorName || '-')} · ${won}`
        : `계좌이체 · 입금자 ${escapeHtml(item.depositorName || '-')} · ${won}`
      : item.paymentMethod === 'starBalloon'
      ? viewerSupport
        ? `시청자 후원 · SOOP ${escapeHtml(item.soopDonorNickname || '-')} (${escapeHtml(item.soopDonorId || '-')}) · 별풍선 ${Number(item.starCount || 0).toLocaleString('ko-KR')}개`
        : `본인 직접 후원 · 별풍선 ${Number(item.starCount || 0).toLocaleString('ko-KR')}개`
      : '전환 전 현금 충전 기록';
    return `<article class="wallet-list-row"><div><strong>${Number(item.cashAmount || 0).toLocaleString('ko-KR')}캐시</strong><span>${donationInfo} · ${formatDate(item.createdAt)}</span>${refundDetail}${item.reviewNote ? `<small>검수 메모: ${escapeHtml(item.reviewNote)}</small>` : ''}${item.refundAdminNote ? `<small>반환 메모: ${escapeHtml(item.refundAdminNote)}</small>` : ''}</div><div class="wallet-list-trailing"><b class="wallet-status-pill ${escapeHtml(item.status)}">${escapeHtml(item.paymentMethod === 'baeminVoucher' && item.status === 'donationCompleted' ? '관리자 확인 대기' : (STATUS_LABELS[item.status] || item.status))}</b>${action}</div></article>`;
  }).join('');
  host.querySelectorAll('[data-wallet-resume]').forEach((button) => button.addEventListener('click', () => {
    openChargeModal();
    $('walletChargeIntro').hidden = true;
    $('walletDonationStep').hidden = false;
    $('walletDonationStep').dataset.requestId = button.dataset.walletResume;
    void showDepositQr();
  }));
  host.querySelectorAll('[data-wallet-voucher-resume]').forEach((button) => button.addEventListener('click', () => {
    openChargeModal();
    showVoucherStep(button.dataset.walletVoucherResume, button.dataset.walletVoucherCode, Number(button.dataset.walletVoucherAmount) || 0);
  }));
  host.querySelectorAll('[data-wallet-cancel]').forEach((button) => button.addEventListener('click', async () => {
    if (!window.confirm('대기 중인 충전 신청을 취소할까요? 이미 이체했다면 취소만으로 돌려받지 못하니 고객센터에 알려 주세요.')) return;
    try { await cancelCharge({ requestId: button.dataset.walletCancel }); await refreshWallet(); }
    catch (error) { window.alert(`취소 실패: ${error.message || error}`); }
  }));
  host.querySelectorAll('[data-wallet-refund]').forEach((button) => button.addEventListener('click', async () => {
    try {
      const latest = await getWalletState();
      const availableCash = Number(latest.data.availableRefundCash ?? latest.data.balanceCash) || 0;
      const refundCash = Math.min(Number(button.dataset.walletRefundCash) || 0, availableCash);
      if (refundCash <= 0) {
        window.alert('현재 환불할 수 있는 미사용 캐시가 없습니다.');
        return;
      }
      if (!window.confirm(`미사용 잔액 ${refundCash.toLocaleString('ko-KR')}캐시의 SOOP 반환을 신청할까요? 검수 중에는 신청액을 사용할 수 없습니다.`)) return;
      const reason = window.prompt('반환 사유를 입력해 주세요. SOOP의 처리 조건과 기간은 확정되지 않았습니다.');
      if (!reason || !reason.trim()) return;
      const response = await submitRefund({ requestId: button.dataset.walletRefund, reason: reason.trim() });
      const result = response.data || {};
      window.alert(`SOOP 반환 신청 접수: ${Number(result.cashAmount || refundCash).toLocaleString('ko-KR')}캐시`);
      await refreshWallet();
    }
    catch (error) { window.alert(`환불 신청 실패: ${error.message || error}`); }
  }));
}

function renderChargeReviews(items) {
  const host = $('walletReviewList');
  const pending = items.filter((item) => item.status === 'donationCompleted');
  if (!pending.length) {
    host.innerHTML = '<div class="wallet-empty">검수 대기 중인 충전 신청이 없습니다.</div>';
    return;
  }
  host.innerHTML = pending.map((item) => {
    const viewerSupport = item.chargeType !== 'selfCharge';
    const isBank = item.paymentMethod === 'bankTransfer';
    const isVoucher = item.paymentMethod === 'baeminVoucher';
    const depositor = isBank ? ` · 입금자 ${escapeHtml(item.depositorName || '-')}` : '';
    const donorDetail = isVoucher
      ? `배민상품권 · SOOP 쪽지 보낸 아이디 ${escapeHtml(item.soopSenderId || '-')} · 확인 코드 ${escapeHtml(item.verifyCode || '-')} → 신청자 본인`
      : viewerSupport
      ? `시청자 ${escapeHtml(item.soopDonorNickname || '-')} (${escapeHtml(item.soopDonorId || '-')})${depositor} → 인증 스트리머`
      : `${isBank ? '본인 계좌이체' : '본인 직접 후원'}${depositor} → 신청자 본인`;
    const amountLabel = isBank || isVoucher ? `${Number(item.amountKrw || 0).toLocaleString('ko-KR')}원` : `별풍선 ${Number(item.starCount || 0).toLocaleString('ko-KR')}개`;
    return `<article class="wallet-list-row wallet-review-row" data-wallet-method="${escapeHtml(item.paymentMethod || '')}"><div><strong>${Number(item.cashAmount || 0).toLocaleString('ko-KR')}캐시 · ${amountLabel}</strong><span>${donorDetail} · ${formatDate(item.donationCompletedAt || item.updatedAt || item.createdAt)}</span><small>신청 번호: ${escapeHtml(item.requestId)}</small></div><div class="wallet-list-trailing"><b class="wallet-status-pill donationCompleted">후원 완료 알림</b><div class="wallet-review-actions"><button class="wallet-small-action" type="button" data-wallet-review="reject" data-wallet-request-id="${escapeHtml(item.requestId)}">거절</button><button class="wallet-small-action wallet-approve-action" type="button" data-wallet-review="approve" data-wallet-request-id="${escapeHtml(item.requestId)}">승인·캐시 지급</button></div></div></article>`;
  }).join('');
  host.querySelectorAll('[data-wallet-review]').forEach((button) => {
    button.disabled = busy;
    button.addEventListener('click', async () => {
      const action = button.dataset.walletReview;
      const requestId = button.dataset.walletRequestId;
      const isApproval = action === 'approve';
      const voucherReview = button.closest('[data-wallet-method]')?.dataset.walletMethod === 'baeminVoucher';
      const confirmation = isApproval && voucherReview
        ? '쪽지로 받은 배민상품권을 배민 앱에 등록했고 금액이 신청과 같나요? 승인하면 신청자에게 캐시가 지급되고 되돌릴 수 없어요.'
        : isApproval
        ? 'SOOP 실제 후원 내역의 후원자 정보와 수량을 대조했나요? 승인하면 해당 신청자에게 캐시가 지급됩니다.'
        : '이 충전 신청을 거절할까요? 완료 알림 상태의 신청만 거절할 수 있습니다.';
      if (!window.confirm(confirmation)) return;
      const note = window.prompt(`${isApproval ? '승인' : '거절'} 검수 메모를 입력해 주세요. (선택 입력)`);
      if (note === null) return;
      setBusy(true);
      try {
        await reviewWalletRequest({ kind: 'charge', action, requestId, note: note.trim() });
        window.alert(isApproval ? '승인 완료: 캐시 지급을 처리했습니다.' : '충전 신청을 거절했습니다.');
        await refreshWallet(true);
      } catch (error) {
        window.alert(`${isApproval ? '승인' : '거절'} 처리 실패: ${error.message || error}`);
      } finally {
        setBusy(false);
      }
    });
  });
}

function renderSupport(items) {
  const host = $('walletSupportList');
  if (!items.length) {
    host.innerHTML = '<div class="wallet-empty">접수된 고객센터 문의가 없습니다.</div>';
    return;
  }
  const category = { 'donation-check': '입금 확인', 'wrong-donor': '입금자명·금액 차이', refund: '환불 문의', other: '기타' };
  host.innerHTML = items.map((item) => `<article class="wallet-list-row"><div><strong>${escapeHtml(category[item.category] || '고객센터 문의')} · ${Number(item.starCount || 0) ? `${Number(item.starCount).toLocaleString('ko-KR')}(원·개)` : '금액 미입력'}</strong><span>${formatDate(item.createdAt)}${item.relatedChargeRequestId ? ` · 신청 ${escapeHtml(item.relatedChargeRequestId)}` : ''}</span><p>${escapeHtml(item.message)}</p>${item.adminNote ? `<small>답변: ${escapeHtml(item.adminNote)}</small>` : ''}</div><b class="wallet-status-pill ${escapeHtml(item.status)}">${escapeHtml(STATUS_LABELS[item.status] || item.status)}</b></article>`).join('');
}

function renderLedger(items) {
  const host = $('walletLedgerList');
  if (!items.length) {
    host.innerHTML = '<div class="wallet-empty">아직 캐시 변동 내역이 없습니다.</div>';
    return;
  }
  host.innerHTML = items.map((item) => {
    const kind = String(item.kind || '');
    if (item.type === 'server_rental' || item.type === 'server_rental_refund') {
      const back = item.type === 'server_rental_refund';
      return `<article class="wallet-list-row"><div><strong>${back ? '+' : '−'}${Math.abs(Number(item.balanceDelta) || 0).toLocaleString('ko-KR')}캐시</strong><span>몽글월드 개인 서버 ${back ? '환불' : '대여'} · ${formatDate(item.createdAt)}</span></div><b class="wallet-status-pill ${back ? 'approved' : 'refunded'}">${back ? '환불' : '구매'}</b></article>`;
    }
    const chestPurchase = kind === 'treasureChestPurchase';
    const chestCancellation = kind === 'treasureChestCancellation';
    const sponsorPurchase = kind === 'lifeGameSponsorPurchase';
    const sponsorRefund = kind === 'lifeGameSponsorRefund';
    const voucherKind = kind === 'baeminVoucherCharge';
    const bankKind = kind === 'bankTransferCharge' || kind === 'bankTransferRefund' || voucherKind;
    const positive = kind === 'starBalloonCharge' || kind === 'bankTransferCharge' || voucherKind || chestCancellation || sponsorRefund;
    const cashAmount = Number(item.cashAmount || 0);
    const title = chestPurchase
      ? `보물상자 ${Number(item.paidChestCount || 0)}개 구매${Number(item.bonusChestCount || 0) ? ` · 보너스 ${Number(item.bonusChestCount).toLocaleString('ko-KR')}개` : ''}`
      : chestCancellation
        ? `보물상자 ${Number(item.chestCount || 0)}개 취소`
        : sponsorPurchase ? '인생게임 스트리머 홍보 신청'
        : sponsorRefund ? '인생게임 스트리머 홍보 환불'
        : voucherKind ? '배민상품권 충전 승인'
        : bankKind ? (positive ? '계좌이체 충전 승인' : '계좌이체 환불 완료')
          : (positive ? '별풍선 충전 승인' : 'SOOP 반환 완료');
    const badge = chestPurchase || sponsorPurchase ? '구매' : sponsorRefund ? '환불' : chestCancellation ? '취소' : (positive ? '지급' : '반환');
    return `<article class="wallet-list-row"><div><strong>${positive ? '+' : '−'}${cashAmount.toLocaleString('ko-KR')}캐시</strong><span>${title} · ${sponsorPurchase || sponsorRefund ? '' : `${bankKind ? `${Number(item.amountKrw || 0).toLocaleString('ko-KR')}원` : `별풍선 ${Number(item.starCount || 0).toLocaleString('ko-KR')}개`} · `}${formatDate(item.createdAt)}</span></div><b class="wallet-status-pill ${positive ? 'approved' : 'refunded'}">${badge}</b></article>`;
  }).join('');
}

function renderWallet(data) {
  walletState = data;
  isVerifiedStreamer = data.isVerifiedStreamer === true;
  configureChargeExperience();
  $('walletBalance').textContent = Number(data.balanceCash || 0).toLocaleString('ko-KR');
  const reserved = Number(data.refundReservedCash) || 0;
  const reserveNote = $('walletRefundReserve');
  reserveNote.hidden = reserved <= 0;
  reserveNote.textContent = reserved > 0
    ? `환불 검수 중인 ${reserved.toLocaleString('ko-KR')}캐시는 처리 완료 또는 거절 전까지 사용할 수 없습니다.`
    : '';
  $('walletDonorNickname').value = isVerifiedStreamer ? (data.soopDonorNickname || '') : '';
  $('walletDonorId').value = isVerifiedStreamer ? (data.soopDonorId || '') : '';
  $('walletDepositorName').value = isVerifiedStreamer ? '' : (data.depositorName || '');
  if (!$('walletVoucherSender').value) $('walletVoucherSender').value = data.soopSenderId || '';
  const remaining = Number(data.todayRemainingKrw);
  $('walletLimitMessage').textContent = `최소 1,000원 · 100원 단위 · 100원 = 1캐시${Number.isFinite(remaining) ? ` · 오늘 남은 한도 ${remaining.toLocaleString('ko-KR')}원` : ''}`;
  renderChargeRequests(data.requests || []);
  renderSupport(data.supportRequests || []);
  renderLedger(data.ledger || []);
  $('walletReviewQueue').hidden = data.isAdmin !== true;
  updateCashPreview();
  gate.hidden = true;
  walletApp.hidden = false;
  applyWalletReviewDeepLink();
  if (pendingChargeDeepLink) {
    pendingChargeDeepLink = false;
    openChargeModal();
  }
}

function configureChargeExperience() {
  const donorFields = $('walletDonorFields');
  const nickname = $('walletDonorNickname');
  const donorId = $('walletDonorId');
  donorFields.hidden = !isVerifiedStreamer;
  nickname.required = isVerifiedStreamer;
  donorId.required = isVerifiedStreamer;
  if (isVerifiedStreamer) {
    $('walletChargeTabHint').textContent = '시청자의 계좌이체를 접수해 스트리머 본인 계정에 캐시를 적립합니다. 시청자 닉네임·아이디, 시청자 입금자명과 금액을 입력한 뒤 라이브에 QR을 보여 주세요.';
    $('walletChargeIntroGuide').textContent = '시청자가 라이브 화면의 QR로 이체하면 내 계정에 적립돼요.';
    $('walletDonationGuide').textContent = '입력한 시청자가 라이브 화면의 QR로 신청 금액을 이체한 뒤, 스트리머가 이체 완료를 알려 주세요. 아래 버튼은 관리자에게 검수 대기 알림을 보냅니다.';
    $('walletDepositorLabel').textContent = '시청자 입금자명';
    $('walletDepositorHint').textContent = '시청자의 은행 이체 화면에 표시되는 이름이에요. 관리자가 이 이름으로 입금을 확인하며, 이 신청에만 저장합니다.';
  } else {
    $('walletChargeTabHint').textContent = '일반 로그인 계정입니다. 금액과 입금자명을 입력해 신청한 뒤 QR로 이체하면, 관리자 확인 후 본인 계정에 캐시가 적립됩니다.';
    $('walletChargeIntroGuide').textContent = 'QR로 이체하고 완료를 알려 주세요.';
    $('walletDonationGuide').textContent = 'QR을 스캔해 신청 금액을 입금자명 그대로 이체한 뒤 이체 완료를 눌러 주세요. 승인 캐시는 이 로그인 계정에 적립됩니다. 아래 버튼은 관리자에게 검수 대기 알림을 보냅니다.';
    $('walletDepositorLabel').textContent = '입금자명';
    $('walletDepositorHint').textContent = '은행 이체 화면에 표시되는 이름과 같게 적어 주세요. 관리자가 이 이름으로 입금을 확인합니다.';
  }
}

async function refreshReviewQueue() {
  try {
    const adminResult = await getWalletAdminList();
    renderChargeReviews((adminResult.data && adminResult.data.chargeRequests) || []);
  } catch (error) {
    console.error('관리자 충전 검수 목록 조회 실패:', error);
    const host = $('walletReviewList');
    host.innerHTML = '<div class="wallet-empty">검수 대기 목록을 불러오지 못했습니다. 새로고침해 다시 시도해 주세요.</div>';
  }
}

async function refreshWallet(force = false) {
  if (!currentUser || (busy && !force)) return;
  setBusy(true);
  $('walletPageStatus').textContent = '캐시·신청 내역을 불러오는 중입니다.';
  try {
    const result = await getWalletState();
    renderWallet(result.data);
    if (result.data?.isAdmin === true) void refreshReviewQueue();
    $('walletPageStatus').textContent = '';
  } catch (error) {
    console.error('통합 캐시 조회 실패:', error);
    if (error.code === 'functions/unauthenticated') setGate('Google·카카오 로그인 또는 스트리머 인증 후 본인 캐시 충전 신청과 내역을 이용할 수 있습니다.');
    else setGate(`정보를 불러오지 못했습니다. 다시 시도해 주세요. (${error.message || error})`);
    $('walletPageStatus').textContent = '';
  } finally {
    setBusy(false);
  }
}

function updateCashPreview() {
  const input = $('walletAmount');
  const amount = Number(input.value) || 0;
  $('walletCashPreview').textContent = Number.isSafeInteger(amount) && amount >= 100
    ? Math.floor(amount / 100).toLocaleString('ko-KR')
    : '0';
  $('walletChargeSubmit').disabled = busy;
}

async function initializeWalletUser(user) {
  currentUser = user;
  if (!user) {
    authStatus.textContent = '로그인이 필요합니다';
    authButton.textContent = '로그인';
    setGate('Google·카카오 로그인 또는 스트리머 인증 후 본인 캐시 충전 신청과 내역을 이용할 수 있습니다.');
    try { await signInAnonymously(auth); } catch (error) { console.error('익명 세션 시작 실패:', error); }
    return;
  }
  authStatus.textContent = user.isAnonymous ? '로그인이 필요합니다' : (user.email || '연결된 계정');
  authButton.textContent = user.isAnonymous ? '로그인' : '로그아웃';
  gateTitle.textContent = '로그인 계정 확인 중';
  gateMessage.textContent = '서버에서 충전 신청 권한을 확인합니다.';
  gate.hidden = false;
  walletApp.hidden = true;
  try {
    const result = await getWalletState();
    renderWallet(result.data);
    if (result.data?.isAdmin === true) void refreshReviewQueue();
  } catch (error) {
    console.error('통합 캐시 로그인 확인 실패:', error);
    if (error.code === 'functions/unauthenticated') setGate('Google·카카오 로그인 또는 스트리머 인증 후 다시 시도해 주세요.');
    else setGate(`계정 정보를 확인하지 못했습니다. 다시 로그인해 주세요. (${error.message || error})`);
  }
}

onAuthStateChanged(auth, initializeWalletUser);

// 로그인 창은 시리즈 공통 부품(series-kit login-modal). 로그인 뒤 지갑 상태를 다시 불러온다.
const seriesLogin = createSeriesLogin({
  auth, functions, source: 'game-series-shop',
  onChange: (user) => initializeWalletUser(user),
});
const openLoginModal = () => seriesLogin.open();

authButton.addEventListener('click', async () => {
  if (currentUser && !currentUser.isAnonymous) {
    await signOut(auth);
    return;
  }
  openLoginModal();
});

$('walletGateLogin').addEventListener('click', openLoginModal);
//  2026-11-21 공용 버그 제보 창(팬페이지·갤러리·상점 공통). 접수는 팬페이지 서버가 로그인 계정인지 판정한다.
setupBugReport({
  service: 'shop',
  call: httpsCallable(functions, 'streamerFanPageViewerStatsBugReports'),
  getUid: () => auth.currentUser?.uid || '',
  openLogin: () => openLoginModal(),
  trigger: document.getElementById('openBugReport'),
});

$('walletAmount').addEventListener('input', updateCashPreview);
$('walletRefresh').addEventListener('click', refreshWallet);
function openChargeModal() {
  $('walletChargeIntro').hidden = false;
  $('walletChargeForm').hidden = true;
  $('walletVoucherForm').hidden = true;
  $('walletVoucherStep').hidden = true;
  $('walletVoucherStep').dataset.requestId = '';
  $('walletVoucherStatus').textContent = '';
  $('walletVoucherStepStatus').textContent = '';
  $('walletDonationStep').hidden = true;
  $('walletDonationDone').hidden = true;
  $('walletDonationStep').dataset.requestId = '';
  $('walletDonationComplete').disabled = false;
  $('walletDonationComplete').textContent = '이체 완료';
  $('walletDonationStatus').textContent = '';
  chargeStatus.textContent = '';
  $('walletChargeModal').showModal();
}

$('walletOpenCharge').addEventListener('click', openChargeModal);
$('walletOpenChargeFromTab').addEventListener('click', openChargeModal);
$('walletCloseCharge').addEventListener('click', () => $('walletChargeModal').close());
$('walletChargeModal').addEventListener('click', (event) => {
  if (event.target === $('walletChargeModal')) $('walletChargeModal').close();
});
$('walletChargeStart').addEventListener('click', () => {
  $('walletChargeIntro').hidden = true;
  $('walletChargeForm').hidden = false;
});
$('walletChargeBack').addEventListener('click', () => {
  $('walletChargeForm').hidden = true;
  $('walletChargeIntro').hidden = false;
  chargeStatus.textContent = '';
});

$('walletDonationCancel').addEventListener('click', async () => {
  const requestId = $('walletDonationStep').dataset.requestId;
  if (!requestId || !window.confirm('충전 신청을 취소할까요? 이미 이체했다면 취소만으로 돌려받지 못하니 고객센터에 알려 주세요.')) return;
  try {
    await cancelCharge({ requestId });
    $('walletDonationStep').hidden = true;
    $('walletChargeForm').hidden = true;
    $('walletChargeIntro').hidden = false;
    await refreshWallet();
  } catch (error) { window.alert(`취소 실패: ${error.message || error}`); }
});

$('walletDonationComplete').addEventListener('click', async () => {
  const requestId = $('walletDonationStep').dataset.requestId;
  if (!requestId || !window.confirm('신청 금액을 실제로 이체했나요? 이 알림은 캐시 지급이나 입금 자동 확인이 아닙니다.')) return;
  const completeButton = $('walletDonationComplete');
  completeButton.disabled = true;
  completeButton.textContent = '알림 전송 중';
  $('walletDonationStatus').textContent = '이체 완료 알림을 보내고 있습니다.';
  try {
    await markDonationComplete({ requestId });
    completeButton.textContent = '알림 전송 완료';
    $('walletDonationStatus').textContent = '';
    // 알림을 보낸 뒤에는 이체 화면(QR)을 닫고 완료 화면으로 바꾼다.
    $('walletDonationStep').hidden = true;
    $('walletDonationDone').hidden = false;
    await refreshWallet();
  } catch (error) {
    completeButton.disabled = false;
    completeButton.textContent = '이체 완료';
    $('walletDonationStatus').textContent = `이체 완료 알림 실패: ${error.message || error}`;
  }
});

// 입금 QR(계좌 정보 포함)은 공개 파일로 두지 않고, 이체 단계가 열릴 때 서버에서 한 번 받아 이 탭에서만 기억한다.
async function showDepositQr() {
  const image = $('walletQrImage');
  const status = $('walletQrStatus');
  if (depositQrDataUrl) { image.src = depositQrDataUrl; image.hidden = false; status.hidden = true; return; }
  image.hidden = true; status.hidden = false; status.textContent = '입금 QR을 불러오는 중입니다.';
  try {
    const result = await getDepositQr();
    depositQrDataUrl = String(result.data && result.data.qrDataUrl || '');
    if (!depositQrDataUrl.startsWith('data:image/')) throw new Error('입금 QR이 준비되지 않았어요.');
    image.src = depositQrDataUrl; image.hidden = false; status.hidden = true;
  } catch (error) {
    status.textContent = `입금 QR을 불러오지 못했어요. 새로고침하거나 고객센터로 문의해 주세요. (${error.message || error})`;
  }
}

$('walletChargeForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  const amountKrw = Number($('walletAmount').value);
  const soopDonorNickname = $('walletDonorNickname').value.trim();
  const soopDonorId = $('walletDonorId').value.trim();
  const depositorName = $('walletDepositorName').value.trim();
  if (!$('walletChargePolicy').checked) {
    chargeStatus.textContent = '충전 운영 기준을 확인해 주세요.';
    return;
  }
  if (!Number.isSafeInteger(amountKrw) || amountKrw < 1000 || amountKrw % 100 !== 0) {
    chargeStatus.textContent = '이체할 금액을 1,000원 이상, 100원 단위로 입력해 주세요.';
    return;
  }
  if (!depositorName) {
    chargeStatus.textContent = '입금자명을 입력해 주세요.';
    return;
  }
  if (isVerifiedStreamer && (!soopDonorNickname || !soopDonorId)) {
    chargeStatus.textContent = '시청자 SOOP 닉네임과 아이디를 입력해 주세요.';
    return;
  }
  const target = isVerifiedStreamer ? '시청자 이체로 스트리머 계정 충전' : '본인 계좌이체 충전';
  if (!window.confirm(`${target}으로 ${amountKrw.toLocaleString('ko-KR')}원(${(amountKrw / 100).toLocaleString('ko-KR')}캐시)을 신청할까요? 입금자명: ${depositorName}\n신청과 이체 완료 알림만으로 캐시가 지급되지는 않습니다.`)) return;
  setBusy(true);
  chargeStatus.textContent = '충전 신청을 저장하고 있습니다.';
  try {
    const payload = { requestId: createRequestId(), amountKrw, depositorName };
    if (isVerifiedStreamer) Object.assign(payload, { soopDonorNickname, soopDonorId });
    const response = await submitCharge(payload);
    $('walletDonationStep').hidden = false;
    $('walletDonationStep').dataset.requestId = response.data.requestId;
    $('walletChargeForm').hidden = true;
    $('walletChargeIntro').hidden = true;
    $('walletChargePolicy').checked = false;
    chargeStatus.textContent = '신청을 접수했습니다. QR로 이체한 뒤 이체 완료를 눌러 주세요.';
    void showDepositQr();
    await refreshWallet(true);
  } catch (error) {
    chargeStatus.textContent = error.message || '충전 신청을 저장하지 못했습니다.';
  } finally {
    setBusy(false);
  }
});

$('walletSupportForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  const message = $('walletSupportMessage').value.trim();
  if (!message) return;
  setBusy(true);
  supportStatus.textContent = '문의 내용을 저장하고 있습니다.';
  try {
    await submitSupport({
      requestId: createRequestId(),
      category: $('walletSupportCategory').value,
      message,
      starCount: Number($('walletSupportAmount').value) || 0,
      relatedChargeRequestId: $('walletSupportChargeId').value.trim(),
    });
    $('walletSupportForm').reset();
    supportStatus.textContent = '문의가 접수되었습니다. 관리자 검수 목록에서 확인할 수 있습니다.';
    await refreshWallet(true);
  } catch (error) {
    supportStatus.textContent = error.message || '문의 접수에 실패했습니다.';
  } finally {
    setBusy(false);
  }
});

// 2026-11-30 배민상품권 충전: 상품권 이미지는 SOOP 쪽지로만 받고 사이트·서버에는 올리지 않는다.
const VOUCHER_NOTE_TARGET = 'skftodwocks2'; // 쪽지 받을 관리자 SOOP 아이디
const VOUCHER_NOTE_URL = `https://note.sooplive.com/app/index.php?page=write&targetUserId=${encodeURIComponent(VOUCHER_NOTE_TARGET)}`;
const VOUCHER_UNIT = 1000;
const voucherStatus = $('walletVoucherStatus');

function updateVoucherPreview() {
  const amount = Number($('walletVoucherAmount').value);
  $('walletVoucherCashPreview').textContent = Number.isSafeInteger(amount) && amount >= VOUCHER_UNIT && amount % VOUCHER_UNIT === 0
    ? (amount / 100).toLocaleString('ko-KR') : '0';
}
function showVoucherStep(requestId, code, amountKrw) {
  $('walletChargeIntro').hidden = true;
  $('walletVoucherForm').hidden = true;
  $('walletVoucherStep').hidden = false;
  $('walletVoucherStep').dataset.requestId = requestId;
  $('walletVoucherCode').textContent = code || '-';
  $('walletVoucherSummary').textContent = amountKrw ? `· 상품권 ${amountKrw.toLocaleString('ko-KR')}원 → ${(amountKrw / 100).toLocaleString('ko-KR')}캐시` : '';
  $('walletVoucherStepStatus').textContent = '';
}
// 새 탭이 아니라 팝업 창으로 연다. 팝업이 막히면 같은 주소 링크를 안내한다.
function openVoucherNote() {
  const w = 480; const h = 680;
  const left = Math.max(0, Math.round((window.screenX || 0) + ((window.outerWidth || w) - w) / 2));
  const top = Math.max(0, Math.round((window.screenY || 0) + ((window.outerHeight || h) - h) / 2));
  const popup = window.open(VOUCHER_NOTE_URL, 'soopVoucherNote', `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
  if (popup) { try { popup.opener = null; popup.focus(); } catch (_) { /* 무시 */ } return; }
  const status = $('walletVoucherStepStatus');
  status.textContent = '';
  const a = document.createElement('a');
  a.href = VOUCHER_NOTE_URL; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = '여기를 눌러 SOOP 쪽지 창 열기';
  status.append('팝업이 차단됐어요. ', a);
}

$('walletVoucherAmount').addEventListener('input', updateVoucherPreview);
$('walletVoucherStart').addEventListener('click', () => {
  $('walletChargeIntro').hidden = true;
  $('walletVoucherForm').hidden = false;
  updateVoucherPreview();
});
$('walletVoucherBack').addEventListener('click', () => {
  $('walletVoucherForm').hidden = true;
  $('walletChargeIntro').hidden = false;
  voucherStatus.textContent = '';
});
$('walletVoucherNote').addEventListener('click', openVoucherNote);

$('walletVoucherForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  const amountKrw = Number($('walletVoucherAmount').value);
  const soopSenderId = $('walletVoucherSender').value.trim().toLowerCase();
  if (!$('walletVoucherPolicy').checked) { voucherStatus.textContent = '안내 내용을 확인해 주세요.'; return; }
  if (!Number.isSafeInteger(amountKrw) || amountKrw < VOUCHER_UNIT || amountKrw % VOUCHER_UNIT !== 0) {
    voucherStatus.textContent = '상품권 금액을 1,000원 단위로 입력해 주세요.'; return;
  }
  if (!/^[a-z0-9_]{3,24}$/.test(soopSenderId)) { voucherStatus.textContent = 'SOOP 아이디를 확인해 주세요.'; return; }
  setBusy(true);
  $('walletVoucherSubmit').disabled = true;
  voucherStatus.textContent = '충전 신청을 저장하고 있어요.';
  try {
    const response = await submitCharge({ requestId: createRequestId(), amountKrw, paymentMethod: 'baeminVoucher', soopSenderId });
    $('walletVoucherPolicy').checked = false;
    voucherStatus.textContent = '';
    showVoucherStep(response.data.requestId, response.data.verifyCode, amountKrw);
    await refreshWallet(true);
  } catch (error) {
    voucherStatus.textContent = error.message || '충전 신청을 저장하지 못했어요.';
  } finally {
    setBusy(false);
    $('walletVoucherSubmit').disabled = false;
  }
});

$('walletVoucherCancel').addEventListener('click', async () => {
  const requestId = $('walletVoucherStep').dataset.requestId;
  if (!requestId || !window.confirm('배민상품권 충전 신청을 취소할까요? 이미 쪽지를 보냈다면 고객센터에 알려 주세요.')) return;
  try {
    await cancelCharge({ requestId });
    $('walletVoucherStep').hidden = true;
    $('walletChargeIntro').hidden = false;
    await refreshWallet();
  } catch (error) { window.alert(`취소 실패: ${error.message || error}`); }
});


$('walletDoneClose').addEventListener('click', () => $('walletChargeModal').close());
$('walletDoneHistory').addEventListener('click', () => {
  $('walletChargeModal').close();
  activateWalletTab($('walletTabRequests'));
  $('walletPanelRequests').scrollIntoView({ block: 'start', behavior: 'smooth' });
});

// 잔액만 새로고침(관리자 승인 후 바로 확인용). 서버 호출 1번, 다른 목록은 그대로 둔다.
$('walletBalanceRefresh').addEventListener('click', async () => {
  const button = $('walletBalanceRefresh');
  if (!currentUser || button.disabled) return;
  button.disabled = true; button.classList.add('is-spinning');
  try {
    const { data } = await getWalletState();
    $('walletBalance').textContent = Number(data.balanceCash || 0).toLocaleString('ko-KR');
    const reserved = Number(data.refundReservedCash) || 0;
    $('walletRefundReserve').hidden = reserved <= 0;
    $('walletRefundReserve').textContent = reserved > 0 ? `환불 검수 중인 ${reserved.toLocaleString('ko-KR')}캐시는 처리 완료 또는 거절 전까지 사용할 수 없습니다.` : '';
  } catch (error) {
    console.error('잔액 새로고침 실패:', error);
  } finally {
    button.disabled = false; button.classList.remove('is-spinning');
  }
});
