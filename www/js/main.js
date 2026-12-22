// Temple Warrior: game loop, combat, enemies, camera and story.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadTex, tex, manager, time, SUN, clamp, damp, lerp, angDiff, smooth } from './common.js';
import { buildSky, buildWorld, height, floorAt, slope, colliders, fires, grassPush, SHRINE, VILLAGE } from './world.js';
import { Post } from './post.js';
import { Particles, makeFires, Trail } from './fx.js';
import { makeHero, makePriestess, makeShade, makeClips, makeSword } from './chars.js';
import { $, ui, input, take, initInput } from './ui.js';
import * as snd from './audio.js'; const { sfx } = snd;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a);
const store = { get(k) { try { return localStorage.getItem('tw_' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('tw_' + k, v); } catch { } } };
const QS = { low: { px: .85, grass: 3500, shadow: 1024, samples: 0, lights: 1 }, med: { px: 1.25, grass: 7000, shadow: 2048, samples: 4, lights: 2 }, high: { px: 2, grass: 20000, shadow: 2048, samples: 4, lights: 2 } };
let qn = store.get('q') || (input.touch ? 'med' : 'high'); if (!QS[qn]) qn = 'med'; const Q = { ...QS[qn], grassR: 44 };

const renderer = new T.WebGLRenderer({ canvas: $('#cv'), powerPreference: 'high-performance', antialias: false }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.info.autoReset = false;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(55, 1, .08, 1400), post = new Post(renderer, Q.samples); let scale = 1;
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(1); const k = Math.min(devicePixelRatio || 1, Q.px) * scale; renderer.setSize(Math.round(w * k), Math.round(h * k), false); post.size(Math.round(w * k), Math.round(h * k)); cam.aspect = w / h; cam.fov = w < h ? 68 : 54; cam.updateProjectionMatrix(); } addEventListener('resize', resize);
const sun = new T.DirectionalLight(0xffc18c, 4.2); sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 190 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04; scene.add(sun, sun.target);
const fill = new T.DirectionalLight(0x9db4d6, .85); fill.position.set(.6, .5, .75); scene.add(fill);
const lamps = Array.from({ length: Q.lights }, () => { const l = new T.PointLight(0xff7a2a, 0, 15, 1.7); scene.add(l); return l; });

const G = window.G = { paused: true, mode: 'menu', scene, cam, renderer, post, E: [], lock: true, ts: 1, slow: 0, shake: 0, hurt: 0, fade: 1, fadeTo: 0, kills: 0 };
let hero, pri, clips, src = {}, smoke, spark, trail, world, altar;
const P = G.P = { pos: V(4, 0, 90), vel: V(), yaw: Math.PI, hp: 100, st: 100, fury: 0, hasFury: false, armed: false, state: 'free', combo: 0, blockT: 9, inv: 0, speed: 0, dead: false, lastHit: 9, step: 0 };
const C = { yaw: Math.PI, pitch: .16, dist: 3.9, pos: V(), look: V(), cine: null };

// collision grid
const grid = new Map(), key = (x, z) => (x + 200 >> 2) * 1000 + (z + 200 >> 2); 
function near(x, z, f) { for (let i = -4; i <= 4; i += 4) for (let j = -4; j <= 4; j += 4) { const l = grid.get(key(Math.floor(x) + i, Math.floor(z) + j)); if (l) for (const c of l) f(c); } }
function buildGrid() { for (const c of colliders) { const n = Math.ceil(c.r / 4); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { if (n > 1 || (!i && !j)) { const k = key(Math.floor(c.x) + i * 4, Math.floor(c.z) + j * 4); (grid.get(k) || grid.set(k, []).get(k)).push(c); } } } }
function move(p, dx, dz, r) {
  let x = p.x + dx, z = p.z + dz; near(x, z, c => { const ex = x - c.x, ez = z - c.z, d = Math.hypot(ex, ez), m = c.r + r; if (d < m) { const k = m / (d || .01); x = c.x + ex * k; z = c.z + ez * k; } });
  const h0 = height(p.x, p.z); const ok = (a, b) => { const h = height(a, b), l = Math.hypot(a - p.x, b - p.z); return h > -.55 && !(h - h0 > l * 1.15 + .02 && !(h - h0 < .5 && floorAt(a, b) >= h - .01)) && Math.hypot(a, b) < 112; };
  if (ok(x, z)) { p.x = x; p.z = z; } else if (ok(x, p.z)) p.x = x; else if (ok(p.x, z)) p.z = z; p.y = damp(p.y, height(p.x, p.z), 18, .016);
}

// ---------- effects
const puff = (p, n, o = {}) => { for (let i = 0; i < n; i++) smoke.add({ x: p.x + rnd(-.25, .25), y: p.y + rnd(0, .3), z: p.z + rnd(-.25, .25), vx: rnd(-.8, .8), vy: rnd(.1, .8), vz: rnd(-.8, .8), life: rnd(.6, 1.6), size: rnd(.2, .5), grow: .7, r: .22, g: .17, b: .14, a: .4, drag: 1.5, ...o }); };
const sparks = (p, n, pw = 4, c = [3, 1.5, .5]) => { for (let i = 0; i < n; i++) spark.add({ x: p.x, y: p.y, z: p.z, vx: rnd(-pw, pw), vy: rnd(-pw * .3, pw), vz: rnd(-pw, pw), life: rnd(.2, .7), size: rnd(.02, .06), r: c[0], g: c[1], b: c[2], grav: 7, drag: 1.4 }); };
const ichor = (p, d) => { for (let i = 0; i < 10; i++) smoke.add({ x: p.x, y: p.y, z: p.z, vx: d.x * rnd(1, 4) + rnd(-1, 1), vy: rnd(-.3, 2), vz: d.z * rnd(1, 4) + rnd(-1, 1), life: rnd(.4, .9), size: rnd(.08, .24), grow: .5, r: .035, g: .012, b: .012, a: .85, grav: 3, drag: 2 }); };
const hitStop = (t, k = .05) => { G.ts = k; G.slow = t; };

// ---------- enemies
const TYPES = { shade: { m: '-03', hp: 46, sp: 1.9, dmg: 11, sc: 1, rng: 1.7, walk: 'zombie-walk', atk: 'zombie-scratch', as: 1.05, hit: .34, wait: [1, 2.4] }, runner: { m: '-05', hp: 32, sp: 4.1, dmg: 8, sc: .95, rng: 1.6, walk: 'zombie-run', atk: 'zombie-scratch', as: 1.35, hit: .34, wait: [.7, 1.8], tint: 0xcfc4b8 }, husk: { m: '', hp: 60, sp: 1.6, dmg: 14, sc: 1.02, rng: 1.75, walk: 'zombie-walk-2', atk: 'zombie-scratch', as: .95, hit: .34, wait: [1.1, 2.6], tint: 0x9a928c }, brute: { m: '-04', hp: 340, sp: 2.1, dmg: 27, sc: 1.55, rng: 2.9, walk: 'walk-large', atk: 'two-handed-overhead-slam', as: .82, hit: .42, wait: [.9, 2], boss: 'שומר הסף', rim: [1.6, .3, .05] } };
const pool = {};
function spawn(type, x, z, o = {}) {
  const t = TYPES[type]; let e = (pool[type] ||= []).pop(); if (!e) { e = makeShade(scene, src[t.m], clips, t.sc, { rim: t.rim, tint: t.tint }); e.pos = V(); e.vel = V(); e.head = V(); }
  Object.assign(e, { type, t, hp: t.hp * (o.hp || 1), max: t.hp * (o.hp || 1), st: 'rise', tm: 0, cd: rnd(.6, 1.6), dead: false, pal: o.pal, kb: 0, side: Math.random() < .5 ? -1 : 1, hits: 0 }); e.vel.set(0, 0, 0); e.pos.set(x, height(x, z), z); e.yaw = Math.atan2(P.pos.x - x, P.pos.z - z); e.root.visible = true; e.root.position.copy(e.pos); e.u.dis.value = 1; e.an.one = null; e.an.w = {};
  e.an.base({ 'zombie-idle': 1 }); e.an.once('zombie-rise', 2.1, .08, .97, .01); sfx('rise'); puff(e.pos, 14, { r: .05, g: .035, b: .035, a: .7 }); sparks(V(x, e.pos.y + .2, z), 14, 2); G.E.push(e); return e;
}
function clearE() { for (const e of G.E) { e.root.visible = false; pool[e.type].push(e); } G.E = []; }
function hurtE(e, d, dir, heavy) {
  if (e.dead || e.st == 'rise' && e.tm < .5) return false; e.hp -= d; e.u.flash.value = 1; e.hits++; const p = V(e.pos.x, e.pos.y + 1.15 * e.t.sc, e.pos.z).addScaledVector(dir, -.25); ichor(p, dir); sparks(p, heavy ? 16 : 7, heavy ? 5 : 3); sfx('hit', heavy ? 1.2 : 1); P.lastHit = 0; if (P.hasFury) P.fury = Math.min(100, P.fury + (heavy ? 9 : 6));
  if (e.hp <= 0) { e.dead = true; e.st = 'dead'; e.tm = 0; G.kills++; e.an.once(Math.random() < .5 ? 'death-b' : 'hit-knockback', 1, 0, .98, .08, true); sfx('die'); e.kb = heavy ? 5 : 3; e.kd = dir.clone(); P.hp = Math.min(100, P.hp + 7); hitStop(e.t.boss ? .7 : .09, e.t.boss ? .15 : .04); return true; }
  const poise = e.t.boss ? heavy && e.hits % 3 == 0 || e.st == 'stagger' : true; if (poise && e.st != 'stagger') { e.st = 'hit'; e.tm = 0; e.an.once(heavy ? 'hit-knockback' : 'hit-chest', heavy ? 1.1 : .95, 0, 1, .05); } e.kb = e.t.boss ? .6 : heavy ? 5 : 2.6; e.kd = dir.clone(); return true;
}
function enemies(dt) {
  let atk = G.E.filter(e => e.st == 'attack').length; const pl = P.pos;
  for (let i = G.E.length - 1; i >= 0; i--) {
    const e = G.E[i], t = e.t; e.tm += dt; e.cd -= dt; e.u.flash.value = Math.max(0, e.u.flash.value - dt * 6); const tp = e.pal && pri && G.palHp > 0 && e.pos.distanceTo(pl) > 3.2 ? pri.root.position : pl; const dx = tp.x - e.pos.x, dz = tp.z - e.pos.z, d = Math.hypot(dx, dz), ty = Math.atan2(dx, dz); let mx = 0, mz = 0, w = { 'zombie-idle': 1 }, rate = {};
    if (e.kb > .05) { mx += e.kd.x * e.kb; mz += e.kd.z * e.kb; e.kb *= Math.exp(-7 * dt); }
    if (e.st == 'dead') { e.u.dis.value = clamp((e.tm - .75) / 1.3); if (e.tm > .7 && Math.random() < .5) spark.add({ x: e.pos.x + rnd(-.4, .4), y: e.pos.y + rnd(.1, .8), z: e.pos.z + rnd(-.4, .4), vx: rnd(-.3, .3), vy: rnd(.5, 1.8), vz: rnd(-.3, .3), life: 1.2, size: .05, r: 3, g: 1, b: .2 }); if (e.tm > 2.1) { e.root.visible = false; pool[e.type].push(e); G.E.splice(i, 1); continue; } }
    else if (e.st == 'rise') { e.u.dis.value = 1 - smooth(0, 1, e.tm); if (e.tm > 1.55) e.st = 'chase'; }
    else if (e.st == 'hit') { if (e.tm > (e.t.boss ? .5 : .42)) { e.st = 'chase'; e.cd = Math.max(e.cd, .25); } }
    else if (e.st == 'stagger') { w = { 'idle-hurt': 1 }; if (e.tm > 2.1) e.st = 'chase'; }
    else if (e.st == 'attack') {
      const pr = e.an.playing ? e.an.prog : 1; if (pr < t.hit * .75) { e.yaw += clamp(angDiff(e.yaw, ty), -4 * dt, 4 * dt); if (d > t.rng * .75) { mx += Math.sin(e.yaw) * 2.6; mz += Math.cos(e.yaw) * 2.6; } }
      if (!e.done && pr >= t.hit) { e.done = true; if (t.boss) { const q = V(e.pos.x + Math.sin(e.yaw) * 1.8, 0, e.pos.z + Math.cos(e.yaw) * 1.8); q.y = height(q.x, q.z); puff(q, 26, { r: .3, g: .24, b: .19, vy: 1.2, size: .7 }); sparks(q, 26, 6); sfx('slam'); G.shake = .5; } else sfx('swing', .7); if (d < t.rng + .35 && Math.abs(angDiff(e.yaw, ty)) < 1.1) tp === pl ? hurtP(t.dmg, e) : hurtPal(t.dmg * .55); }
      if (pr > .85 || !e.an.playing) { e.st = 'chase'; e.cd = rnd(...t.wait); }
    } else {
      e.yaw += clamp(angDiff(e.yaw, ty), -5 * dt, 5 * dt); const far = d > t.rng * .85; if (!P.dead && !G.lock || e.pal) {
        if (e.cd <= 0 && d < t.rng + .5 && atk < (t.boss ? 3 : 2)) { e.st = 'attack'; e.done = false; atk++; e.an.once(t.atk, t.as, 0, .9, .12); sfx('growl', t.boss ? 1 : .5); }
        else if (e.cd > 0 && d < 3.6 && !e.pal && !t.boss) { const a = ty + e.side * 1.45, b = d < 2.5 ? -.7 : .1; mx = Math.sin(a) * .9 + Math.sin(ty) * b; mz = Math.cos(a) * .9 + Math.cos(ty) * b; w = { 'zombie-walk': 1 }; if (Math.random() < dt * .4) e.side *= -1; }
        else if (far) { mx = Math.sin(ty) * t.sp; mz = Math.cos(ty) * t.sp; w = { [t.walk]: 1 }; rate = { [t.walk]: t.boss ? 1.1 : 1 }; }
      }
    }
    for (const o of G.E) if (o != e && !o.dead) { const ex = e.pos.x - o.pos.x, ez = e.pos.z - o.pos.z, q = Math.hypot(ex, ez), m = .5 * (t.sc + o.t.sc); if (q < m) { mx += ex / (q || .1) * (m - q) * 6; mz += ez / (q || .1) * (m - q) * 6; } }
    if (!e.dead && d < .62 * t.sc && e.st != 'rise') { mx -= dx / d * 3; mz -= dz / d * 3; }
    move(e.pos, mx * dt, mz * dt, .35 * t.sc); e.root.position.copy(e.pos); e.root.rotation.y = e.yaw; e.an.base(w, rate); e.an.update(dt);
    if (!e.dead && Math.random() < dt * 9) smoke.add({ x: e.pos.x + rnd(-.25, .25), y: e.pos.y + rnd(.2, 1.5) * t.sc, z: e.pos.z + rnd(-.25, .25), vy: rnd(.1, .5), life: 1.3, size: .22, grow: .35, r: .025, g: .02, b: .025, a: .42 });
  }
  const b = G.E.find(e => e.t.boss && !e.dead); ui.boss(b ? b.t.boss : null, b ? b.hp / b.max : 0);
}
function hurtP(d, e) {
  if (P.dead || P.inv > 0) return; const dir = V(P.pos.x - e.pos.x, 0, P.pos.z - e.pos.z).normalize(), fc = Math.abs(angDiff(P.yaw, Math.atan2(-dir.x, -dir.z))) < 1.25, sp = hero.shield.getWorldPosition(V());
  if (P.state == 'block' && fc) {
    if (P.blockT < .28) { sfx('parry'); sparks(sp, 34, 6, [4, 3, 1.6]); e.st = 'stagger'; e.tm = 0; e.an.once('hit-knockback', 1, 0, .9, .05); e.kb = 3; e.kd = dir.clone().negate(); hitStop(.38, .16); P.counter = 1.6; P.fury = Math.min(100, P.fury + 18); ui.tip('הדיפה מושלמת! מכת הנגד שלך כפולה', 1400); return; }
    P.st -= d * 1.5; sfx('block'); sparks(sp, 14, 4); P.kb = 2.4; P.kd = dir; G.shake = .15; if (P.st > 0) return; P.st = 0; P.state = 'stun'; P.tm = 0; hero.an.once('hit-knockback', 1, 0, .95, .06); return;
  }
  P.hp -= d; P.lastHit = 0; G.hurt = 1; G.shake = .32; sfx('hurt'); P.kb = d > 20 ? 6 : 3; P.kd = dir; sparks(V(P.pos.x, P.pos.y + 1.2, P.pos.z), 6, 2);
  if (P.hp <= 0) { P.hp = 0; P.dead = true; P.state = 'dead'; hero.an.once('death-b', 1, 0, .98, .1, true); hitStop(.9, .25); G.onDeath?.(); return; }
  if (P.state != 'heavy' || d > 20) { P.state = 'stun'; P.tm = 0; P.inv = .35; hero.an.once(d > 20 ? 'hit-knockback' : 'hit-chest', 1, 0, .95, .06); P.stun = d > 20 ? .65 : .34; }
}
function hurtPal(d) { if (G.palHp <= 0) return; G.palHp -= d; sfx('hurt'); puff(pri.root.position.clone().setY(pri.root.position.y + 1), 4); if (G.palHp <= 0) { P.dead = true; G.onDeath?.('תיאונואה נפלה'); } }

// ---------- player
const ATK = [{ n: 'sword-regular-a', s: .95, h: .58, e: .98, d: 14, l: 2.6 }, { n: 'sword-regular-b', s: 1, h: .36, e: .9, d: 15, l: 2.8 }, { n: 'sword-regular-c', s: 1.45, h: .42, e: .74, d: 27, l: 3.6, big: 1 }], HEAVY = { n: 'two-handed-overhead-slam', s: 1.35, h: .42, e: .78, d: 42, l: 2.2, big: 1, heavy: 1 };
const target = (r = 4.6, dir) => { let b = null, bs = 1e9; for (const e of G.E) if (!e.dead) { const d = e.pos.distanceTo(P.pos); if (d > r * (e.t.boss ? 1.3 : 1)) continue; const a = Math.abs(angDiff(dir ?? P.yaw, Math.atan2(e.pos.x - P.pos.x, e.pos.z - P.pos.z))), s = d + a * 1.1; if (s < bs) { bs = s; b = e; } } return b; };
function swing(a) { P.state = a.heavy ? 'heavy' : 'atk'; P.at = a; P.done = false; P.tm = 0; const il = Math.hypot(input.x, input.y), id = il > .3 ? C.yaw + Math.atan2(-input.x, -input.y) : P.yaw, t = target(4.8, id); P.ay = t ? Math.atan2(t.pos.x - P.pos.x, t.pos.z - P.pos.z) : id; P.at_t = t; hero.an.once(a.n, a.s, 0, a.e, .07); setTimeout(() => sfx(a.big ? 'heavy' : 'swing'), a.big ? 230 : 90); }
function strike(a) {
  const f = V(Math.sin(P.yaw), 0, Math.cos(P.yaw)); let n = 0; const mul = (P.counter > 0 ? 2 : 1); for (const e of G.E) { if (e.dead) continue; const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz); if (d > (a.big ? 2.7 : 2.25) + .35 * (e.t.sc - 1) * 2) continue; if (Math.abs(angDiff(P.yaw, Math.atan2(dx, dz))) > (a.big ? 1.25 : 1.1)) continue; if (hurtE(e, a.d * mul * rnd(.92, 1.1) * (e.st == 'stagger' ? 1.4 : 1), V(dx / d, 0, dz / d), a.big || mul > 1)) n++; }
  if (a.heavy) { const q = P.pos.clone().addScaledVector(f, 1.4); q.y = height(q.x, q.z); puff(q, 10); G.shake = Math.max(G.shake, .22); } if (n) { if (G.ts == 1) hitStop(a.big ? .10 : .055, .04); G.shake = Math.max(G.shake, a.big ? .24 : .11); }
}
function fury() {
  P.fury = 0; P.state = 'heavy'; P.at = { ...HEAVY, fury: 1, h: .42 }; P.done = false; P.tm = 0; P.ay = P.yaw; P.inv = 1.4; hero.an.once('jump-attack', 1.7, .05, .8, .08); P.at.h = .42; sfx('fury'); hitStop(.25, .35);
}
function boom() { const y = height(P.pos.x, P.pos.z); sfx('slam'); G.shake = .7; G.flash = 1; for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283, s = rnd(6, 10); spark.add({ x: P.pos.x, y: y + .25, z: P.pos.z, vx: Math.sin(a) * s, vy: rnd(.2, 2.4), vz: Math.cos(a) * s, life: rnd(.4, .9), size: rnd(.12, .4), grow: -.2, r: 3.4, g: 1.1, b: .2, drag: 2.4 }); } puff(P.pos, 24, { size: .7 }); for (const e of [...G.E]) { const d = e.pos.distanceTo(P.pos); if (!e.dead && d < 6.2) hurtE(e, 58, e.pos.clone().sub(P.pos).setY(0).normalize(), true); } }
function player(dt) {
  const an = hero.an, il = Math.min(1, Math.hypot(input.x, input.y)), dir = C.yaw + Math.atan2(-input.x, -input.y); let mx = 0, mz = 0, w = { [P.armed ? 'idle-sword' : 'idle-hurt']: 1 }, rate = {}; const free = !G.lock && !P.dead;
  P.tm += dt; P.inv -= dt; P.lastHit += dt; P.counter = (P.counter || 0) - dt; P.blockT += dt; if (P.state != 'block' && P.state != 'roll') P.st = Math.min(100, P.st + dt * (P.state == 'free' ? 26 : 9));
  if (!G.E.length && P.lastHit > 4 && !P.dead) P.hp = Math.min(100, P.hp + dt * 7);
  if (P.kb > .05) { mx += P.kd.x * P.kb; mz += P.kd.z * P.kb; P.kb *= Math.exp(-7 * dt); }
  const can = free && (P.state == 'free' || P.state == 'block'), chain = free && P.state == 'atk' && P.done && an.prog > P.at.h + .12;
  if (can || chain) {
    if (P.st > 12 && take('roll')) { P.state = 'roll'; P.tm = 0; P.st -= 20; P.inv = .5; P.ry = il > .2 ? dir : P.yaw + (G.E.length ? Math.PI : 0); if (il <= .2 && !G.E.length) P.ry = P.yaw; P.yaw = P.ry; an.once('roll', 2.3, .06, .7, .06); sfx('roll'); puff(P.pos, 5); }
    else if (P.armed && P.hasFury && P.fury >= 100 && take('fury')) fury();
    else if (P.armed && P.st > 16 && take('heavy')) { P.st -= 18; swing(HEAVY); }
    else if (P.armed && take('atk')) { P.combo = chain || P.tm < .35 && P.wasAtk ? (P.combo + 1) % 3 : 0; swing(ATK[P.combo]); }
  }
  if (P.state == 'free' || P.state == 'block') {
    P.wasAtk &&= P.tm < .4; const bl = free && P.armed && input.block && P.st > 1; if (bl && P.state != 'block') { P.state = 'block'; P.blockT = 0; } if (!bl && P.state == 'block') P.state = 'free';
    const sp = P.state == 'block' ? 1.7 : il > .92 ? 5.3 : il > .5 ? 3.4 : 1.6, tg = P.state == 'block' ? target(7) : null; if (free && il > .12) { P.speed = damp(P.speed, sp, 9, dt); const k = angDiff(P.yaw, tg ? Math.atan2(tg.pos.x - P.pos.x, tg.pos.z - P.pos.z) : dir); P.yaw += k * (1 - Math.exp(-11 * dt)); const md = tg ? dir : P.yaw; mx += Math.sin(md) * P.speed; mz += Math.cos(md) * P.speed; } else { P.speed = damp(P.speed, 0, 12, dt); if (tg) P.yaw += angDiff(P.yaw, Math.atan2(tg.pos.x - P.pos.x, tg.pos.z - P.pos.z)) * (1 - Math.exp(-10 * dt)); }
    const s = P.speed; if (s > .25) { const r = smooth(1.9, 3.3, s), f = smooth(3.8, 5.1, s); w = { walk: (1 - r), jog: r * (1 - f), sprint: f }; rate = { walk: s / 1.25, jog: s / 3.3, sprint: s / 5.6 }; P.step += dt * (s > 3.6 ? 3 : s > 2 ? 2.6 : 1.8); if (P.step > 1) { P.step = 0; sfx('step', s / 4); if (s > 3) puff(P.pos, 1, { a: .22, size: .16 }); } }
  } else if (P.state == 'atk' || P.state == 'heavy') {
    const a = P.at, pr = an.playing ? an.prog : 1; P.yaw += angDiff(P.yaw, P.ay) * (1 - Math.exp(-14 * dt)); const t = P.at_t, far = !t || t.pos.distanceTo(P.pos) > 1.35 * t.t.sc; if (pr < a.h + .05 && pr > .06 && far && !a.fury) { mx += Math.sin(P.yaw) * a.l; mz += Math.cos(P.yaw) * a.l; }
    if (!P.done && pr >= a.h) { P.done = true; a.fury ? boom() : strike(a); } if (pr >= a.e - .03 || !an.playing) { P.state = 'free'; P.tm = 0; P.wasAtk = true; an.stop(.2); }
  } else if (P.state == 'roll') { const k = P.tm < .5 ? 7.4 * (1 - P.tm * .9) : 2; mx += Math.sin(P.ry) * k; mz += Math.cos(P.ry) * k; if (P.tm > .53) { P.state = 'free'; an.stop(.16); P.speed = il * 3; } }
  else if (P.state == 'stun') { if (P.tm > (P.stun || .4)) P.state = 'free'; }
  an.up = damp(an.up, P.state == 'block' ? 1 : 0, 16, dt); if (!P.dead || P.kb > .05) move(P.pos, mx * dt, mz * dt, .34); hero.root.position.copy(P.pos); hero.root.rotation.y = P.yaw; an.base(w, rate); an.update(dt); P.mv = V(mx, 0, mz);
}

