import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/* Shubham's room on the 7th floor, as one three.js scene, all built in code:
   a cut-away study (no front wall), his character at the desk, and Ahmedabad outside the
   window with BRTS buses on the road below. Clickable objects open portfolio sections. */

export type Spot = "projects" | "about" | "experience" | "education" | "stack" | "contact" | "view";
export type Mood = "day" | "sunset" | "night";

export type SceneApi = {
  focus: (s: Spot | null) => void;
  setMood: (m: Mood) => void;
  dispose: () => void;
};

type Callbacks = {
  onHover: (s: Spot | null, x: number, y: number) => void;
  onPick: (s: Spot) => void;
  markers: Partial<Record<Spot, HTMLElement>>;
  experienceLabel: string;
  place: string;
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const FLOOR_DROP = 21; // 7th floor: the street is ~21 m below the room floor

/* camera shots, taken from inside the room: position, target, fov, and a portrait variant for phones */
type Shot = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; portrait?: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } };
const POSES: Record<Spot | "home", Shot> = {
  home: { pos: V(1.95, 1.62, 1.95), look: V(-0.55, 0.95, -1.1), fov: 72, portrait: { pos: V(1.9, 1.7, 2.0), look: V(-0.4, 0.9, -1.0), fov: 88 } },
  projects: { pos: V(0.0, 1.35, 0.3), look: V(0.15, 1.25, 2.15), fov: 50, portrait: { pos: V(0.15, 1.35, 0.6), look: V(0.15, 1.25, 2.15), fov: 70 } },
  about: { pos: V(0.85, 1.3, 0.85), look: V(0, 1.02, -0.5), fov: 44, portrait: { pos: V(0.9, 1.32, 1.1), look: V(0, 1.0, -0.5), fov: 62 } },
  experience: { pos: V(-0.9, 1.6, -0.2), look: V(-2.75, 1.6, -0.95), fov: 50 },
  education: { pos: V(0.2, 1.75, 1.0), look: V(-2.75, 1.75, 1.35), fov: 52 },
  stack: { pos: V(1.0, 1.8, -0.6), look: V(2.75, 1.85, -1.55), fov: 48 },
  contact: { pos: V(-0.35, 1.25, -0.6), look: V(-0.8, 0.76, -1.35), fov: 44 },
  view: { pos: V(0.72, 1.55, -1.65), look: V(0.7, -5, -60), fov: 58, portrait: { pos: V(0.72, 1.55, -1.5), look: V(0.7, -5, -60), fov: 78 } },
};

/* quality tier from the GPU, the same idea as Varun's room: software renderers and most phones get "low" */
function qualityTier(gl: WebGLRenderingContext | WebGL2RenderingContext): "low" | "medium" | "high" {
  const q = new URLSearchParams(location.search).get("quality");
  if (q === "low" || q === "medium" || q === "high") return q;
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const n = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
    if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(n)) return "low";
    if ((navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900) || /android|iphone|ipad|mobile/i.test(navigator.userAgent))
      return /apple gpu|adreno \(tm\) [78]\d\d|immortalis|mali-g7[1-9]/.test(n) ? "medium" : "low";
    if (/nvidia|geforce|quadro|rtx|gtx|radeon rx|radeon pro|arc a\d|apple m\d (pro|max|ultra)/.test(n)) return "high";
    return /intel/.test(n) && !/iris|arc/.test(n) ? "low" : "medium";
  } catch { return "medium"; }
}

/* ── small helpers ──────────────────────────────────────────────────────── */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { tex: t, g, c };
}
const std = (color: THREE.ColorRepresentation, rough = 0.7, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** A cylinder stretched between two points (limbs, legs, struts). */
function seg(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 14), mat);
  placeSeg(m, a, b);
  m.castShadow = true;
  return m;
}
function placeSeg(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const d = b.clone().sub(a);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  m.scale.set(1, d.length(), 1);
}
function ball(r: number, mat: THREE.Material, p: THREE.Vector3) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat);
  m.position.copy(p); m.castShadow = true;
  return m;
}

/* ── screens drawn on canvases ──────────────────────────────────────────── */
function makeMapScreen() {
  const { tex, g, c } = canvasTex(1024, 620, () => {});
  const routes = [
    [[90, 520], [260, 430], [420, 450], [560, 300], [720, 250], [900, 120]],
    [[60, 160], [240, 220], [380, 330], [560, 300], [700, 420], [950, 500]],
    [[300, 80], [330, 260], [420, 450], [470, 590]],
  ];
  const along = (pts: number[][], f: number) => {
    const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    let d = f * lens.reduce((a, b) => a + b, 0);
    for (let i = 0; i < lens.length; i++) {
      if (d <= lens[i]) { const k = d / lens[i]; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]; }
      d -= lens[i];
    }
    return pts[pts.length - 1];
  };
  let packets = 6_000_000 * (new Date().getHours() / 24);
  function draw(t: number) {
    const w = c.width, h = c.height;
    g.fillStyle = "#0d1520"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#16263a"; g.lineWidth = 2;
    for (let x = 0; x < w; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 30, h); g.stroke(); }
    for (let y = 0; y < h; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y - 20); g.stroke(); }
    const colours = ["#38bdf8", "#f59e0b", "#a78bfa"];
    routes.forEach((r, i) => {
      g.strokeStyle = colours[i]; g.lineWidth = 6; g.globalAlpha = 0.85;
      g.beginPath(); r.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.globalAlpha = 1;
      for (let b = 0; b < 4; b++) {
        const f = ((t * 0.02 + b / 4 + i * 0.13) % 1 + 1) % 1;
        const p = along(r, b % 2 ? f : 1 - f);
        g.fillStyle = "#fff"; g.beginPath(); g.arc(p[0], p[1], 11, 0, Math.PI * 2); g.fill();
        g.fillStyle = colours[i]; g.beginPath(); g.arc(p[0], p[1], 7, 0, Math.PI * 2); g.fill();
      }
    });
    g.fillStyle = "rgba(10,16,26,.88)"; g.fillRect(0, 0, w, 64);
    g.fillStyle = "#e2e8f0"; g.font = "700 30px system-ui, sans-serif"; g.fillText("AVLS · Live fleet", 24, 42);
    g.fillStyle = "#22c55e"; g.beginPath(); g.arc(330, 32, 8, 0, Math.PI * 2); g.fill();
    packets += 70 * (0.6 + Math.random());
    g.fillStyle = "#94a3b8"; g.font = "500 24px ui-monospace, monospace";
    g.fillText(`~700 buses · ${Math.round(packets).toLocaleString("en-IN")} GPS packets today`, 380, 42);
    tex.needsUpdate = true;
  }
  return { tex, draw };
}

