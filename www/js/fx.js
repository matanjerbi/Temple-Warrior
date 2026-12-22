// Fire, smoke, embers, blood-dust and sword trails.
import * as T from 'three';
import { time, FOG_FN } from './common.js';
export class Particles {
  constructor(scene, max, add) {
    this.max = max; this.n = 0; this.p = Array.from({ length: max }, () => ({ l: 0 })); this.i = 0; const g = this.g = new T.BufferGeometry();
    for (const [k, s] of [['position', 3], ['col', 4], ['sz', 2]]) { const a = new T.BufferAttribute(new Float32Array(max * s), s); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); }
    this.m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, uniforms: { h: { value: 800 } },
      vertexShader: 'attribute vec4 col;attribute vec2 sz;uniform float h;varying vec4 c;varying float r;void main(){c=col;r=sz.y;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(sz.x*h/max(-p.z,.1),400.);gl_Position=projectionMatrix*p;}',
      fragmentShader: `varying vec4 c;varying float r;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec2 u=gl_PointCoord-.5;float d=length(u)*2.;float a=${add ? 'pow(max(1.-d,0.),2.)' : 'smoothstep(1.,.1,d)*smoothstep(.15,.75,n(gl_PointCoord*3.5+r*37.)*.6+n(gl_PointCoord*8.+r*11.)*.4+(1.-d)*.35)'};if(a*c.a<.004)discard;gl_FragColor=vec4(c.rgb,c.a*a);}` });
    this.o = new T.Points(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = add ? 4 : 3; scene.add(this.o);
  }
  // o: x,y,z,vx,vy,vz,life,size,grow,r,g,b,a,drag,grav
  add(o) { const p = this.p[this.i = (this.i + 1) % this.max]; Object.assign(p, { vx: 0, vy: 0, vz: 0, grow: 0, a: 1, drag: 0, grav: 0, life: 1, seed: Math.random() }, o); p.l = p.life; }
  update(dt) {
    const A = this.g.attributes; let n = 0; for (const p of this.p) if (p.l > 0) {
      p.l -= dt; if (p.l <= 0) continue; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      const t = p.l / p.life; A.position.setXYZ(n, p.x, p.y, p.z); A.col.setXYZW(n, p.r, p.g, p.b, p.a * Math.min(1, t * 2) * Math.min(1, (1 - t) * 8)); A.sz.setXY(n, p.size, p.seed); n++;
    }
    this.g.setDrawRange(0, n); for (const k in A) A[k].needsUpdate = true;
  }
}
export function makeFires(scene, fires) {
  const g = new T.InstancedBufferGeometry(); const q = new T.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const a = []; fires.forEach((f, i) => { const n = f.big ? 4 : 1; for (let k = 0; k < n; k++) a.push(f.x + (k ? (Math.sin(k * 2.4 + i) * .8) : 0), f.y - .05, f.z + (k ? Math.cos(k * 2.4 + i) * .8 : 0), f.s * (k ? .75 : 1.1)); });
  g.setAttribute('off', new T.InstancedBufferAttribute(new Float32Array(a), 4)); g.instanceCount = a.length / 4;
  const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { t: time },
    vertexShader: `attribute vec4 off;varying vec2 u;varying float s;void main(){u=uv;s=off.x*3.1+off.z;vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));vec3 p=off.xyz+r*position.x*off.w*1.5+vec3(0.,(position.y+.5)*off.w*2.1,0.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 u;varying float s;uniform float t;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){return n(p)*.5+n(p*2.1+3.)*.27+n(p*4.3+7.)*.15+n(p*8.7)*.08;}
      void main(){vec2 p=u;float w=fb(vec2(p.x*3.+s,p.y*2.2-t*1.9));p.x+=(w-.5)*.55*p.y;float x=abs(p.x-.5)*2.;float sh=1.-x/(.62*pow(1.-p.y,.6)+.02);float f=fb(vec2(p.x*5.+s,p.y*3.-t*2.8));float k=clamp(sh,0.,1.)*1.5-p.y*.75+f*1.1-.62;k*=smoothstep(0.,.07,p.y);float a=smoothstep(0.,.55,k);if(a<.01)discard;
      vec3 c=mix(vec3(1.4,.16,.02),vec3(3.6,1.35,.28),smoothstep(.1,.65,k));c=mix(c,vec3(5.,3.2,1.3),smoothstep(.65,1.2,k));gl_FragColor=vec4(c*a,a);}` }));
  m.frustumCulled = false; m.renderOrder = 4; scene.add(m);
  // change a small fire's size at runtime (0 = unlit)
  let k = 0; const idx = fires.map(f => { const i = k; k += f.big ? 4 : 1; return i; }); return (f, s) => { f.s = s; const at = g.attributes.off; at.setW(idx[fires.indexOf(f)], s * 1.1); at.needsUpdate = true; };
}
export class Trail {
  constructor(scene, n = 16) {
    this.n = n; this.h = []; const g = this.g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3)); const u = new Float32Array(n * 4), ix = []; for (let i = 0; i < n; i++) { u.set([i / (n - 1), 0, i / (n - 1), 1], i * 4); if (i < n - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } g.setAttribute('uv', new T.BufferAttribute(u, 2)); g.setIndex(ix);
    this.m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { a: { value: 0 }, c: { value: new T.Color(.9, .75, .55) } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float a;uniform vec3 c;void main(){float k=pow(1.-u.x,1.6)*smoothstep(0.,.9,u.y)*(.55+.45*smoothstep(.8,1.,u.y));gl_FragColor=vec4(c*k*a,k*a);}' });
    const o = new T.Mesh(g, this.m); o.frustumCulled = false; o.renderOrder = 5; scene.add(o);
  }
  update(a, b, on, dt) {
    this.m.uniforms.a.value = Math.max(0, Math.min(.38, this.m.uniforms.a.value + (on ? dt * 14 : -dt * 7))); if (!this.h.length) for (let i = 0; i < this.n; i++) this.h.push([a.clone(), b.clone()]);
    const l = this.h.pop(); l[0].copy(a); l[1].copy(b); this.h.unshift(l); const p = this.g.attributes.position; this.h.forEach((e, i) => { p.setXYZ(i * 2, e[0].x, e[0].y, e[0].z); p.setXYZ(i * 2 + 1, e[1].x, e[1].y, e[1].z); }); p.needsUpdate = true;
  }
}