// ---------- camera
function camera(dt) {
  if (C.cine) { C.cine(dt); cam.position.copy(C.pos); cam.lookAt(C.look); } else {
    C.yaw -= input.cx; C.pitch = clamp(C.pitch + input.cy, -.28, .85); const idle = performance.now() - input.look > 900; const foe = !G.lock && target(9, C.yaw);
    if (idle && foe && !P.dead) { C.yaw += angDiff(C.yaw, Math.atan2(foe.pos.x - P.pos.x, foe.pos.z - P.pos.z)) * (1 - Math.exp(-1.7 * dt)); C.pitch = damp(C.pitch, .24, 1.5, dt); } else if (idle && P.speed > 1 && P.state == 'free' && input.touch) { const a = angDiff(C.yaw, P.yaw); if (Math.abs(a) < 2.3) C.yaw += a * (1 - Math.exp(-1.1 * dt)); C.pitch = damp(C.pitch, .17, .8, dt); }
    const boss = G.E.some(e => e.t.boss), want = (cam.aspect < 1 ? 4.5 : 3.7) + (foe ? .5 : 0) + (boss ? .8 : 0); const s = V(Math.cos(C.yaw), 0, -Math.sin(C.yaw)), t = V(P.pos.x, P.pos.y + 1.5, P.pos.z).addScaledVector(s, cam.aspect < 1 ? -.18 : -.42), b = V(-Math.sin(C.yaw) * Math.cos(C.pitch), Math.sin(C.pitch), -Math.cos(C.yaw) * Math.cos(C.pitch)); let d = want;
    for (let q = .5; q <= want; q += .25) { const x = t.x + b.x * q, y = t.y + b.y * q, z = t.z + b.z * q; let hit = y < height(x, z) + .22; near(x, z, c => { if (c.r > .45 && Math.hypot(x - c.x, z - c.z) < c.r + .12 && y < height(c.x, c.z) + (c.h || Math.max(2.4, c.r * 1.5))) hit = true; }); if (hit) { d = Math.max(.7, q - .3); break; } }
    C.dist = d < C.dist ? damp(C.dist, d, 18, dt) : damp(C.dist, d, 2.6, dt); const p = t.clone().addScaledVector(b, C.dist); C.pos.lerp(p, G.snap ? 1 : 1 - Math.exp(-22 * dt)); G.snap = false; p.copy(C.pos); p.y = Math.max(p.y, height(p.x, p.z) + .2); C.look.copy(t).addScaledVector(b, -4); cam.position.copy(p); cam.lookAt(C.look);
  } input.cx = input.cy = 0; G.shake = Math.max(0, G.shake - dt * 1.3); if (G.shake > 0) { const a = G.shake ** 1.5 * .16, t = time.value * 38; cam.position.x += Math.sin(t) * a; cam.position.y += Math.sin(t * 1.3 + 2) * a; cam.rotation.z += Math.sin(t * .9) * a * .15; } cam.updateMatrixWorld();
}

