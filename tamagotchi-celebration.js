// 분양 축하 연출(2026-12-22). 분양소와 팬페이지(tamagotchi-care-view.js)가 함께 쓴다. 서버 호출 없음.
// playAdoptCelebration({ createMongsil, color, name, ... })
//  - landing(): 끝날 때 펫이 내려앉을 요소를 돌려준다. 없으면 부드럽게 사라진다.
//  - href: 주 버튼이 이동할 주소(새 페이지가 뜰 때까지 화면 유지), backText: 보조 버튼(닫기) 문구
import { createSound, SOUNDS } from './tamagotchi-sound.js?v=20261113-tg-opt1';
const FONT_URL = new URL('../streamer-fanpage/assets/fonts/Jua-Regular.woff2', import.meta.url).href;
// 상자가 떨어짐 → 들썩 → 뚜껑을 머리에 얹고 빼꼼 → 쏙 → 팡! 뛰어나옴 → 이름 공개. 서버 호출 없음.
const LINE = '#764C37';
const T = { drop: 0.15, land: 0.62, wig1: 1.0, wig2: 1.45, peek: 1.95, duck: 3.0, charge: 3.3, burst: 3.75, down: 4.55, name: 4.66, sub: 5.15, button: 5.5, calm: 9 };
const THEME = {
  cream: { glow: '#c98f5e', dusk: '#7a5147', night: '#4b3338', box: '#FFD98E', box2: '#F7C46C', lid: '#FFE6B0', ribbon: '#F58CA0', ribbon2: '#E26F88', bg: '#FFF6E3', bg2: '#FFDFA8' },
  pink: { glow: '#d9819b', dusk: '#8a4c68', night: '#51304a', box: '#FFB9C6', box2: '#F79DB0', lid: '#FFD3DB', ribbon: '#FFF3D9', ribbon2: '#F3D9A8', bg: '#FFF1F4', bg2: '#FFC9D5' },
  mint: { glow: '#6fae9e', dusk: '#3f6f70', night: '#2b454f', box: '#A8E3C8', box2: '#86D0B0', lid: '#C8F1DE', ribbon: '#FFB3C0', ribbon2: '#F08FA3', bg: '#F0FCF6', bg2: '#B7EBD3' },
  lavender: { glow: '#9c82cf', dusk: '#62508f', night: '#3a3059', box: '#C9B6F5', box2: '#B09AE8', lid: '#DFD2FC', ribbon: '#FFE08A', ribbon2: '#F2C65C', bg: '#F7F2FF', bg2: '#D8C8FA' },
};
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const outCubic = (k) => 1 - (1 - k) ** 3;
const inQuad = (k) => k * k;
const outBack = (k, s = 1.9) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
const bump = (t, at, len) => { const k = (t - at) / len; return k > 0 && k < 1 ? Math.sin(k * Math.PI) : 0; };
const settle = (t, at, freq = 17, damp = 7) => (t < at ? 0 : Math.exp(-(t - at) * damp) * Math.cos((t - at) * freq));

