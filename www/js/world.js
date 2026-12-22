// The island: sky, sea, terrain, grass, ruins, burnt village, temple.
import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LEVEL, SUN, SUNV, FOG_FN, clamp, smooth, lerp, rng, noise, fbm, tex, time, stoneMat } from './common.js';

export const PATH = LEVEL ? [[0, 100], [0, 62], [1, 30], [2.8, 8], [0, -20], [0, -100]] : [[4, 96], [3, 80], [0, 66], [-9, 50], [-8, 36], [0, 22], [2, 8], [0, -8], [-2, -26], [0, -44], [0, -58]];
export const VILLAGE = { x: 0, z: 10, r: 19 }, SHRINE = { x: 0, z: 64, r: 8 }, TEMPLE = { x: 0, z: -74 };
export const colliders = [], fires = [], temple = { fires: [] };
const N = 240, H = new Float32Array((N + 1) * (N + 1));
function pathDist(x, z) {
  let b = 1e9; for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t));
  } return b;
}
function passH(x, z) { // a strip of land between a mountain and the sea
  const n = fbm(x * .03, z * .03, 1), u = x + 4 * Math.sin(z * .045) + n * 5; let h = 2.3 + fbm(x * .09, z * .09, 5) * .8;
  h += smooth(-9, -20, u) * (14 + 11 * fbm(x * .05, z * .05, 3, 4) + Math.max(0, -u - 19) * .7) + fbm(x * .13, z * .13, 7) * 3 * smooth(-10, -16, u); h -= smooth(9, 19, u) * 5.5;
  h += 3.6 * (1 - smooth(4, 14, Math.hypot(x + 1, z - 56))); return lerp(h, -9, smooth(106, 118, Math.max(Math.abs(z), Math.abs(x))));
}
function rawH(x, z) {
  if (LEVEL) return passH(x, z);
  const pd = pathDist(x, z), r = Math.hypot(x * 1.05, z) + fbm(x * .022, z * .022, 1) * 34, e = (108 - r) / 100;
  if (e < -.02) return Math.max(-9, e * 34);
  let h = e < .22 ? e * 9 : 1.98 + (e - .22) * 5;
  const open = smooth(7, 34, pd);
  h += smooth(.03, .4, e) * open * (9 + 17 * Math.max(0, fbm(x * .028 + 9, z * .028, 3, 4) + .32));
  h += fbm(x * .09, z * .09, 5) * 1.5 * smooth(2, 14, pd) * smooth(.02, .2, e);
  const hill = smooth(-22, -58, z) * (1 - smooth(26, 58, Math.abs(x))) * smooth(0, .25, e);
  h += hill * 11;
  const flat = (cx, cz, rr, lvl) => { const k = 1 - smooth(rr, rr + 9, Math.hypot(x - cx, z - cz)); h = lerp(h, lvl, k); };
  flat(VILLAGE.x, VILLAGE.z, VILLAGE.r, 5.6); flat(SHRINE.x, SHRINE.z, 7, 2.9); flat(0, -76, 21, 18);
  return h;
}
for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = rawH(i - N / 2, j - N / 2);
// Walkable man-made floors, filled in at the end of buildWorld (terrain building needs the bare ground).
const floors = [];
export function floorAt(x, z) { let y = -1e9; for (const f of floors) if (Math.abs(x - f.x) < f.w && Math.abs(z - f.z) < f.d && f.y > y) y = f.y; return y; }
export const height = (x, z) => floors.length ? Math.max(ground(x, z), floorAt(x, z)) : ground(x, z);
function ground(x, z) {
  x = clamp(x + N / 2, 0, N - .001); z = clamp(z + N / 2, 0, N - .001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * (N + 1) + i;
  return lerp(lerp(H[k], H[k + 1], u), lerp(H[k + N + 1], H[k + N + 2], u), v);
}
export const slope = (x, z) => Math.hypot(height(x + .6, z) - height(x - .6, z), height(x, z + .6) - height(x, z - .6)) / 1.2;
const put = (x, z, r, h) => colliders.push({ x, z, r, h });

export function buildSky(renderer, scene) {
  const rt = new T.WebGLRenderTarget(2048, 1024, { type: T.HalfFloatType, depthBuffer: false });
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    depthTest: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 vUv; const vec3 S=${SUNV};
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<7;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
    void main(){
      float ph=(vUv.x-.5)*6.2831853, th=(vUv.y-.5)*3.14159265; vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph));
      float s=max(dot(d,S),0.), y=max(d.y,0.);
      vec3 zen=vec3(.055,.10,.20), mid=mix(vec3(.20,.22,.30),vec3(.62,.36,.24),pow(s,2.)), hor=mix(vec3(.36,.30,.31),vec3(1.5,.70,.30),pow(s,2.5));
      vec3 c=mix(hor,mid,smoothstep(0.,.22,y)); c=mix(c,zen,smoothstep(.12,.75,y));
      c+=vec3(1.3,.55,.2)*pow(s,24.)*.8+vec3(1.6,.9,.45)*pow(s,220.)*2.;
      vec2 p=d.xz/(y+.13);
      float w=fb(p*.5+4.), cl=fb(p*vec2(.75,1.1)+w*1.7), cl2=fb((p+S.xz*.16)*vec2(.75,1.1)+w*1.7);
      float dn=smoothstep(.47,.80,cl), lit=clamp((cl-cl2)*4.+.45,0.,1.);
      vec3 dark=mix(vec3(.10,.10,.145),vec3(.30,.15,.13),pow(s,2.)), bright=mix(vec3(.50,.36,.34),vec3(2.4,1.05,.42),pow(s,1.6));
      vec3 cc=mix(dark,bright,lit*(1.-dn*.65)+(1.-dn)*.18*s);
      c=mix(c,cc,dn*.93*smoothstep(.0,.10,d.y));
      c+=vec3(1.,.72,.4)*22.*smoothstep(.9993,.9997,dot(d,S))*(1.-dn*.9);
      if(d.y<0.) c=mix(hor*.8,vec3(.05,.06,.08),smoothstep(0.,-.25,d.y));
      gl_FragColor=vec4(c,1.);
    }`}));
  const sc = new T.Scene(); sc.add(q); const old = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); renderer.render(sc, new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(old);
  rt.texture.mapping = T.EquirectangularReflectionMapping; rt.texture.wrapS = T.RepeatWrapping;
  scene.background = rt.texture; const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(rt.texture).texture; pm.dispose();
  scene.environmentIntensity = .85; scene.fog = new T.FogExp2(0x000000, LEVEL ? .0062 : .0040); LEVEL ? scene.fog.color.setRGB(.30, .27, .25) : scene.fog.color.setRGB(.23, .215, .26);
  return rt.texture;
}

export function buildWorld(scene, skyTex, Q) {
  const R = rng(7), dummy = new T.Object3D();
  const inst = (geo, mat, list, sh = true) => {
    const m = new T.InstancedMesh(geo, mat, list.length);
    list.forEach((l, i) => { dummy.position.set(l.x, l.y ?? height(l.x, l.z) + (l.dy || 0), l.z); dummy.rotation.set(l.rx || 0, l.ry || 0, l.rz || 0); const s = l.s || 1; dummy.scale.set(s * (l.sx || 1), s * (l.sy || 1), s * (l.sz || 1)); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); });
    m.castShadow = sh; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m;
  };
  function buildPass() {
    const st = stoneMat({ scale: .3, desat: .6, gain: 1.9, tint: 0xeadcc6, blocks: .32, moss: .4, ns: 1 }), wood = stoneMat({ scale: .8, desat: .8, gain: .6, tint: 0x8a745c, moss: 0, ns: 1.2 }), linen = new T.MeshStandardMaterial({ color: 0xb7a88c, roughness: .95, side: T.DoubleSide, normalMap: tex.rock_n, normalScale: new T.Vector2(.5, .5) });
    // the old defensive wall, with a gate
    for (const [a, b] of [[-15, .6], [5, 14]]) { const sh = new T.Shape(); sh.moveTo(a, -1.5); sh.lineTo(b, -1.5); for (let i = 20; i >= 0; i--) { const x = lerp(a, b, i / 20); sh.lineTo(x, 1.55 + noise(x * 1.7, 3) * .28 + noise(x * 5, 9) * .1); } const e = new T.ExtrudeGeometry(sh, { depth: 1.2, bevelSize: .05, bevelThickness: .05, bevelSegments: 1 }), m = new T.Mesh(e, st); m.position.set(0, 2.35, 7.4); m.castShadow = m.receiveShadow = true; scene.add(m); for (let x = a; x <= b; x += .6) put(x, 8, .8, 1.7); }
    const rock = (() => { const q = new T.IcosahedronGeometry(1, 2); q.deleteAttribute('uv'); const p = q.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + noise(p.getX(i) * 2, p.getY(i) * 2, p.getZ(i) * 2) * .35; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .8, p.getZ(i) * k); } q.computeVertexNormals(); return q; })();
    const rub = []; for (let i = 0; i < 170; i++) { const z = i < 60 ? 7 + (R() - .5) * 6 : (R() - .5) * 190, x = (R() - .5) * 20; if (i < 60 && x > .3 && x < 5) continue; rub.push({ x, z, s: .07 + R() * R() * .4, rx: R() * 3, ry: R() * 3 }); } inst(rock, st, rub);
    // tents
    const tent = new T.PlaneGeometry(1, 1, 18, 8); { const p = tent.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) * 2, v = p.getY(i) * 2, s = Math.abs(u); p.setXYZ(i, u * 1.45 * (1 + .12 * s * s), 1.95 * (1 - Math.pow(s, .82)) - .16 * (1 - v * v) * (1 - s) + noise(u * 3, v * 3) * .05, v * 1.8); } tent.computeVertexNormals(); }
    const tl = [[-6, 80], [-3, 86], [6.5, 82], [7, 74], [-7.5, 72], [3, 91], [-5, -84], [3, -88], [8, -82], [-1, -95], [6, -96], [-7, -94]].map(([x, z], i) => ({ x, z, ry: (R() - .5) * .9 + (i % 3 ? 0 : 1.4), s: 1 + R() * .25 })); inst(tent, linen, tl); tl.forEach(t => put(t.x, t.z, 1.5, 2));
    const pole = new T.CylinderGeometry(.045, .05, 2.2, 6); pole.translate(0, 1, 0); inst(pole, wood, tl.flatMap(t => [-1, 1].map(s => ({ x: t.x + Math.sin(t.ry) * 1.85 * s, z: t.z + Math.cos(t.ry) * 1.85 * s, s: t.s }))));
    // spears standing in the ground, and shields leaning on them
    const sp = new T.CylinderGeometry(.013, .016, 2.3, 6); sp.translate(0, 1.05, 0); const tipG = new T.ConeGeometry(.035, .24, 4); tipG.scale(1, 1, .4); tipG.translate(0, 2.3, 0); const iron = new T.MeshStandardMaterial({ color: 0xb0b0b4, metalness: 1, roughness: .35 }), sl = []; for (let i = 0; i < 34; i++) { const s = i < 22 ? 1 : 0, x = s ? (i % 2 ? 1 : -1) * (3 + R() * 4) : (R() - .5) * 14, z = s ? 66 + R() * 22 : -6 + R() * 14; if (x > .3 && x < 5.2 && !s) continue; sl.push({ x, z, rx: (R() - .5) * .3, rz: (R() - .5) * .3, dy: -.1 }); } inst(sp, wood, sl); inst(tipG, iron, sl);
    const sd = new T.SphereGeometry(.62, 26, 8, 0, 6.3, 0, .75); sd.translate(0, -.45, 0); sd.rotateX(-1.25); inst(sd, new T.MeshStandardMaterial({ color: 0x7a4f22, metalness: .95, roughness: .42, side: T.DoubleSide }), sl.filter((_, i) => i % 3 == 0).map(s => ({ x: s.x, z: s.z + .2, dy: .42, ry: 0 })));
    for (const [x, z, s] of [[1, 78, .62], [-4, 75, .5], [3.5, 87, .5], [-6, 14, .5], [7.5, 13, .5], [0, -86, .8], [-5, -90, .8], [6, -90, .8]]) { fires.push({ x, z, y: height(x, z), s }); put(x, z, .5, .5); }
    inst((() => { const b = new T.CylinderGeometry(.06, .07, .9, 6); b.rotateZ(1.45); return b; })(), wood, fires.flatMap(f => [0, 1, 2, 3].map(i => ({ x: f.x, z: f.z, dy: .1, ry: i * .8 }))));
    // the fleet on the horizon
    const hull = new T.CylinderGeometry(1.5, .7, 1, 14, 1, false, 0, Math.PI * 2); { const p = hull.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / 1.5; p.setZ(i, z * 13); p.setY(i, p.getY(i) * 1.6 + Math.pow(Math.abs(z), 4) * 2.6); p.setX(i, p.getX(i) * 1.1); } hull.computeVertexNormals(); }
    const sail = new T.PlaneGeometry(9, 6.5, 8, 6); { const p = sail.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 1.4 * (1 - (p.getX(i) / 4.5) ** 2) * (1 - (p.getY(i) / 4) ** 2)); sail.translate(0, 6.5, 0); sail.computeVertexNormals(); } const mast = new T.CylinderGeometry(.12, .16, 11, 6); mast.translate(0, 5, 0);
    const sh = []; for (let i = 0; i < 26; i++) sh.push({ x: 75 + R() * 190, z: -210 + R() * 230, y: .3, ry: .5 + (R() - .5) * .7, s: 1 }); inst(hull, wood, sh, false); inst(mast, wood, sh, false); inst(sail, new T.MeshStandardMaterial({ color: 0x9c8a6c, roughness: 1, side: T.DoubleSide }), sh, false);
  }
  // ---- terrain
  const g = new T.PlaneGeometry(N, N, N, N); g.rotateX(-Math.PI / 2); const P = g.attributes.position, sp = new Float32Array(P.count * 4), hd = new Uint16Array(P.count * 4);
  for (let k = 0; k < P.count; k++) {
    const x = P.getX(k), z = P.getZ(k), h = H[k]; P.setY(k, h);
    const sl = slope(x, z), pd = pathDist(x, z) + fbm(x * .25, z * .25, 2) * 2.4, vd = Math.hypot(x - VILLAGE.x, z - VILLAGE.z), n = fbm(x * .12, z * .12, 8);
    let rock = smooth(.62, 1.05, sl + n * .25), sand = (1 - smooth(1.2, 2.5, h + n * 1.1)) * (1 - rock * .8);
    let dirt = Math.max(1 - smooth(1.1, 2.6, pd), (1 - smooth(9, 17, vd + n * 9)) * .9) * (1 - rock) * (1 - sand * .8);
    let grass = Math.max(0, 1 - rock - sand - dirt); const s = rock + sand + dirt + grass; sp.set([sand / s, grass / s, rock / s, dirt / s], k * 4);
    hd.set([T.DataUtils.toHalfFloat(h), T.DataUtils.toHalfFloat(smooth(.45, .85, grass / s) * (Math.hypot(x, z + 76) > 20 ? 1 : 0) * smooth(-.35, .1, n + .2)), 0, 0], k * 4);
  }
  g.setAttribute('splat', new T.BufferAttribute(sp, 4)); g.computeVertexNormals();
  const hTex = new T.DataTexture(hd, N + 1, N + 1, T.RGBAFormat, T.HalfFloatType); hTex.minFilter = hTex.magFilter = T.LinearFilter; hTex.needsUpdate = true;
  const tm = new T.MeshStandardMaterial({ roughness: .95 });
  tm.onBeforeCompile = s => {
    for (const k of ['sand_c', 'sand_n', 'grass_c', 'grass_n', 'rock_c', 'rock_n', 'dirt_c']) s.uniforms[k] = { value: tex[k] };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vS; varying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=splat; vWP=position; vWN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vS; varying vec3 vWP; varying vec3 vWN; uniform sampler2D sand_c,sand_n,grass_c,grass_n,rock_c,rock_n,dirt_c;')
      .replace('#include <map_fragment>', `
      vec2 u=vWP.xz; vec3 cs=texture2D(sand_c,u*.32).rgb, cg=texture2D(grass_c,u*.13).rgb, cd=texture2D(dirt_c,u*.16).rgb;
      cg=mix(cg,vec3(dot(cg,vec3(.33))),.28)*vec3(.95,.95,.8);
      float kx=smoothstep(.35,.65,abs(vWN.x)/(abs(vWN.x)+abs(vWN.z)+.01)); vec2 ra=vWP.xy*.14, rb=vWP.zy*.14;
      vec3 cr=mix(texture2D(rock_c,ra).rgb,texture2D(rock_c,rb).rgb,kx); cr=mix(cr,vec3(dot(cr,vec3(.33))),.5)*1.25;
      float macro=texture2D(grass_c,u*.011).g*1.6+.55;
      vec4 w=max(vS,0.)*vec4(cs.g+.15,cg.g+.25,cr.g+.35,cd.g+.2); w=pow(w+1e-4,vec4(2.2)); w/=w.x+w.y+w.z+w.w;
      vec3 tc=cs*vec3(.86,.80,.70)*w.x+cg*w.y+cr*w.z+mix(cd,vec3(dot(cd,vec3(.33))),.45)*w.w; tc=mix(tc,vec3(dot(tc,vec3(.33))),.22);
      float wet=1.-smoothstep(.12,.75,vWP.y+cs.g*.5);
      tc*=macro*mix(1.,.45,wet); diffuseColor.rgb*=tc;`)
      .replace('#include <normal_fragment_maps>', `
      { vec3 a=texture2D(sand_n,u*.32).xyz*2.-1., b=texture2D(grass_n,u*.13).xyz*2.-1., c=mix(texture2D(rock_n,ra).xyz,texture2D(rock_n,rb).xyz,kx)*2.-1.;
        vec2 fl=a.xy*w.x*1.1+b.xy*w.y*1.3+a.xy*w.w*.9; vec3 dn=vec3(fl.x,0.,-fl.y)+w.z*1.2*mix(vec3(c.x,c.y,0.),vec3(0.,c.y,c.x),kx);
        normal=normalize((viewMatrix*vec4(normalize(vWN)+dn,0.)).xyz); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.22,wet);');
  };
  const terr = new T.Mesh(g, tm); terr.receiveShadow = true; scene.add(terr);

  // ---- sea
  const sea = new T.Mesh(new T.PlaneGeometry(1600, 1600), new T.ShaderMaterial({
    transparent: true, uniforms: { t: time, nm: { value: tex.water_n }, sky: { value: skyTex }, hT: { value: hTex }, fc: { value: scene.fog.color }, fd: { value: scene.fog.density } },
    vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 w; uniform float t,fd; uniform vec3 fc; uniform sampler2D nm,sky,hT; ${FOG_FN}
    void main(){ vec3 rel=w-cameraPosition; float D=length(rel); vec3 v=-rel/D;
      vec2 a=texture2D(nm,w.xz*.035+t*vec2(.010,.016)).xy+texture2D(nm,w.xz*.11+t*vec2(-.022,.012)).xy+texture2D(nm,w.zx*.013-t*.004).xy-1.5;
      vec3 n=normalize(vec3(a.x*.55,1.,a.y*.55)); float fr=.03+.97*pow(1.-max(dot(n,v),0.),5.);
      vec3 r=reflect(-v,n); r.y=abs(r.y); vec3 sk=min(texture2D(sky,vec2(atan(r.z,r.x)/6.2831853+.5,asin(clamp(r.y,-1.,1.))/3.14159265+.5)).rgb,vec3(6.));
      vec2 hu=(w.xz+120.5)/241.; float g=abs(w.x)<119.&&abs(w.z)<119.?texture2D(hT,hu).r:-9.; float dp=max(-g,0.);
      vec3 body=mix(vec3(.10,.19,.18),vec3(.012,.035,.05),smoothstep(0.,4.5,dp));
      vec3 c=mix(body,sk,fr); c+=vec3(1.6,.8,.36)*pow(max(dot(r,${SUNV}),0.),420.)*7.;
      float wave=sin(dp*2.6+t*.9+a.x*5.)*.5+.5, tx=texture2D(nm,w.xz*.23+t*.02).x;
      float foam=smoothstep(1.35,0.,dp)*smoothstep(.55,.95,wave*.7+tx*.55)+smoothstep(.22,.0,dp)*smoothstep(.35,.7,tx);
      c=mix(c,vec3(.80,.66,.56),clamp(foam,0.,1.)*.75);
      float al=clamp(smoothstep(0.,1.1,dp)*.9+fr+foam*.5,0.,1.); gl_FragColor=vec4(applyFog(c,rel,fc,fd),al); }`}));
  sea.rotation.x = -Math.PI / 2; sea.renderOrder = 1; scene.add(sea);

  // ---- grass: one instanced draw that wraps around the camera
  {
    const bl = [], nb = 7; for (let i = 0; i < nb; i++) {
      const a = R() * 6.28, d = R() * .26, x = Math.cos(a) * d, z = Math.sin(a) * d, f = R() * 6.28, hh = .22 + R() * .42, w = .006 + R() * .006, lx = Math.cos(f), lz = Math.sin(f), ln = .10 + R() * .22;
      const p = (t, s) => [x + lx * ln * t * t - lz * w * s * (1 - t * .75), hh * t, z + lz * ln * t * t + lx * w * s * (1 - t * .75)];
      const A = p(0, -1), B = p(0, 1), C = p(.55, -1), D = p(.55, 1), E = p(1, 0); bl.push(...A, ...B, ...C, ...B, ...D, ...C, ...C, ...D, ...E);
    }
    const gg = new T.InstancedBufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(new Float32Array(bl), 3)); gg.setAttribute('normal', new T.BufferAttribute(new Float32Array(bl.map((_, i) => i % 3 == 1 ? 1 : 0)), 3));
    const cnt = Q.grass, of = new Float32Array(cnt * 4), L = Q.grassR; for (let i = 0; i < cnt; i++) of.set([R() * L, R() * L, R() * 6.28, R()], i * 4);
    gg.setAttribute('off', new T.InstancedBufferAttribute(of, 4)); gg.instanceCount = cnt;
    const gm = new T.MeshLambertMaterial({ side: T.DoubleSide });
    gm.onBeforeCompile = s => {
      s.uniforms.t = time; s.uniforms.hT = { value: hTex }; s.uniforms.pl = grassPush;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 off; uniform float t; uniform sampler2D hT; uniform vec3 pl; varying float vH; varying float vR; varying vec3 vRel;')
        .replace('#include <begin_vertex>', `const float L=${L.toFixed(1)}; vec2 c=off.xy+L*floor((cameraPosition.xz-off.xy)/L+.5);
        vec4 hh=texture2D(hT,(c+120.5)/241.); float dist=distance(c,cameraPosition.xz);
        float sc=hh.g*(.55+off.w*.8)*smoothstep(L*.5,L*.34,dist); float ca=cos(off.z),sa=sin(off.z);
        vec3 p=position*vec3(1.,1.,1.)*sc*.95; p.xz=mat2(ca,sa,-sa,ca)*p.xz; float k=p.y;
        float wd=sin(t*1.7+c.x*.35+c.y*.22)*.5+sin(t*3.9+c.x*1.3+off.z)*.22; p.xz+=vec2(.8,.45)*wd*k*.42;
        vec2 aw=c-pl.xz; float pd=length(aw); p.xz+=aw/max(pd,.05)*smoothstep(.75,.1,pd)*k*.9; p.y*=1.-.6*smoothstep(.7,.1,pd);
        vec3 transformed=vec3(c.x+p.x,hh.r+p.y-.02,c.y+p.z); if(sc<.05) transformed=vec3(0.,-50.,0.); vH=position.y*1.8; vR=off.w; vRel=transformed-cameraPosition;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying float vR; varying vec3 vRel;')
        .replace('#include <map_fragment>', `diffuseColor.rgb=mix(vec3(.026,.030,.012),mix(vec3(.135,.118,.055),vec3(.075,.092,.036),vR),clamp(vH,0.,1.));`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.5,.95,.45)*pow(max(dot(normalize(vRel),${SUNV}),0.),4.)*clamp(vH,0.,1.);`);
    };
    const gr = new T.Mesh(gg, gm); gr.frustumCulled = false; gr.receiveShadow = true; scene.add(gr);
  }

  // ---- stone kit
  const marble = stoneMat({ scale: .42, desat: .72, gain: 2.5, tint: 0xf2e4d0, moss: .55, ns: .7 }), ashlar = stoneMat({ scale: .3, desat: .65, gain: 2.1, tint: 0xeadcc6, blocks: .5, moss: .6, ns: .8 });
  const burnt = stoneMat({ scale: .35, desat: .6, gain: 1.9, tint: 0xd8c8b4, blocks: .3, moss: .15, soot: .95 }), rockM = stoneMat({ scale: .22, desat: .45, gain: 1.35, moss: .75, ns: 1.3 });
  const wood = stoneMat({ scale: .8, desat: .8, gain: .55, tint: 0x6b5a4a, moss: 0, ns: 1.4 });
  const column = (h, r, brk, seed) => {
    const seg = 60, rows = 16, v = [], ix = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const a = i / seg * 6.28318, t = j / rows; let y = t * h; const lim = brk ? h * brk + fbm(Math.cos(a) * 1.4 + seed, Math.sin(a) * 1.4, seed) * r * 2.6 : h; y = Math.min(y, lim);
      const f = Math.pow(Math.abs(Math.sin(a * 10)), .7), k = y / h; let q = r * (1 - .2 * k * k) * (.93 + .07 * f) + fbm(Math.cos(a) * 3, y * 1.2, seed + Math.sin(a) * 3) * r * .05; if (brk && t * h > lim) q *= Math.max(0, 1 - (t * h - lim) / (h - lim) * 1.05);
      v.push(Math.cos(a) * q, y, Math.sin(a) * q);
      if (i < seg && j < rows) { const A = j * (seg + 1) + i, B = A + seg + 1; ix.push(A, B, A + 1, B, B + 1, A + 1); }
    }
    let c = new T.BufferGeometry(); c.setAttribute('position', new T.Float32BufferAttribute(v, 3)); c.setIndex(ix); c.computeVertexNormals(); const out = [c.toNonIndexed()];
    if (!brk) { const e = new T.LatheGeometry([[r * .8, 0], [r * .84, .08], [r * 1.2, r * .55], [r * 1.22, r * .65]].map(p => new T.Vector2(...p)), 32); e.translate(0, h, 0); e.deleteAttribute('uv'); const b = new T.BoxGeometry(r * 2.6, r * .5, r * 2.6); b.translate(0, h + r * .88, 0); b.deleteAttribute('uv'); out.push(e.toNonIndexed(), b.toNonIndexed()); }
    out.forEach(o => { for (const k in o.attributes) if (!/position|normal/.test(k)) o.deleteAttribute(k); }); return mergeGeometries(out);
  };
  const rockGeo = (s, det = 5) => { let r = mergeVertices((() => { const q = new T.IcosahedronGeometry(1, det); q.deleteAttribute('uv'); q.deleteAttribute('normal'); return q; })(), 1e-3); const p = r.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const c = fbm(x * 1.1 + s, y * 1.1, z * 1.1, 3) * .75, rid = Math.abs(noise(x * 2.6 + s, y * 2.6, z * 2.6)); const q = 1 + c - rid * .22 + Math.round(noise(x * 1.7, y * 3 + s, z * 1.7) * 2) * .05; p.setXYZ(i, x * q, y * q * .78, z * q); } r.computeVertexNormals(); return r; };
  const slab = (w, h, d) => { const b = new T.BoxGeometry(w, h, d); b.deleteAttribute('uv'); return b; };
  const mesh = (geo, m, x, y, z, ry = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); return o; };

  // rocks
  for (let v = 0; v < 3; v++) {
    const l = []; for (let i = 0, t = 0; i < 62 && t < 3000; t++) {
      const x = (R() - .5) * 215, z = (R() - .5) * 215, h = height(x, z), pd = pathDist(x, z); if (h < -1.6 || pd < 5 || (LEVEL ? pd < 8.5 || slope(x, z) > .8 || h > 9 : Math.hypot(x, z - 10) < 22 || Math.hypot(x, z + 76) < 24)) continue;
      const s = h < 1.2 ? .5 + R() * 1.9 : .35 + R() * R() * 3.6; l.push({ x, z, s, dy: -.18 * s, ry: R() * 6, rx: R() * .5, sy: .8 + R() * .5 }); if (s > .6) put(x, z, s * .95); i++;
    }
    inst(rockGeo(v * 7.3 + 2), rockM, l);
  }
  if (LEVEL) { buildPass(); return { hTex }; }
  { // sea stacks and shrine boulders
    const l = [[-34, 104, 7, 2.1], [-41, 112, 4, 1.7], [38, 108, 9, 2.3], [52, 98, 5, 1.8], [-95, 70, 10, 2], [-13, 70, 2.1, 1], [12, 71, 2.6, 1.1], [14, 60, 1.7, 1.2]].map(([x, z, s, sy], i) => ({ x, z, s, sy, dy: -.3 * s, ry: i * 2.1 })); l.forEach(q => put(q.x, q.z, q.s * .95)); inst(rockGeo(31, 9), rockM, l);
  }
  // shrine: ring of broken columns with the sword altar
  const ca = [], cb = [], cc = [], drums = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + .35, x = SHRINE.x + Math.cos(a) * 6.3, z = SHRINE.z + Math.sin(a) * 6.3; if (Math.abs(x) < 2.6) continue; ((i % 3 == 0) ? ca : i % 3 == 1 ? cb : cc).push({ x, z, dy: -.15, s: .8, ry: i, rz: (R() - .5) * .07 }); put(x, z, .55); }
  // path columns
  for (let i = 0; i < 9; i++) { const k = 2 + i * .72, a = PATH[Math.floor(k)], b = PATH[Math.floor(k) + 1]; if (!b) break; const f = k % 1, x = lerp(a[0], b[0], f), z = lerp(a[1], b[1], f), n = new T.Vector2(b[1] - a[1], a[0] - b[0]).normalize(); if (Math.hypot(x, z - 10) < 20 || Math.hypot(x, z - 64) < 9) continue; for (const s of [-1, 1]) { if (R() < .2) { drums.push({ x: x + n.x * s * 4.2, z: z + n.y * s * 4.2, dy: .38, rx: Math.PI / 2, rz: R() * 3, s: .85 }); continue; } const q = { x: x + n.x * s * 3.6, z: z + n.y * s * 3.6, dy: -.2, ry: R() * 6, rz: (R() - .5) * .1, s: .85 }; (R() < .35 ? ca : R() < .5 ? cb : cc).push(q); put(q.x, q.z, .6); } }
  for (let i = 0; i < 16; i++) { const a = R() * 6.28, r = 8 + R() * 12, x = i < 8 ? Math.cos(a) * r * .8 : Math.cos(a) * r, z = i < 8 ? 64 + Math.sin(a) * r * .6 : -52 + Math.sin(a) * 8; if (pathDist(x, z) < 2) continue; drums.push({ x, z, dy: .3, rx: Math.PI / 2 + (R() - .5) * .3, rz: R() * 3, s: .8 }); put(x, z, .6); }
  // temple
  const ty = 18, tz = TEMPLE.z, tc = []; const W2 = 9, D2 = 13;
  for (let s = 0; s < 4; s++) mesh(slab(W2 * 2 + 5.6 - s * 1.0, .42, D2 * 2 + 5.6 - s * 1.0), ashlar, 0, ty - .1 + s * .4, tz);
  const fl = ty + 1.31; const colAt = (x, z, b) => { (b ? (b == 1 ? cb : cc) : tc).push({ x, z, y: fl, s: 1.25, ry: R() * 6 }); put(x, z, .85, 8); };
  for (let i = 0; i < 6; i++) { colAt(-W2 + i * W2 * .4, tz + D2, 0); colAt(-W2 + i * W2 * .4, tz - D2, i % 3 == 1 ? 1 : 0); }
  for (let i = 1; i < 8; i++) { colAt(-W2, tz - D2 + i * D2 * .25, i == 5 ? 2 : 0); colAt(W2, tz - D2 + i * D2 * .25, i == 3 ? 1 : i == 4 ? 2 : 0); }
  const top = fl + 1.25 * (5.6 + .62 * 1.13); mesh(slab(W2 * 2 + 2.2, 1.1, 1.7), marble, 0, top + .5, tz + D2); mesh(slab(W2 * 2 + 2.6, .35, 2.1), marble, 0, top + 1.2, tz + D2); mesh(slab(1.7, 1.1, D2 * 2), marble, -W2, top + .5, tz); mesh(slab(1.7, 1.1, D2 * .9), marble, W2, top + .5, tz + D2 * .55);
  { const sh = new T.Shape(); sh.moveTo(-10.4, 0); sh.lineTo(-.6, 3.5); sh.lineTo(.4, 3.1); sh.lineTo(1.5, 3.2); sh.lineTo(6.4, 1.5); sh.lineTo(7, .9); sh.lineTo(10.4, 0); const e = new T.ExtrudeGeometry(sh, { depth: 1.3, bevelSize: .06, bevelThickness: .06, bevelSegments: 1 }); mesh(e, marble, 0, top + 1.37, tz + D2 - .65); }
  mesh(slab(12, 7.6, .9), ashlar, 0, fl + 3.8, tz - 6); mesh(slab(.9, 7.6, 14), ashlar, -5.8, fl + 3.8, tz + 1); mesh(slab(.9, 7.6, 14), ashlar, 5.8, fl + 3.8, tz + 1);
  mesh(slab(4.2, 7.6, .9), ashlar, -3.9, fl + 3.8, tz + 8); mesh(slab(4.2, 7.6, .9), ashlar, 3.9, fl + 3.8, tz + 8); mesh(slab(3.6, 1.8, .9), ashlar, 0, fl + 6.7, tz + 8);
  temple.door = mesh(slab(3.6, 5.9, .4), new T.MeshStandardMaterial({ color: 0x3a2412, metalness: .85, roughness: .5 }), 0, fl + 2.95, tz + 7.9);
  for (let i = -6; i <= 6; i++) { put(i, tz + 8, .7, 8); if (Math.abs(i) < 2) colliders.at(-1).door = true; put(i, tz - 6, .7, 8); } for (let i = -6; i < 8; i++) { put(-6, tz + i, .8, 8); put(6, tz + i, .8, 8); }
  inst(column(5.6, .62, 0, 1), marble, tc); if (ca.length) inst(column(5.6, .62, 0, 3), marble, ca); inst(column(5.6, .62, .55, 4), marble, cb); inst(column(5.6, .62, .27, 9), marble, cc); inst(column(1.5, .55, .93, 5), marble, drums);
  // altar
  mesh(slab(2.4, .3, 1.5), ashlar, SHRINE.x, 3.02, SHRINE.z); mesh(slab(1.8, .75, 1), marble, SHRINE.x, 3.5, SHRINE.z); put(SHRINE.x, SHRINE.z, 1.05);

  // ---- burnt village
  const wall = (x0, z0, x1, z1, h, door, seed) => {
    const len = Math.hypot(x1 - x0, z1 - z0), sh = new T.Shape(); sh.moveTo(0, -.4); if (door) { sh.lineTo(len / 2 - .7, -.4); sh.lineTo(len / 2 - .7, 2.05); sh.lineTo(len / 2 + .7, 2.05); sh.lineTo(len / 2 + .7, -.4); } sh.lineTo(len, -.4);
    for (let i = 16; i >= 0; i--) { const u = i / 16 * len; sh.lineTo(u, Math.max(door && Math.abs(u - len / 2) < 1 ? 2.35 : .5, h * (.72 + .55 * fbm(u * .6 + seed, seed, 1)) + noise(u * 4, seed) * .16)); }
    const e = new T.ExtrudeGeometry(sh, { depth: .42, bevelSize: .035, bevelThickness: .035, bevelSegments: 1 }); e.translate(0, 0, -.21); mesh(e, burnt, x0, height(x0, z0), z0, -Math.atan2(z1 - z0, x1 - x0));
    for (let u = 0; u <= len; u += .55) if (!door || Math.abs(u - len / 2) > .75) put(lerp(x0, x1, u / len), lerp(z0, z1, u / len), .38);
  };
  const beams = [];
  const house = (x, z, w, d, a, seed) => {
    const c = Math.cos(a), s = Math.sin(a), p = (u, v) => [x + u * c - v * s, z + u * s + v * c], A = p(-w, -d), B = p(w, -d), C = p(w, d), D = p(-w, d);
    wall(...A, ...B, 3.1, false, seed); wall(...B, ...C, 2.7, false, seed + 3); wall(...C, ...D, 3, true, seed + 7); wall(...D, ...A, 2.9, false, seed + 11);
    for (let i = 0; i < 4; i++) { const q = p((R() - .5) * w * 1.2, (R() - .5) * d); beams.push({ x: q[0], z: q[1], dy: 1.1 + R() * .5, rz: .7 + R() * .5, ry: R() * 6, s: 1 }); }
    const f = p(w * .3, -d * .3); addFire(f[0], f[1], 1.5 + R() * .7, true); 
  };
  const addFire = (x, z, s, big, y) => fires.push({ x, z, y: y ?? height(x, z), s, big });
  house(-13, 5, 3.4, 2.7, 1.45, 2); house(12.5, 3, 3.2, 2.8, -1.4, 5); house(-11, 20, 3, 2.5, 2.3, 8); house(13, 18, 3.6, 2.6, -2.2, 13);
  inst((() => { const b = slab(.2, 3.6, .17); return b; })(), wood, beams);
  { // village well-altar with the sacred brazier
    const bz = new T.LatheGeometry([[0, .7], [.42, .72], [.62, .98], [.58, 1.0], [.36, .8], [0, .78]].map(p => new T.Vector2(...p)), 28); const br = new T.MeshStandardMaterial({ color: 0x7a4a20, metalness: .9, roughness: .42, side: T.DoubleSide });
    mesh(new T.CylinderGeometry(1.5, 1.6, .5, 24), ashlar, 0, 5.8, 10); mesh(new T.CylinderGeometry(.3, .42, .75, 16), marble, 0, 6.4, 10); mesh(bz, br, 0, 6, 10); put(0, 10, 1.65); addFire(0, 10, .95, false, 6.85);
    // inside the temple: three unlit braziers before the goddess
    for (const [x, z] of [[-3.7, -70.2], [3.7, -70.2], [0, -75.2]]) { mesh(new T.CylinderGeometry(.24, .34, .5, 16), marble, x, 19.5, z); mesh(bz, br, x, 19.05, z); put(x, z, .62, 1); addFire(x, z, 0, false, 19.9); temple.fires.push(fires.at(-1)); }
    mesh(slab(3.4, .7, 1.7), marble, 0, 19.6, -78.6); put(-1.1, -78.7, .95, 8); put(0, -78.7, .95, 8); put(1.1, -78.7, .95, 8);
    const post = []; for (const [x, z] of [[-5, 27], [5, 27], [-4.5, -6], [4.5, -6], [-4, 73], [4, 73], [-6, -55], [6, -55]]) { post.push({ x, z }); put(x, z, .3); addFire(x, z, .5, false, height(x, z) + 1.95); }
    const pg = new T.LatheGeometry([[.22, 0], [.2, .08], [.06, .16], [.05, 1.6], [.2, 1.72], [.27, 1.95], [.23, 1.95], [0, 1.78]].map(p => new T.Vector2(...p)), 14); inst(pg, br, post);
    const pot = new T.LatheGeometry([[0, 0], [.14, 0], [.3, .35], [.27, .62], [.12, .78], [.17, .88]].map(p => new T.Vector2(...p)), 18), pl = []; for (let i = 0; i < 22; i++) { const a = R() * 6.28, r = 9 + R() * 8; pl.push({ x: Math.cos(a) * r, z: 10 + Math.sin(a) * r, s: .7 + R() * .8, rx: R() < .35 ? 1.5 : 0, ry: R() * 6, dy: .02 }); } inst(pot, new T.MeshStandardMaterial({ color: 0x7c4128, roughness: .8, side: T.DoubleSide }), pl);
    const rub = []; for (let i = 0; i < 130; i++) { const a = R() * 6.28, r = 7 + R() * 14; rub.push({ x: Math.cos(a) * r, z: 10 + Math.sin(a) * r, s: .08 + R() * R() * .34, rx: R() * 3, ry: R() * 3 }); } for (let i = 0; i < 90; i++) { const a = R() * 6.28, r = 2 + R() * 9; rub.push({ x: Math.cos(a) * r, z: 64 + Math.sin(a) * r, s: .07 + R() * R() * .3, rx: R() * 3, ry: R() * 3 }); } inst(rockGeo(50, 2), burnt, rub);
  }
  // ---- trees
  const tree = seed => {
    const r = rng(seed), out = []; const br = (p, d, len, rad, lv) => {
      const n = lv > 2 ? 4 : 3; let q = p.clone(), v = d.clone(); for (let i = 0; i < n; i++) {
        const r1 = rad * (1 - i / n * .45), r2 = rad * (1 - (i + 1) / n * .45), l = len / n; const c = new T.CylinderGeometry(r2, r1, l * 1.08, lv > 2 ? 9 : 5, 1, true); c.translate(0, l / 2, 0); c.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v)); c.translate(q.x, q.y, q.z); c.deleteAttribute('uv'); out.push(c); q.addScaledVector(v, l);
        v.add(new T.Vector3((r() - .5) * .55, (r() - .35) * .3, (r() - .5) * .55)).normalize(); if (lv > 0 && i > 0) { const w = v.clone().add(new T.Vector3((r() - .5) * 1.9, r() * .5, (r() - .5) * 1.9)).normalize(); br(q, w, len * .68, r2 * .62, lv - 1); }
      }
    }; br(new T.Vector3(0, -.2, 0), new T.Vector3(0, 1, 0), 2.7, .24, 4); return mergeGeometries(out);
  };
  const spot = (n, min, ok) => { const l = []; for (let t = 0; t < 4000 && l.length < n; t++) { const x = (R() - .5) * 190, z = (R() - .5) * 190; if (height(x, z) > 2.2 && pathDist(x, z) > min && slope(x, z) < .75 && Math.hypot(x, z - 10) > 21 && Math.hypot(x, z + 76) > 25 && ok(x, z)) { l.push({ x, z, ry: R() * 6, s: .9 + R() * .8 }); put(x, z, .4); } } return l; };
  for (let i = 0; i < 2; i++) inst(tree(21 + i * 4), wood, spot(15, 4.5, (x, z) => z > -30));
  {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 240; i++) { const t = Math.random(), sp = (1 - t) * 38; x.strokeStyle = `rgba(${40 + Math.random() * 45},${52 + Math.random() * 45},${26 + Math.random() * 20},1)`; x.lineWidth = 2.4; x.beginPath(); const X = 64 + (Math.random() - .5) * sp * 1.6, Y = 122 - t * 100; x.moveTo(X, Y); x.lineTo(X + (Math.random() - .5) * 22, Y - 9 - Math.random() * 12); x.stroke(); }
    const lt = new T.CanvasTexture(c); lt.colorSpace = T.SRGBColorSpace; const gs = []; for (let i = 0; i < 330; i++) { const t = Math.pow(R(), .8), y = .5 + t * 7.2, a = R() * 6.28, rr = (.85 * Math.pow(1 - t, .55) + .08) * Math.min(1, t * 6 + .45), p = new T.PlaneGeometry(.75, 1.05); p.rotateX(.25); p.rotateY(a + (R() - .5)); p.translate(Math.sin(a) * rr, y, Math.cos(a) * rr); const n = p.attributes.normal; for (let k = 0; k < 4; k++) n.setXYZ(k, Math.sin(a) * .9, .4, Math.cos(a) * .9); gs.push(p); }
    const m = new T.MeshStandardMaterial({ map: lt, alphaTest: .4, side: T.DoubleSide, roughness: .9 }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
    const l = spot(26, 5.5, (x, z) => z < 45); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { l.push({ x: s * 8.5, z: -30 - i * 6.5, s: 1 + R() * .3, ry: R() * 6 }); put(s * 8.5, -30 - i * 6.5, .5); } inst(mergeGeometries(gs), m, l);
  }
  for (let s = 0; s < 4; s++) floors.push({ x: 0, z: tz, w: W2 + 2.8 - s * .5, d: D2 + 2.8 - s * .5, y: ty + .11 + s * .4 });
  floors.push({ x: SHRINE.x, z: SHRINE.z, w: 1.2, d: .75, y: 3.17 });
  return { hTex, marble, ashlar, rockM, mesh };
}
export const grassPush = { value: new T.Vector3() };
