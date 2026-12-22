import { sfx } from './audio.js';
export const $ = s => document.querySelector(s); const txt = (e, t) => { if (e.textContent !== t) e.textContent = t; };
export const input = { x: 0, y: 0, cx: 0, cy: 0, block: false, q: [], touch: matchMedia('(pointer:coarse)').matches, look: 0 };
const keys = {}; const press = a => { input.q.push({ a, t: performance.now() }); };
export const take = (...n) => { const now = performance.now(); input.q = input.q.filter(e => now - e.t < 330); const i = input.q.findIndex(e => n.includes(e.a)); return i < 0 ? null : input.q.splice(i, 1)[0].a; };
export function initInput(cv, onPause) {
  let jp = null, jx, jy, cp = null, lx, ly; const J = $('#joy'), K = $('#joy i'); const home = J.getAttribute('style') || '';
  const joy = e => { let x = (e.clientX - jx) / 50, y = (e.clientY - jy) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } input.x = x; input.y = y; K.style.transform = `translate(${x * 33}px,${y * 33}px)`; };
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType == 'mouse') { mode(false); if (document.pointerLockElement) { if (e.button == 0) press('atk'); if (e.button == 2) input.block = true; } else { try { cv.requestPointerLock()?.catch?.(() => { }); } catch { } cp = e.pointerId; lx = e.clientX; ly = e.clientY; } return; }
    mode(true); if (e.clientX < innerWidth * .45 && jp == null) { jp = e.pointerId; jx = e.clientX; jy = e.clientY; J.style.cssText = `left:${jx}px;top:${jy}px;bottom:auto`; joy(e); } else if (cp == null) { cp = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  addEventListener('pointermove', e => { if (document.pointerLockElement && e.pointerType == 'mouse') { input.cx += e.movementX * .0024; input.cy += e.movementY * .002; input.look = performance.now(); return; } if (e.pointerId == jp) joy(e); else if (e.pointerId == cp) { input.cx += (e.clientX - lx) * .0062; input.cy += (e.clientY - ly) * .0048; lx = e.clientX; ly = e.clientY; input.look = performance.now(); } });
  const up = e => { if (e.pointerId == jp) { jp = null; input.x = input.y = 0; K.style.transform = ''; J.style.cssText = home; } if (e.pointerId == cp) cp = null; if (e.pointerType == 'mouse' && e.button == 2) input.block = false; }; addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('contextmenu', e => e.preventDefault());
  for (const [id, a] of [['bA', 'atk'], ['bH', 'heavy'], ['bR', 'roll'], ['bF', 'fury'], ['bE', 'use']]) $('#' + id).addEventListener('pointerdown', e => { e.preventDefault(); press(a); const b = e.currentTarget; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120); });
  $('#bE').addEventListener('click', e => { if (!e.detail) press('use'); });
  const B = $('#bB'); B.addEventListener('pointerdown', e => { e.preventDefault(); input.block = true; B.classList.add('on'); try { B.setPointerCapture(e.pointerId); } catch { } }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) B.addEventListener(t, () => { input.block = false; B.classList.remove('on'); });
  const mv = () => { input.x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); input.y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); };
  addEventListener('keydown', e => { if (e.repeat) return; if (e.code == 'Escape' || e.code == 'KeyP') return onPause(); if (!$('#menu').hidden || !$('#help').hidden) return; mode(false); keys[e.code] = 1; mv(); const a = { KeyJ: 'atk', KeyK: 'heavy', KeyQ: 'heavy', Space: 'roll', KeyF: 'fury', KeyE: 'use', Enter: 'use' }[e.code]; if (a) { e.preventDefault(); press(a); } if (e.code == 'ShiftLeft' || e.code == 'KeyL') input.block = true; });
  addEventListener('keyup', e => { keys[e.code] = 0; mv(); if (e.code == 'ShiftLeft' || e.code == 'KeyL') input.block = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; input.x = input.y = 0; input.block = false; });
  const mode = t => { input.touch = t; document.body.classList.toggle('keys', !t); }; mode(input.touch);
}
const bar = (s, v) => $(s).style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`;
const log = [];
const CTRL = [['bA', 'מכה מהירה', 'שלוש לחיצות ברצף נותנות סדרה, והשלישית חזקה.', 'J או לחיצת עכבר'], ['bH', 'מכה כבדה', 'איטית וחזקה, שוברת את שיווי המשקל של האויב.', 'Q או K'], ['bB', 'חסימה והדיפה', 'החזק כדי לחסום. חסימה ממש לפני הפגיעה הודפת, ואז מכת הנגד כפולה.', 'Shift או לחצן ימני'], ['bR', 'גלגול', 'התחמקות. באמצע הגלגול אי אפשר לפגוע בך.', 'רווח'], ['bF', 'אש הזיכרון', 'שורפת את כל מי שסביבך כשהפס הכתום מלא. הפס מתמלא מפגיעות.', 'F']];
export const ui = {
  help(more, P) {
    const h = $('#help'), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; }; $('#hG').textContent = $('#goal b').textContent; $('#hT').textContent = $('#goal span').textContent; $('#hM').textContent = more;
    $('#hC').replaceChildren(...CTRL.filter(c => c[0] == 'bR' || P.armed && (c[0] != 'bF' || P.hasFury)).map(c => { const r = el('li'), i = el('i'), d = el('div'); i.append($('#' + c[0] + ' svg').cloneNode(true)); d.append(el('b', '', c[1] + (input.touch ? '' : ' (' + c[3] + ')')), el('span', '', c[2])); r.append(i, d); return r; }));
    $('#hW').textContent = input.touch ? 'הליכה: ג׳ויסטיק בצד שמאל. מבט: גרירה בצד ימין.' : 'הליכה: WASD. מבט: עכבר. הנחיות: H.'; $('#hL').hidden = !log.length; $('#hL div').replaceChildren(...log.slice(-8).map(l => { const p = el('p'); p.append(el('b', '', l[0] + ': '), l[1]); return p; })); h.hidden = false; h.scrollTop = 0;
  },
  hud(v) { $('#hud').classList.toggle('off', !v); }, bars(h, s, f, fu) { bar('.hp i', h); bar('.st i', s); $('.fu').hidden = !fu; $('#bF').hidden = !fu; if (fu) { bar('.fu i', f); $('#bF').classList.toggle('no', f < 1); } },
  armed(v) { for (const b of ['#bA', '#bH', '#bB']) $(b).hidden = !v; }, goal(a, b) { txt($('#goal b'), a); txt($('#goal span'), b); }, pal(v) { $('#pal').hidden = v == null; if (v != null) bar('#pal i', v); },
  boss(n, v) { $('#boss').hidden = !n; if (n) { txt($('#boss span'), n); bar('#boss i', v); } }, use(t) { const b = $('#bE'); b.hidden = !t; if (t) txt(b, t); },
  mark(x, y, d) { const m = $('#mark'); m.hidden = x == null; if (x != null) { m.style.transform = `translate(${x}px,${y}px)`; txt(m.lastChild, d + " מ'"); } },
  tip(t, ms = 5500) { const e = $('#tip'); clearTimeout(this.tt); e.hidden = !t; if (t) { e.textContent = t; if (ms) this.tt = setTimeout(() => e.hidden = true, ms); } },
  banner(a, b, ms = 3400) { const e = $('#ban'); txt(e.children[0], a); txt(e.children[1], b || ''); e.style.opacity = 1; clearTimeout(this.bt); this.bt = setTimeout(() => e.style.opacity = 0, ms); },
  // lines: [who, text]; options: strings -> resolves with the chosen index
  say(lines, options) {
    return new Promise(res => {
      const d = $('#dlg'), [w, p] = [d.querySelector('b'), d.querySelector('p')], op = d.querySelector('.ops'), sm = d.querySelector('small'); let i = -1, n = 0, full = '', iv, opened = performance.now(); if (document.pointerLockElement) document.exitPointerLock(); d.hidden = false; op.replaceChildren();
      const end = v => { d.hidden = true; clearInterval(iv); removeEventListener('keydown', key); d.onclick = null; input.q = []; this.next = null; res(v); };
      const show = () => { log.push(lines[i]); full = lines[i][1]; w.textContent = lines[i][0]; n = 0; p.textContent = ''; sm.hidden = false; clearInterval(iv); iv = setInterval(() => { n += 1; p.textContent = full.slice(0, n); if (n >= full.length) { clearInterval(iv); if (options && i == lines.length - 1) opts(); } }, 24); };
      const opts = () => { if (op.children.length) return; sm.hidden = true; options.forEach((o, k) => { const b = document.createElement('button'); b.className = 'opt'; b.textContent = o; b.onclick = e => { e.stopPropagation(); sfx('tick'); end(k); }; op.append(b); }); };
      const next = () => { if (performance.now() - opened < 250) return; if (i >= 0 && n < full.length) { n = full.length; p.textContent = full; clearInterval(iv); if (options && i == lines.length - 1) opts(); return; } if (options && i == lines.length - 1) return; if (++i >= lines.length) return end(); if (i) sfx('tick'); show(); };
      const key = e => { if (e.target.tagName == 'BUTTON') return; if (['Space', 'Enter', 'KeyE'].includes(e.code)) { e.preventDefault(); next(); } }; addEventListener('keydown', key); d.onclick = next; this.next = () => { opened = 0; next(); }; i = 0; show();
    });
  }
};
