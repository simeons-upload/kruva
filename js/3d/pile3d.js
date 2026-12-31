// pile3d.js - a real-time tower of closed board game boxes.
//
//   const pile = createPile(canvas, { catalog, show, onSelect });
//   pile.setVisible(ids)   any catalogue ids, bottom to top, at most 8. Safe to call at any time.
//   pile.select(id) / pile.deselect() / pile.screenRect(id) / pile.dispose()
//
// catalog: [{ id, title, color (or c), ink, w, d = w, h, cover, spine, side?, tray? }], sizes in cm.
//   cover / spine / side: URL, <img>, <canvas>, ImageBitmap, or a function returning one of
//   these or a promise of it. Asked for once, when the box is first shown.
// options: hold {x, y, size, width} or (aspect, w, h) => it, padTop, padBottom, fillWidth, angle,
//   elevation, shadow, feather, reducedMotion, maxDpr, keepTextures.
//
// How the light works: there are no shadow maps and no post effects. Every
// pixel asks each box "how much of the softbox do you hide from me?", which has a
// closed-form answer for boxes. Shadows are therefore crisp where things touch, soft
// further away, free of noise, sharp at any resolution, and always in sync with motion.
import {
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, Mesh, BufferGeometry, BufferAttribute,
  PlaneGeometry, ShaderMaterial, Texture, Vector2, Vector3, Quaternion, Matrix4,
  Color, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter, ClampToEdgeWrapping,
  NoToneMapping, NormalBlending, NoBlending,
} from './three.min.js';

const MAX = 16;                    // boxes that can shade each other at once (8 at rest + leaving ones)
const DEG = Math.PI / 180;
const G = 760;                     // cm/s^2, a touch slower than real so the eye can follow
const LIGHT = new Vector3(-0.50, 0.92, 0.66).normalize();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/* ------------------------------------------------------------------ shaders */

const COMMON = /* glsl */`
precision highp float;
#define MAXB ${MAX}
uniform int uN;
uniform mat4 uInv[MAXB];     // world -> box
uniform vec3 uHalf[MAXB];
uniform vec3 uCol[MAXB];
uniform vec3 uLoc[MAXB];     // light direction in box space
uniform vec3 uLight;
uniform vec2 uRes;
uniform float uFeather;

// Share of the softbox hidden behind one pair of silhouette edges. The penumbra
// grows with the distance to the edge that casts it.
float gPx = .02;           // never let a shadow edge get thinner than a pixel
float slot(vec2 p, vec2 h, vec2 l, float ta){
  float l2 = max(dot(l,l), 1e-4);
  vec2 n = vec2(-l.y, l.x) * inversesqrt(l2);
  vec2 q = vec2(n.x < 0. ? -h.x : h.x, n.y < 0. ? -h.y : h.y);
  float m = dot(q, n), s = dot(p, n);
  float wp = gPx + ta * clamp(dot( q - p, l) / l2, 0., 90.);
  float wm = gPx + ta * clamp(dot(-q - p, l) / l2, 0., 90.);
  // covered span of the lamp, so stacked boxes add up to one seamless shadow
  return max(0., smoothstep(-wp, wp, m - s) + smoothstep(-wm, wm, m + s) - 1.);
}
float hidden(vec3 p, vec3 h, vec3 L, float ta){
  vec3 o = sign(L) * p - h;
  if (max(o.x, max(o.y, o.z)) > -1e-3) return 0.;      // box is behind us
  float c = slot(p.yz, h.yz, L.yz, ta);
  if (c < .004) return 0.;
  return c * slot(p.zx, h.zx, L.zx, ta) * slot(p.xy, h.xy, L.xy, ta);
}
float sd(vec3 q){ return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.); }

// key: visibility of the softbox. ao: openness to the room. bleed: colour of what blocks it.
void lightAt(vec3 p, vec3 n, int self, vec4 H, float ta, out float key, out float ao, out vec3 bleed){
  float hid = 0.;
  gPx = .02 + .75 * max(length(dFdx(p)), length(dFdy(p)));
  vec4 dm = vec4(1e3);
  vec3 bc = vec3(0.); float bw = 1e-3;
  for (int i = 0; i < MAXB; i++){
    if (i >= uN) break;
    vec3 a = (uInv[i] * vec4(p, 1.)).xyz;
    vec3 h = uHalf[i];
    if (i != self) hid += hidden(a, h, uLoc[i], ta);
    if (i != self && sd(abs(a) - h) < H.w * 1.6){
      vec3 nl = mat3(uInv[i]) * n;
      vec4 d = vec4(sd(abs(a + nl*H.x) - h), sd(abs(a + nl*H.y) - h),
                    sd(abs(a + nl*H.z) - h), sd(abs(a + nl*H.w) - h));
      dm = min(dm, d);
      vec4 w = clamp((H - d) / H, 0., 1.);
      float ww = dot(w*w, vec4(.25));
      bc += uCol[i] * ww; bw += ww;
    }
  }
  float k = max(.25 - abs(hid - 1.), 0.);               // soft knee: no visible plateau edge
  key = 1. - (min(hid, 1.) - k * k);
  // the ground closes off the lower half for walls
  if (n.y < .9){ dm = min(dm, vec4(p.y * 1.5) + H * (n.y + .30)); }
  vec4 occ = clamp((H - dm) / H, 0., 1.);
  occ.w *= occ.w;
  ao = 1. - dot(occ, vec4(.22, .28, .28, .22));
  bleed = bc / bw;
}
vec3 toSRGB(vec3 c){
  c = clamp(c, 0., 1.);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
}
float dither(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; }
float feather(){
  vec2 e = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy) / max(uFeather, 1.);
  return smoothstep(0., 1., min(e.x, e.y));
}
`;

const BOX_VERT = /* glsl */`
attribute float aFace;
uniform vec2 uHalfSelf; uniform vec2 uBow;
attribute vec2 aUv;
attribute float aFold;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vL;
varying float vFace; varying float vFold;
varying vec3 vBu; varying vec3 vBv; varying vec2 vB;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vL = position; vN = mat3(modelMatrix) * normal;
  // board is never perfectly flat: each panel bows by a degree or two
  vec3 bu = aFace == 2. ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
  vec3 bv = (aFace == 1. || aFace == 2.) ? vec3(0.,1.,0.) : vec3(0.,0.,1.);
  vB = vec2(dot(position, bu), dot(position, bv)) / uHalfSelf * uBow;
  vBu = mat3(modelMatrix) * bu; vBv = mat3(modelMatrix) * bv;
  vUv = aUv; vFace = aFace; vFold = aFold;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const BOX_FRAG = COMMON + /* glsl */`
uniform sampler2D uCover, uSpine, uSide;
uniform vec3 uFlat;
uniform vec3 uHas;           // which textures are ready
uniform vec2 uSideFit, uSpineFit;
uniform float uTray;         // 1 on the bottom part of the box
uniform float uLipY;         // local y of the lid's lower edge
uniform float uGain, uMatte;
uniform int uSelf;
uniform float uTop;          // tower height, for the light fall-off
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vL;
varying float vFace; varying float vFold;
varying vec3 vBu; varying vec3 vBv; varying vec2 vB;