// ---------- frame
const wind = V(), tip = V(), bas = V();
function step(rdt) {
  if (G.slow > 0) { G.slow -= rdt; if (G.slow <= 0) G.ts = 1; } const dt = rdt * G.ts; time.value += dt; G.hurt = Math.max(P.hp < 28 && !P.dead ? .35 + .15 * Math.sin(time.value * 5) : 0, G.hurt - rdt * 1.8); G.fade = G.fade < G.fadeTo ? Math.min(G.fadeTo, G.fade + rdt * 1.3) : Math.max(G.fadeTo, G.fade - rdt * .8);
  player(dt); enemies(dt); if (pri) { pri.an.update(dt); const p = pri.root.position; if (pri.face) { pri.root.rotation.y += angDiff(pri.root.rotation.y, Math.atan2(P.pos.x - p.x, P.pos.z - p.z)) * (1 - Math.exp(-3 * dt)); } }
  camera(rdt); scene.updateMatrixWorld(); wind.set(1.5, .1, 1.1).multiplyScalar(1 + .6 * Math.sin(time.value * .6)); if (P.mv) wind.addScaledVector(P.mv, -.55);
  hero.cloak.update(dt, wind); hero.skirt.update(dt, wind); if (pri?.root.visible) { const v = pri.root.position.distanceTo(cam.position) < 30; pri.cloths.forEach(c => { c.m.visible = v; if (v) c.update(dt, V(1.2, 0, .9)); }); } else pri?.cloths.forEach(c => c.m.visible = false);
  if (P.armed) { bas.set(0, .22, 0); tip.set(0, .76, 0); hero.sword.localToWorld(bas); hero.sword.localToWorld(tip); const pr = hero.an.prog; trail.update(bas, tip, (P.state == 'atk' || P.state == 'heavy') && pr > P.at.h - .28 && pr < P.at.h + .2, dt); hero.sword.blade.emissiveIntensity = damp(hero.sword.blade.emissiveIntensity, P.hasFury && P.fury >= 100 ? .9 : P.counter > 0 ? .5 : 0, 5, dt); if (P.hasFury && P.fury >= 100 && Math.random() < .3) spark.add({ x: lerp(bas.x, tip.x, Math.random()), y: lerp(bas.y, tip.y, Math.random()), z: lerp(bas.z, tip.z, Math.random()), vy: .5, life: .5, size: .04, r: 3, g: 1, b: .2 }); }
  // fires
  const c = P.pos; const nf = fires.map(f => ({ f, d: Math.hypot(f.x - c.x, f.z - c.z) })).sort((a, b) => a.d - b.d); lamps.forEach((l, i) => { const { f, d } = nf[i]; l.position.set(f.x, f.y + .8 * f.s, f.z); l.intensity = (f.big ? 34 : 15) * f.s * (.82 + .18 * Math.sin(time.value * 11 + i * 3) * Math.sin(time.value * 7.3)) * clamp((26 - d) / 8); });
  for (const { f, d } of nf) { if (d > 34) break; if (Math.random() < dt * (f.big ? 9 : 4)) spark.add({ x: f.x + rnd(-.4, .4) * f.s, y: f.y + f.s, z: f.z + rnd(-.4, .4) * f.s, vx: rnd(.1, .9), vy: rnd(.7, 2), vz: rnd(0, .8), life: rnd(1, 2.6), size: rnd(.02, .05), r: 3.5, g: 1.2, b: .25, drag: .3 }); if (f.big && Math.random() < dt * 5) smoke.add({ x: f.x, y: f.y + 2 * f.s, z: f.z, vx: rnd(.4, 1), vy: rnd(1, 1.8), vz: rnd(.2, .7), life: rnd(3, 5), size: .8, grow: .8, r: .05, g: .04, b: .04, a: .34 }); }
  if (Math.random() < dt * 8) spark.add({ x: c.x + rnd(-9, 9), y: c.y + rnd(.3, 3), z: c.z + rnd(-9, 9), vx: rnd(.1, .5), vy: rnd(-.05, .15), vz: rnd(.05, .4), life: rnd(3, 6), size: .016, r: 1.5, g: .9, b: .45 });
  smoke.update(dt); spark.update(dt); grassPush.value.copy(P.pos); G.tick?.(dt); snd.setAmb(smooth(6, 0, P.pos.y), clamp(1 - nf[0].d / 12));
  sun.target.position.copy(P.pos); const tx = 52 / Q.shadow; sun.target.position.x = Math.round(P.pos.x / tx / 4) * tx * 4 + Math.sin(C.yaw) * 0; sun.target.position.z = Math.round(P.pos.z / tx / 4) * tx * 4; sun.position.copy(sun.target.position).addScaledVector(SUN, 90); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  if (altar?.visible) altar.rotation.y = .4; hud();
}
function hud() {
  ui.bars(P.hp / 100, P.st / 100, P.fury / 100, P.hasFury); ui.pal(G.palHp != null ? G.palHp / 100 : null); const m = G.goalPos; if (!m || G.lock) return ui.mark(null); const v = V(m.x, (m.y ?? height(m.x, m.z)) + 2.1, m.z), d = Math.hypot(m.x - P.pos.x, m.z - P.pos.z); if (d < 3) return ui.mark(null); v.project(cam); const W = innerWidth, H = innerHeight; let x = v.x, y = v.y; if (v.z > 1) { x = -x; y = -1; const k = Math.max(Math.abs(x), .01); x = x / k; } ui.mark(clamp((x * .5 + .5) * W, 34, W - 34), clamp((.5 - y * .5) * H, 74, H - 90), Math.round(d));
}
function render() { const u = post.fin.uniforms; u.hurt.value = G.hurt; u.fade.value = G.fade; smoke.m.uniforms.h.value = spark.m.uniforms.h.value = post.h * 1.0; renderer.info.reset(); post.render(scene, cam, time.value); }
G.step = step; G.render = render; let last = 0, acc = 0, cnt = 0;
function loop(t) { requestAnimationFrame(loop); const r = Math.min(.05, (t - last) / 1000 || .016); last = t; if (G.stop) return; if (!G.paused) step(r); else if (G.mode != 'menu') return; render(); if (document.hidden) return; acc += r; if (++cnt >= 45) { const ms = acc / cnt * 1000; acc = cnt = 0; const o = scale; if (ms > 27) scale = Math.max(.5, scale - .12); else if (ms < 17.6) scale = Math.min(1, scale + .06); if (Math.abs(o - scale) > .01) resize(); } }