const boxBack = `<svg viewBox="0 0 600 420"><path d="M70 44h460v320H70z" fill="#5b3a33" stroke="${LINE}" stroke-width="12" stroke-linejoin="round"/></svg>`;
const boxFront = (c) => `<svg viewBox="0 0 600 420"><defs><clipPath id="acb"><path d="M50 40h500l-14 336q-2 28-30 28H94q-28 0-30-28z"/></clipPath></defs>
<g clip-path="url(#acb)"><path d="M0 0h600v420H0z" fill="${c.box}"/><path d="M420 0h200v420H400z" fill="${c.box2}" opacity=".55"/><path d="M0 40h600v26H0z" fill="${LINE}" opacity=".16"/><path d="M258 0h84v420h-84z" fill="${c.ribbon}"/><path d="M322 0h20v420h-20z" fill="${c.ribbon2}" opacity=".6"/></g>
<path d="M50 40h500l-14 336q-2 28-30 28H94q-28 0-30-28z" fill="none" stroke="${LINE}" stroke-width="13" stroke-linejoin="round"/><path d="M258 42v360M342 42v360" stroke="${LINE}" stroke-width="9"/>
<path d="M112 120l6 150" stroke="#fff" stroke-width="14" stroke-linecap="round" opacity=".55"/></svg>`;
const boxLid = (c) => `<svg viewBox="0 0 600 300">
<g stroke="${LINE}" stroke-width="12" stroke-linejoin="round"><path d="M292 176C200 190 120 160 132 88c10-58 96-40 160 60z" fill="${c.ribbon}"/><path d="M308 176c92 14 172-16 160-88-10-58-96-40-160 60z" fill="${c.ribbon}"/><path d="M286 168c-44 2-88-18-84-48 4-24 44-10 84 34zM314 168c44 2 88-18 84-48-4-24-44-10-84 34z" fill="${c.ribbon2}" stroke-width="8"/>
<rect x="22" y="180" width="556" height="100" rx="24" fill="${c.lid}"/><path d="M252 180h96v100h-96z" fill="${c.ribbon}" stroke-width="9"/><rect x="262" y="118" width="76" height="72" rx="26" fill="${c.ribbon}"/></g><path d="M58 208h120" stroke="#fff" stroke-width="14" stroke-linecap="round" opacity=".7"/></svg>`;

const css = `
@font-face{font-family:TgJua;src:url("${FONT_URL}") format("woff2");font-display:swap}
.ac{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:#2f2434;color:${LINE};user-select:none;-webkit-user-select:none;touch-action:none;font-family:TgJua,Jua,"Apple SD Gothic Neo",sans-serif}
.ac::backdrop{background:transparent}
.ac>*{position:absolute}
.ac-light,.ac-dark,.ac-rays,.ac>canvas{inset:0;width:100%;height:100%}
.ac-rays{inset:0 auto auto 50%;width:0;height:0;will-change:transform}
.ac-rays canvas{position:absolute;inset:auto;left:-320px;top:-320px;width:640px;height:640px}

.ac-ring{left:0;top:0;border-radius:50%;box-sizing:border-box;border:0 solid #fff;pointer-events:none;z-index:4}
.ac-shadow{border-radius:50%;background:${LINE}}
.ac-part{left:0;top:0;transform-origin:50% 100%;will-change:transform}
.ac-part svg{display:block;width:100%;height:auto;overflow:visible}
.ac canvas{pointer-events:none}
.ac-text{left:0;right:0;text-align:center;pointer-events:none}
.ac-eyebrow{font-size:var(--s1);opacity:.85}
.ac-name{margin:.06em 0 .1em;font-size:var(--s2);line-height:1.12;font-weight:400;white-space:nowrap}
.ac-name span{display:inline-block;color:#fff;-webkit-text-stroke:.16em ${LINE};paint-order:stroke fill}
.ac-day{font-size:var(--s3);opacity:.8}
.ac-foot{left:0;right:0;display:grid;justify-items:center;gap:10px;padding:0 20px;box-sizing:border-box;text-align:center}
.ac-foot p{margin:0;font-size:var(--s1);line-height:1.45;word-break:keep-all}
.ac-go{min-width:200px;min-height:52px;padding:0 28px;border:3px solid ${LINE};border-radius:999px;background:#F58CA0;color:#fff;font:inherit;font-size:20px;cursor:pointer;box-shadow:0 5px 0 ${LINE}}
.ac-go:active{translate:0 3px;box-shadow:0 2px 0 ${LINE}}
.ac-go:focus-visible,.ac-skip:focus-visible{outline:3px solid #3b7cff;outline-offset:3px}
.ac-skip{right:max(14px,env(safe-area-inset-right));top:max(14px,env(safe-area-inset-top));min-height:44px;padding:0 16px;border:0;border-radius:999px;background:#fff2;color:#fff;font:inherit;font-size:15px;cursor:pointer}
.ac-back{min-height:44px;margin-top:2px;padding:0 18px;border:0;border-radius:999px;background:none;color:inherit;font:inherit;font-size:16px;text-decoration:underline;text-underline-offset:4px;cursor:pointer}
.ac-back:focus-visible{outline:3px solid #3b7cff}
@media(max-height:519px){.ac-back{position:fixed;right:14px;bottom:14px}.ac-foot{gap:5px}.ac-go{min-height:46px}}
.ac [hidden]{display:none}`;

