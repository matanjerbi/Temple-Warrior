// Shared helpers: noise, atmospheric fog, texture loading and the triplanar stone material.
import * as T from 'three';
// Which map to build. Progress decides it; changing map reloads the page.
export const store = { get(k) { try { return localStorage.getItem('tw_' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('tw_' + k, v); } catch { } } };
export const levelOf = cp => cp == 3 || cp == 4 ? 1 : 0;
export const LEVEL = levelOf(+store.get('cp') || 0);
export const SUN = (LEVEL ? new T.Vector3(.50, .33, -.80) : new T.Vector3(-0.62, 0.27, -0.74)).normalize();
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); n = Math.imul(n ^ n >>> 13, 1103515245); return ((n ^ n >>> 16) >>> 0) / 4294967295; };
export function noise(x, y, z = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z;
  const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y), w = z * z * (3 - 2 * z);
  const f = k => lerp(lerp(hash(X, Y, Z + k), hash(X + 1, Y, Z + k), u), lerp(hash(X, Y + 1, Z + k), hash(X + 1, Y + 1, Z + k), u), v);
  return lerp(f(0), f(1), w) * 2 - 1;
}
export function fbm(x, y, z = 0, o = 4) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z *= 2.03; a *= .5; } return s; }

// Height-based fog that glows toward the sun. Replaces the stock fog everywhere.
const S = `vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)})`;
export const FOG_FN = `
vec3 applyFog(vec3 c, vec3 rel, vec3 fogCol, float dens){
  float d=length(rel); vec3 dir=rel/max(d,.001); float hh=max(cameraPosition.y+rel.y,0.);
  float a=1.-exp(-d*dens*(.3+1.5*exp(-hh*.16)));
  float s=max(dot(dir,${S}),0.);
  vec3 fc=mix(fogCol,vec3(.95,.48,.23),pow(s,6.)*.6);
  return mix(c,fc,clamp(a,0.,.97));
}`;
T.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFW;\n#endif';
T.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFW=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';
T.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nuniform vec3 fogColor;\nuniform float fogDensity;\nvarying vec3 vFW;\n${FOG_FN}\n#endif`;
T.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb=applyFog(gl_FragColor.rgb,vFW,fogColor,fogDensity);\n#endif\ngl_FragColor=clamp(gl_FragColor,vec4(0.),vec4(40.));';
export const SUNV = S;

export const manager = new T.LoadingManager();
const tl = new T.TextureLoader(manager);
export const tex = {};
export function loadTex(name, file, srgb = false, aniso = 4) {
  const t = tl.load('assets/' + file); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = aniso;
  if (srgb) t.colorSpace = T.SRGBColorSpace; return tex[name] = t;
}
export const time = { value: 0 };

/* Triplanar rock/marble. opts: scale, tint, desat, gain, moss, blocks (mortar lines), soot, local (bind-space, for statues) */
export function stoneMat(o = {}) {
  o = { scale: .3, tint: 0xffffff, desat: .6, gain: 1.7, moss: .5, blocks: 0, soot: 0, local: false, rough: .88, ns: 1, ...o };
  const m = new T.MeshStandardMaterial({ color: o.tint, roughness: o.rough, metalness: 0, side: o.side || T.FrontSide });
  m.onBeforeCompile = s => {
    s.uniforms.tC = { value: tex.rock_c }; s.uniforms.tN = { value: tex.rock_n };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying vec3 vUpN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      mat4 mm=modelMatrix;
      #ifdef USE_INSTANCING
      mm=mm*instanceMatrix;
      #endif
      ${o.local ? 'vWP=position*' + o.local.toFixed(2) + '; vWN=normal;' : 'vWP=(mm*vec4(transformed,1.)).xyz; vWN=mat3(mm)*objectNormal;'}
      vUpN=mat3(mm)*objectNormal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; varying vec3 vWN; varying vec3 vUpN; uniform sampler2D tC,tN;
      vec3 tri(sampler2D t, vec3 p, vec3 w){ return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xz).rgb*w.y+texture2D(t,p.xy).rgb*w.z; }`)
      .replace('#include <map_fragment>', `
      vec3 wn0=normalize(vWN); vec3 bw=pow(abs(wn0),vec3(5.)); bw/=bw.x+bw.y+bw.z; vec3 tp=vWP*${o.scale.toFixed(3)};
      vec3 tc=tri(tC,tp,bw); float big=tri(tC,tp*.17+.3,bw).g;
      float lum=dot(tc,vec3(.3,.55,.15));
      tc=mix(tc,vec3(lum),${o.desat.toFixed(2)})*${o.gain.toFixed(2)};
      tc*=.55+big*3.2;
      float mortar=0.;
      ${o.blocks ? `{ vec2 q=abs(wn0.x)>abs(wn0.z)?vWP.zy:vWP.xy; if(abs(wn0.y)>.7) q=vWP.xz;
        q/=vec2(${(o.blocks * 2).toFixed(2)},${o.blocks.toFixed(2)}); float row=floor(q.y); q.x+=fract(row*.5)+.13*sin(row*7.);
        vec2 f=abs(fract(q)-.5); vec2 e=vec2(${(o.blocks * 2).toFixed(2)},${o.blocks.toFixed(2)})*(.5-f)+(lum-.2)*.03;
        mortar=1.-smoothstep(.008,.035,min(e.x,e.y)); tc*=1.-.62*mortar; tc*=.82+.36*fract(sin(dot(vec2(floor(q.x),row),vec2(12.9,78.2)))*4375.5); }` : ''}
      float mo=smoothstep(.35,.95,normalize(vUpN).y+(big-.2)*2.2)*${o.moss.toFixed(2)};
      tc=mix(tc,vec3(.13,.135,.05)*(.5+lum*3.),mo);
      ${o.soot ? `tc*=mix(1.,.16,smoothstep(.2,.75,big*2.2+vWP.y*.06-.15)*${o.soot.toFixed(2)});` : ''}
      diffuseColor.rgb*=tc;`)
      .replace('#include <normal_fragment_maps>', `
      { vec3 a=texture2D(tN,tp.zy).xyz*2.-1., b=texture2D(tN,tp.xz).xyz*2.-1., c=texture2D(tN,tp.xy).xyz*2.-1.;
        vec3 dn=bw.x*vec3(0.,a.y,a.x)+bw.y*vec3(b.x,0.,b.y)+bw.z*vec3(c.x,c.y,0.);
        ${o.local ? 'normal=normalize(normal+(viewMatrix*vec4(dn,0.)).xyz*' + o.ns.toFixed(2) + ');' : 'normal=normalize((viewMatrix*vec4(wn0*(gl_FrontFacing?1.:-1.)+dn*' + o.ns.toFixed(2) + ',0.)).xyz);'} }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*(.8+lum*.6)+mortar*.1;');
  };
  m.customProgramCacheKey = () => 'stone' + JSON.stringify(o);
  return m;
}
