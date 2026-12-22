// HDR pipeline: MSAA scene target -> bloom + sun shafts -> filmic tone mapping and grading.
import * as T from 'three';
import { SUN } from './common.js';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(renderer, samples) {
    this.r = renderer; this.scene = new T.Scene(); this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new T.Mesh(new T.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.scene.add(this.q);
    const o = { type: T.HalfFloatType, depthBuffer: false }; this.main = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples });
    this.a = [0, 1, 2].map(() => new T.WebGLRenderTarget(4, 4, o)); this.b = [0, 1, 2].map(() => new T.WebGLRenderTarget(4, 4, o));
    const m = (fs, u) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    this.bright = m(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float th;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(i%2,i/2)-.5;vec3 q=texture2D(t,vUv+o*px*2.).rgb;if(q.r>=0.&&q.r<1e4)c+=min(q,vec3(12.));}c*=.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(th,th+1.2,l),1.);}`, { t: { value: null }, px: { value: new T.Vector2() }, th: { value: .95 } });
    this.blur = m(`varying vec2 vUv;uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,vUv).rgb*.227;c+=(texture2D(t,vUv+d*1.385).rgb+texture2D(t,vUv-d*1.385).rgb)*.316;c+=(texture2D(t,vUv+d*3.231).rgb+texture2D(t,vUv-d*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`, { t: { value: null }, d: { value: new T.Vector2() } });
    this.fin = m(`varying vec2 vUv;uniform sampler2D t,b0,b1,b2;uniform vec3 sun;uniform float time,hurt,fade,asp;
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){ vec3 c=texture2D(t,vUv).rgb; if(!(c.r>=0.&&c.g>=0.&&c.b>=0.&&c.r<1e4)) c=(texture2D(t,vUv+vec2(.0022,.0)).rgb+texture2D(t,vUv-vec2(.0,.003)).rgb)*.5; if(!(c.r>=0.&&c.r<1e4)) c=vec3(.1); vec3 bl=texture2D(b0,vUv).rgb*.32+texture2D(b1,vUv).rgb*.34+texture2D(b2,vUv).rgb*.4; c+=bl*.42;
        if(sun.z>0.){ vec2 d=(sun.xy-vUv)/14.; vec2 p=vUv; vec3 s=vec3(0.); float w=1.; for(int i=0;i<14;i++){p+=d;s+=texture2D(b1,p).rgb*w;w*=.93;} c+=s*.019*sun.z*vec3(1.,.8,.55); }
        c*=1.18; c=aces(c); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,.96); c=mix(c,c*c*(3.-2.*c),.42); c=mix(c*vec3(.93,1.0,1.08),c*vec3(1.05,1.,.93),smoothstep(.1,.65,l));
        vec2 v=(vUv-.5)*vec2(min(asp,1.6)/1.6,1.); float vg=dot(v,v); c*=1.-vg*1.05; c=mix(c,vec3(.32,.0,.0)*(.3+l),clamp(hurt*vg*2.2,0.,.6));
        c=pow(c,vec3(1./2.2)); c+=(fract(sin(dot(vUv*vec2(913.,717.)+time,vec2(12.98,78.23)))*43758.5)-.5)*.022; gl_FragColor=vec4(c*(1.-fade),1.); }`,
      { t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, sun: { value: new T.Vector3() }, time: { value: 0 }, hurt: { value: 0 }, fade: { value: 1 }, asp: { value: 1 } });
  }
  size(w, h) { this.main.setSize(w, h); for (let i = 0; i < 3; i++) { const k = 4 << i; this.a[i].setSize(Math.max(2, w / k | 0), Math.max(2, h / k | 0)); this.b[i].setSize(Math.max(2, w / k | 0), Math.max(2, h / k | 0)); } this.w = w; this.h = h; }
  pass(m, to) { this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene, cam, t) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, cam);
    this.bright.uniforms.t.value = this.main.texture; this.bright.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(this.bright, this.a[0]);
    for (let i = 0; i < 3; i++) { const A = this.a[i], B = this.b[i], u = this.blur.uniforms; u.t.value = i ? this.a[i - 1].texture : A.texture; u.d.value.set(1 / A.width, 0); this.pass(this.blur, B); u.t.value = B.texture; u.d.value.set(0, 1 / A.height); this.pass(this.blur, A); }
    const u = this.fin.uniforms, d = cam.getWorldDirection(new T.Vector3()).dot(SUN), p = SUN.clone().multiplyScalar(500).add(cam.position).project(cam);
    u.sun.value.set(p.x * .5 + .5, p.y * .5 + .5, Math.max(0, d) ** 2); u.t.value = this.main.texture; u.b0.value = this.a[0].texture; u.b1.value = this.a[1].texture; u.b2.value = this.a[2].texture; u.time.value = t % 10; u.asp.value = this.w / this.h; this.pass(this.fin, null);
  }
}
