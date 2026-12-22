// Characters: warrior with simulated cloak, priestess, shades. Weapons, cloth, animation control.
import * as T from 'three';
import * as SK from 'three/addons/utils/SkeletonUtils.js';
import { fbm, clamp, tex, time, SUNV, stoneMat } from './common.js';
import { height } from './world.js';
const V = (x, y, z) => new T.Vector3(x, y, z);

function weaveTex() {
  const n = 256, d = new Uint8Array(n * n * 4); const h = (x, y) => { const a = Math.sin(x * Math.PI / 2) * .5 + .5, b = Math.sin(y * Math.PI / 2) * .5 + .5; return ((x >> 1) + (y >> 1) & 1 ? a : b) * .7 + fbm(x * .06, y * .06, 2) * 1.6; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d.set([128 + (h(x, y) - h(x + 1, y)) * 90, 128 + (h(x, y) - h(x, y + 1)) * 90, 235, 255], (y * n + x) * 4);
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
let weave; const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
export function clothMat(color, map, o = {}) {
  weave ||= weaveTex(); const m = new T.MeshStandardMaterial({ color, map: map || null, roughness: .92, side: T.DoubleSide, alphaTest: map ? .5 : 0, normalMap: weave, normalScale: new T.Vector2(.55, .55), ...o }); 
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_NORMALMAP\nvNormalMapUv=uv*vec2(7.,9.);\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `{ vec3 vv=normalize(vViewPosition); float rim=pow(1.-abs(dot(vv,normal)),3.); vec3 sd=normalize((viewMatrix*vec4(${SUNV},0.)).xyz); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.3,.75,.4)*(rim*.5+pow(max(dot(-vv,sd),0.),3.)*.8); }`); };
  return m;
}

export class Cloth {
  // pins: [{bone, p(local Vector3)}], rows, dl: row length, flare(j,i)->width scale, closed ring, caps: [{a,b,ra,rb}] bones
  constructor(scene, { pins, rows, dl, flare, closed, caps, mat, stiff = 0 }) {
    this.pins = pins; this.C = pins.length; this.R = rows; this.dl = dl; this.closed = closed; this.caps = caps; this.stiff = stiff; const n = this.C * rows; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.reset = true;
    this.w = []; const q = pins.map(p => p.p.clone().applyMatrix4(p.bone.matrixWorld)); for (let j = 0; j < rows; j++) for (let i = 0; i < this.C; i++) this.w.push(q[i].distanceTo(q[(i + 1) % this.C]) * flare(j / (rows - 1), i));
    const vc = this.C + (closed ? 1 : 0), g = this.g = new T.BufferGeometry(), uv = [], ix = []; this.vc = vc; for (let j = 0; j < rows; j++) for (let i = 0; i < vc; i++) { uv.push(i / (vc - 1), 1 - j / (rows - 1)); if (i < vc - 1 && j < rows - 1) { const a = j * vc + i, b = a + vc; ix.push(a, b, a + 1, b, b + 1, a + 1); } }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(vc * rows * 3), 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); this.m = new T.Mesh(g, mat); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; scene.add(this.m); this.acc = 0; this.A = V(); this.B = V();
  }
  step(dt, wind) {
    const { p, o, C, R, dl } = this, t = V(); let far = this.reset; this.pins.forEach((k, i) => { t.copy(k.p).applyMatrix4(k.bone.matrixWorld); if (Math.hypot(p[i * 3] - t.x, p[i * 3 + 2] - t.z) > 1.6) far = true; o[i * 3] = p[i * 3] = t.x; o[i * 3 + 1] = p[i * 3 + 1] = t.y; o[i * 3 + 2] = p[i * 3 + 2] = t.z; });
    if (far) { this.reset = false; let cx = 0, cz = 0; for (let i = 0; i < C; i++) { cx += p[i * 3] / C; cz += p[i * 3 + 2] / C; } for (let k = C; k < C * R; k++) { const a = k * 3, b = a - C * 3, u = (k % C) * 3, dx = p[u] - cx, dz = p[u + 2] - cz, l = Math.hypot(dx, dz) || 1, f = .28 + .16 * Math.sin((k % C) * 1.9); o[a] = p[a] = p[b] + dx / l * dl * f; o[a + 1] = p[a + 1] = p[b + 1] - dl * .94; o[a + 2] = p[a + 2] = p[b + 2] + dz / l * dl * f; } }
    const g = 9.8 * dt * dt * (this.stiff ? 1.6 : 1), dr = Math.pow(.965, dt * 60); for (let k = C; k < C * R; k++) { const a = k * 3, x = p[a], y = p[a + 1], z = p[a + 2], f = noiseWind(x, y, z), j = (k / C | 0) / R; p[a] += (x - o[a]) * dr + wind.x * f * j * dt * dt; p[a + 1] += (y - o[a + 1]) * dr - g + wind.y * f * j * dt * dt; p[a + 2] += (z - o[a + 2]) * dr + wind.z * f * j * dt * dt; o[a] = x; o[a + 1] = y; o[a + 2] = z; }
    const cp = this.caps.map(c => { const a = c.a.getWorldPosition(V()), b = c.b.getWorldPosition(V()); if (c.ext) b.addScaledVector(V().subVectors(b, a).normalize(), c.ext); return { a, d: b.sub(a), l: b.lengthSq(), ra: c.ra, rb: c.rb }; });
    const link = (a, b, L, ka, kb, two) => { a *= 3; b *= 3; const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-5; if (!two && d < L) { if (two === 0 && d < L * .5) L *= .5; else return; } const s = (d - L) / d / (ka + kb || 1); p[a] += x * s * ka; p[a + 1] += y * s * ka; p[a + 2] += z * s * ka; p[b] -= x * s * kb; p[b + 1] -= y * s * kb; p[b + 2] -= z * s * kb; };
    const bend = (a, b, L) => { a *= 3; b *= 3; const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-5; if (d > L) return; const s = (L - d) / d * .22; p[b] += x * s; p[b + 1] += y * s; p[b + 2] += z * s; };
    for (let it = 0; it < 4; it++) {
      for (let j = 1; j < R; j++) for (let i = 0; i < C; i++) { const k = j * C + i; link(k - C, k, dl, j > 1 ? .5 : 0, j > 1 ? .5 : 1, true); if (i < C - 1 || this.closed) link(k, j * C + (i + 1) % C, this.w[k], .5, .5, 0); if (j > 1) bend(k - 2 * C, k, dl * 1.86); }
      if (it & 1) for (let k = C; k < C * R; k++) { const a = k * 3; for (const c of cp) { const x = p[a] - c.a.x, y = p[a + 1] - c.a.y, z = p[a + 2] - c.a.z; let t = (x * c.d.x + y * c.d.y + z * c.d.z) / c.l; t = t < 0 ? 0 : t > 1 ? 1 : t; const r = c.ra + (c.rb - c.ra) * t, dx = x - c.d.x * t, dy = y - c.d.y * t, dz = z - c.d.z * t, d2 = dx * dx + dy * dy + dz * dz; if (d2 < r * r) { const s = r / (Math.sqrt(d2) || 1e-4) - 1; p[a] += dx * s; p[a + 1] += dy * s; p[a + 2] += dz * s; } } }
    }
    for (let k = C; k < C * R; k++) { const a = k * 3, h = this.floor(p[a], p[a + 2]) + .025; if (p[a + 1] < h) { p[a + 1] = h; o[a] += (p[a] - o[a]) * .4; o[a + 2] += (p[a + 2] - o[a + 2]) * .4; } }
  }
  floor(x, z) { return height(x, z); }
  update(dt, wind) {
    this.acc = Math.min(this.acc + dt, .05); let n = 0; while (this.acc >= 1 / 60 && n++ < 3) { this.step(1 / 60, wind); this.acc -= 1 / 60; }
    const q = this.g.attributes.position.array, { C, R, vc, p } = this; for (let j = 0; j < R; j++) for (let i = 0; i < vc; i++) { const a = (j * vc + i) * 3, b = (j * C + i % C) * 3; q[a] = p[b]; q[a + 1] = p[b + 1]; q[a + 2] = p[b + 2]; }
    this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals(); if (this.closed) { const N = this.g.attributes.normal; for (let j = 0; j < R; j++) { const a = j * vc, b = a + vc - 1, n = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z); } }
  }
}
const noiseWind = (x, y, z) => .55 + .6 * Math.sin(time.value * 2.3 + x * 1.7 + z * 1.3) + .35 * Math.sin(time.value * 6.1 + y * 4 + x * 3);