function makeCodeScreen() {
  const lines: [string, string][] = [
    ["#c084fc", "public async Task HandleAsync(GpsPacket p)"],
    ["#e2e8f0", "{"],
    ["#93c5fd", "    var trip = await _trips.ActiveFor(p.VehicleId);"],
    ["#93c5fd", "    if (await _fence.IsAtStop(p.Lat, p.Lng, trip))"],
    ["#fcd34d", "        await _eta.Recompute(trip, p.At);"],
    ["#86efac", "    // ~10 s per packet, ~700 buses"],
    ["#93c5fd", "    await _bus.PublishAsync(\"vehicle-positions\", p);"],
    ["#e2e8f0", "}"],
  ];
  const { tex, g, c } = canvasTex(768, 480, () => {});
  function draw(t: number) {
    g.fillStyle = "#0f172a"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#1e293b"; g.fillRect(0, 0, c.width, 40);
    g.fillStyle = "#94a3b8"; g.font = "500 20px ui-monospace, monospace"; g.fillText("PacketHandler.cs", 16, 27);
    g.font = "500 22px ui-monospace, monospace";
    lines.forEach(([col, s], i) => { g.fillStyle = col; g.fillText(s, 18, 84 + i * 44); });
    if (Math.floor(t * 2) % 2) { g.fillStyle = "#e2e8f0"; g.fillRect(18 + 13 * 8, 84 + 7 * 44 + 6, 12, 26); }
    tex.needsUpdate = true;
  }
  return { tex, draw };
}