void main(){
  vec3 n = normalize(vN + (vB.x * vBu + vB.y * vBv));
  vec3 v = normalize(cameraPosition - vP);
  int f = int(vFace + .5);

  vec3 alb = uFlat;
  // sampled outside the branches so mip levels stay correct
  vec4 tc = texture2D(uCover, vUv, -.55);
  vec4 ts = texture2D(uSpine, (vUv - .5) * uSpineFit + .5, -.55);
  vec4 td = texture2D(uSide, (vUv - .5) * uSideFit + .5, -.55);
  if (uTray < .5){
    if (f == 0) alb = mix(alb, tc.rgb, uHas.x);
    else if (f == 1) alb = mix(alb, ts.rgb, uHas.y);
    else if (f == 2) alb = mix(alb, td.rgb, uHas.z);
  }

  float key, ao; vec3 bleed;
  lightAt(vP, n, uSelf, vec4(.35, 1.2, 3.4, 8.), .17, key, ao, bleed);

  float nl = dot(n, uLight);
  // a softbox wraps a little past the terminator
  float wrap = max(0., (nl + .10) / 1.10); wrap *= smoothstep(-.10, .12, nl);

  if (uTray > .5){                      // the lid's lip shades the inset bottom
    float dy = uLipY - vL.y;
    key *= mix(.12, 1., smoothstep(.02, .55, dy));
    ao *= mix(.42, 1., smoothstep(0., .8, dy));
  }

  // room light: white ceiling above, bright paper floor below
  float up = n.y * .5 + .5;
  float room = mix(.43, .37, up);
  float side = dot(n, normalize(vec3(.75, .15, .65)));
  room += .06 * side;
  float fall = mix(.90, 1.0, clamp(vP.y / max(uTop, 20.), 0., 1.));

  // light that reaches a corner has bounced off the neighbours, so it takes their colour
  vec3 aoc = ao + (1. - ao) * (bleed * .28 + alb * .22);
  vec3 E = vec3(.80 * wrap * key * fall) + room * aoc;
  vec3 c = alb * E * uGain;

  // satin print finish: a wide, weak reflection of a bright room, never a hot spot
  float nv = clamp(dot(n, v), 0., 1.);
  vec3 r = reflect(-v, n);
  float env = mix(.25, 1., smoothstep(-.1, .75, r.y)) * mix(.55, 1., smoothstep(.9, -.6, r.x + r.z * .3));
  float F = (.024 + .20 * pow(1. - nv, 4.)) * uMatte;
  c = c * (1. - F) + F * env * ao * mix(.45, 1., key);

  // folded paper shows a hair of white board on the creases
  c += vFold * .035 * E;

  float a = feather();
  gl_FragColor = vec4((toSRGB(c) + dither() / 255.) * a, a);
}`;

const FLOOR_FRAG = COMMON + /* glsl */`
uniform vec3 uTint;
uniform float uReach;
uniform vec2 uLow;
varying vec3 vP;
void main(){
  float key, ao; vec3 bleed;
  lightAt(vP, vec3(0., 1., 0.), -1, vec4(.8, 3.5, 12., 32.), .31, key, ao, bleed);
  float hid = 1. - key; hid = mix(hid, hid * hid, .6);     // long, slow edge like a large softbox
  float lit = 1. - .56 * hid - .44 * (1. - ao);
  float far = 1. - smoothstep(uReach * .55, uReach, length(vP.xz));
  lit = mix(1., lit, far);
  // canvas is blended in display space, so convert the light ratio before using it as alpha
  float a = 1. - pow(clamp(lit, .0, 1.), 1. / 2.2);
  vec3 tint = mix(uTint, toSRGB(bleed) * .5, .30 * (1. - ao));
  vec2 e = min(gl_FragCoord.xy, uLow - gl_FragCoord.xy) / (uLow * vec2(.17, .10));
  a = clamp(a * smoothstep(0., 1., min(e.x, e.y)) + dither() / 255., 0., 1.);
  gl_FragColor = vec4(tint * a, a);
}`;
// The floor shadow is soft by nature, so it is computed at CSS resolution and laid under the boxes.
const LAY_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uMap; uniform vec2 uRes;
void main(){
  vec4 c = texture2D(uMap, gl_FragCoord.xy / uRes);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  gl_FragColor = c.a < .002 ? vec4(0.) : max(c + vec4(0., 0., 0., n / 255.), 0.);
}`;
const FLOOR_VERT = /* glsl */`
varying vec3 vP;
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/* ----------------------------------------------------------------- geometry */

// Box with softly rounded edges. Each face owns its half of every fold, so printed art
// runs right up to and around the edge the way wrapped paper does.
function roundedBox(w, h, d, r, uvBox) {
  const seg = 3, line = [];
  for (let i = 0; i <= seg; i++) line.push(Math.tan((i / seg) * 45 * DEG)); // 0..1 across the bevel
  const pos = [], nor = [], uv = [], face = [], fold = [], idx = [];
  const H = [w / 2, h / 2, d / 2];
  // axis, sign, u axis, u sign, v axis, v sign, face id (0 cover, 1 spine, 2 side, 3 underside)
  const faces = [
    [1, 1, 0, 1, 2, -1, 0], [2, 1, 0, 1, 1, 1, 1], [2, -1, 0, -1, 1, 1, 1],
    [0, 1, 2, -1, 1, 1, 2], [0, -1, 2, 1, 1, 1, 2], [1, -1, 0, 1, 2, 1, 3],
  ];
  const ticks = (half) => {
    const t = [];
    for (let i = seg; i >= 0; i--) t.push([-(half - r) - r * line[i], line[i]]);
    for (let i = 0; i <= seg; i++) t.push([(half - r) + r * line[i], line[i]]);
    return t;
  };
  for (const [ax, as, ux, us, vx, vs, id] of faces) {
    const tu = ticks(H[ux]), tv = ticks(H[vx]), base = pos.length / 3, n = tu.length;
    for (const [b, fb] of tv) for (const [a, fa] of tu) {
      const p = [0, 0, 0]; p[ax] = as * H[ax]; p[ux] = us * a; p[vx] = vs * b;
      const inner = p.map((c, k) => clamp(c, -(H[k] - r), H[k] - r));
      const dv = p.map((c, k) => c - inner[k]); const L = Math.hypot(...dv);
      const nn = dv.map((c) => c / L);
      pos.push(...inner.map((c, k) => c + nn[k] * r)); nor.push(...nn);
      const U = a / (2 * H[ux]) + 0.5, V = b / (2 * H[vx]) + 0.5;
      uv.push(U, id === 1 || id === 2 ? uvBox[0] + V * (uvBox[1] - uvBox[0]) : V);
      face.push(id); fold.push(Math.pow(Math.max(fa, fb), 2));
    }
    for (let j = 0; j < tv.length - 1; j++) for (let i = 0; i < n - 1; i++) {
      const q = base + j * n + i;
      idx.push(q, q + 1, q + n + 1, q, q + n + 1, q + n);
    }
  }
  const g = new BufferGeometry();
  const at = (name, arr, k) => g.setAttribute(name, new BufferAttribute(new Float32Array(arr), k));
  at('position', pos, 3); at('normal', nor, 3); at('aUv', uv, 2); at('aFace', face, 1); at('aFold', fold, 1);
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/* ------------------------------------------------------------------ helpers */

// Art can be a URL, an image, a canvas, an ImageBitmap, or a function returning any of these
// or a promise of one. URLs are decoded off the main thread so a landing box never stutters.
async function loadArt(src) {
  try {
    if (typeof src === 'function') src = src();
    src = await src;
    if (!src) return null;
    if (typeof src !== 'string') {
      if (src instanceof HTMLImageElement && !src.complete) await src.decode();
      return { img: src, flip: !(typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) };
    }
    if (typeof createImageBitmap === 'function' && !/^data:image\/svg|\.svg(\?|$)/i.test(src)) {
      try {
        const r = await fetch(src); if (!r.ok) throw 0;
        return { img: await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none' }), flip: false };
      } catch { /* fall through to <img> */ }
    }
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = src; await im.decode();
    return { img: im, flip: true };
  } catch { return null; }
}
const spring = (o, k, target, w, z, dt) => {
  const vk = k + 'V';
  o[vk] += (-2 * z * w * o[vk] - w * w * (o[k] - target)) * dt;
  o[k] += o[vk] * dt;
};
const seedOf = (id) => { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 9973; };
function hasWebGL2() {
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; }
}
const normal = (b) => ({ ...b, color: b.color || b.c || '#888888', ink: b.ink || '#ffffff', d: b.d ?? b.w });

/* --------------------------------------------------------------------- pile */

export function createPile(canvas, opts = {}) {
  const defs = (opts.catalog || opts.boxes || []).map(normal);
  const known = new Map(defs.map((d) => [d.id, d]));
  const cap = Math.min(opts.max ?? 8, MAX - 4);
  const pickIds = (ids) => [...new Set(ids ?? defs.map((d) => d.id))].filter((id) => known.has(id)).slice(0, cap);
  const first = pickIds(opts.show);
  const onSelect = opts.onSelect || (() => {});
  if (opts.forceFallback || !hasWebGL2()) return flatPile(canvas, known, pickIds, first, onSelect);

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  } catch { return flatPile(canvas, known, pickIds, first, onSelect); }

  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => opts.reducedMotion ?? mq.matches;

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;        // print colours must come out as printed
  renderer.setClearColor(0x000000, 0);
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const camera = new PerspectiveCamera(opts.fov ?? 19, 1, 10, 900);
  const elev = (opts.elevation ?? 18) * DEG;
  const maxW = Math.max(...defs.map((b) => Math.max(b.w, b.d)), 10);

  const shared = {
    uN: { value: 0 },
    uInv: { value: Array.from({ length: MAX }, () => new Matrix4()) },
    uHalf: { value: Array.from({ length: MAX }, () => new Vector3(1, 1, 1)) },
    uCol: { value: Array.from({ length: MAX }, () => new Color(0, 0, 0)) },
    uLoc: { value: Array.from({ length: MAX }, () => new Vector3(0, 1, 0)) },
    uLight: { value: LIGHT.clone() },
    uRes: { value: new Vector2(1, 1) },
    uFeather: { value: 1 },
    uTop: { value: 50 },
  };

  const blank = new Texture(); blank.colorSpace = SRGBColorSpace;
  const made = [];                             // everything except textures that needs dispose()
  const textures = new Set();

  /* ---------------------------------------------------------------- boxes */
  // One object per catalogue id, built the first time that id is shown.
  // st: off    not on stage
  //     stack  part of the pile (resting, falling, or lifted out by the viewer)
  //     side   sliding away; no longer holds anything up
  //     up     taken off the top so that something can go underneath
  //     held   in the viewer's hand while the pile under it is rebuilt
  const pool = new Map();
  let live = [];                               // everything with st != off
  let stack = [];                              // the pile, bottom first
  let queue = [];                              // waiting to be dropped, in order
  let wanted = [];                             // ids of the last setVisible call
  let tick = 0;

  function getBox(id) {
    let e = pool.get(id); if (e) return e;
    const b = known.get(id), q = seedOf(id);
    const col = new Color(b.color);
    const strip = clamp(b.h * (0.09 + 0.07 * hash(q + 31)), 0.42, 1.1);          // how much of the bottom shows
    const lidH = b.h - strip, inset = 0.22;
    const lidG = roundedBox(b.w, lidH, b.d, 0.17, [0, 1]);
    const trayG = roundedBox(b.w - inset * 2, b.h - 0.6, b.d - inset * 2, 0.12, [0, 1]);
    const bow = new Vector2(0.035 + 0.03 * hash(q + 5), 0.05);
    const mat = (tray) => {
      const m = new ShaderMaterial({
        vertexShader: BOX_VERT, fragmentShader: BOX_FRAG, blending: NoBlending,
        uniforms: {
          ...shared,
          uCover: { value: blank }, uSpine: { value: blank }, uSide: { value: blank },
          uFlat: { value: tray ? new Color(b.tray || b.color).multiplyScalar(b.tray ? 1 : 0.78) : col },
          uHas: { value: new Vector3() }, uSpineFit: { value: new Vector2(1, 1) }, uSideFit: { value: new Vector2(1, 1) },
          uTray: { value: tray ? 1 : 0 }, uLipY: { value: -b.h / 2 + strip },
          uGain: { value: 1 }, uMatte: { value: 1 }, uSelf: { value: -1 },
          uHalfSelf: { value: new Vector2(Math.max(b.w, b.d) / 2, b.d / 2) }, uBow: { value: bow },
        },
      });
      made.push(m); return m;
    };
    const lid = new Mesh(lidG, mat(false)), tray = new Mesh(trayG, mat(true));
    made.push(lidG, trayG);
    // both share the full box centre as origin so local heights can be compared
    trayG.translate(0, -0.3, 0); lidG.translate(0, strip / 2, 0);
    for (const m of [lid, tray]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; scene.add(m); }
    e = {
      def: b, q, lid, tray, col, lidH, st: 'off', want: false,
      half: new Vector3(b.w / 2, b.h / 2, b.d / 2),
      // resting place: people stack boxes carefully, but not that carefully
      px: b.x ?? (hash(q + 1) - 0.5) * 3.2, pz: b.z ?? (hash(q + 21) - 0.5) * 2.0, yaw: (b.yaw ?? (hash(q + 41) - 0.5) * 13) * DEG,
      sit: new Matrix4().makeRotationY((hash(q + 13) - 0.5) * 0.9 * DEG),   // a lid never sits quite square
      M: new Matrix4(), P: new Vector3(), Q: new Quaternion(),
      art: null, tex: null, fade: 0, used: 0, asked: 0,
    };
    reset(e); pool.set(id, e); setHoldGain(e);
    return e;
  }
  function reset(b) {
    Object.assign(b, {
      y: 0, yV: 0, tx: 0, txV: 0, tz: 0, tzV: 0, twist: 0, slot: 1,
      off: 0, offV: 0, offTo: 0, wait: 0, s: 0, sV: 0, sel: false, selWait: false, keep: false,
      pull: 0, pullV: 0, hover: false,
    });
  }

  /* art: asked for when a box is first shown, kept afterwards */
  const uploads = [];
  function need(b) {
    b.used = ++tick; b.asked = time;
    if (b.tex || uploads.some((u) => u.b === b)) return;
    b.art ??= Promise.all([loadArt(b.def.cover), loadArt(b.def.spine), loadArt(b.def.side)]);
    if (b.waiting) return;
    b.waiting = true;
    b.art.then((art) => {
      b.waiting = false;
      if (dead) return;
      if (!art[0] || !art[1]) b.art = null;            // something failed: try again next time it is shown
      if (!b.tex) { b.tex = []; art.forEach((a, k) => a && uploads.push({ b, k, a })); }
      wake();
    });
  }
  function upload({ b, k, a }) {
    if (!b.tex) return;
    const t = new Texture(a.img);
    t.flipY = a.flip; t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true;
    textures.add(t); renderer.initTexture(t); b.tex.push(t);
    const u = b.lid.material.uniforms, asp = (a.img.naturalWidth || a.img.width) / (a.img.naturalHeight || a.img.height) || 1;
    // art is never stretched: too tall gets trimmed, too short is continued with its own edge colour
    if (k === 0) u.uCover.value = t;
    if (k === 1) {
      u.uSpine.value = t; u.uSpineFit.value.set(1, asp / (b.def.w / b.lidH));
      if (!b.def.side) { u.uSide.value = t; u.uSideFit.value.set(1, asp / (b.def.d / b.lidH)); }
    }
    if (k === 2) { u.uSide.value = t; u.uSideFit.value.set(1, asp / (b.def.d / b.lidH)); }
    b.got = (b.got || 0) | (1 << k);
  }
  const artReady = (b) => b.tex && !uploads.some((u) => u.b === b);
  function dropTextures(b) {
    for (const t of b.tex || []) { textures.delete(t); t.dispose(); }
    b.tex = null; b.got = 0; b.fade = 0;
    const u = b.lid.material.uniforms; u.uCover.value = u.uSpine.value = u.uSide.value = blank; u.uHas.value.set(0, 0, 0);
  }
  // graphics memory stays flat however many answers are tried
  function trim() {
    const spare = [...pool.values()].filter((b) => b.st === 'off' && b.tex && !b.want).sort((a, c) => c.used - a.used);
    for (const b of spare.slice(opts.keepTextures ?? (vw < 600 ? 4 : 10))) dropTextures(b);
  }

  /* floor: catches the shadow only */
  const floorM = new ShaderMaterial({
    vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, depthWrite: false, depthTest: false, blending: NoBlending,
    uniforms: { ...shared, uLow: { value: new Vector2(1, 1) }, uTint: { value: new Color(opts.shadow || '#2b241f').convertLinearToSRGB() }, uReach: { value: 95 } },
  });
  const floorG = new PlaneGeometry(200, 200); floorG.rotateX(-Math.PI / 2);
  const floor = new Mesh(floorG, floorM); floor.frustumCulled = false;
  const floorScene = new Scene(); floorScene.add(floor);
  const lowRT = new WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  const layM = new ShaderMaterial({
    vertexShader: FLOOR_VERT, fragmentShader: LAY_FRAG, transparent: true, depthWrite: false,
    premultipliedAlpha: true, blending: NormalBlending, uniforms: { uMap: { value: lowRT.texture }, uRes: shared.uRes },
  });
  const lay = new Mesh(floorG, layM); lay.frustumCulled = false; scene.add(lay);
  made.push(floorM, floorG, layM, lowRT);

  /* ------------------------------------------------------------- camera */
  let vw = 1, vh = 1, aspect = 1, camD = 200, topY = 80, exitX = 120;
  const cam = { h: 0, hV: 0 };
  const pileHeight = () => wanted.reduce((a, id) => a + known.get(id).h, 0);
  const holdP = new Vector3(), holdQ = new Quaternion();
  const T = Math.tan((camera.fov / 2) * DEG);

  function placeCamera() {
    const H = Math.max(cam.h, opts.minHeight ?? 24);  // a short pile comes closer, but not absurdly
    const padT = opts.padTop ?? 0.08, padB = opts.padBottom ?? 0.10;
    const topDepth = maxW * Math.sin(elev);          // the top cover needs room as well
    const needH = (H * Math.cos(elev) + topDepth * 1.15) / (1 - padT - padB);
    const needW = (maxW * 1.22) / (aspect * (opts.fillWidth ?? 0.86));
    const span = Math.max(needH, needW);
    const dist = span / (2 * T) + maxW * 0.5;
    const cy = needH >= needW
      ? (H + topDepth * 0.1) / 2 + (padT - padB) * span * 0.5
      : (H + topDepth * 0.1) / 2 + (span - needH) * (opts.sink ?? 0.0);
    camera.position.set(0, cy + Math.sin(elev) * dist, Math.cos(elev) * dist);
    camera.lookAt(0, cy, 0);
    camera.updateMatrixWorld();
    shared.uTop.value = H; camD = dist;
    topY = cy + span / 2 / Math.cos(elev) + maxW * 0.5 * Math.tan(elev) + 4;   // just out of sight above
    exitX = T * aspect * camD + maxW;                                           // just out of sight at the side
  }

  const tq = new Quaternion(), Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
  const tmp = new Vector3(), tmp2 = new Vector3();
  function holdPose(b) {
    const { w, d } = b.def;
    // wide canvas: hold the box beside the pile; tall canvas: in front of it
    const hold = (typeof opts.hold === 'function' ? opts.hold(aspect, vw, vh) : opts.hold) || { x: aspect > 1.15 ? 0.40 : 0 };
    // distance at which the cover fills the wanted share of the view
    const share = hold.size ?? 0.6;
    let dist = Math.max(d / (2 * T * share), w / (2 * T * aspect * (hold.width ?? 0.72)));
    dist = Math.min(dist, camD - maxW * 0.7 - d * 0.35);       // always in front of the pile
    tmp.set((hold.x ?? 0) * T * aspect * dist, (hold.y ?? 0.02) * T * dist, -dist).applyQuaternion(camera.quaternion);
    holdP.copy(camera.position).add(tmp);
    holdQ.copy(camera.quaternion)
      .multiply(tq.setFromAxisAngle(Y, -13 * DEG - Math.atan((hold.x ?? 0) * T * aspect)))
      .multiply(tq.setFromAxisAngle(X, (90 - 15) * DEG));
  }
  // irradiance a held cover would get, so it can be normalised to exactly 1
  function setHoldGain(b) {
    holdPose(b);
    tmp.set(0, 1, 0).applyQuaternion(holdQ);
    const wrap = Math.max(0, (tmp.dot(LIGHT) + 0.1) / 1.1), up = tmp.y * 0.5 + 0.5;
    const side = tmp.dot(tmp2.set(0.75, 0.15, 0.65).normalize());
    b.holdGain = 1 / (0.8 * wrap + 0.43 + (0.37 - 0.43) * up + 0.06 * side) - 1;
  }

  /* ----------------------------------------------------------- placement */
  const rot = { a: opts.angle != null ? opts.angle * DEG : -20 * DEG, v: 0 };
  const ROT0 = rot.a, ROTMAX = 62 * DEG;
  const outOf = (b) => smooth(0, 0.62, b.s);          // how far a chosen box has left the pile

  function pose(b, slotNo) {
    const e2 = smooth(0.28, 1, b.s), a = rot.a + b.yaw + b.twist;
    const lift = Math.abs(Math.sin(b.tx)) * b.def.d / 2 + Math.abs(Math.sin(b.tz)) * b.def.w / 2;
    const c = Math.cos(rot.a), s = Math.sin(rot.a);
    b.P.set(c * b.px + s * b.pz, b.y + b.def.h / 2 + lift, -s * b.px + c * b.pz);
    b.Q.setFromAxisAngle(Y, a);
    if (b.tx || b.tz) b.Q.multiply(tq.setFromAxisAngle(X, b.tx)).multiply(tq.setFromAxisAngle(Z, b.tz));
    const out = b.pull * 1.5 + outOf(b) * (b.def.d / 2 + maxW / 2 + 3);
    b.P.x += Math.sin(a) * out; b.P.z += Math.cos(a) * out;
    let gain = 1, matte = 1;
    if (b.s > 0.0005) {
      holdPose(b);
      b.P.lerp(holdP, e2); b.Q.slerp(holdQ, clamp(e2, 0, 1));
      // held up, the cover is lit so that its colours equal the artwork
      gain = 1 + e2 * b.holdGain; matte = 1 - 0.8 * e2;
    }
    b.P.x += b.off;                                  // along the screen, whatever the tower angle
    b.M.compose(b.P, b.Q, tmp2.set(1, 1, 1));
    for (const m of [b.lid, b.tray]) {
      const u = m.material.uniforms;
      m.matrix.copy(b.M); if (m === b.lid) m.matrix.multiply(b.sit); m.matrixWorldNeedsUpdate = true;
      u.uGain.value = gain; u.uMatte.value = matte; u.uSelf.value = slotNo; m.visible = true;
    }
    const f = b.fade, g = b.got || 0;
    b.lid.material.uniforms.uHas.value.set(g & 1 ? f : 0, g & 2 ? f : 0, (b.def.side ? g & 4 : g & 2) ? f : 0);
    if (slotNo < 0) return;
    shared.uInv.value[slotNo].copy(b.M).invert();
    shared.uHalf.value[slotNo].copy(b.half);
    shared.uCol.value[slotNo].copy(b.col);
    shared.uLoc.value[slotNo].copy(LIGHT).applyQuaternion(tq.copy(b.Q).invert());
  }

  /* ---------------------------------------------------------- stage plan */
  let time = 0, started = false, dropT = 0;
  const enter = (b, st) => { b.st = st; if (!live.includes(b)) live.push(b); };
  function leave(b) {                                // off stage, ready to be used again
    b.st = 'off'; reset(b); b.lid.visible = b.tray.visible = false;
    live = live.filter((o) => o !== b);
  }

  // Works out the whole plan from whatever is happening right now, so it can be called at any
  // moment, any number of times: only the last call counts.
  function setVisible(ids) {
    wanted = pickIds(ids);
    const goal = wanted.map(getBox), at = new Map(goal.map((b, i) => [b, i]));
    let lostSel = false;
    for (const b of pool.values()) b.want = at.has(b);
    for (const b of pool.values()) {
      if (b.want) { need(b); continue; }
      if (b.sel || b.selWait) { lostSel = true; if (b.s > 0.02) b.keep = true; }  // a held box leaves from the hand
      b.sel = b.selWait = b.hover = false;
    }
    if (!started) { queue = goal; if (lostSel) onSelect(null); return; }

    /* which of the present boxes can stay where they are? Those that no clearly larger
       newcomer has to go under. From the first one that is in the way, the top comes off. */
    const free = (b) => b.sel && b.slot === 0;       // in the hand, so its place is negotiable
    const settledIn = new Set(stack.filter((b) => b.want && !free(b)));
    const fresh = goal.filter((b) => !settledIn.has(b) && !(free(b) && b.st === 'stack'));
    let cut = stack.length;
    for (let i = 0; i < stack.length; i++) {
      const b = stack[i];
      if (b.want && fresh.some((n) => at.get(n) < at.get(b) && Math.min(n.def.w, n.def.d) > Math.min(b.def.w, b.def.d) + 2.5)) { cut = i; break; }
    }
    const top = stack.slice(cut); stack = stack.slice(0, cut);
    for (const b of top) {
      if (free(b)) b.st = 'held';
      else if (!b.want && b.slot === 0) b.st = 'side';
      else { b.st = 'up'; b.yV = 0; b.offTo = b.off; b.offV = 0; b.wait = 0; if (b.sel) { b.sel = false; lostSel = true; } }
    }
    /* sideways exits, from the top down */
    let n = 0;
    for (let i = stack.length - 1; i >= 0; i--) {
      const b = stack[i];
      if (b.want) { b.offTo = 0; b.wait = 0; b.keep = false; } else if (!b.offTo) {
        b.offTo = (n % 2 ? -1 : 1) * exitX * 1.5; b.wait = n++ * 0.05;
      }
    }
    for (const b of live) if ((b.st === 'side' || b.st === 'held') && !b.want && !b.offTo) { b.st = 'side'; b.offTo = exitX * 1.5; b.wait = 0; }
    queue = goal.filter((b) => !stack.includes(b));
    if (n || top.length) dropT = Math.max(dropT, 0.16);
    if (calm()) jumpToEnd();
    if (lostSel) onSelect(null);
    wake();
  }

  function tryDrop(dt) {
    dropT -= dt;
    if (!queue.length) return false;
    const b = queue[0];
    if (b.st === 'held') {                           // back into the plan without leaving the hand
      queue.shift(); b.st = 'stack'; b.slot = 0; stack.push(b); return true;
    }
    if (b.st !== 'off' || dropT > 0 || live.some((o) => o.st === 'up')) return true;
    if (!artReady(b) && time - b.asked < (opts.artWait ?? 0.6)) return true;   // a short grace for the picture
    queue.shift(); reset(b); enter(b, 'stack');
    const under = stack[stack.length - 1];
    b.y = Math.max(topY, under ? under.y + under.def.h + 7 : 0);
    const k = hash(b.q + 61) > 0.5 ? 1 : -1;
    b.tx = (1.0 + hash(b.q + 71) * 2.0) * DEG * k; b.tz = (0.8 + hash(b.q + 81) * 1.8) * DEG * -k;
    b.twist = (hash(b.q + 91) - 0.5) * 9 * DEG;
    stack.push(b); dropT = opts.stagger ?? 0.115;
    return true;
  }

  /* --------------------------------------------------------- simulation */
  function step(dt) {
    time += dt;
    let moving = tryDrop(dt);
    for (const b of [...live]) {
      /* chosen by the viewer */
      if (b.selWait && b.st === 'stack' && b.yV === 0 && !live.some((o) => o !== b && !o.sel && !o.keep && o.s > 0.5)) { b.selWait = false; b.sel = true; }
      const goal = b.sel || b.st === 'held' ? 1 : b.keep ? b.s : 0;
      if (b.keep) b.sV = 0;
      if (Math.abs(b.s - goal) > 0.0004 || Math.abs(b.sV) > 0.002) {
        spring(b, 's', goal, goal ? 6.6 : 7.4, 0.94, dt); moving = true;
        if (b.s < 0) { b.s = 0; if (b.sV < 0) b.sV = 0; }
      } else { b.s = goal; b.sV = 0; }
      /* sideways */
      if (b.wait > 0) { b.wait -= dt; moving = true; } else if (Math.abs(b.off - b.offTo) > 0.01 || Math.abs(b.offV) > 0.05) {
        spring(b, 'off', b.offTo, b.offTo ? 5.2 : 7.5, b.offTo ? 1 : 0.95, dt); moving = true;
      } else { b.off = b.offTo; b.offV = 0; }
      /* pull on hover */
      const pt = b.hover && !b.sel ? 1 : 0;
      if (Math.abs(b.pull - pt) > 0.002 || Math.abs(b.pullV) > 0.01) { spring(b, 'pull', pt, 15, 0.85, dt); moving = true; } else { b.pull = pt; b.pullV = 0; }
      /* art fades in over the flat box colour */
      if (b.got && b.fade < 1 && artReady(b)) { b.fade = b.y > topY - 2 ? 1 : Math.min(1, b.fade + dt / 0.22); moving = true; }
      if (b.st === 'up') { b.yV += 2300 * dt; b.y += b.yV * dt; moving = true; if (b.y > topY) leave(b); }
      if (b.st === 'side') { moving = true; if (Math.abs(b.off) > exitX * (b.keep ? 1.05 : 1)) leave(b); }
    }
    /* the pile, bottom to top: each box rests on the one below */
    let floorY = 0;
    for (let i = 0; i < stack.length; i++) {
      const b = stack[i], h = b.def.h;
      const clear = Math.abs(b.off) > (b.def.w + maxW) * 0.53 || outOf(b) > 0.86;
      if (!b.want && clear) { b.st = 'side'; stack.splice(i--, 1); moving = true; continue; }
      if (b.sel && clear) b.slot = 0;
      if (b.want && !b.sel && b.slot < 1) { b.slot = Math.min(1, b.slot + dt / 0.26); moving = true; }
      if (b.slot === 0) { b.y = floorY; b.yV = 0; continue; }
      const rise = b.slot * b.slot * (3 - 2 * b.slot);
      b.yV -= G * dt; b.y += b.yV * dt;
      if (b.y <= floorY) {
        b.y = floorY;
        if (b.yV < -14) {                            // it lands
          const hit = -b.yV, k = clamp(hit / 260, 0, 1);
          b.yV = hit * 0.13;
          if (Math.abs(b.tx) < 1e-4) b.tx = (hash(b.q + time) - 0.5) * 0.02 * k;
          if (Math.abs(b.tz) < 1e-4) b.tz = (hash(b.q * 3 + time) - 0.5) * 0.02 * k;
          moving = true;
        } else b.yV = 0;
        // rock flat: gravity pulls the raised edge down, each knock loses most of its energy
        for (const k of ['tx', 'tz']) {
          const vk = k + 'V';
          if (b[k] !== 0 || b[vk] !== 0) {
            const sg = Math.sign(b[k]) || Math.sign(b[vk]);
            const pullDown = (G / (k === 'tx' ? b.def.d : b.def.w)) * 1.15 * dt;
            b[vk] -= sg * pullDown;
            const nx = b[k] + b[vk] * dt;
            if (nx * sg <= 0) {
              b[vk] *= Math.abs(b[vk]) < Math.max(0.14, pullDown * 1.8) ? 0 : 0.34; b[k] = b[vk] === 0 ? 0 : Math.sign(b[vk]) * 1e-6;
            } else b[k] = nx;
            moving = true;
          }
        }
        if (b.twist) { b.twist *= Math.exp(-dt * 16); if (Math.abs(b.twist) < 1e-4) b.twist = 0; moving = true; }
      } else moving = true;
      floorY = b.y + h * rise + Math.abs(Math.sin(b.tx)) * b.def.d + Math.abs(Math.sin(b.tz)) * b.def.w;
    }
    /* turning */
    if (!drag.on) {
      if (Math.abs(rot.v) > 0.002) { rot.a += rot.v * dt; rot.v *= Math.exp(-dt * 3.6); moving = true; } else rot.v = 0;
      const over = rot.a - ROT0 > ROTMAX ? rot.a - ROT0 - ROTMAX : rot.a - ROT0 < -ROTMAX ? rot.a - ROT0 + ROTMAX : 0;
      if (Math.abs(over) > 0.0005) { rot.a -= over * (1 - Math.exp(-dt * 9)); rot.v *= Math.exp(-dt * 12); moving = true; }
    } else moving = true;
    /* the camera follows the height of the pile */
    const ch = pileHeight();
    if (Math.abs(cam.h - ch) > 0.02 || Math.abs(cam.hV) > 0.05) { spring(cam, 'h', ch, ch > cam.h ? 9 : 4.2, 1, dt); moving = true; } else { cam.h = ch; cam.hV = 0; }
    return moving;
  }

  function jumpToEnd() {                             // reduced motion: straight to the resting state
    const end = [...stack.filter((b) => b.want), ...queue], held = end.filter((b) => b.sel || b.selWait).pop();
    for (const b of [...live]) if (!end.includes(b)) leave(b);
    queue = []; stack = end;
    let y = 0;
    for (const b of end) {
      const fade = b.fade; reset(b); b.fade = artReady(b) && b.got ? 1 : fade; enter(b, 'stack');
      if (b === held) { b.sel = true; b.s = 1; b.slot = 0; }
      b.y = y; y += b.slot * b.def.h;
    }
    cam.h = pileHeight(); cam.hV = 0; rot.v = 0;
  }

  /* ------------------------------------------------------------ render loop */
  let raf = 0, last = 0, onScreen = true, lost = false, wasLost = false, dead = false, dirty = true;
  let ratio = 1, slow = 0, scaleDown = 1;
  const stats = { renders: 0 };

  function setRatio(moving) {
    // 1x screens are supersampled: photo-smooth edges cost little in a scene this small
    const dpr = clamp(window.devicePixelRatio || 1, 2, opts.maxDpr ?? 2.5);
    const budget = moving ? 5.5e6 : 10e6;            // pixels per frame
    let r = Math.min(dpr, Math.sqrt(budget / (vw * vh)));
    if (moving) r *= scaleDown;
    if (Math.abs(r - ratio) > 0.01) { ratio = r; renderer.setPixelRatio(r); renderer.setSize(vw, vh, false); }
    renderer.getDrawingBufferSize(shared.uRes.value);
    shared.uFeather.value = (opts.feather ?? clamp(vw * 0.045, 14, 44)) * ratio;
  }
  function draw(moving) {
    setRatio(moving);
    placeCamera();
    let n = 0;
    // pile first, so if a burst of calls fills the stage only departing boxes lose their shadow
    for (const b of stack) pose(b, n < MAX ? n++ : -1);
    for (const b of live) if (b.st !== 'stack') pose(b, n < MAX ? n++ : -1);
    shared.uN.value = n;
    const k = Math.min(1, 1500 / Math.max(vw, vh)), lw = Math.round(vw * k), lh = Math.round(vh * k);
    if (lowRT.width !== lw || lowRT.height !== lh) { lowRT.setSize(lw, lh); floorM.uniforms.uLow.value.set(lw, lh); }
    renderer.setRenderTarget(lowRT); renderer.render(floorScene, camera);
    renderer.setRenderTarget(null); renderer.render(scene, camera);
    stats.renders++;
  }
  function frame(now) {
    raf = 0;
    if (dead || lost || !onScreen || document.hidden) { last = 0; return; }
    const raw = last ? now - last : 16.7; last = now;
    let moving = false;
    if (uploads.length) { upload(uploads.shift()); moving = uploads.length > 0; }   // one picture per frame
    if (started) {
      if (calm()) { jumpToEnd(); moving = moving || drag.on; } else {
        const dt = clamp(raw / 1000, 0.001, 0.034), n = Math.ceil(dt * 240);
        for (let i = 0; i < n; i++) moving = step(dt / n) || moving;
      }
    }
    // if the device cannot keep up, lose a little resolution while moving, never at rest
    if (moving && raw < 120) {
      slow = raw > 21 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 10 && scaleDown > 0.6) { scaleDown = Math.max(0.6, scaleDown * 0.85); slow = 0; }
    }
    draw(moving);
    if (moving) wake(); else { last = 0; if (started) trim(); }
  }
  function wake() { if (!raf && !dead && !lost && onScreen && !document.hidden) raf = requestAnimationFrame(frame); }

  /* ------------------------------------------------------------------ input */
  const drag = { on: false, id: null, x: 0, y: 0, a: 0, moved: false, t: 0 };
  const ro = new Vector3(), rd = new Vector3(), lo = new Vector3(), ld = new Vector3(), im = new Matrix4();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((e.clientY - r.top) / r.height) * 2;
    ro.copy(camera.position); rd.set(nx, ny, 0.5).unproject(camera).sub(ro).normalize();
    let best = null, bt = 1e9;
    for (const b of live) {
      if (b.st !== 'stack' || !b.want) continue;
      const inv = im.copy(b.M).invert();
      lo.copy(ro).applyMatrix4(inv); ld.copy(rd).transformDirection(inv);
      let t0 = -1e9, t1 = 1e9;
      for (const [k, h] of [['x', b.def.w / 2], ['y', b.def.h / 2], ['z', b.def.d / 2]]) {
        const q = 1 / (ld[k] || 1e-9), a = (-h - lo[k]) * q, c = (h - lo[k]) * q;
        t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
      }
      if (t1 > Math.max(t0, 0) && t0 < bt) { bt = t0; best = b; }
    }
    return best;
  }
  function setHover(b) {
    let ch = false;
    for (const o of live) { const h = o === b; if (o.hover !== h) { o.hover = h; ch = true; } }
    canvas.style.cursor = b ? 'pointer' : 'grab';
    if (ch) wake();
  }
  const ev = {
    pointerdown(e) {
      if (e.button) return;
      Object.assign(drag, { id: e.pointerId, x: e.clientX, y: e.clientY, a: rot.a, moved: false, t: e.timeStamp, lx: e.clientX });
    },
    pointermove(e) {
      if (drag.id === e.pointerId) {
        const dx = e.clientX - drag.x;
        if (!drag.moved && Math.hypot(dx, e.clientY - drag.y) > 7) {
          drag.moved = true; drag.on = true; canvas.setPointerCapture?.(e.pointerId); setHover(null); canvas.style.cursor = 'grabbing';
          drag.x = e.clientX; drag.a = rot.a; drag.lx = e.clientX; drag.t = e.timeStamp;
        }
        if (drag.on) {
          const k = 2.1 / Math.min(vw, 760);         // radians per pixel
          let a = drag.a + (e.clientX - drag.x) * k;
          const o = a - ROT0, m = ROTMAX;             // rubber band past the limit
          if (Math.abs(o) > m) a = ROT0 + Math.sign(o) * (m + (Math.abs(o) - m) * 0.28);
          const dtm = Math.max(8, e.timeStamp - drag.t);
          rot.v = clamp(rot.v * 0.6 + 0.4 * ((e.clientX - drag.lx) * k / dtm) * 1000, -4, 4);
          drag.lx = e.clientX; drag.t = e.timeStamp; rot.a = a; wake();
        }
      } else if (e.pointerType === 'mouse' && !drag.on) setHover(pick(e));
    },
    pointerup(e) {
      if (drag.id !== e.pointerId) return;
      const tap = !drag.moved; drag.on = false; drag.id = null;
      if (e.timeStamp - drag.t > 90 || calm()) rot.v = 0;
      canvas.style.cursor = 'grab';
      if (tap && started) { const b = pick(e); if (b && !b.sel) select(b.def.id, true); else deselect(true); }
      wake();
    },
    pointercancel() { drag.on = false; drag.id = null; rot.v = 0; wake(); },
    pointerleave(e) { if (e.pointerType === 'mouse') setHover(null); },
    keydown(e) {
      const up = stack.filter((b) => b.want); if (!up.length) return;
      const cur = up.findIndex((b) => b.hover || b.sel);
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const n = cur < 0 ? up.length - 1 : clamp(cur + (e.key === 'ArrowUp' ? 1 : -1), 0, up.length - 1);
        setHover(up[n]); canvas.setAttribute('aria-label', up[n].def.title); e.preventDefault();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        rot.v = (e.key === 'ArrowLeft' ? -1 : 1) * 1.2; if (calm()) rot.a = clamp(rot.a + rot.v * 0.2, ROT0 - ROTMAX, ROT0 + ROTMAX); wake(); e.preventDefault();
      } else if (e.key === 'Enter' || e.key === ' ') {
        const b = up[cur]; if (b) { b.sel ? deselect(true) : select(b.def.id, true); e.preventDefault(); }
      } else if (e.key === 'Escape') deselect(true);
    },
    blur() { setHover(null); },
    webglcontextlost(e) { e.preventDefault(); lost = wasLost = true; cancelAnimationFrame(raf); raf = 0; },
    webglcontextrestored() { lost = false; ratio = -1; for (const t of textures) t.needsUpdate = true; wake(); },
  };
  for (const k in ev) canvas.addEventListener(k, ev[k]);
  const old = { touch: canvas.style.touchAction, cur: canvas.style.cursor };
  canvas.style.touchAction = 'pan-y';                // the page must still scroll under a thumb
  canvas.style.cursor = 'grab';
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
  if (!canvas.hasAttribute('role')) canvas.setAttribute('role', 'application');

  /* -------------------------------------------------------------- public API */
  function select(id, user) {
    const b = pool.get(id);
    if (!b || !b.want || b.sel || b.selWait) return false;
    let busy = b.st !== 'stack' || b.yV !== 0;
    for (const o of live) { if (o.sel) { o.sel = false; busy = true; } o.selWait = false; }
    if (busy) b.selWait = true; else b.sel = true;
    b.hover = false;
    if (user) onSelect(id);
    wake(); return true;
  }
  function deselect(user) {
    let had = false;
    for (const b of pool.values()) { if (b.sel || b.selWait) had = true; b.sel = b.selWait = false; }
    if (had && user === true) onSelect(null);
    wake();
  }
  // Where the box is (or will be) when held up. CSS pixels, relative to the canvas corner.
  // Correct from the moment select() is called; there is no need to wait for the animation.
  function screenRect(id) {
    if (!known.has(id) || dead) return null;
    placeCamera();
    const b = getBox(id); holdPose(b);
    let l = 1e9, t = 1e9, r = -1e9, m = -1e9;
    for (let k = 0; k < 8; k++) {
      tmp.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1).multiply(b.half).applyQuaternion(holdQ).add(holdP).project(camera);
      const x = (tmp.x * 0.5 + 0.5) * vw, y = (0.5 - tmp.y * 0.5) * vh;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); m = Math.max(m, y);
    }
    return { x: l, y: t, left: l, top: t, right: r, bottom: m, width: r - l, height: m - t };
  }

  /* --------------------------------------------------------------- lifecycle */
  function resize() {
    const r = canvas.getBoundingClientRect();
    vw = Math.max(1, Math.round(canvas.clientWidth || r.width)); vh = Math.max(1, Math.round(canvas.clientHeight || r.height));
    aspect = vw / vh; camera.aspect = aspect; camera.updateProjectionMatrix();
    ratio = -1; placeCamera(); for (const b of pool.values()) setHoldGain(b);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!dead && !lost && started) draw(false);      // same task, so no blank flash
    wake();
  }
  const sizeWatch = new ResizeObserver(resize); sizeWatch.observe(canvas);
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) wake(); }, { rootMargin: '80px' });
  seen.observe(canvas);
  const vis = () => { last = 0; wake(); };
  document.addEventListener('visibilitychange', vis);
  mq.addEventListener?.('change', wake);

  placeCamera();
  setVisible(first); cam.h = pileHeight();
  const ready = Promise.all(first.map((id) => getBox(id).art)).then(() => {});
  Promise.race([ready, new Promise((r) => setTimeout(r, opts.maxWait ?? 1500))]).then(() => {
    if (dead) return;
    started = true; for (const b of queue) b.asked = time;
    if (calm()) jumpToEnd();
    wake();
  });

  function dispose() {
    if (dead) return; dead = true;
    cancelAnimationFrame(raf);
    for (const k in ev) canvas.removeEventListener(k, ev[k]);
    document.removeEventListener('visibilitychange', vis); mq.removeEventListener?.('change', wake);
    sizeWatch.disconnect(); seen.disconnect();
    if (!wasLost) { for (const m of made) m.dispose(); for (const t of textures) t.dispose(); }   // after a loss the old handles are gone
    uploads.length = 0; textures.clear(); pool.clear(); live = []; stack = []; queue = [];
    canvas.style.touchAction = old.touch; canvas.style.cursor = old.cur;
    renderer.dispose();
  }

  return {
    setVisible: (ids) => { if (!dead) setVisible(ids); }, select: (id) => select(id, false), deselect: () => deselect(false),
    screenRect, dispose, supported: true, ready,
    _debug: { stats, rot, renderer, camera, wake, draw, pool, textures, get live() { return live; }, get stack() { return stack; }, get queue() { return queue; }, get moving() { return !!raf; } },
  };
}

/* ------------------------------------------------- no WebGL: a flat, still pile */

function flatPile(canvas, known, pickIds, first, onSelect) {
  const host = document.createElement('div');
  host.className = 'pile-flat';
  host.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column-reverse;align-items:center;justify-content:flex-start;padding:5% 6% 6%;box-sizing:border-box';
  const parent = canvas.parentNode;
  if (parent && getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const shown = canvas.style.display; canvas.style.display = 'none'; parent?.insertBefore(host, canvas.nextSibling);
  const mw = Math.max(...[...known.values()].map((b) => b.w), 1), made = new Map();
  let sel = null, dead = false;
  function button(id) {
    let e = made.get(id); if (e) return e;
    const b = known.get(id);
    e = document.createElement('button'); e.type = 'button'; e.setAttribute('aria-label', b.title); e.textContent = b.title;
    e.style.cssText = `width:${(b.w / mw) * 100}%;max-width:${(b.w / mw) * 460}px;min-height:0;border:0;padding:0;border-radius:2px;cursor:pointer;overflow:hidden;`
      + `margin-left:${((hash(seedOf(id) + 1) - 0.5) * 5).toFixed(1)}%;color:${b.ink};font:800 1rem/1 system-ui,sans-serif;`
      + `background:${b.color} center/100% auto no-repeat;box-shadow:inset 0 -5px 0 -2px rgba(0,0,0,.18),0 2px 3px rgba(30,20,40,.25)`;
    e.onclick = () => { if (sel === id) { api.deselect(); onSelect(null); } else { api.select(id); onSelect(id); } };
    made.set(id, e);
    (async () => {
      try {
        const a = await (typeof b.spine === 'function' ? b.spine() : b.spine); if (!a || dead) return;
        const u = typeof a === 'string' ? a : a.toDataURL ? a.toDataURL('image/webp', 0.85) : a.src;
        if (u) { e.style.backgroundImage = `url("${u}")`; e.textContent = ''; }
      } catch { /* the title stays */ }
    })();
    return e;
  }
  const mark = () => made.forEach((e, id) => { e.setAttribute('aria-pressed', String(id === sel)); e.style.outline = id === sel ? '3px solid currentColor' : ''; e.style.outlineOffset = '-6px'; });
  const api = {
    supported: false, ready: Promise.resolve(),
    setVisible(ids) {
      const list = pickIds(ids), th = Math.max(list.reduce((a, id) => a + known.get(id).h, 0), 24);
      host.replaceChildren(...list.map((id) => { const e = button(id); e.style.flex = `0 1 ${(known.get(id).h / th) * 100}%`; return e; }));
      if (sel != null && !list.includes(sel)) { sel = null; onSelect(null); } mark();
    },
    select(id) { if (!made.get(id)?.isConnected) return false; sel = id; mark(); return true; },
    deselect() { sel = null; mark(); },
    screenRect(id) {
      const e = made.get(id); if (!e?.isConnected) return null;
      const r = e.getBoundingClientRect(), o = host.getBoundingClientRect(), x = r.left - o.left, y = r.top - o.top;
      return { x, y, left: x, top: y, right: x + r.width, bottom: y + r.height, width: r.width, height: r.height };
    },
    dispose() { dead = true; host.remove(); canvas.style.display = shown; },
  };
  api.setVisible(first);
  return api;
}