// ---- equipment
export function makeSword() {
  const g = new T.Group(), v = [], ix = [], L = .66, n = 22, wd = t => t > .97 ? .002 : (.021 + .013 * Math.sin(Math.pow(t, 1.25) * Math.PI) - .004 * t) * Math.min(1, Math.pow((1 - t) * 5, .6));
  for (const s of [1, -1]) for (let i = 0; i <= n; i++) { const t = i / n, w = wd(t), y = .1 + t * L, th = .0048 * (1 - t * .5); v.push(-w, y, 0, -w * .28, y, th * s, w * .28, y, th * s, w, y, 0); }
  for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = s * (n + 1) * 4 + i * 4 + k, b = a + 4; s ? ix.push(a, b, a + 1, b, b + 1, a + 1) : ix.push(a, a + 1, b, b, a + 1, b + 1); }
  let b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(v, 3)); b.setIndex(ix); b = b.toNonIndexed(); b.computeVertexNormals();
  g.add(new T.Mesh(b, g.blade = new T.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 1, roughness: .24, side: T.DoubleSide, emissive: 0xff5a14, emissiveIntensity: 0 })));
  const br = new T.MeshStandardMaterial({ color: 0xb07a38, metalness: 1, roughness: .36 }), le = new T.MeshStandardMaterial({ color: 0x2a1710, roughness: .8 }), add = (geo, m, y, sx = 1, sz = 1) => { const o = new T.Mesh(geo, m); o.position.y = y; o.scale.set(sx, 1, sz); g.add(o); };
  add(new T.LatheGeometry([[.0, -.022], [.045, -.018], [.062, 0], [.04, .02], [.028, .03]].map(p => new T.Vector2(...p)), 20), br, .08, 1, .42); const gp = []; for (let i = 0; i <= 14; i++) gp.push(new T.Vector2(.0135 + .002 * Math.sin(i * 2.2) + (i == 7 ? .003 : 0), i / 14 * .125 - .06)); add(new T.LatheGeometry(gp, 12), le, 0); add(new T.SphereGeometry(.025, 16, 12), br, -.075, 1, .7);
  g.traverse(o => o.castShadow = true); return g;
}
export function makeShield() {
  const g = new T.Group(), pr = []; for (let i = 0; i <= 14; i++) { const r = i / 14 * .36; pr.push(new T.Vector2(r, .10 * Math.sqrt(Math.max(0, 1 - (r / .39) ** 2)))); } pr.push(new T.Vector2(.37, .03), new T.Vector2(.42, .028), new T.Vector2(.43, .015), new T.Vector2(.42, .0), new T.Vector2(.36, .012)); for (let i = 8; i >= 0; i--) pr.push(new T.Vector2(i / 8 * .35, .085 * Math.sqrt(Math.max(0, 1 - (i / 8 * .35 / .39) ** 2))));
  const geo = new T.LatheGeometry(pr, 48), P = geo.attributes.position, U = geo.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / .88 + .5, P.getZ(i) / .88 + .5);
  const map = canvas(512, 512, (x, w) => {
    const c = w / 2; x.fillStyle = '#a8793f'; x.fillRect(0, 0, w, w); x.translate(c, c); x.fillStyle = '#1d1512'; x.beginPath(); x.arc(0, 0, 202, 0, 7); x.fill(); x.strokeStyle = '#b98748'; x.lineWidth = 5; for (const r of [198, 160]) { x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); }
    x.lineWidth = 6; for (let i = 0; i < 22; i++) { x.save(); x.rotate(i / 22 * Math.PI * 2); x.translate(0, -179); x.beginPath(); x.moveTo(-22, 11); x.lineTo(-22, -11); x.lineTo(12, -11); x.lineTo(12, 4); x.lineTo(-8, 4); x.lineTo(-8, -2); x.moveTo(-22, 11); x.lineTo(28, 11); x.stroke(); x.restore(); }
    x.fillStyle = '#b98748'; for (let i = 0; i < 16; i++) { x.save(); x.rotate(i / 16 * Math.PI * 2); x.beginPath(); x.moveTo(-13, -58); x.quadraticCurveTo(6, -100, 0, i % 2 ? -128 : -148); x.quadraticCurveTo(18, -98, 13, -58); x.fill(); x.restore(); } x.beginPath(); x.arc(0, 0, 46, 0, 7); x.stroke(); x.beginPath(); x.ellipse(0, 0, 34, 19, 0, 0, 7); x.stroke(); x.beginPath(); x.arc(0, 0, 11, 0, 7); x.fill();
    for (let i = 0; i < 260; i++) { x.strokeStyle = `rgba(${Math.random() < .5 ? '15,9,6' : '205,165,105'},${Math.random() * .4})`; x.lineWidth = Math.random() * 1.8; const a = Math.random() * 6.3, r = Math.random() * 250, l = 5 + Math.random() * 45, b = Math.random() * 6.3; x.beginPath(); x.moveTo(Math.cos(a) * r, Math.sin(a) * r); x.lineTo(Math.cos(a) * r + Math.cos(b) * l, Math.sin(a) * r + Math.sin(b) * l); x.stroke(); }
  });
  const nm = tex.rock_n.clone(); nm.repeat.set(1.6, 1.6); nm.needsUpdate = true; const m = new T.Mesh(geo, new T.MeshStandardMaterial({ map, metalness: .88, roughness: .4, normalMap: nm, normalScale: new T.Vector2(.35, .35), side: T.DoubleSide })); m.castShadow = true; g.add(m); return g;
}