// 분양 버튼을 누르기 전에 글꼴을 받아 둔다(이름이 다른 글꼴로 보였다 바뀌지 않게).
function addCss() { if (!document.getElementById('ac-css')) { const s = document.createElement('style'); s.id = 'ac-css'; s.textContent = css; document.head.append(s); } }
export function prepareAdoptCelebration() { addCss(); document.fonts?.load('20px TgJua', '가').catch(() => {}); }

// 연출 장면 → 소리. OWN은 연출 전용 음량이라 돌보기 쪽 같은 소리에는 영향이 없다. 상자 소리 출처: Pixabay(상업 이용 가능, 표기 불필요)
const SFX = { peek: 'talk', name: 'bonus', pet: 'gem', home: 'step' };
const OWN = {
  land: { file: 'box-land', vol: 0.092 }, wiggle1: { file: 'box-shake-1', vol: 1.7 }, wiggle2: { file: 'box-shake-2', vol: 1.7 },
  burst: { file: '../sfx/play', vol: 0.9 }, // 놀기 소리(기본 0.3)를 3배로
  leave: { file: '../../../../streamer-fanpage/assets/sounds/cat-paw-close', vol: 0.2 }, // 팬페이지 모달 닫기 소리(팬페이지 기본 음량 20%)
};
for (const { file, vol } of Object.values(OWN)) SOUNDS[file] = { vol };
export function celebrationSound(sound) {
  const own = createSound(); let shakes = 0; // 소리 끄기 설정은 저장된 값을 함께 따른다
  if (own.enabled()) Object.values(OWN).forEach(({ file }) => own.load(file));
  return (scene) => {
    const o = OWN[scene === 'wiggle' ? `wiggle${++shakes}` : scene];
    if (o) own.once(o.file, 60); else if (SFX[scene]) sound.once(SFX[scene], 60);
  };
}