// ---------- story
let run = 0; class Stop extends Error { } const until = (f, id = run) => new Promise((r, j) => { const c = () => { if (id != run) return j(new Stop()); if (!G.paused && f()) r(); else setTimeout(c, 60); }; c(); }); const wait = s => { const t = time.value; return until(() => time.value > t + s); };
const say = async (l, o) => { const id = run; G.lock = true; ui.hud(false); const r = await ui.say(l, o); if (id != run) throw new Stop(); G.lock = false; ui.hud(true); return r; };
const goal = (a, b, p, more) => { ui.goal(a, b); G.goalPos = p || null; G.more = more || (p ? 'עקוב אחרי המעוין המוזהב. המספר שלידו הוא המרחק במטרים.' : 'הישאר בתנועה, חסום ממש לפני הפגיעה, ותן מכת נגד.'); }, clear = () => until(() => !G.E.some(e => !e.dead)), dist = p => Math.hypot(P.pos.x - p.x, P.pos.z - p.z), use = async (p, r, t) => { G.tick = () => ui.use(dist(p) < r && !G.lock ? t : null); await until(() => dist(p) < r && take('use')); G.tick = null; ui.use(null); };
function ring(c, n, r) { const o = [], a0 = Math.random() * 6; for (let i = 0; i < n; i++) for (let k = 0; k < 12; k++) { const a = a0 + i / n * 6.28 + k * .4, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; let ok = height(x, z) > .3 && slope(x, z) < .6; near(x, z, q => { if (Math.hypot(x - q.x, z - q.z) < q.r + .6) ok = false; }); if (ok) { o.push([x, z]); break; } } return o; }
const wave = (c, l, r = 6) => { const s = ring(c, l.length, r); l.forEach((t, i) => { const p = s[i] || [c.x + i, c.z + r]; setTimeout(() => { if (!P.dead) spawn(t.replace('*', ''), p[0], p[1], { pal: t.includes('*') }); }, i * 350); }); return wait(.35 * l.length + .6); };
function reset(x, z, yaw) { clearE(); Object.assign(P, { hp: 100, st: 100, dead: false, state: 'free', kb: 0, inv: 0, speed: 0 }); P.pos.set(x, height(x, z), z); P.yaw = C.yaw = yaw; C.pitch = .16; hero.an.one = null; hero.cloak.reset = hero.skirt.reset = true; G.snap = true; C.cine = null; G.tick = null; ui.use(null); ui.tip(null); G.ts = 1; G.hurt = 0; }
const arm = v => { P.armed = v; hero.sword.visible = hero.shield.visible = v; altar.visible = !v; ui.armed(v); };
G.onDeath = async (why) => { const id = run; snd.setTense(false); ui.banner(why || 'נפלת', 'אבל המוות כבר לא מכיר אותך', 2600); setTimeout(() => { if (id != run) return; G.fadeTo = 1; setTimeout(() => { if (id == run) play(+store.get('cp') || 0); }, 1100); }, 2000); };
const NAR = 'המספר', ME = 'חסר השם', TH = 'תיאונואה', KEY = (a, b) => input.touch ? a : b;