// per-bone colouring turns the anatomical base mesh into armoured parts
const NOISE3 = 'float hh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5);} float nn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}';
function paint(mesh, pal, u = { dis: { value: 0 }, flash: { value: 0 } }) {
  const g = mesh.geometry = mesh.geometry.clone(), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, P = g.attributes.position, n = P.count, c = new Float32Array(n * 3), k = new Float32Array(n * 2), nm = mesh.skeleton.bones.map(b => b.name);
  for (let i = 0; i < n; i++) { let b = 0, w = -1; for (let j = 0; j < 4; j++) if (sw.getComponent(i, j) > w) { w = sw.getComponent(i, j); b = si.getComponent(i, j); } const q = pal(nm[b], P.getX(i), P.getY(i), P.getZ(i)); c.set(q.slice(0, 3), i * 3); k.set([q[3], q[4]], i * 2); }
  g.setAttribute('color', new T.BufferAttribute(c, 3)); g.setAttribute('mr', new T.BufferAttribute(k, 2));
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); m.onBeforeCompile = s => {
    s.uniforms.dis = u.dis; s.uniforms.flash = u.flash; s.uniforms.tN = { value: tex.rock_n }; s.uniforms.tC = { value: tex.rock_c }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr; varying vec2 vM; varying vec3 vB; varying vec3 vBN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=mr; vB=position; vBN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vM; varying vec3 vB; varying vec3 vBN; uniform float dis,flash; uniform sampler2D tN,tC;' + NOISE3)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(2.2,1.2,.7)*flash*.25; if(dis>.001) totalEmissiveRadiance+=vec3(5.,2.2,.7)*smoothstep(.07,.0,dn-dis);')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat dn=nn(vB*8.)*.65+nn(vB*21.)*.35; if(dn<dis) discard;\nvec3 bw=pow(abs(normalize(vBN)),vec3(4.)); bw/=bw.x+bw.y+bw.z; vec3 q=vB*2.6; float wr=(texture2D(tC,q.zy).g*bw.x+texture2D(tC,q.xz).g*bw.y+texture2D(tC,q.xy).g*bw.z); diffuseColor.rgb*=.45+wr*2.6;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vM.y+(.24-wr)*1.2,.12,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vM.x;')
      .replace('#include <normal_fragment_maps>', '{ vec3 a=texture2D(tN,q.zy).xyz*2.-1.,b=texture2D(tN,q.xz).xyz*2.-1.,c=texture2D(tN,q.xy).xyz*2.-1.; normal=normalize(normal+(a*bw.x+b*bw.y+c*bw.z)*.34); }');
  }; mesh.material = m; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; return m;
}
function hood(mat, sx = 1, deep = 1) {
  const v = [], uv = [], ix = [], A = 30, B = 16; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
    const th = .02 + j / B * 2.0, a = i / A * Math.PI * 2, s = Math.sin(th); let x = Math.cos(a) * s * .128 * sx, y = Math.sin(a) * s * .168, z = -Math.cos(th) * .165; const low = Math.max(0, -Math.sin(a)); y -= low * low * s * .085; x *= 1 + low * low * .35; z += Math.max(0, Math.sin(a)) * smoothTop(j / B) * .055 * deep; z -= low * .02; const f = fbm(x * 14, y * 9, z * 14 + 3, 3) * .022 * s; x += x * f * 8; y += f * .6; z += f * .6;
    v.push(x, y + 1.695, z + .015); uv.push(i / A, j / B); if (i < A && j < B) { const k = j * (A + 1) + i, l = k + A + 1; ix.push(k, k + 1, l, k + 1, l + 1, l); }
  } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
}
const smoothTop = t => t * t * t;
const localPin = (bone, p) => ({ bone, p: p.clone().applyMatrix4(bone.matrixWorld.clone().invert()) });