export function playAdoptCelebration({ createMongsil, color = 'cream', name = '몽실이', eyebrow = '새 가족이 생겼어요!', message = '다른 탭에서는 페이지를 돌아다녀요', buttonText = '돌보러 가기', date = new Date(), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, sound = () => {}, onClose = () => {}, landing = null, href = '', backText = '' }) {
  const c = THEME[color] || THEME.cream;
  addCss();
  const mk = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
  const root = mk('dialog', 'ac'); root.setAttribute('aria-label', '분양 축하');
  const light = mk('div', 'ac-light'); light.style.background = `radial-gradient(circle at 50% 58%,#fff 0,${c.bg} 34%,${c.bg2} 100%)`;
  const rays = mk('div', 'ac-rays'); { // 빛줄기는 한 번만 그려 두고 돌리기만 한다
    const rc = document.createElement('canvas'); rc.width = rc.height = 640; const r = rc.getContext('2d'); const fade = r.createRadialGradient(320, 320, 30, 320, 320, 320); fade.addColorStop(0, '#fff0'); fade.addColorStop(0.12, '#ffffff99'); fade.addColorStop(1, '#fff0'); r.fillStyle = fade;
    for (let i = 0; i < 15; i++) { const a = i * Math.PI * 2 / 15; r.beginPath(); r.moveTo(320, 320); r.arc(320, 320, 320, a, a + 0.19); r.fill(); } rays.append(rc);
  }
  const dark = mk('div', 'ac-dark');
  const shadow = mk('div', 'ac-shadow');
  const back = mk('div', 'ac-part', boxBack), front = mk('div', 'ac-part', boxFront(c)), lid = mk('div', 'ac-part', boxLid(c)), pet = mk('div', 'ac-part ac-pet');
  const canvas = mk('canvas', ''); const g = canvas.getContext('2d');
  const head = mk('div', 'ac-text'); const eb = mk('div', 'ac-eyebrow'), nm = mk('h2', 'ac-name'), dy = mk('div', 'ac-day');
  eb.textContent = eyebrow; nm.setAttribute('aria-label', name);
  const chars = [...name]; let cut = -1; // 8자부터 두 줄(가운데에 가까운 띄어쓰기, 없으면 절반)
  if (chars.length > 7) { const mid = chars.length / 2; cut = Math.ceil(mid); chars.forEach((ch, i) => { if (ch === ' ' && Math.abs(i - mid) <= 3 && (chars[cut] !== ' ' || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i; }); }
  const longest = cut < 0 ? chars.length : Math.max(cut, chars.length - cut);
  const letters = chars.map((ch, i) => { if (i === cut) nm.append(document.createElement('br')); const s = document.createElement('span'); s.textContent = ch === ' ' ? '\u00a0' : ch; s.setAttribute('aria-hidden', 'true'); nm.append(s); return s; });
  dy.textContent = `함께한 첫날 ${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`; head.append(eb, nm, dy);
  const foot = mk('div', 'ac-foot'); const msg = mk('p', ''); msg.textContent = message; const go = mk('button', 'ac-go'); go.type = 'button'; go.textContent = buttonText; foot.append(msg, go);
  const back2 = mk('button', 'ac-back'); back2.type = 'button'; back2.textContent = backText; if (backText) foot.append(back2);
  const skip = mk('button', 'ac-skip'); skip.type = 'button'; skip.textContent = '건너뛰기';
  root.append(light, rays, dark, canvas, shadow, back, pet, front, lid, head, foot, skip);
  document.body.append(root); root.showModal();
  const api = createMongsil(pet, { color, reduced });

  let quiet = [], W = 0, H = 0, P = 0, floor = 0, cx = 0, dpr = 1;
  function layout() {
    W = root.clientWidth; H = root.clientHeight; cx = W / 2; const low = H < 520; P = Math.min(W * 0.72, H * (low ? 0.4 : 0.44), 430); floor = low ? H - 112 : H * 0.735;
    dpr = Math.min(2, devicePixelRatio || 1); canvas.width = W * dpr; canvas.height = H * dpr;
    const s2 = Math.min(W * 0.88 / Math.max(3.4, longest), H * (cut < 0 ? 0.135 : 0.085), 108);
    root.style.setProperty('--s1', `${clamp(H * 0.026, 15, 24)}px`); root.style.setProperty('--s2', `${s2}px`); root.style.setProperty('--s3', `${clamp(H * 0.021, 14, 19)}px`);
    for (const e of [back, front, lid]) e.style.width = `${P * 0.86}px`; pet.style.width = `${P}px`;
    const headH = clamp(H * 0.026, 15, 24) * 1.3 + s2 * (cut < 0 ? 1.28 : 2.4) + clamp(H * 0.021, 14, 19) * 1.4; head.style.top = `${Math.max(10, (floor - P * 0.93 - headH) * 0.62)}px`; foot.style.top = `${floor + (H < 520 ? 10 : Math.min(34, H * 0.04))}px`;
    const ro = root.getBoundingClientRect(); quiet = [eb, dy, msg, back2].map((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [b.left - ro.left, b.top - ro.top, b.right - ro.left, b.bottom - ro.top]; });
  }
  layout(); const onResize = () => { layout(); if (!raf && !closed) frame(T.calm + 0.1); }; addEventListener('resize', onResize);

  // 꽃가루: 시각 t에서 위치를 바로 계산(되감기·건너뛰기에도 같음)
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const tints = [c.ribbon, c.box, c.lid, '#fff', '#FFD66B', '#FF9DB0', '#9ADDC0', '#BFA8F2'];
  const bits = Array.from({ length: 76 }, (_, i) => ({ a: -Math.PI / 2 + (rnd() - 0.5) * 2.5, v: 0.55 + rnd() * 0.95, r: rnd() * 6, w: (rnd() - 0.5) * 9, s: 0.6 + rnd() * 0.7, k: i % 5, tint: tints[i % tints.length], sway: rnd() * 6 }));
  function shape(k, s) {
    g.beginPath();
    if (k === 0) { for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.48 : s, a = i * Math.PI / 5 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); }
    else if (k === 1) { g.moveTo(0, s * 0.85); g.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.6, -s * 1.2, 0, -s * 0.35); g.bezierCurveTo(s * 0.6, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.85); }
    else if (k === 2) g.arc(0, 0, s * 0.5, 0, 7); else g.roundRect(-s * 0.35, -s * 0.8, s * 0.7, s * 1.6, s * 0.2);
  }
  function drawBits(t) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const e = t - T.burst; if (t > T.calm) return;
    if (e < 0.2) { // 어두운 동안 떠다니는 반짝이
      for (const b of bits.slice(0, 26)) { const x = cx + Math.cos(b.r * 5) * W * 0.5 * (0.35 + b.v * 0.5), y = H * ((b.sway / 6 + b.s * 0.5) % 1) - t * 9 * b.s; const tw = 0.5 + 0.5 * Math.sin(t * 2.4 * b.s + b.r * 3); const s = P * 0.026 * b.s * (0.5 + tw * 0.6);
        g.globalAlpha = 0.65 * tw * prog(t, 0, 0.5) * (1 - prog(e, 0, 0.2)); g.fillStyle = '#FFF1C9'; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.3 : s, a = i * Math.PI / 4; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); } g.globalAlpha = 1;
      if (e < 0) return;
    }
    const unit = Math.min(H, W * 1.5); const oy = floor - P * 0.5;
    for (const b of bits) {
      const d = (1 - Math.exp(-e * 2.6)) / 2.6; const x = cx + Math.cos(b.a) * b.v * unit * 1.9 * d + Math.sin(e * 2 + b.sway) * 14 * Math.min(1, e); const y = oy + Math.sin(b.a) * b.v * unit * 2.3 * d + unit * 0.1 * e * e * (0.7 + b.s * 0.4);
      const al = clamp((T.calm - t) / 1.2) ; if (y > H + 40) continue;
      let near = 1; for (const [l, tp, r, bt] of quiet) near = Math.min(near, clamp(Math.hypot(Math.max(l - x, 0, x - r), Math.max(tp - y, 0, y - bt)) / 26 - 0.35)); // 작은 글씨 근처에서는 옅어진다
      g.save(); g.globalAlpha = al * lerp(1, near, prog(t, T.name - 0.2, T.name + 0.2)); g.translate(x, y); g.rotate(b.r + b.w * e * 0.5); if (b.k > 2) g.scale(1, Math.cos(e * 5 + b.sway)); const s = P * 0.043 * b.s * clamp(e / 0.12, 0.2, 1);
      shape(b.k, s); g.fillStyle = b.tint; g.fill(); g.lineWidth = Math.max(1.5, P * 0.006); g.strokeStyle = LINE; g.lineJoin = 'round'; g.stroke(); g.restore();
    }
  }
  function dust(t, at) { // 착지 먼지
    const k = prog(t, at, at + 0.45); if (k <= 0 || k >= 1) return; g.save(); g.fillStyle = '#fff'; g.globalAlpha = 0.75 * (1 - k);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(cx + s * P * (0.38 + (0.12 + i * 0.07) * outCubic(k)), floor - P * (0.02 + i * 0.03 * k), P * (0.045 - i * 0.008) * (1 - k * 0.4), 0, 7); g.fill(); } g.restore();
  }
  const JUMP = 0.76, FOOT = 0.036; // 펫 그림 아래 여백
  const put = (e, x, y, w, sx = 1, sy = 1, rot = 0) => { e.style.transform = `translate(${(x - w / 2).toFixed(1)}px, ${y.toFixed(1)}px) translateY(-100%) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`; };

  // 시각이 지나는 순간 한 번 실행할 일(표정·소리)
  const cues = [[T.land, () => sound('land')], [T.wig1, () => sound('wiggle')], [T.wig2, () => sound('wiggle')], [T.peek, () => sound('peek')], [T.peek + 0.3, () => look(-1)], [T.peek + 0.65, () => look(1)], [T.duck - 0.1, () => look(0)], [T.charge, () => sound('charge')],
    [T.burst - 0.2, () => api.play('놀람', { seconds: 1.5 })],
    [T.burst, () => { sound('burst'); skip.hidden = true; }], [T.down, () => { api.play('응원', { seconds: 2.6 }); sound('name'); }], [T.button, () => go.focus({ preventScroll: true })]];
  const look = (d) => (d ? api.chase(cx + d * P, floor - P * 0.6, P * 0.05) : api.chase());
  let cue = 0;
  function frame(t) {
    while (cue < cues.length && t >= cues[cue][0]) cues[cue++][1]();
    const Bw = P * 0.86, bodyH = Bw * 0.7;
    const opened = t >= T.burst;
    // 배경
    const hole = prog(t, T.burst, T.burst + 0.42), hy = floor - P * 0.5, hr = Math.hypot(W / 2, Math.max(hy, H - hy)) * 1.05 * hole ** 1.5 + P * 0.42 * outCubic(clamp(hole * 2.5));
    dark.style.visibility = hole < 1 ? '' : 'hidden';
    dark.style.background = opened ? `radial-gradient(circle at 50% ${hy}px,#0000 ${hr}px,#fff ${hr + 1}px,#fff ${hr + P * 0.045}px,${c.glow} ${hr + P * 0.045 + 1}px,${c.dusk} ${hr + P * 0.22}px,${c.night} ${hr + P * 0.75}px)` : `radial-gradient(ellipse ${P * 1.25}px ${P}px at 50% ${floor - P * 0.25}px,${c.glow} 0,${c.dusk} 55%,${c.night} 100%)`;
    rays.style.transform = `translate(0, ${floor - P * 0.45}px) rotate(${40 * (1 - Math.exp(-t / 5))}deg) scale(${(outCubic(prog(t, T.burst, T.burst + 0.5)) * Math.max(W, H) / 300).toFixed(3)})`; rays.style.opacity = opened ? lerp(1, 0.55, prog(t, T.name, T.name + 1)) : 0;
    // 상자
    const fall = inQuad(prog(t, T.drop, T.land)); const boxY = floor - (1 - fall) * (floor + P * 0.4);
    let sq = 0.2 * settle(t, T.land) * (t < T.wig1 ? 1 : 0); // + 는 눌림
    let rot = 0, hop = 0;
    for (const [at, amp] of [[T.wig1, 1], [T.wig2, 1.35]]) { hop += bump(t, at, 0.32) * P * 0.07 * amp; if (t > at && t < at + 0.42) { rot += Math.sin((t - at) * 30) * 5 * amp * (1 - (t - at) / 0.42); } sq += 0.09 * settle(t, at + 0.32) * (t < at + 0.7 ? 1 : 0); }
    const ch = prog(t, T.charge, T.burst); if (ch > 0 && !opened) { sq += 0.2 * outCubic(ch); rot += Math.sin(t * 70) * 1.6 * ch; }
    if (opened) sq = -0.16 * settle(t, T.burst, 20, 8);
    const gone = prog(t, T.down - 0.12, T.down + 0.22); const boxS = 1 - 0.35 * inQuad(gone);
    const sx = (1 + sq * 0.7) * boxS, sy = (1 - sq) * boxS; const by = boxY - hop;
    for (const e of [back, front]) { put(e, cx, by, Bw, sx, sy, rot); e.style.opacity = 1 - gone; }
    // 빼꼼
    const up = t < T.duck ? outBack(prog(t, T.peek, T.peek + 0.32), 1.6) : 1 - inQuad(prog(t, T.duck, T.duck + 0.14)); const peek = up * P * 0.3;
    const inS = 0.66;
    // 뚜껑
    const lidBase = by - bodyH * 0.9 * sy;
    if (!opened) { put(lid, cx, lidBase + P * 0.02 - peek * 0.96, Bw, sx, sy, rot + (up > 0.02 ? Math.sin(t * 3.2) * 5 * clamp(up) : 0)); lid.style.opacity = 1; }
    else { const e = t - T.burst; put(lid, cx + P * 2.5 * e, lidBase - P * 4.6 * e + P * 3.4 * e * e, Bw, 1, 1, e * 460); lid.style.opacity = 1 - prog(e, 0.6, 0.85); }
    // 펫
    if (!opened) { put(pet, cx + (up > 0.5 ? Math.sin((t - T.peek) * 3.4) * P * 0.02 : 0), by - P * 0.015 - peek, P, inS * sx, inS * sy, rot * 0.6); pet.style.opacity = t < T.land ? 0 : 1; }
    else {
      const k = prog(t, T.burst, T.down); const y = floor - Math.sin(k * Math.PI) * P * JUMP - (1 - k) * P * 0.05 + P * FOOT; const s = lerp(inS, 1, outCubic(clamp(k * 1.5)));
      const st = t < T.down ? 0.14 * Math.sin(k * Math.PI * 2 + 0.4) * (1 - k * 0.3) : -0.17 * settle(t, T.down, 15, 6);
      put(pet, cx, y, P, s * (1 - st * 0.7), s * (1 + st), Math.sin(k * Math.PI * 2) * -5); pet.style.opacity = 1;
    }
    pet.style.zIndex = t > T.burst + 0.2 ? 3 : ''; // 발이 상자 턱을 넘은 뒤에야 상자 앞으로 온다
    head.style.zIndex = foot.style.zIndex = skip.style.zIndex = 5;
    // 그림자
    const air = opened ? Math.sin(prog(t, T.burst, T.down) * Math.PI) : clamp(1 - fall + hop / P * 4); const shW = P * lerp(0.78, 0.4, air); shadow.style.width = `${shW}px`; shadow.style.height = `${P * 0.075}px`; shadow.style.transform = `translate(${cx - shW / 2}px, ${floor - P * 0.045}px)`; shadow.style.opacity = 0.28 * (1 - air * 0.6);
    drawBits(t); dust(t, T.land); dust(t, T.down);
    // 글자
    const a = prog(t, T.name - 0.1, T.name + 0.15); eb.style.opacity = a * 0.85; eb.style.transform = `translateY(${(1 - outCubic(a)) * 14}px)`;
    letters.forEach((s, i) => { const k = prog(t, T.name + i * 0.07, T.name + i * 0.07 + 0.34); s.style.visibility = k > 0 ? '' : 'hidden'; const wave = t > T.sub ? Math.sin((t - T.sub) * 2.6 - i * 0.5) * 2.5 * prog(t, T.sub, T.sub + 0.6) * (1 - prog(t, T.calm - 1.5, T.calm)) : 0; s.style.transform = `translateY(${((1 - outBack(k)) * 42 + wave).toFixed(1)}px) scale(${lerp(0, 1, outBack(k)).toFixed(3)}) rotate(${((1 - k) * (i % 2 ? 18 : -18)).toFixed(1)}deg)`; });
    const d = prog(t, T.sub, T.sub + 0.3); dy.style.opacity = d * 0.8; msg.style.opacity = d; msg.style.transform = `translateY(${(1 - outCubic(d)) * 12}px)`;
    const b = prog(t, T.button, T.button + 0.32); go.style.opacity = clamp(b * 3); go.style.transform = `scale(${lerp(0.6, 1, outBack(b))})`; go.style.pointerEvents = b > 0.2 ? '' : 'none'; back2.style.opacity = prog(t, T.button + 0.3, T.button + 0.6); back2.style.visibility = b > 0.2 ? '' : 'hidden';
  }
  let t0 = performance.now(), raf = 0, closed = false;
  const now = () => (performance.now() - t0) / 1000;
  function loop() { if (closed || leaving) return; const t = now(); frame(t); raf = t < T.calm + 0.1 ? requestAnimationFrame(loop) : 0; } // 다 끝나면 그리기를 멈춘다(펫 숨쉬기만 남음)
  const still = () => { cue = cues.length; skip.hidden = true; frame(T.calm + 0.1); };
  function skipTo() { const t = now(); if (t < T.burst) t0 -= (T.burst - t) * 1000; }
  skip.addEventListener('click', skipTo);
  root.addEventListener('wheel', (e) => e.preventDefault(), { passive: false }); // 뒤 페이지가 스크롤되지 않게
  root.addEventListener('keydown', (e) => { if (/^(Arrow|Page|Home|End)/.test(e.key) || (e.key === ' ' && !e.target.closest('button'))) e.preventDefault(); });
  root.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; if (now() > T.button) { api.play('쓰다듬 받음', { seconds: 1.6 }); sound('pet'); } else skipTo(); });
  function finish() { if (closed) return; closed = true; cancelAnimationFrame(raf); removeEventListener('resize', onResize); api.destroy(); root.close(); root.remove(); onClose(); }
  // 나가기: landing()이 돌려준 페이지 속 펫 자리로 폴짝 옮겨 가며 화면이 동그랗게 닫힌다. 자리가 없으면 부드럽게 사라진다.
  let leaving = false;
  async function close() {
    if (leaving || closed) return; leaving = true; go.style.pointerEvents = 'none'; sound('leave');
    let el = null; try { el = await landing?.(); } catch { el = null; }
    if (closed) return;
    cancelAnimationFrame(raf); raf = 1; skip.hidden = true; const base = now(); const start = performance.now();
    if (reduced || !el) { await root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: (reduced ? 160 : 320), fill: 'forwards' }).finished.catch(() => {}); finish(); return; }
    el.style.visibility = 'hidden'; root.style.background = 'transparent'; const ring = mk('div', 'ac-ring'); root.append(ring); const FLY = [0.12, 0.72], END = 0.94; let shown = false, moved = false;
    const step = () => {
      const t = Math.min(END, (performance.now() - start) / 1000); frame(Math.max(base + t, T.button + 0.4));
      if (!moved) { moved = true; api.play('기쁨', { seconds: 1.4 }); }
      const r = (el.querySelector('svg') || el).getBoundingClientRect(); const k = prog(t, FLY[0], FLY[1]), e = k * k * (3 - 2 * k), s1 = r.width / P;
      const fade = 1 - prog(t, 0, 0.18); head.style.opacity = foot.style.opacity = fade; canvas.style.opacity = fade; shadow.style.opacity = 0.28 * fade;
      const x = lerp(cx, r.left + r.width / 2, e), y0 = floor + P * FOOT, y = lerp(y0, r.bottom, e) - Math.sin(k * Math.PI) * Math.min(P * 0.3, 90), sc = lerp(1, s1, e);
      const crouch = 0.13 * Math.sin(clamp(t / FLY[0]) * Math.PI) - 0.09 * Math.sin(k * Math.PI) + (k >= 1 ? 0.13 * Math.sin(prog(t, FLY[1], END) * Math.PI) : 0);
      put(pet, x, y, P, sc * (1 + crouch * 0.7), sc * (1 - crouch)); pet.style.zIndex = 3;
      const w = P * sc, my = y - w * 0.42; const full = Math.hypot(Math.max(x, W - x), Math.max(my, H - my)); const rad = lerp(full, w * 0.72, 1 - (1 - e) ** 1.6) * (1 + 0.22 * outCubic(prog(t, FLY[1], END)));
      light.style.opacity = ring.style.opacity = 1 - prog(t, FLY[1], END - 0.04); rays.style.opacity = 0.55 * (1 - prog(t, FLY[1], END - 0.04)); // 배경만 사라지고 펫은 그대로 있다가 끝에서 한 번에 바뀐다(겹쳐 비침 없음)
      root.style.clipPath = `circle(${Math.max(0, rad).toFixed(1)}px at ${x.toFixed(1)}px ${my.toFixed(1)}px)`; ring.style.width = ring.style.height = `${rad * 2}px`; ring.style.transform = `translate(${x - rad}px, ${my - rad}px)`; ring.style.borderWidth = `${Math.min(rad, Math.max(4, w * 0.035))}px`;
      if (k >= 1 && !shown) { shown = true; sound('home'); }
      if (t < END) raf = requestAnimationFrame(step); else raf = requestAnimationFrame(() => { el.style.visibility = ''; finish(); }); // 원래 모양으로 한 번 그린 다음 바꾼다
    };
    step();
  }
  back2.addEventListener('click', close);
  go.addEventListener('click', () => { if (!href) { close(); return; } go.textContent = '이동하는 중…'; go.style.pointerEvents = 'none'; location.href = href; }); // 새 페이지가 뜰 때까지 화면을 그대로 둔다 root.addEventListener('cancel', (e) => { e.preventDefault(); if (now() < T.burst) skipTo(); else close(); });
  if (reduced) { t0 -= (T.calm + 1) * 1000; still(); api.play('기쁨', { seconds: 3 }); go.focus({ preventScroll: true }); } else loop();
  return { close, skipTo, finish };
}
