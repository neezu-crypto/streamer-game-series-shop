// 다마고치 마을 장소(훈련소·보석 상점·펫 병원) 공통: 펫이 없을 때 안내 카드.
// own: 이 팬페이지의 인증 스트리머 본인 / admin: 관리자 미리보기 / 그 외: 팬·방문자.
function el(tag, className, text) { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; }

// giftId: 팬 선물 모드(?gift=)로 들어온 경우 — 분양소 선물 모드로 이어 준다.
export function petEmptyCard({ place = '', streamerName = '', own = false, admin = false, giftId = '' } = {}) {
  const card = el('div', 'tw-empty-pet');
  card.append(el('span', 'tw-empty-pet-icon', '🥚'));
  card.append(el('strong', 'tw-empty-pet-title', '아직 다마고치가 없어요'));
  const who = streamerName ? `${streamerName} 님이` : '스트리머가';
  const text = giftId
    ? `${streamerName ? `${streamerName} 님에게` : '스트리머에게'} 아직 다마고치가 없어요. 분양소에서 첫 다마고치를 선물할 수 있어요. 다마고치가 생기면 여기서 재주와 이름도 선물할 수 있어요.`
    : admin
    ? '이 팬페이지에는 다마고치가 없어요. 테스트 다마고치는 분양소 아래 관리자 메뉴에서 지급할 수 있어요.'
    : own
      ? `분양소에서 첫 다마고치를 데려오면 ${place ? `${place}을(를) 비롯해 ` : ''}훈련소·보석 상점·펫 병원을 모두 이용할 수 있어요.`
      : `${who} 분양소에서 다마고치를 데려오면 팬들도 함께 돌보고 꾸미고 병문안할 수 있어요.`;
  card.append(el('p', 'tw-empty-pet-text', text));
  const go = el('a', `tg-button${own || admin || giftId ? ' tg-button-primary' : ''}`, giftId ? '🎁 분양소에서 다마고치 선물하기' : own ? '🏠 분양소에 가기' : '🏠 분양소 구경하기');
  go.href = giftId ? `tamagotchi.html?gift=${encodeURIComponent(giftId)}` : 'tamagotchi.html';
  card.append(go);
  return card;
}

// 2026-11-30 펫이 없을 때 건물 내부 미리보기: 기본 몽실이로 화면은 그대로 보여 주고 기능은 모두 비활성.
export const PREVIEW_PET_ID = 'preview';
export const previewPet = () => ({ petId: PREVIEW_PET_ID, speciesId: 'mongsil', color: 'cream', nickname: '내 다마고치', adoptedAt: 0,
  learned: ['pet', 'feed', 'groom', 'gem'], training: {}, wear: {}, nextRenameCash: 0, preview: true });
// root 안의 버튼·입력을 계속 비활성으로 유지(다시 그려져도). 안내 카드·돌아가기 링크·관리자 폼은 예외.
const KEEP = '.tw-empty-pet, .tw-gem-back, .tw-train-admin-target, .tw-preview-note, .tw-preview-keep';
export function lockPreview(root) {
  root.classList.add('is-preview');
  const lock = () => {
    for (const n of root.querySelectorAll('button, input, select, textarea')) {
      if (n.closest(KEEP) || n.disabled) continue;
      n.disabled = true; n.dataset.previewLocked = '1';
    }
  };
  lock();
  const mo = new MutationObserver(lock);
  mo.observe(root, { childList: true, subtree: true });
  return () => {
    mo.disconnect(); root.classList.remove('is-preview');
    for (const n of root.querySelectorAll('[data-preview-locked]')) { n.disabled = false; delete n.dataset.previewLocked; }
  };
}
export function previewNote() {
  const p = document.createElement('p'); p.className = 'tw-preview-note';
  p.textContent = '🔒 미리보기예요. 다마고치가 생기면 여기 있는 기능을 모두 쓸 수 있어요.';
  return p;
}
// 미리보기에서는 펫을 그리지 않는다: 펫 API 자리에 아무것도 안 하는 대체 객체를 쓴다.
export function noPet() { return new Proxy({}, { get: () => () => undefined }); }