function cloakMap() {
  return canvas(256, 512, (x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { const y = Math.random() * h, k = y / h; x.fillStyle = `rgba(${Math.random() < .3 + k * .5 ? '40,28,20' : '255,235,215'},${Math.random() * .10 * (1 + k)})`; x.beginPath(); x.ellipse(Math.random() * w, y, 3 + Math.random() * 16, 8 + Math.random() * 50, 0, 0, 7); x.fill(); }
    const gr = x.createLinearGradient(0, h * .62, 0, h); gr.addColorStop(0, 'rgba(60,42,30,0)'); gr.addColorStop(1, 'rgba(60,42,30,.75)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 46; i++) { const X = Math.random() * w, W = 2 + Math.random() * 9, L = 6 + Math.random() ** 2 * 85; x.beginPath(); x.moveTo(X - W, h + 2); x.quadraticCurveTo(X, h - L * .4, X + (Math.random() - .5) * 8, h - L); x.quadraticCurveTo(X + W * .5, h - L * .4, X + W, h + 2); x.fill(); } for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(Math.random() * w, h * (.6 + Math.random() * .35), 2 + Math.random() * 4, 3 + Math.random() * 9, Math.random(), 0, 7); x.fill(); }
  });
}
function stripMap() { return canvas(1024, 256, (x, w, h) => { const n = 22, s = w / n; for (let i = 0; i < n; i++) { const g = x.createLinearGradient(i * s, 0, (i + 1) * s, 0); g.addColorStop(0, '#24140c'); g.addColorStop(.3, '#6a4128'); g.addColorStop(.7, '#573420'); g.addColorStop(1, '#1c0f09'); x.fillStyle = g; const L = h - 4 - Math.random() * 18; x.beginPath(); x.roundRect(i * s + 2.5, -10, s - 5, L, 9); x.fill(); x.fillStyle = '#c4904c'; for (const y of [.42, .62, .8]) { x.beginPath(); x.arc((i + .5) * s, y * L, 6, 0, 7); x.fill(); } x.fillRect(i * s + 5, L * .88, s - 10, 9); } }); }

// ---- animation controller
const UP = /spine|clav|arm|hand|index|middle|ring|pinky|thumb|neck|head/;
export class Anim {
  constructor(root, clips) { this.root = root; this.mx = new T.AnimationMixer(root); this.clips = clips; this.a = {}; this.cur = null; this.w = {}; this.up = 0; }
  act(n) { return this.a[n] ||= (() => { const c = this.clips[n]; const a = this.mx.clipAction(c); a.enabled = true; a.play(); a.setEffectiveWeight(0); return a; })(); }
  // continuous base pose blend: {name: weight}
  base(w, rate = {}) { this.bw = w; this.br = rate; }
  once(n, speed = 1, from = 0, to = 1, fade = .1, hold = false) { const a = this.act(n); a.time = a.getClip().duration * from; a.setLoop(T.LoopRepeat); this.one = { n, a, speed, end: a.getClip().duration * to, fade, hold, w: this.one && this.one.n == n ? 1 : 0 }; for (const k in this.w) if (k == n) this.w[k] = 0; }
  stop(f = .18) { if (this.one) { this.one.end = -1; this.one.fout = f; } }
  update(dt) {
    const o = this.one; let k = 1; if (o) { if (o.a.time >= o.end && !o.hold || o.end < 0) { o.w -= dt / (o.fout || .18); if (o.w <= 0) { o.a.setEffectiveWeight(0); this.one = null; } } else o.w = Math.min(1, o.w + dt / o.fade); k = this.one ? 1 - clamp(o.w) : 1; }
    for (const n in this.bw) this.act(n); for (const n in this.a) { const a = this.a[n]; if (this.one && this.one.a == a) { a.setEffectiveTimeScale(a.time >= o.end - .02 ? 0 : o.speed); a.setEffectiveWeight(clamp(o.w)); continue; } const t = (this.bw?.[n] || 0) * k; this.w[n] = (this.w[n] || 0) + (t - (this.w[n] || 0)) * (1 - Math.exp(-dt * 11)); if (this.w[n] < .002 && !t) this.w[n] = 0; a.setEffectiveWeight(this.w[n]); a.setEffectiveTimeScale(this.br?.[n] ?? 1); }
    if (this.mask) { const m = this.act(this.mask); m.setEffectiveTimeScale(0); const u = clamp(this.up); m.setEffectiveWeight(u < .01 ? 0 : Math.min(60, u / (1.001 - u) * 2)); }
    this.mx.update(dt); if (this.one && this.one.a.time > this.one.end && this.one.end > 0) { this.one.a.time = this.one.end - .001; }
  }
  get playing() { return this.one && this.one.end > 0 ? this.one.n : null; } get prog() { return this.one ? this.one.a.time / this.one.a.getClip().duration : 1; }
}
export function makeClips(gltf) { const c = {}; gltf.animations.forEach(a => c[a.name] = a); const f = c['sword-block'], t = f.duration * .3; c.blockU = new T.AnimationClip('blockU', 1, f.tracks.filter(k => UP.test(k.name)).map(k => { const v = k.createInterpolant(new (k.values.constructor)(k.getValueSize())).evaluate(t); return new k.constructor(k.name, [0], Array.from(v)); })); return c; }
const bonesOf = r => { const b = {}; r.traverse(o => { if (o.isBone) b[o.name] = o; }); return b; };
const bodyCaps = (b, k = 1) => [{ a: b.pelvis, b: b.neck_01, ra: .165 * k, rb: .15 * k }, ...['l', 'r'].flatMap(s => [{ a: b['thigh_' + s], b: b['calf_' + s], ra: .125 * k, rb: .095 * k }, { a: b['calf_' + s], b: b['foot_' + s], ra: .095 * k, rb: .075 * k }, { a: b['upperarm_' + s], b: b['lowerarm_' + s], ra: .085 * k, rb: .065 * k }])];

export function makeHero(scene, gltf, clips) {
  const root = new T.Group(), m = SK.clone(gltf.scene); root.add(m); scene.add(root); root.updateMatrixWorld(true); const b = bonesOf(m); let body; m.traverse(o => { if (o.isSkinnedMesh) body = o; });
  const BR = [.30, .185, .085, 1, .44], LE = [.10, .055, .035, 0, .72], SKIN = [.42, .25, .165, 0, .6], DK = [.045, .04, .04, 0, .9];
  paint(body, (n, x, y, z) => /head|neck/.test(n) ? (y > 1.5 ? [.006, .005, .006, 0, 1] : DK) : /spine_0[23]|clav/.test(n) ? BR : /spine_01|pelvis/.test(n) ? LE : /upperarm/.test(n) ? SKIN : /lowerarm/.test(n) ? BR : /calf/.test(n) ? BR : /thigh/.test(n) ? DK : /foot|ball/.test(n) ? LE : /hand/.test(n) ? LE : SKIN);
  const cm = clothMat(0x2b1213, cloakMap()), hm = clothMat(0x2b1213); const hd = hood(hm); root.add(hd); root.updateMatrixWorld(true); b.head.attach(hd);
  for (const s of [-1, 1]) { const e = new T.Mesh(new T.SphereGeometry(.007, 8, 6), new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.5, .7) })); e.position.set(s * .033, 1.70, .118); root.add(e); e.updateMatrixWorld(); b.head.attach(e); }
  const pins = []; for (let i = 0; i < 15; i++) { const t = i / 14 * 2 - 1, a = t * 2.1; pins.push(localPin(b.spine_03, V(Math.sin(a) * .212, 1.535 - .035 * Math.abs(Math.sin(a)) - Math.max(0, Math.abs(t) - .7) * .16, -Math.cos(a) * .125 - .005))); }
  const caps = bodyCaps(b), cloak = new Cloth(scene, { pins, rows: 17, dl: .083, flare: j => 1.12 + j * 1.5, caps, mat: cm });
  const sp = []; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; sp.push(localPin(b.pelvis, V(Math.sin(a) * .150, 1.0, Math.cos(a) * .122 - .005))); }
  const skirt = new Cloth(scene, { pins: sp, rows: 6, dl: .082, closed: true, flare: j => 1.05 + j * .45, caps: caps.slice(1).filter(c => !/arm/.test(c.a.name)), stiff: 1, mat: clothMat(0xffffff, stripMap(), { roughness: .6, metalness: .1 }) });
  const belt = new T.Mesh(new T.TorusGeometry(.142, .013, 10, 40), new T.MeshStandardMaterial({ color: 0xa87234, metalness: 1, roughness: .38 })); belt.rotation.x = Math.PI / 2; belt.scale.set(1.04, .84, 2.4); belt.position.set(0, 1.005, -.005); belt.castShadow = true; root.add(belt); belt.updateMatrixWorld(); b.pelvis.attach(belt);
  const sword = makeSword(); sword.rotation.set(Math.PI / 2 - .1, 0, 0); sword.rotation.order = 'YXZ'; sword.position.set(0, .085, .02); b.hand_r.add(sword);
  const shield = makeShield(), e = b.lowerarm_l.getWorldPosition(V()), w = b.hand_l.getWorldPosition(V()), d = w.clone().sub(e).normalize(), nn = V(0, 1, 0).addScaledVector(d, -d.y).normalize();
  shield.quaternion.setFromUnitVectors(V(0, 1, 0), nn); shield.position.copy(e).lerp(w, .62).addScaledVector(nn, .045); root.add(shield); shield.updateMatrixWorld(); b.lowerarm_l.attach(shield);
  const an = new Anim(m, clips); an.mask = 'blockU'; return { root, m, b, body, cloak, skirt, sword, shield, an, hood: hd };
}
export function makePriestess(scene, gltf, clips, col = [0x8d816c, 0x91866f, 0x6d5f7a]) {
  const skin2 = col[3] || [.16, .13, .17, 0, .9], root = new T.Group(), m = SK.clone(gltf.scene); root.add(m); scene.add(root); root.updateMatrixWorld(true); const b = bonesOf(m); let bodies = []; m.traverse(o => { if (o.isSkinnedMesh) bodies.push(o); });
  bodies.forEach(q => paint(q, (n, x, y) => /head|neck/.test(n) ? col[4] || [.30, .25, .19, 0, .95] : /hand|index|middle|ring|pinky|thumb|lowerarm/.test(n) ? [.42, .26, .18, 0, .6] : skin2));
  const hd = hood(clothMat(col[0]), .95, .5); hd.position.y = -.035; root.add(hd); root.updateMatrixWorld(true); b.head.attach(hd); const caps = bodyCaps(b, 1.12), wh = clothMat(col[1]), pins = []; for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; pins.push(localPin(b.spine_01 || b.pelvis, V(Math.sin(a) * .158, 1.09, Math.cos(a) * .125))); }
  const robe = new Cloth(scene, { pins, rows: 13, dl: .085, closed: true, flare: j => 1.1 + j * 1.15, caps: caps.slice(1).filter(c => !/arm/.test(c.a.name)), mat: wh });
  const pn = []; for (let i = 0; i < 13; i++) { const t = i / 12 * 2 - 1, a = t * 2.2; pn.push(localPin(b.spine_03, V(Math.sin(a) * .165, 1.5 - .04 * Math.abs(Math.sin(a)), -Math.cos(a) * .11))); } const shawl = new Cloth(scene, { pins: pn, rows: 11, dl: .08, flare: j => 1.12 + j * .9, caps, mat: clothMat(col[2]) });
  return { root, m, b, an: new Anim(m, clips), cloths: [robe, shawl] };
}
// ---- people of the past
function helmet(crest, met) {
  const g = new T.Group(), v = [], uv = [], ix = [], A = 44, B = 26; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
    const a = i / A * Math.PI * 2, t = j / B, th = t * 2.42, s = Math.sin(Math.min(th, Math.PI / 2 + (th - Math.PI / 2) * .35)), f = Math.max(0, Math.cos(a)); let y = .148 * Math.cos(Math.min(th, 1.57)) - Math.max(0, th - 1.57) * .20; const x = Math.sin(a) * s * .112, z = Math.cos(a) * s * .138 + f * f * t * .018 - (1 - f) * Math.max(0, t - .8) * .06;
    v.push(x, y + 1.715, z + .012); uv.push(i / A, 1 - t); if (i < A && j < B) { const k = j * (A + 1) + i, l = k + A + 1; ix.push(k, l, k + 1, l, l + 1, k + 1); } }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(v, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(ix); geo.computeVertexNormals();
  helmMap ||= canvas(512, 256, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '50,30,15' : '255,240,210'},${Math.random() * .2})`; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, 2 + Math.random() * 14, 1 + Math.random() * 6, Math.random() * 3, 0, 7); x.fill(); } x.globalCompositeOperation = 'destination-out'; for (const o of [0, w]) { for (const s of [-1, 1]) { x.beginPath(); x.ellipse(o + s * 31, h * .70, 21, 12, s * .22, 0, 7); x.fill(); } x.beginPath(); x.moveTo(o - 12, h); x.lineTo(o - 7, h * .80); x.lineTo(o + 7, h * .80); x.lineTo(o + 12, h); x.fill(); } });
  const m = new T.Mesh(geo, new T.MeshStandardMaterial({ map: helmMap, alphaTest: .5, color: met, metalness: .96, roughness: .36, side: T.DoubleSide })); g.add(m);
  if (crest) { const sh = new T.Shape(); sh.absarc(0, 0, .245, .45, 3.05); sh.absarc(0, -.01, .148, 3.1, .35, true); const e = new T.ExtrudeGeometry(sh, { depth: .028, bevelSize: .008, bevelThickness: .01, bevelSegments: 2, curveSegments: 22 }); e.translate(0, 0, -.014); e.rotateY(crest.side ? 0 : -Math.PI / 2); const c = new T.Mesh(e, clothMat(crest.color)); c.position.set(0, 1.715, -.01); g.add(c); }
  g.traverse(o => { o.castShadow = true; o.frustumCulled = false; }); return g;
}
let helmMap, spearG;
export function makeSpear() {
  const g = new T.Group(), w = new T.Mesh(new T.CylinderGeometry(.013, .015, 2.15, 8), new T.MeshStandardMaterial({ color: 0x5b3f26, roughness: .7 })), t = new T.Mesh(new T.ConeGeometry(.034, .26, 4), new T.MeshStandardMaterial({ color: 0xc4c6cb, metalness: 1, roughness: .28 })), b = new T.Mesh(new T.SphereGeometry(.034, 12, 8), new T.MeshStandardMaterial({ color: 0xc99440, metalness: 1, roughness: .3 })); t.scale.z = .4; t.position.y = 1.2; b.position.y = -1.08; g.add(w, t, b); g.children.forEach(o => o.castShadow = true); return g;
}
// kind: hoplite | king | guard (Persian) | captain | stone
export function makeSoldier(scene, gltf, clips, kind) {
  const root = new T.Group(), m = SK.clone(gltf.scene); root.add(m); scene.add(root); root.updateMatrixWorld(true); const b = bonesOf(m), u = { dis: { value: 0 }, flash: { value: 0 } }, body = []; m.traverse(o => { if (o.isSkinnedMesh) body.push(o); }); const persian = kind == 'guard' || kind == 'captain', stone = kind == 'stone', cloths = [], gear = [];
  const BR = [.34, .21, .10, 1, .42], SK1 = [.40, .235, .15, 0, .6], LE = [.10, .055, .035, 0, .75], hue = kind == 'captain' ? [.30, .05, .07, 0, .8] : [[.20, .10, .28, 0, .85], [.36, .23, .06, 0, .85], [.08, .16, .24, 0, .85]][(makeSoldier.n = (makeSoldier.n || 0) + 1) % 3], SC = [.34, .27, .12, .9, .5], ST = [.30, .285, .26, 0, .9];
  const pal = stone ? () => ST : persian ? (n, x, y) => /head|neck/.test(n) ? (y > 1.64 && y < 1.71 ? [.10, .06, .04, 0, .7] : [.045, .035, .03, 0, .95]) : /spine_0[23]/.test(n) && kind == 'captain' ? SC : /hand|index|middle|ring|pinky|thumb/.test(n) ? SK1 : /foot|ball/.test(n) ? LE : hue : (n, x, y) => /head|neck/.test(n) ? (y > 1.55 ? [.02, .015, .012, 0, 1] : SK1) : /spine_0[23]|clav|calf/.test(n) ? BR : /spine_01|pelvis|foot|ball/.test(n) ? LE : /thigh/.test(n) ? SK1 : SK1;
  body.forEach(q => paint(q, pal, u)); const on = (o, bone) => { root.add(o); o.updateMatrixWorld(true); bone.attach(o); gear.push(o); return o; }; const caps = bodyCaps(b), noArm = caps.slice(1).filter(c => !/arm/.test(c.a.name)), ringPins = (bn, y, rx, rz, n) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return localPin(bn, V(Math.sin(a) * rx, y, Math.cos(a) * rz)); }), cape = (c, col, rows, dl) => { const p = []; for (let i = 0; i < col; i++) { const t = i / (col - 1) * 2 - 1, a = t * 2; p.push(localPin(b.spine_03, V(Math.sin(a) * .21, 1.52 - .04 * Math.abs(Math.sin(a)), -Math.cos(a) * .13 - .005))); } cloths.push(new Cloth(scene, { pins: p, rows, dl, flare: j => 1.12 + j * 1.2, caps, mat: clothMat(c, cloakMap()) })); };
  if (stone) { const sm = stoneMat({ local: 1.2, scale: 1, desat: .8, gain: 2.2, moss: .4, ns: .5, tint: 0xe8dcc8 }); body.forEach(q => q.material = sm); const h = helmet({ color: 0x6d6558 }, 0xffffff); h.children[0].material = new T.MeshStandardMaterial({ map: helmMap, alphaTest: .5, color: 0x8a8174, roughness: .9, side: T.DoubleSide }); on(h, b.head); for (const s of [-1, 1]) { const e = new T.Mesh(new T.SphereGeometry(.013, 8, 6), new T.MeshBasicMaterial({ color: new T.Color(3, 1.3, .35) })); e.position.set(s * .036, 1.70, .112); on(e, b.head); e.visible = false; (u.eyes ||= []).push(e); } }
  else if (persian) { const hd = hood(clothMat(kind == 'captain' ? 0x7a5a1e : 0x6e5a34), .92, .45); on(hd, b.head); cloths.push(new Cloth(scene, { pins: ringPins(b.pelvis, 1.0, .155, .125, 16), rows: 7, dl: .085, closed: true, flare: j => 1.05 + j * .55, caps: noArm, mat: clothMat(new T.Color(hue[0], hue[1], hue[2])) })); if (kind == 'captain') cape(0x3a1030, 9, 11, .11); }
  else { on(helmet({ color: kind == 'king' ? 0x6e1414 : 0x5a1512, side: kind == 'king' }, 0xb08040), b.head); cloths.push(new Cloth(scene, { pins: ringPins(b.pelvis, 1.0, .15, .122, 16), rows: 5, dl: .09, closed: true, flare: j => 1.05 + j * .4, caps: noArm, stiff: 1, mat: clothMat(0xffffff, stripMap(), { roughness: .6 }) })); cape(0x5e1512, kind == 'king' ? 13 : 8, kind == 'king' ? 15 : 9, kind == 'king' ? .088 : .14); }
  if (persian && kind != 'captain') { const s = makeSpear(); s.rotation.x = Math.PI / 2; s.position.set(0, .08, .25); b.hand_r.add(s); gear.push(s); } else { const s = makeSword(); s.rotation.set(Math.PI / 2 - .1, 0, 0); s.position.set(0, .085, .02); b.hand_r.add(s); gear.push(s); if (stone) s.traverse(o => { if (o.isMesh) o.material = new T.MeshStandardMaterial({ color: 0x8a8174, roughness: .85 }); }); }
  if (!persian) { const sh = makeShield(), e = b.lowerarm_l.getWorldPosition(V()), w = b.hand_l.getWorldPosition(V()), d = w.clone().sub(e).normalize(), nn = V(0, 1, 0).addScaledVector(d, -d.y).normalize(); if (stone) sh.children[0].material = new T.MeshStandardMaterial({ color: 0x8a8174, roughness: .9, normalMap: tex.rock_n }); else sh.children[0].material.map = lambdaMap(); sh.quaternion.setFromUnitVectors(V(0, 1, 0), nn); sh.position.copy(e).lerp(w, .62).addScaledVector(nn, .045); on(sh, b.lowerarm_l); }
  return { root, m, b, u, an: new Anim(m, clips), cloths, gear, human: !stone, stone };
}
let lamT; function lambdaMap() { return lamT ||= canvas(256, 256, (x, w) => { x.fillStyle = '#9a6c34'; x.fillRect(0, 0, w, w); x.fillStyle = '#5a1712'; x.beginPath(); x.arc(128, 128, 104, 0, 7); x.fill(); x.strokeStyle = '#d0a052'; x.lineWidth = 20; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(70, 190); x.lineTo(128, 62); x.lineTo(186, 190); x.stroke(); for (let i = 0; i < 120; i++) { x.strokeStyle = `rgba(20,10,6,${Math.random() * .4})`; x.lineWidth = Math.random() * 2; const a = Math.random() * w, b = Math.random() * w; x.beginPath(); x.moveTo(a, b); x.lineTo(a + Math.random() * 40 - 20, b + Math.random() * 40 - 20); x.stroke(); } }); }
// the colossal goddess: posed once, then left still
export function makeGoddess(scene, gltf, clips, x, y, z) {
  const g = new T.Group(); scene.add(g); const root = new T.Group(), m = SK.clone(gltf.scene); root.add(m); g.add(root); g.updateMatrixWorld(true); const b = bonesOf(m), sm = stoneMat({ local: 1.5, scale: 1, desat: .75, gain: 2.7, moss: .12, ns: .28, tint: 0xf2e6d2 }), cl = new T.MeshStandardMaterial({ color: 0x7d7464, roughness: .85, side: T.DoubleSide }), gold = 0xc08d3e; m.traverse(o => { if (o.isSkinnedMesh) { o.material = sm; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); const caps = bodyCaps(b, 1.05);
  const h = helmet({ color: 0x6a4a1c }, gold); g.add(h); h.position.y = .02; h.updateMatrixWorld(true); b.head.attach(h); const pins = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; pins.push(localPin(b.spine_01 || b.pelvis, V(Math.sin(a) * .16, 1.12, Math.cos(a) * .13))); }
  const an = new Anim(m, clips); an.base({ 'polearm-idle': 1 }); an.update(1); g.updateMatrixWorld(true); const c = new Cloth(g, { pins, rows: 17, dl: .072, closed: true, flare: (j, i) => 1.15 + j * 1.0, caps: caps.slice(1).filter(k => !/arm/.test(k.a.name)), mat: cl }); c.floor = () => 0; for (let i = 0; i < 70; i++) c.update(1 / 60, V(0, 0, 0));
  const s = makeSpear(); s.scale.set(1.5, 1.15, 1.5); s.rotation.x = Math.PI / 2; s.position.set(0, .08, .25); b.hand_r.add(s); g.scale.setScalar(2.9); g.position.set(x, y, z); return g;
}
export function makeShade(scene, src, clips, sc, o = {}) {
  const root = new T.Group(), m = SK.clone(src.scene); m.scale.setScalar(sc); root.add(m); scene.add(root); const u = { dis: { value: 1 }, flash: { value: 0 }, rim: { value: new T.Color(...(o.rim || [.9, .22, .05])) }, tN: { value: tex.rock_n } }; const b = bonesOf(m);
  const mat = new T.MeshStandardMaterial({ map: src.map, roughness: .62, metalness: 0, color: o.tint || 0xb8b0ac }); mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying vec3 vBN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position; vBN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying vec3 vBN; uniform float dis,flash; uniform vec3 rim; uniform sampler2D tN; float hh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5);} float nn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat dn=nn(vB*7.)*.65+nn(vB*19.)*.35; if(dn<dis) discard; diffuseColor.rgb*=.6+.7*nn(vB*42.);')
      .replace('#include <normal_fragment_maps>', '{ vec3 w=pow(abs(normalize(vBN)),vec3(4.)); w/=w.x+w.y+w.z; vec3 q=vB*1.7; vec3 d=(texture2D(tN,q.zy).xyz*w.x+texture2D(tN,q.xz).xyz*w.y+texture2D(tN,q.xy).xyz*w.z)*2.-1.; normal=normalize(normal+d*.55); }')
      .replace('#include <emissivemap_fragment>', 'float fr=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.2); totalEmissiveRadiance+=rim*fr*.55+vec3(3.,1.5,.8)*flash*(.25+fr); if(dis>.001) totalEmissiveRadiance+=vec3(7.,1.7,.25)*smoothstep(.10,.0,dn-dis);');
  };
  m.traverse(q => { if (q.isMesh) { q.material = mat; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; } }); return { root, m, b, u, an: new Anim(m, clips) };
}