/* ── Ahmedabad outside: buildings with lit windows, roads, BRTS buses, river ── */
function windowShader(m: THREE.MeshStandardMaterial, night: { value: number }) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = night;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp4 = instanceMatrix * wp4;\n#endif\nwp4 = modelMatrix * wp4;\nvWP = wp4.xyz;\nvWN = normalize(mat3(modelMatrix) * normal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;\nuniform float uNight;\nfloat hh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float side = 1.0 - abs(vWN.y);
        vec2 cell = vec2((abs(vWN.x) > 0.5 ? vWP.z : vWP.x) / 4.2, vWP.y / 3.0);
        vec2 f = fract(cell);
        float win = step(0.3, f.x) * step(f.x, 0.7) * step(0.35, f.y) * step(f.y, 0.78) * side;
        float lit = step(0.55, hh(floor(cell) + floor(vWP.xz / 40.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.42, 0.48), win * 0.5);
        totalEmissiveRadiance += win * lit * uNight * vec3(1.0, 0.78, 0.45) * 1.4;`);
  };
  return m;
}

export function createScene(host: HTMLElement, cb: Callbacks): SceneApi {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = window.innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", logarithmicDepthBuffer: true, stencil: false });
  const tier = qualityTier(renderer.getContext());
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, tier === "high" ? 1.5 : 1));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  {
    const h0 = window.innerWidth / window.innerHeight < 0.8 && POSES.home.portrait ? POSES.home.portrait : POSES.home;
    camera.position.copy(h0.pos); controls.target.copy(h0.look); camera.fov = h0.fov;
  }
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 0.4;
  controls.maxDistance = 3.6;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = 1.75;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.7;

  /* ── sky ── */
  const night = { value: 0 };
  const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: "varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying float vY; void main(){ vec3 c = vY > 0.0 ? mix(mid, top, smoothstep(0.0, 0.5, vY)) : mix(mid, bot, smoothstep(0.0, -0.2, vY)); gl_FragColor = vec4(c, 1.0); }",
    }),
  );
  scene.add(sky);
  scene.fog = new THREE.Fog(0xcfd9e4, 250, 1700);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: 0xfff1c8, fog: false }));
  sunDisc.position.set(-500, 240, -2100);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);
  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const v = new THREE.Vector3().setFromSphericalCoords(2300, Math.random() * 1.3, Math.random() * Math.PI * 2);
    sp.set([v.x, v.y, v.z], i * 3);
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false }));
  scene.add(stars);

  const hemi = new THREE.HemisphereLight(0xdfe9ff, 0x6b5a48, 0.9);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
  sun.position.set(-6, 9, -10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(tier === "high" ? 2048 : 1024, tier === "high" ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  scene.add(hemi, sun);

  /* ── the room ── */
  const room = new THREE.Group();
  scene.add(room);
  const tiles = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#eeebe5"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(150,140,125,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 1); }
    g.strokeStyle = "#d6d1c8"; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  });
  tiles.tex.wrapS = tiles.tex.wrapT = THREE.RepeatWrapping; tiles.tex.repeat.set(5.6 / 0.8, 4.4 / 0.8);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 4.4), new THREE.MeshPhysicalMaterial({ map: tiles.tex, roughness: 0.12, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.1 }));
  floor.position.set(0, -0.06, 0); floor.receiveShadow = true;
  room.add(floor);
  const wallMat = std("#f4f2ee", 0.9), accentWall = std("#f1efea", 0.9);
  room.add(box(0.12, 3, 4.4, accentWall, -2.86, 1.5, 0));       // left wall
  room.add(box(0.12, 3, 4.4, wallMat, 2.86, 1.5, 0));            // right wall
  room.add(box(5.84, 0.3, 0.14, wallMat, 0, 0.15, -2.2));        // window sill wall
  room.add(box(5.84, 0.22, 0.14, wallMat, 0, 2.94, -2.2));       // lintel
  // false-ceiling border along the top of the walls, as in the photos
  const gypsum = std("#fbfaf7", 0.9);
  room.add(box(0.5, 0.16, 4.4, gypsum, -2.55, 2.92, 0), box(0.5, 0.16, 4.4, gypsum, 2.55, 2.92, 0), box(5.6, 0.16, 0.45, gypsum, 0, 2.92, -1.95));
  room.add(box(5.6, 0.12, 0.02, std("#9aa0a6", 0.6), 0, 0.06, -2.13), box(0.02, 0.12, 4.4, std("#9aa0a6", 0.6), -2.79, 0.06, 0), box(0.02, 0.12, 4.4, std("#9aa0a6", 0.6), 2.79, 0.06, 0));
  const frameMat = std("#1f2226", 0.4, 0.6);
  for (const x of [-2.8, -1.4, 0, 1.4, 2.8]) room.add(box(0.06, 2.6, 0.1, frameMat, x, 1.6, -2.2));
  room.add(box(5.6, 0.05, 0.1, frameMat, 0, 0.32, -2.2), box(5.6, 0.05, 0.1, frameMat, 0, 2.83, -2.2));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.5), new THREE.MeshPhysicalMaterial({ color: 0xdfeefa, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.1, depthWrite: false }));
  glass.position.set(0, 1.58, -2.18);
  room.add(glass);
  // balcony outside the window: slab and glass rail
  room.add(box(5.8, 0.18, 1.5, std("#d9cfc0", 0.5), 0, -0.09, -2.95));
  room.add(box(0.25, 3.0, 1.5, std("#b4653c", 0.8), -2.95, 1.5, -2.95), box(0.25, 3.0, 1.5, std("#9e9b94", 0.9), 2.95, 1.5, -2.95));
  const rail = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 0.03), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ea, transparent: true, opacity: 0.25, roughness: 0.1, depthWrite: false }));
  rail.position.set(0, 0.5, -3.68);
  room.add(rail, box(5.8, 0.05, 0.06, frameMat, 0, 1.02, -3.68));
  // building facade under and around the balcony, falling to the street
  room.add(box(7.5, FLOOR_DROP, 4.8, std("#b4653c", 0.85), 0, -FLOOR_DROP / 2 - 0.18, -0.3));
  for (const x of [-3.4, 3.4]) room.add(box(1.0, FLOOR_DROP + 3.2, 5.6, std("#9e9b94", 0.95), x, -FLOOR_DROP / 2 + 1.4, -0.7));
  for (let f = 1; f <= 6; f++) {
    room.add(box(5.8, 0.16, 1.5, std("#d9cfc0", 0.7), 0, -f * 3 - 0.09, -2.95));
    const r = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 0.03), rail.material);
    r.position.set(0, -f * 3 + 0.5, -3.68);
    room.add(r, box(5.8, 0.05, 0.06, frameMat, 0, -f * 3 + 1.02, -3.68));
  }

  // bed along the left wall: walnut laminate, headboard with two grey cushion panels
  const walnut = std("#a8743f", 0.5), cushion = std("#3d4147", 0.6);
  room.add(box(1.95, 0.42, 1.6, walnut, -1.82, 0.21, 1.35), box(1.9, 0.14, 1.55, std("#f3f1ec", 0.85), -1.82, 0.49, 1.35));
  room.add(box(0.08, 1.05, 1.7, walnut, -2.76, 0.6, 1.35));
  for (const z of [0.95, 1.75]) room.add(box(0.05, 0.36, 0.68, cushion, -2.7, 0.86, z));
  room.add(box(0.55, 0.12, 0.38, std("#e9eef4", 0.9), -2.45, 0.62, 0.95), box(0.55, 0.12, 0.38, std("#e9eef4", 0.9), -2.45, 0.62, 1.75));

  // rug, desk, chair
  room.add(box(2.2, 0.012, 1.6, std("#5b6670", 0.95), 0.3, 0.006, -0.8));
  const deskMat = std("#6b4a33", 0.5), metal = std("#3b3f46", 0.4, 0.6);
  room.add(box(2.0, 0.05, 0.72, deskMat, 0, 0.75, -1.4));
  for (const x of [-0.95, 0.95]) for (const z of [-1.7, -1.1]) room.add(box(0.04, 0.74, 0.04, metal, x, 0.37, z));
  const chairMat = std("#1b1c1f", 0.55);
  const swivel = new THREE.Group();
  swivel.position.set(0, 0, -0.5);
  room.add(swivel);
  const seatTop = new THREE.Group();   // the part that turns; the star base stays put
  swivel.add(seatTop);
  seatTop.add(box(0.5, 0.07, 0.48, chairMat, 0, 0.436, -0.03), box(0.48, 0.66, 0.06, chairMat, 0, 0.82, 0.25));
  for (const sx of [-1, 1]) seatTop.add(box(0.05, 0.03, 0.26, chairMat, sx * 0.27, 0.63, -0.02), seg(V(sx * 0.27, 0.45, 0.05), V(sx * 0.27, 0.62, 0.0), 0.012, metal));
  swivel.add(seg(V(0, 0.08, 0), V(0, 0.4, 0), 0.03, metal));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 5;
    swivel.add(seg(V(0, 0.09, 0), V(Math.sin(a) * 0.3, 0.06, Math.cos(a) * 0.3), 0.018, metal));
    swivel.add(ball(0.03, std("#151516", 0.6), V(Math.sin(a) * 0.31, 0.03, Math.cos(a) * 0.31)));
  }

  // monitor with the live map, laptop with code, keyboard, mouse, mug, lamp, phone
  const mapScreen = makeMapScreen(), codeScreen = makeCodeScreen();
  const monitor = new THREE.Group();
  monitor.add(box(0.78, 0.47, 0.03, std("#111", 0.4), 0, 0, 0));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.44), new THREE.MeshStandardMaterial({ map: mapScreen.tex, emissiveMap: mapScreen.tex, emissive: 0xffffff, emissiveIntensity: 0.9 }));
  scr.position.z = 0.017;
  monitor.add(scr, box(0.05, 0.22, 0.05, metal, 0, -0.32, -0.03), box(0.24, 0.02, 0.16, metal, 0, -0.42, -0.02));
  monitor.position.set(-0.25, 1.2, -1.62);
  room.add(monitor);
  const laptop = new THREE.Group();
  laptop.add(box(0.36, 0.015, 0.25, std("#9aa3ad", 0.3, 0.7), 0, 0, 0));
  const lid = new THREE.Group();
  lid.position.set(0, 0.008, -0.125);
  lid.rotation.x = -0.25;
  lid.add(box(0.36, 0.24, 0.012, std("#9aa3ad", 0.3, 0.7), 0, 0.12, 0));
  const lscr = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.21), new THREE.MeshStandardMaterial({ map: codeScreen.tex, emissiveMap: codeScreen.tex, emissive: 0xffffff, emissiveIntensity: 0.85 }));
  lscr.position.set(0, 0.12, 0.007);
  lid.add(lscr);
  laptop.add(lid);
  laptop.position.set(0.55, 0.785, -1.45);
  laptop.rotation.y = -0.35;
  room.add(laptop);
  room.add(box(0.44, 0.02, 0.14, std("#1d1f24", 0.5), 0, 0.785, -1.13), box(0.06, 0.02, 0.1, std("#1d1f24", 0.5), 0.33, 0.785, -1.13));
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.1, 18), std("#f3b31c", 0.5));
  mug.position.set(0.85, 0.83, -1.2); mug.castShadow = true;
  room.add(mug);
  const phone = box(0.075, 0.012, 0.15, std("#101114", 0.3), -0.8, 0.782, -1.3);
  phone.rotation.y = 0.4;
  const phoneGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.135), new THREE.MeshBasicMaterial({ color: 0x4f8cff }));
  phoneGlow.rotation.x = -Math.PI / 2; phoneGlow.position.set(-0.8, 0.789, -1.3); phoneGlow.rotation.z = -0.4;
  room.add(phone, phoneGlow);
  room.add(seg(V(-0.88, 0.775, -1.62), V(-0.88, 1.15, -1.62), 0.012, metal), seg(V(-0.88, 1.15, -1.62), V(-0.7, 1.25, -1.5), 0.012, metal));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 18, 1, true), std("#f3b31c", 0.5));
  shade.position.set(-0.68, 1.22, -1.48); shade.rotation.x = -0.4;
  room.add(shade);
  const lampLight = new THREE.PointLight(0xffc98a, 0.6, 4, 2);
  lampLight.position.set(-0.66, 1.15, -1.45);
  room.add(lampLight);

  // left wall: whiteboard with the experience timeline, AC unit
  const wb = canvasTex(1024, 640, (g, w, h) => {
    g.fillStyle = "#fbfbf8"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#cfd3d8"; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
    g.fillStyle = "#1d4ed8"; g.font = "700 64px 'Segoe Print', 'Comic Sans MS', cursive"; g.fillText("Experience", 60, 110);
    g.fillStyle = "#dc2626"; g.font = "700 120px 'Segoe Print', 'Comic Sans MS', cursive"; g.fillText(`${cb.experienceLabel} yrs`, 60, 260);
    g.strokeStyle = "#111"; g.lineWidth = 6; g.beginPath(); g.moveTo(70, 400); g.lineTo(950, 400); g.stroke();
    for (const [x, top, bot] of [[110, "Feb 2024", "Intern"], [420, "Sep 2024", "Software Dev"], [800, "Now", "Amnex"]] as const) {
      g.fillStyle = "#111"; g.beginPath(); g.arc(x, 400, 16, 0, Math.PI * 2); g.fill();
      g.font = "600 40px 'Segoe Print', 'Comic Sans MS', cursive"; g.fillText(top, x - 60, 370); g.fillStyle = "#2563eb"; g.fillText(bot, x - 60, 470);
    }
    g.fillStyle = "#16a34a"; g.font = "600 38px 'Segoe Print', 'Comic Sans MS', cursive"; g.fillText(".NET · Kafka · PostgreSQL · Angular", 60, 580);
  });
  const whiteboard = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.06), new THREE.MeshStandardMaterial({ map: wb.tex, roughness: 0.4 }));
  whiteboard.scale.set(0.82, 0.82, 1);
  whiteboard.position.set(-2.79, 1.62, -0.95); whiteboard.rotation.y = Math.PI / 2;
  room.add(whiteboard, box(0.03, 0.03, 1.4, std("#9aa3ad", 0.3, 0.7), -2.78, 1.17, -0.95));
  room.add(box(0.22, 0.28, 0.95, std("#f4f4f2", 0.5), -2.68, 2.55, 1.3));

  // right wall: bookshelf with degrees, stack poster, clock
  const shelf = new THREE.Group();
  const sage = std("#a9b8ad", 0.6), panel = std("#ece9e3", 0.35);
  // wardrobe: two sliding panels with a ribbed sage band, loft cabinets above
  shelf.add(box(0.6, 2.55, 2.0, sage, 0, 1.28, 0.55));
  shelf.add(box(0.03, 1.5, 0.96, panel, -0.31, 1.55, 0.06), box(0.03, 1.5, 0.96, panel, -0.33, 1.55, 1.02));
  shelf.add(box(0.03, 0.3, 1.92, std("#b9c7bd", 0.7), -0.315, 0.62, 0.55));
  shelf.add(box(0.03, 0.4, 1.92, panel, -0.31, 0.28, 0.55));
  for (const z of [0.15, 0.95]) shelf.add(box(0.03, 0.52, 0.9, panel, -0.31, 2.55, z));
  for (const z of [0.42, 0.7]) shelf.add(box(0.03, 0.14, 0.03, std("#111"), -0.34, 1.55, z));
  // open shelves at the window end, with curved fronts, holding books and the degrees
  const sideMat = std("#dcd8d0", 0.5);
  shelf.add(box(0.6, 2.55, 0.03, sage, 0, 1.28, -0.47), box(0.6, 2.55, 0.03, sage, 0, 1.28, -0.88));
  for (let k = 0; k < 4; k++) {
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 24, 1, false, Math.PI, Math.PI), sideMat);
    sh.position.set(-0.08, 0.55 + k * 0.42, -0.68); sh.scale.set(1.3, 1, 0.9);
    shelf.add(sh, box(0.55, 0.03, 0.4, sideMat, 0.02, 0.55 + k * 0.42, -0.68));
  }
  const bookCols = ["#b91c1c", "#1d4ed8", "#f59e0b", "#15803d", "#7c3aed", "#0f766e", "#e11d48", "#334155"];
  for (let k = 0; k < 3; k++) {
    let z = -0.84;
    while (z < -0.52) {
      const w = 0.035 + Math.random() * 0.03, hgt = 0.22 + Math.random() * 0.1;
      shelf.add(box(0.2, hgt, w, std(bookCols[(Math.random() * bookCols.length) | 0], 0.7), 0.05, 0.57 + k * 0.42 + hgt / 2, z));
      z += w + 0.005;
    }
  }
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.2), std("#111", 0.6));
  cap.position.set(-0.05, 2.0, -0.68); cap.rotation.y = 0.5;
  shelf.add(cap, box(0.07, 0.06, 0.07, std("#111", 0.6), -0.05, 1.97, -0.68));
  shelf.position.set(2.5, 0, 0.0);
  room.add(shelf);
  // wooden door with a dark granite frame
  room.add(box(0.06, 2.2, 0.95, std("#9a6233", 0.55), 2.79, 1.1, 1.75), box(0.08, 2.3, 0.08, std("#2b2b2e", 0.4), 2.8, 1.15, 1.24), box(0.08, 2.3, 0.08, std("#2b2b2e", 0.4), 2.8, 1.15, 2.26));
  room.add(box(0.05, 0.03, 0.14, std("#c9ccd1", 0.3, 0.8), 2.74, 1.05, 1.4));
  const poster = canvasTex(600, 800, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#0f172a"); gr.addColorStop(1, "#1e3a5f");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = "#f3b31c"; g.font = "800 64px system-ui, sans-serif"; g.fillText("MY STACK", 40, 100);
    ["C# · ASP.NET Core", "PostgreSQL", "Apache Kafka", "Redis · Tile38", "Angular", "Docker · Linux"].forEach((s, i) => {
      g.fillStyle = i % 2 ? "#93c5fd" : "#e2e8f0"; g.font = "600 40px system-ui, sans-serif"; g.fillText(s, 40, 200 + i * 90);
    });
  });
  const posterM = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.0), new THREE.MeshStandardMaterial({ map: poster.tex, roughness: 0.5 }));
  posterM.scale.set(0.8, 0.8, 1);
  posterM.position.set(2.79, 1.85, -1.55); posterM.rotation.y = -Math.PI / 2;
  room.add(posterM, box(0.02, 0.84, 0.64, std("#111", 0.5), 2.8, 1.85, -1.55));
  const clockFace = canvasTex(256, 256, (g) => {
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#111"; g.lineWidth = 10; g.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillStyle = "#111"; g.fillRect(128 + Math.sin(a) * 96 - 3, 128 - Math.cos(a) * 96 - 8, 6, 16); }
  });
  const clock = new THREE.Group();
  clock.add(new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), new THREE.MeshStandardMaterial({ map: clockFace.tex })));
  const hourH = box(0.012, 0.09, 0.005, std("#111"), 0, 0.045, 0.004), minH = box(0.008, 0.13, 0.005, std("#111"), 0, 0.065, 0.006);
  const hourP = new THREE.Group(), minP = new THREE.Group();
  hourP.add(hourH); minP.add(minH); clock.add(hourP, minP);
  clock.position.set(-2.79, 2.45, -0.95); clock.rotation.y = Math.PI / 2;
  room.add(clock);

  // plant, floor lamp, bean bag
  room.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.35, 18), std("#e7e2d8", 0.8)).translateX(2.35).translateY(0.175).translateZ(-1.8));
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), std(i % 2 ? "#2f6b3a" : "#3f8a48", 0.8));
    leaf.scale.set(0.5, 1.6, 0.25);
    const a = (i / 9) * Math.PI * 2;
    leaf.position.set(2.35 + Math.cos(a) * 0.12, 0.65 + (i % 3) * 0.18, -1.8 + Math.sin(a) * 0.12);
    leaf.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.5);
    leaf.castShadow = true;
    room.add(leaf);
  }

  // the character
  const avatar = new THREE.Group();
  seatTop.add(avatar);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load("/models/shubham-seated.glb", (g) => {
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.name.endsWith("_shadow")) { m.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.castShadow = true; return; }
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.side = THREE.DoubleSide; mat.metalness = 0; mat.envMapIntensity = 0.8;
      mat.roughness = m.name.includes("shirt") ? 0.85 : 1;
      [mat.map, mat.normalMap, mat.roughnessMap].forEach((t) => t && (t.anisotropy = tier === "high" ? 8 : 4));
      m.receiveShadow = true;
    });
    avatar.add(g.scene);
  });


  /* ── closing the room: front wall with his living-room TV unit, two-level false ceiling,
        neon sign, certificate wall, photo prints, coffee steam, soft contact shadows ── */
  room.add(box(5.84, 3, 0.12, wallMat, 0, 1.5, 2.26));
  // ceiling: a lower border with a curved cove (warm LED strip) and recessed downlights, as in his photos
  room.add(box(5.84, 0.1, 4.6, gypsum, 0, 3.05, 0));
  const cove = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 96), new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 1.6 }));
  cove.scale.set(1.9, 1.35, 1); cove.rotation.x = Math.PI / 2; cove.position.set(0, 2.84, 0.1);
  room.add(cove, box(5.84, 0.16, 0.5, gypsum, 0, 2.92, 2.0));
  const downMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3e0, emissiveIntensity: 1.2 });
  for (const [x, z] of [[-1.8, -1.0], [1.8, -1.0], [-1.8, 1.3], [1.8, 1.3], [0, 1.9]] as const) {
    const dl = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), downMat);
    dl.rotation.x = Math.PI / 2; dl.position.set(x, 2.83, z);
    room.add(dl);
  }
  const ceilingLight = new THREE.PointLight(0xfff1dc, 0.8, 7, 1.6);
  ceilingLight.position.set(0, 2.6, 0.4);
  room.add(ceilingLight);

  // TV unit from his living room: fluted brown panel, floating white console with V handles, TV
  const fluteTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#5a4433"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, "#3f2f24"); gr.addColorStop(0.5, "#7a5d46"); gr.addColorStop(1, "#3f2f24"); g.fillStyle = gr; g.fillRect(x, 0, 16, h); }
  });
  fluteTex.tex.wrapS = fluteTex.tex.wrapT = THREE.RepeatWrapping; fluteTex.tex.repeat.set(6, 3);
  const flutePanel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.5, 0.04), new THREE.MeshStandardMaterial({ map: fluteTex.tex, roughness: 0.7 }));
  flutePanel.position.set(0.15, 1.3, 2.18);
  room.add(flutePanel);
  const consoleMat = std("#f4f2ee", 0.3);
  room.add(box(1.8, 0.32, 0.42, consoleMat, 0.15, 0.55, 1.98), box(1.84, 0.03, 0.46, std("#4a4038", 0.5), 0.15, 0.725, 1.98));
  for (const x of [-0.4, 0.7]) { const hnd = box(0.12, 0.012, 0.02, std("#111"), x, 0.55, 1.765); hnd.rotation.z = 0.0; room.add(hnd); }
  const tvScreen = canvasTex(1280, 720, () => {});
  const tv = new THREE.Group();
  tv.add(box(1.36, 0.79, 0.04, std("#0b0b0c", 0.3), 0, 0, 0));
  const tvFace = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.75), new THREE.MeshStandardMaterial({ map: tvScreen.tex, emissiveMap: tvScreen.tex, emissive: 0xffffff, emissiveIntensity: 0.9 }));
  tvFace.position.z = -0.021; tvFace.rotation.y = Math.PI;
  tv.add(tvFace);
  tv.position.set(0.15, 1.35, 2.13);
  room.add(tv);
  const tvSlides = [
    ["AVLS", "Live tracking for ~700 buses", "#f3b31c"],
    ["GPS ingestion", "~6M packets a day through Kafka", "#38bdf8"],
    ["Panic alerts", "From the bus to the control room in seconds", "#ef4444"],
    ["OPRS", "Passenger revenue and ticketing", "#a78bfa"],
  ];
  function drawTv(t: number) {
    const g = tvScreen.g, c = tvScreen.c, i = Math.floor(t / 4) % tvSlides.length, [ti, sub, col] = tvSlides[i];
    const gr = g.createLinearGradient(0, 0, c.width, c.height); gr.addColorStop(0, "#0b1220"); gr.addColorStop(1, "#16233d");
    g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = col; g.fillRect(80, 220, 12, 260);
    g.fillStyle = "#94a3b8"; g.font = "600 34px system-ui, sans-serif"; g.fillText(`Project ${i + 1} / ${tvSlides.length}`, 120, 250);
    g.fillStyle = "#fff"; g.font = "800 110px system-ui, sans-serif"; g.fillText(ti, 116, 370);
    g.fillStyle = "#cbd5e1"; g.font = "500 44px system-ui, sans-serif"; g.fillText(sub, 120, 450);
    g.fillStyle = "rgba(255,255,255,.15)"; g.fillRect(120, 600, 1040, 6);
    g.fillStyle = col; g.fillRect(120, 600, 1040 * ((t % 4) / 4), 6);
    tvScreen.tex.needsUpdate = true;
  }

  // neon sign on the fluted panel, above the TV
  const neon = canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = "600 150px 'Segoe Script', 'Brush Script MT', cursive"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "#ffb347"; g.shadowBlur = 30; g.fillStyle = "#ffe2b0"; g.fillText("{ shubham }", w / 2, h / 2);
  });
  const neonM = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshBasicMaterial({ map: neon.tex, transparent: true, toneMapped: false, color: new THREE.Color(2.2, 1.6, 1.0) }));
  neonM.position.set(0.15, 2.22, 2.15); neonM.rotation.y = Math.PI;
  room.add(neonM);
  const neonLight = new THREE.PointLight(0xffb060, 0.9, 3, 2);
  neonLight.position.set(0.15, 2.2, 1.9);
  room.add(neonLight);

  // certificate wall above the bed: B.E. and Diploma, plus his photo and the view from the balcony
  function certificate(title: string, school: string, line: string) {
    return canvasTex(800, 600, (g, w, h) => {
      g.fillStyle = "#fbf7ee"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#b08d57"; g.lineWidth = 14; g.strokeRect(24, 24, w - 48, h - 48);
      g.lineWidth = 3; g.strokeRect(46, 46, w - 92, h - 92);
      g.textAlign = "center"; g.fillStyle = "#3b2f2f";
      g.font = "700 34px Georgia, serif"; g.fillText(school, w / 2, 150);
      g.font = "italic 26px Georgia, serif"; g.fillText("This is to certify that", w / 2, 230);
      g.font = "700 46px Georgia, serif"; g.fillText("Shubham Modh", w / 2, 300);
      g.font = "26px Georgia, serif"; g.fillText("has been awarded the degree of", w / 2, 360);
      g.font = "700 32px Georgia, serif"; g.fillText(title, w / 2, 420);
      g.font = "24px Georgia, serif"; g.fillText(line, w / 2, 470);
      g.fillStyle = "#b08d57"; g.beginPath(); g.arc(w - 150, h - 130, 40, 0, Math.PI * 2); g.fill();
    }).tex;
  }
  const frameMatDark = std("#2a2522", 0.5);
  const certs = new THREE.Group();
  const certDefs: [THREE.Texture, number, number][] = [
    [certificate("Bachelor of Engineering", "Vishwakarma Government Engineering College", "Computer Engineering · CGPA 8.12 · 2024"), 1.0, 0.0],
    [certificate("Diploma in Engineering", "Ganpat University, Mehsana", "Computer Engineering · CGPA 9.48 · 2021"), 1.75, 0.0],
  ];
  certDefs.forEach(([tx, z]) => {
    const f = new THREE.Group();
    f.add(box(0.03, 0.5, 0.64, frameMatDark, 0, 0, 0));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.44), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.6 }));
    face.position.x = 0.017; face.rotation.y = Math.PI / 2;
    f.add(face);
    f.position.set(-2.77, 1.75, z);
    certs.add(f);
  });
  room.add(certs);
  const texLoader = new THREE.TextureLoader();
  for (const [src, z, y, w, hgt] of [["/shubham.jpg", 0.3, 1.95, 0.3, 0.42]] as const) {
    const t2 = texLoader.load(src); t2.colorSpace = THREE.SRGBColorSpace;
    const pf = new THREE.Group();
    pf.add(box(0.03, hgt + 0.06, w + 0.06, std("#f2efe9", 0.5), 0, 0, 0));
    const ph = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt), new THREE.MeshStandardMaterial({ map: t2, roughness: 0.5 }));
    ph.position.x = 0.017; ph.rotation.y = Math.PI / 2;
    pf.add(ph); pf.position.set(-2.77, y, z);
    room.add(pf);
  }

  // steam from the mug
  const steamTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const steam = Array.from({ length: 6 }, (_, i) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex.tex, transparent: true, depthWrite: false, opacity: 0 }));
    sp.scale.setScalar(0.05); sp.userData.o = i / 6; room.add(sp); return sp;
  });

  // soft contact shadows under the furniture
  const blob = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(0,0,0,.45)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  for (const [x, z, sx, sz] of [[0, -0.5, 0.9, 0.9], [0, -1.4, 2.2, 0.9], [-1.82, 1.35, 2.2, 1.9], [2.5, 0.25, 0.9, 2.3], [0.15, 1.98, 2.0, 0.6], [2.35, -1.8, 0.5, 0.5]] as const) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: blob.tex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(x, 0.013, z);
    room.add(sh);
  }

  /* ── outside, from his balcony photos: a road below, open green land with trees,
        then a row of 10 to 15 storey residential towers, more towers behind ── */
  const city = new THREE.Group();
  city.position.y = -FLOOR_DROP - 0.18;
  scene.add(city);
  const land = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), std("#a49c80", 1));
  land.rotation.x = -Math.PI / 2; land.receiveShadow = true;
  city.add(land);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(900, 230), std("#6f8f45", 1));
  field.rotation.x = -Math.PI / 2; field.position.set(0, 0.04, -165);
  city.add(field);
  const roadMat = std("#3b3e44", 0.9);
  const ROADS_Z = [-36, -470], ROADS_X = [-320, 330];
  ROADS_Z.forEach((z) => { const r = new THREE.Mesh(new THREE.PlaneGeometry(3000, 14), roadMat); r.rotation.x = -Math.PI / 2; r.position.set(0, 0.06, z); city.add(r); });
  ROADS_X.forEach((x) => { const r = new THREE.Mesh(new THREE.PlaneGeometry(12, 3000), roadMat); r.rotation.x = -Math.PI / 2; r.position.set(x, 0.07, -900); city.add(r); });
  const footpath = new THREE.Mesh(new THREE.PlaneGeometry(3000, 4), std("#c9b9a0", 0.9));
  footpath.rotation.x = -Math.PI / 2; footpath.position.set(0, 0.08, -45);
  city.add(footpath);

  // towers: one instanced mesh, windows drawn in the shader so they light up at night
  const bMat = windowShader(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), night);
  const bGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const d = new THREE.Object3D(), col = new THREE.Color();
  const tones = ["#e9e3d6", "#ddd3c2", "#efe9df", "#d4c7b2", "#e3dbcd", "#c9bfae", "#e8d9c4"];
  const towers: [number, number, number, number, number][] = [];
  for (let x = -420; x < 440; x += 34 + Math.random() * 22) towers.push([x, -300 - Math.random() * 60, 24 + Math.random() * 10, 30 + Math.random() * 16, 18 + Math.random() * 6]);
  for (let x = -700; x < 720; x += 40 + Math.random() * 40) towers.push([x, -520 - Math.random() * 260, 26 + Math.random() * 14, 25 + Math.random() * 30, 20 + Math.random() * 10]);
  for (let x = -1200; x < 1200; x += 60 + Math.random() * 60) towers.push([x, -900 - Math.random() * 500, 30 + Math.random() * 20, 20 + Math.random() * 40, 24]);
  const blds = new THREE.InstancedMesh(bGeo, bMat, towers.length);
  towers.forEach(([x, z, w, h, dd], i) => {
    d.position.set(x, 0, z); d.scale.set(w, h, dd); d.rotation.set(0, (Math.random() - 0.5) * 0.15, 0); d.updateMatrix();
    blds.setMatrixAt(i, d.matrix);
    blds.setColorAt(i, col.set(tones[(Math.random() * tones.length) | 0]));
  });
  city.add(blds);
  // balcony bands on the front row, so they read as residential towers
  const bandMat = std("#bfb5a4", 0.9);
  towers.slice(0, 26).forEach(([x, z, w, h, dd]) => {
    for (let y = 3; y < h - 1; y += 3) city.add(box(w + 0.6, 0.25, 1.4, bandMat, x, y, z + dd / 2 + 0.6));
  });

  // trees and shrubs on the open land, and along the road
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x4d7a3a, roughness: 0.9, flatShading: true }), small ? 220 : 520);
  for (let i = 0; i < trees.count; i++) {
    const roadside = i % 4 === 0;
    const s2 = roadside ? 3 + Math.random() * 2 : 1.5 + Math.random() * 4.5;
    const x = (Math.random() - 0.5) * (roadside ? 1600 : 880);
    const z = roadside ? -28 - Math.random() * 4 : -60 - Math.random() * 210;
    d.position.set(x, s2 * 0.8, z); d.scale.set(s2, s2 * (0.8 + Math.random() * 0.5), s2); d.rotation.set(0, Math.random() * 3, 0); d.updateMatrix();
    trees.setMatrixAt(i, d.matrix);
    trees.setColorAt(i, col.setHSL(0.22 + Math.random() * 0.08, 0.38, 0.3 + Math.random() * 0.16));
  }
  city.add(trees);

  // traffic on the road below: cars and the odd red city bus
  const busGeo = new THREE.BoxGeometry(12, 3.2, 2.6).translate(0, 1.6, 0);
  const buses = new THREE.InstancedMesh(busGeo, std("#c0262d", 0.5, 0.2), 4);
  const carGeo = new THREE.BoxGeometry(4.3, 1.5, 1.9).translate(0, 0.75, 0);
  const carCount = small ? 40 : 90;
  const cars = new THREE.InstancedMesh(carGeo, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.4 }), carCount);
  const carState = Array.from({ length: carCount }, () => {
    const alongX = Math.random() < 0.75;
    return { alongX, lane: alongX ? ROADS_Z[(Math.random() * ROADS_Z.length) | 0] + (Math.random() < 0.5 ? -3.5 : 3.5) : ROADS_X[(Math.random() * ROADS_X.length) | 0] + (Math.random() < 0.5 ? -3 : 3), p: Math.random(), v: (0.008 + Math.random() * 0.012) * (Math.random() < 0.5 ? 1 : -1) };
  });
  const carCols = ["#f5f5f5", "#1c1c1c", "#9aa1a8", "#b3262b", "#24427a", "#d8d2c4", "#f2c230"];
  carState.forEach((_, i) => cars.setColorAt(i, col.set(carCols[i % carCols.length])));
  city.add(buses, cars);
  const busLights: THREE.Mesh[] = [];

  /* ── hotspots ── */
  const spots: { spot: Spot; obj: THREE.Object3D; at: THREE.Vector3 }[] = [
    { spot: "projects", obj: tv, at: V(0.15, 1.85, 2.1) },
    { spot: "projects", obj: monitor, at: V(-0.25, 1.5, -1.62) },
    { spot: "about", obj: swivel, at: V(0, 1.55, -0.75) },
    { spot: "experience", obj: whiteboard, at: V(-2.75, 2.15, -0.95) },
    { spot: "education", obj: certs, at: V(-2.72, 2.1, 1.35) },
    { spot: "stack", obj: posterM, at: V(2.75, 2.3, -1.55) },
    { spot: "contact", obj: phone, at: V(-0.8, 0.86, -1.3) },
    { spot: "view", obj: glass, at: V(1.4, 2.35, -2.15) },
  ];
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(9, 9);
  const pickables = spots.map((s) => s.obj);
  const spotOf = (o: THREE.Object3D | null): Spot | null => {
    while (o) { const s = spots.find((x) => x.obj === o); if (s) return s.spot; o = o.parent; }
    return null;
  };
  let hovered: Spot | null = null, mouseX = 0, mouseY = 0, down: [number, number] | null = null;
  const el = renderer.domElement;
  const pick = (cx: number, cy: number) => {
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, true)[0];
    return hit ? spotOf(hit.object) : null;
  };
  const onMove = (e: PointerEvent) => {
    mouseX = (e.clientX / window.innerWidth) * 2 - 1; mouseY = (e.clientY / window.innerHeight) * 2 - 1;
    if (e.pointerType !== "mouse") return;
    const s = pick(e.clientX, e.clientY);
    if (s !== hovered) { hovered = s; el.style.cursor = s ? "pointer" : "grab"; }
    cb.onHover(s, e.clientX, e.clientY);
  };
  const onDown = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const s = pick(e.clientX, e.clientY);
    if (s) cb.onPick(s);
  };
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointerup", onUp);

  /* ── camera flights ── */
  let focused: Spot | null = null;
  let fly: { p0: THREE.Vector3; l0: THREE.Vector3; p1: THREE.Vector3; l1: THREE.Vector3; f0: number; f1: number; t0: number; ms: number } | null = null;
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function focus(s: Spot | null) {
    const base = POSES[s ?? "home"];
    const pose = camera.aspect < 0.8 && base.portrait ? base.portrait : base;
    focused = s;
    controls.maxDistance = s === "view" ? 70 : 3.6;
    if (reduce) { camera.position.copy(pose.pos); controls.target.copy(pose.look); camera.fov = pose.fov; camera.updateProjectionMatrix(); return; }
    fly = { p0: camera.position.clone(), l0: controls.target.clone(), p1: pose.pos.clone(), l1: pose.look.clone(), f0: camera.fov, f1: pose.fov, t0: performance.now(), ms: 1500 };
  }
  controls.addEventListener("start", () => { fly = null; });

  /* ── day, sunset, night ── */
  const MOODS: Record<Mood, { top: string; mid: string; bot: string; fog: string; sun: number; sunCol: string; hemi: number; exp: number; night: number; lamp: number; sunPos: [number, number, number] }> = {
    day: { top: "#5b9be0", mid: "#cfe2f3", bot: "#d8d3c4", fog: "#d4dfe9", sun: 2.4, sunCol: "#fff3dc", hemi: 0.95, exp: 1.0, night: 0, lamp: 0.4, sunPos: [-6, 10, -9] },
    sunset: { top: "#3a4a7a", mid: "#f59e5b", bot: "#e9b27a", fog: "#e8b48a", sun: 1.6, sunCol: "#ffb36b", hemi: 0.6, exp: 1.05, night: 0.55, lamp: 1.0, sunPos: [-9, 3, -10] },
    night: { top: "#050a18", mid: "#12203c", bot: "#1a1d26", fog: "#0e1626", sun: 0.15, sunCol: "#9fb4ff", hemi: 0.2, exp: 1.15, night: 1, lamp: 1.8, sunPos: [6, 10, -8] },
  };
  function setMood(m: Mood) {
    const k = MOODS[m];
    skyU.top.value.set(k.top); skyU.mid.value.set(k.mid); skyU.bot.value.set(k.bot);
    (scene.fog as THREE.Fog).color.set(k.fog);
    sun.intensity = k.sun; sun.color.set(k.sunCol); sun.position.set(...k.sunPos);
    hemi.intensity = k.hemi;
    renderer.toneMappingExposure = k.exp;
    night.value = k.night;
    lampLight.intensity = k.lamp;
    stars.visible = m === "night";
    sunDisc.visible = m !== "night";
    (sunDisc.material as THREE.MeshBasicMaterial).color.set(m === "sunset" ? "#ffb070" : "#fff1c8");
    sunDisc.position.set(m === "sunset" ? -700 : -500, m === "sunset" ? 60 : 240, -2100);
    busLights.forEach((b) => (b.visible = m !== "day"));
  }

  /* ── post-processing by quality tier: AO on high, bloom on medium+, SMAA when there's no MSAA ── */
  let composer: EffectComposer | null = null;
  if (tier !== "low" || new URLSearchParams(location.search).get("fx") === "1") {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: tier === "high" ? 4 : 0 }));
    composer.addPass(new RenderPass(scene, camera));
    if (tier === "high") {
      const ao = new GTAOPass(scene, camera, 1, 1);
      ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.2, thickness: 1, scale: 1 });
      ao.blendIntensity = 0.85;
      composer.addPass(ao);
    }
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.4, 0.92));
    composer.addPass(new OutputPass());
    if (tier !== "high") composer.addPass(new SMAAPass());
  }

  /* ── loop ── */
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const shot = POSES[focused ?? "home"];
    camera.fov = camera.aspect < 0.8 && shot.portrait ? shot.portrait.fov : shot.fov;
    camera.updateProjectionMatrix();
    composer?.setSize(w, h);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const clockT = new THREE.Clock();
  const tmp = new THREE.Vector3();
  let lastScreen = 0, raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    const t = clockT.getElapsedTime();
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.t0) / fly.ms), e = ease(k);
      camera.position.lerpVectors(fly.p0, fly.p1, e);
      controls.target.lerpVectors(fly.l0, fly.l1, e);
      camera.fov = fly.f0 + (fly.f1 - fly.f0) * e; camera.updateProjectionMatrix();
      if (k >= 1) fly = null;
    }
    controls.update();
    // stay inside the room (the window shot is allowed out onto the view)
    if (focused !== "view") {
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -2.6, 2.6);
      camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.35, 2.62);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -1.95, 2.05);
    }

    // he glances toward you when your cursor is on the left half, otherwise works
    // he works; open "About me" (or hover him) and the chair swivels round to face you
    const dx = camera.position.x - swivel.position.x, dz = camera.position.z - swivel.position.z;
    const wrapped = Math.atan2(-dx, -dz);
    const atYou = focused === "about" || hovered === "about";
    const goal = atYou ? wrapped : Math.sin(t * 0.35) * 0.05 + mouseX * 0.03;
    const diff = Math.atan2(Math.sin(goal - seatTop.rotation.y), Math.cos(goal - seatTop.rotation.y));
    seatTop.rotation.y += diff * (reduce ? 1 : 0.05);
    avatar.scale.set(1, 1 + (reduce ? 0 : Math.sin(t * 1.6) * 0.004), 1);

    if (t - lastScreen > 0.1) { mapScreen.draw(t); codeScreen.draw(t); drawTv(t); lastScreen = t; }
    steam.forEach((sp) => {
      const k = ((t * 0.25 + sp.userData.o) % 1);
      sp.position.set(0.85 + Math.sin(t * 2 + sp.userData.o * 6) * 0.01, 0.9 + k * 0.22, -1.2);
      sp.scale.setScalar(0.04 + k * 0.08);
      (sp.material as THREE.SpriteMaterial).opacity = reduce ? 0 : Math.sin(k * Math.PI) * 0.35;
    });
    const now = new Date();
    const ist = new Date(now.getTime() + (now.getTimezoneOffset() + 330) * 60000);
    minP.rotation.z = -(ist.getMinutes() / 60) * Math.PI * 2;
    hourP.rotation.z = -(((ist.getHours() % 12) + ist.getMinutes() / 60) / 12) * Math.PI * 2;

    if (!reduce) {
      for (let i = 0; i < 4; i++) {
        const f = ((t * 0.008 + i / 4) % 1 + 1) % 1, dir = i % 2 ? 1 : -1;
        d.position.set((f - 0.5) * 2200 * dir, 0, -36 + dir * 3.5);
        d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix();
        buses.setMatrixAt(i, d.matrix);
      }
      buses.instanceMatrix.needsUpdate = true;
      carState.forEach((c, i) => {
        c.p = ((c.p + c.v * 0.016) % 1 + 1) % 1;
        const s = (c.p - 0.5) * 2400;
        if (c.alongX) { d.position.set(s, 0, c.lane); d.rotation.set(0, 0, 0); }
        else { d.position.set(c.lane, 0, -40 - (c.p * 1500)); d.rotation.set(0, Math.PI / 2, 0); }
        d.scale.set(1, 1, 1); d.updateMatrix();
        cars.setMatrixAt(i, d.matrix);
      });
      cars.instanceMatrix.needsUpdate = true;
    }

    const placed = new Set<Spot>();
    for (const s of spots) {
      const m = cb.markers[s.spot];
      if (!m || placed.has(s.spot)) continue;
      tmp.copy(s.at).project(camera);
      const vis = tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1 && !fly;
      if (vis) placed.add(s.spot);
      m.style.opacity = vis ? "1" : "0";
      m.style.pointerEvents = vis ? "auto" : "none";
      if (vis) m.style.transform = `translate(${((tmp.x + 1) / 2) * host.clientWidth}px, ${((1 - tmp.y) / 2) * host.clientHeight}px) translate(-50%, -50%)`;
    }
    if (composer) composer.render(); else renderer.render(scene, camera);
  };
  setMood("day");
  loop();

  return {
    focus,
    setMood,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((x) => x.dispose());
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