async function chapter1() {
  G.palHp = null; pri.root.visible = false; P.hasFury = false; P.fury = 0; arm(false); reset(3.2, 86, Math.PI + .25); G.lock = true; ui.hud(false); hero.an.once('laytoidle', 0, 0, 1, .01, true); hero.an.one.w = 1;
  let a = 0; C.cine = dt => { a += dt; const r = 3.4 - Math.min(a, 12) * .07, t = .5 + a * .045; C.pos.set(P.pos.x + Math.sin(t) * r, height(P.pos.x + Math.sin(t) * r, P.pos.z + Math.cos(t) * r) + .75 + a * .03, P.pos.z + Math.cos(t) * r); C.look.set(P.pos.x, P.pos.y + .35, P.pos.z); }; G.fadeTo = 0; await wait(2.2);
  await say([[NAR, 'הים פולט אל החוף את מה שאין לו שם.'], [ME, 'מלח. אפר. ואף זיכרון אחד.'], [ME, 'מי אני?']]); G.lock = true; ui.hud(false); hero.an.one.speed = .62; hero.an.one.hold = false; await wait(2.3); C.cine = null; G.lock = false; ui.hud(true); C.yaw = Math.PI; input.look = performance.now(); ui.banner('החוף', 'משימה ראשונה'); 
  goal('החוף', 'לך אל האור שבין העמודים', { x: 0, z: 67 }); ui.tip(KEY('ג׳ויסטיק בצד שמאל להליכה. גרור בצד ימין כדי להסתכל', 'WASD להליכה. לחץ על המסך כדי להסתכל עם העכבר'), 7000); await until(() => dist(SHRINE) < 8); goal('החוף', 'קח את החרב מהמזבח', { x: 0, z: 65.4 }); await use(SHRINE, 2.4, 'קח את החרב');
  G.lock = true; ui.hud(false); P.yaw = Math.atan2(-P.pos.x, SHRINE.z - P.pos.z); hero.an.once('interact', 1.3, 0, .9); await wait(.8); sfx('gain'); sparks(V(0, 4.3, 64), 60, 3); G.shake = .3; await wait(.3); arm(true); await wait(.9);
  await say([[NAR, 'הלהב חם, כאילו מישהו רק עכשיו הניח אותו.'], ['לחש', 'הוא... חזר?'], ['לחש', 'אל תיתנו לו לזכור.']]); snd.setTense(true); goal('החוף', 'הבס את הצללים'); ui.tip(KEY('החרב: מכה מהירה. לחץ שלוש פעמים לרצף', 'לחיצת עכבר או J: מכה מהירה. שלוש ברצף'), 7000); await wave(SHRINE, ['shade'], 4.6); await clear();
  ui.tip(KEY('החזק את המגן כדי לחסום. חסימה ממש לפני הפגיעה הודפת את האויב', 'Shift או לחצן ימני: חסימה. ממש לפני הפגיעה: הדיפה'), 8000); await wave(SHRINE, ['shade', 'husk'], 5); await clear();
  ui.tip(KEY('החץ העגול: גלגול. החץ למטה: מכה כבדה', 'רווח: גלגול. Q: מכה כבדה'), 7000); await wave(SHRINE, ['runner', 'shade', 'runner'], 5.5); await clear(); snd.setTense(false); await wait(1.4);
  await say([[NAR, 'כשהצל האחרון נשרף, משהו בתוכך ניצת.'], [ME, 'אש. החזקתי אותה פעם בידיים. זה הזיכרון הראשון שלי.']]); P.hasFury = true; P.fury = 100; sfx('gain'); sparks(V(P.pos.x, P.pos.y + 1, P.pos.z), 70, 4); ui.banner('אש הזיכרון', 'יכולת חדשה'); ui.tip(KEY('כשפס האש מלא, לחץ על הלהבה כדי לשרוף את כל מי שסביבך', 'כשפס האש מלא, לחץ F כדי לשרוף את כל מי שסביבך'), 8000); store.set('cp', 1);
}
async function chapter2(fresh) {
  if (!fresh) { arm(true); P.hasFury = true; P.fury = 100; reset(-2, 58, Math.PI + .5); G.lock = false; ui.hud(true); G.fadeTo = 0; ui.banner('הכפר השרוף', 'משימה שנייה'); } G.palHp = null; pri.root.visible = true; pri.root.position.set(1.9, height(1.9, 13), 13); pri.root.rotation.y = 0; pri.face = false; pri.cloths.forEach(c => c.reset = true); pri.an.one = null; pri.an.base({ pray: 1 });
  goal('הכפר השרוף', 'עקוב אחרי העשן אל הכפר', { x: 0, z: 27 }); await until(() => P.pos.z < 47); if (fresh) ui.banner('הכפר השרוף', 'משימה שנייה'); snd.setTense(true); await wave({ x: P.pos.x, z: P.pos.z - 4 }, ['husk', 'runner'], 4.5); await clear(); snd.setTense(false);
  await until(() => P.pos.z < 25); goal('הכפר השרוף', 'דבר עם האישה ליד האש', { x: 1.9, z: 13 }); await use(pri.root.position, 2.8, 'דבר'); pri.face = true; pri.an.base({ 'idle-talking': 1 }); P.yaw = Math.atan2(pri.root.position.x - P.pos.x, pri.root.position.z - P.pos.z); talkCam();
  const c = await say([[TH, 'עצור. צעד אחד נוסף והאש תבלע אותך.'], [TH, 'רגע. הגלימה הזאת. חשבתי שלא אראה אותה שוב.']], ['את מכירה אותי?', 'מה קרה כאן?']);
  await say(c == 0 ? [[TH, 'אני תיאונואה, הכוהנת האחרונה של אתנה. ואותך? אני מכירה את מה שהיית.'], [TH, 'את השם אסור לי לומר. מי שיאמר אותו, הם ישמעו.']] : [[TH, 'שער השאול נפתח. הצללים עלו ממנו בלילה אחד, ועד הבוקר לא נשאר כפר.'], [TH, 'מישהו פתח אותו. מבפנים.']]); C.cine = talkCam(1);
  await say([[TH, 'כל עוד האש הקדושה בוערת, הם לא יוכלו לעבור למקדש. הם באים לכבות אותה.'], [ME, 'שיבואו.']]); C.cine = null; G.snap = true; G.palHp = 100; pri.face = false; pri.an.base({ pray: 1 }); snd.setTense(true); const F = { x: 1, z: 13 };
  goal('הכפר השרוף', 'הגן על תיאונואה: גל 1 מתוך 3'); await wave(F, ['shade', 'husk*', 'shade'], 9); await clear(); goal('הכפר השרוף', 'הגן על תיאונואה: גל 2 מתוך 3'); P.hp = Math.min(100, P.hp + 30); await wait(1.5); await wave(F, ['runner', 'runner*', 'husk', 'shade'], 9); await clear();
  goal('הכפר השרוף', 'הגן על תיאונואה: גל 3 מתוך 3'); P.hp = Math.min(100, P.hp + 45); await wait(1.6); G.shake = .8; sfx('slam'); ui.banner('שומר הסף', 'הוא נשלח להחזיר אותך', 2600); ui.tip('הדוף את המכה שלו בזמן, או התגלגל הצידה', 5000); await wave(F, ['brute', 'shade*'], 8.5); await until(() => !G.E.some(e => e.t.boss && !e.dead)); for (const e of G.E) if (!e.dead) hurtE(e, 999, V(0, 0, 1), true); await clear(); snd.setTense(false); await wait(2);
  goal('הכפר השרוף', 'חזור אל תיאונואה', { x: 1.9, z: 13 }); pri.face = true; pri.an.base({ 'idle-talking': 1 }); G.palHp = null; await use(pri.root.position, 2.8, 'דבר'); P.yaw = Math.atan2(pri.root.position.x - P.pos.x, pri.root.position.z - P.pos.z); talkCam();
  await say([[TH, 'שומר הסף כרע לפניך לפני שנשרף. ראית?'], [ME, 'ראיתי. שומרים כורעים רק בפני אדוניהם.'], [TH, 'אז תשמע את האמת, גם אם לא תסלח לי. מי שפתח את השער לבש את הגלימה שלך.'], [TH, 'לך למקדש. אתנה שומרת שם על מה שנשאר מהשם שלך.']]); C.cine = null; G.snap = true; store.set('cp', 2); await chapterEnd();
}
async function chapterEnd() { goal('המקדש', 'עלה אל מקדש אתנה', { x: 0, z: -56 }); await until(() => P.pos.z < -53); G.lock = true; ui.hud(false); let a = 0; C.cine = dt => { a += dt; C.pos.set(P.pos.x - 2 + a * .15, P.pos.y + 1.2 + a * .35, P.pos.z + 4.5 + a * .3); C.look.set(0, 23, -74); }; await wait(2.5); await say([[NAR, 'דלתות הארד סגורות. מאחוריהן, שלוש להבות מחכות למי שיזכור איך להדליק אותן.']]); C.cine = null; G.snap = true; ui.banner('סוף הפרק הראשון', 'המשך יבוא: מקדש אתנה', 6000); goal('סוף הפרק הראשון', 'השלמת את כל המשימות', null, 'המשימה בתוך המקדש עוד לא נבנתה, ולכן הדלתות סגורות. בינתיים אפשר להסתובב באי, או להתחיל מחדש ממסך ההשהיה.'); }
function talkCam() { const p = pri.root.position, m = V().addVectors(P.pos, p).multiplyScalar(.5), d = V().subVectors(p, P.pos).setY(0).normalize(), s = V(-d.z, 0, d.x); C.cine = () => { C.pos.set(P.pos.x - d.x * 1.0 + s.x * .85, P.pos.y + 1.75, P.pos.z - d.z * 1.0 + s.z * .85); C.look.set(p.x, p.y + 1.35, p.z); }; return C.cine; }
async function play(cp) {
  run++; const d = $('#dlg'); d.hidden = true; G.mode = 'play'; G.paused = false; $('#menu').hidden = true; G.fade = 1; C.cine = null; G.goalPos = null; snd.setTense(false); $('#ban').style.opacity = 0;
  try { if (cp >= 2) { arm(true); P.hasFury = true; reset(0, -14, Math.PI); pri.root.visible = false; G.palHp = null; G.lock = false; ui.hud(true); G.fadeTo = 0; await chapterEnd(); } else if (cp == 1) await chapter2(false); else { await chapter1(); await chapter2(true); } } catch (e) { if (!(e instanceof Stop)) throw e; }
}
G.play = play;
function menu(first) { G.paused = true; $('#menu').hidden = false; ui.hud(false); if (document.pointerLockElement) document.exitPointerLock(); const cp = +store.get('cp') || 0; $('#mGo').textContent = first ? 'התחל' : 'חזור למשחק'; $('#mCo').hidden = first ? !cp : false; $('#mCo').textContent = first ? 'המשך מהשמירה' : 'התחל מחדש'; $('#how').textContent = KEY('הכי נוח לשחק כשהטלפון לרוחב.', 'WASD תנועה, עכבר מצלמה, J או לחיצה למכה, Q מכבה, Shift חסימה, רווח גלגול, F אש'.replace('מכבה', 'מכה כבדה')); if (!first) snd.suspend(true); }
const help = () => { if (G.mode != 'play' || G.paused) return; G.paused = true; ui.hud(false); if (document.pointerLockElement) document.exitPointerLock(); snd.suspend(true); ui.help(G.more, P); };
const pauseT = () => { if (G.mode != 'play') return; if (G.paused) back(); else menu(false); }, back = () => { $('#menu').hidden = $('#help').hidden = true; G.paused = false; ui.hud(!G.lock); snd.suspend(false); };
function hooks() {
  initInput($('#cv'), pauseT); $('#pause').onclick = pauseT; $('#ask').onclick = $('#goal').onclick = help; $('#hX').onclick = back; addEventListener('keydown', e => { if (e.code == 'KeyH' && !e.repeat) $('#help').hidden ? help() : back(); }); const full = () => { try { document.documentElement.requestFullscreen?.()?.then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); } catch { } };
  $('#mGo').onclick = () => { snd.start(); if (G.mode == 'play') return back(); if (input.touch) full(); store.set('cp', 0); play(0); }; $('#mCo').onclick = () => { snd.start(); if (G.mode == 'play') { store.set('cp', 0); play(0); } else { if (input.touch) full(); play(+store.get('cp') || 0); } };
  document.querySelectorAll('#mQ [data-q]').forEach(b => { b.classList.toggle('on', b.dataset.q == qn); b.onclick = () => { if (b.dataset.q == qn) return; store.set('q', b.dataset.q); location.reload(); }; }); const s = $('#mS'), up = () => { s.textContent = snd.isOn() ? 'צליל פועל' : 'צליל כבוי'; }; snd.setOn(store.get('snd') != '0'); up(); s.onclick = () => { snd.setOn(!snd.isOn()); store.set('snd', snd.isOn() ? 1 : 0); up(); };
  addEventListener('visibilitychange', () => { if (document.hidden && G.mode == 'play' && !G.paused) menu(false); });
}
async function boot() {
  let n = 0; const tot = 20, tk = () => $('#load i').style.width = Math.min(100, ++n / tot * 100) + '%'; manager.onProgress = tk; const ready = new Promise(r => manager.onLoad = r);
  for (const k of ['sand', 'grass', 'rock']) { loadTex(k + '_c', k + '_c.jpg', true); loadTex(k + '_n', k + '_n.jpg'); } loadTex('dirt_c', 'dirt_c.jpg', true); loadTex('water_n', 'water_n.jpg'); for (const k of ['', '-03', '-04', '-05']) loadTex('shade' + k, 'shade' + k + '.png', true).flipY = false;
  const L = new GLTFLoader(), ld = async f => { const g = await L.loadAsync('assets/' + f + '.glb'); tk(); return g; }; const [hg, fg, ...sg] = await Promise.all([ld('hero'), ld('female'), ...['', '-03', '-04', '-05'].map(k => ld('shade' + k)), ready]); ['', '-03', '-04', '-05'].forEach((k, i) => { src[k] = sg[i]; src[k].map = tex['shade' + k]; });
  await new Promise(r => setTimeout(r, 30)); const sky = buildSky(renderer, scene); world = buildWorld(scene, sky, Q); makeFires(scene, fires); buildGrid(); smoke = new Particles(scene, 420, false); spark = new Particles(scene, 700, true); trail = new Trail(scene); clips = makeClips(hg); hero = G.hero = makeHero(scene, hg, clips); pri = G.pri = makePriestess(scene, fg, clips); pri.root.visible = false;
  altar = new T.Group(); const s = makeSword(); s.position.set(0, 4.55, 0); s.rotation.x = Math.PI; altar.add(s); altar.position.set(SHRINE.x, 0, SHRINE.z); scene.add(altar); const glow = new T.PointLight(0xffc070, 5, 6); glow.position.y = 4.6; altar.add(glow); s.blade.emissiveIntensity = .25;
  resize(); hooks(); arm(true); reset(-1, 73, Math.PI); hero.an.base({ 'idle-sword': 1 }); C.cine = () => { C.pos.set(P.pos.x + (cam.aspect < 1 ? .2 : 1.5) + Math.sin(performance.now() / 6000) * .25, P.pos.y + 1.35, P.pos.z + (cam.aspect < 1 ? 4.6 : 3.4)); C.look.set(P.pos.x + (cam.aspect < 1 ? 0 : 1.1), P.pos.y + (cam.aspect < 1 ? .9 : 1.35), P.pos.z - 3); }; G.lock = true;
  for (let i = 0; i < 45; i++) step(1 / 60); // warm up pooled enemies so the first fight does not hitch
  const w = ['shade', 'runner', 'husk', 'brute'].map(t => spawn(t, P.pos.x, P.pos.z - 6)); step(1 / 60); renderer.compile(scene, cam); clearE(); smoke.p.forEach(p => p.l = 0); spark.p.forEach(p => p.l = 0); step(1 / 60); render(); G.mode = 'menu'; menu(true); $('#load').style.opacity = 0; setTimeout(() => $('#load').hidden = true, 900); G.fadeTo = 0; G.ready = true;
  const idle = () => { if (G.mode == 'menu' && !G.stop) step(1 / 60); if (G.mode == 'menu') requestAnimationFrame(idle); }; idle(); requestAnimationFrame(loop);
}
boot().catch(e => { $('#load span').textContent = 'הטעינה נכשלה. ודא שהדפדפן תומך ב־WebGL 2 ונסה שוב.'; console.error(e); });
