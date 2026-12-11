import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/* Shubham's room on the 7th floor, as one three.js scene, all built in code:
   a cut-away study (no front wall), his character at the desk, and Ahmedabad outside the
   window with BRTS buses on the road below. Clickable objects open portfolio sections. */

export type Spot = "projects" | "about" | "experience" | "education" | "stack" | "contact" | "view";
export type Mood = "morning" | "day" | "sunset" | "night";

export type SceneApi = {
  focus: (s: Spot | null) => void;
  setMood: (m: Mood) => void;
  setCurtains: (open: boolean) => void;
  dispose: () => void;
};

type Callbacks = {
  onHover: (s: Spot | null, x: number, y: number) => void;
  onPick: (s: Spot) => void;
  onCurtains?: (open: boolean) => void;
  markers: Partial<Record<Spot, HTMLElement>>;
  experienceLabel: string;
  place: string;
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** his phone's wallpaper (a file in public/models), drawn under the live lock-screen clock; empty = default gradient */
const PHONE_WALLPAPER = "/models/phone-wall.webp";   // his own lock screen (OnePlus 15R)
const FLOOR_DROP = 21; // 7th floor: the street is ~21 m below the room floor

/* camera shots, taken from inside the room: position, target, fov, and a portrait variant for phones */
type Shot = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; portrait?: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } };
const POSES: Record<Spot | "home", Shot> = {
  home: { pos: V(1.05, 1.72, 2.0), look: V(-0.45, 0.98, -1.1), fov: 78, portrait: { pos: V(-1.0, 1.75, 1.95), look: V(1.15, 0.95, -1.2), fov: 88 } },
  projects: { pos: V(1.75, 1.5, 0.15), look: V(2.6, 1.15, -0.95), fov: 55, portrait: { pos: V(1.5, 1.5, 0.4), look: V(2.6, 1.15, -0.95), fov: 76 } },
  about: { pos: V(0.62, 1.3, -0.05), look: V(1.72, 1.05, -0.95), fov: 44, portrait: { pos: V(0.5, 1.33, 0.1), look: V(1.72, 1.02, -0.95), fov: 62 } },
  experience: { pos: V(-1.5, 1.5, 0.75), look: V(-1.65, 1.5, 2.15), fov: 50 },
  education: { pos: V(0.7, 1.6, 1.0), look: V(2.78, 1.6, 1.1), fov: 52 },
  stack: { pos: V(1.6, 1.6, 0.55), look: V(2.2, 1.7, 2.15), fov: 48 },
  contact: { pos: V(0.9, 1.45, 1.5), look: V(0.45, 0.45, 0.2), fov: 50 },
  view: { pos: V(0.0, 1.5, -0.7), look: V(0.0, 1.25, -2.2), fov: 62, portrait: { pos: V(0.0, 1.5, -0.5), look: V(0.0, 1.2, -2.2), fov: 80 } },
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
  renderer.localClippingEnabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // near plane 1 cm (the log depth buffer keeps far depth precise) so close-ups of small things never clip
  const camera = new THREE.PerspectiveCamera(72, 1, 0.01, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  {
    const h0 = window.innerWidth / window.innerHeight < 0.8 && POSES.home.portrait ? POSES.home.portrait : POSES.home;
    camera.position.copy(h0.pos); controls.target.copy(h0.look); camera.fov = h0.fov;
    // ?cam=px,py,pz,tx,ty,tz opens on a given close-up (shareable views, and screenshot checks)
    const cq = new URLSearchParams(location.search).get("cam")?.split(",").map(Number);
    if (cq?.length === 6 && cq.every(Number.isFinite)) { camera.position.set(cq[0], cq[1], cq[2]); controls.target.set(cq[3], cq[4], cq[5]); }
  }
  controls.enableDamping = true;
  controls.enableZoom = false;            // zoom is our own dolly along the cursor ray (dollyAt, below)
  controls.enablePan = true;              // right-drag / two-finger drag, kept inside the room by keepInside()
  controls.screenSpacePanning = true;
  controls.panSpeed = 0.7;
  controls.minDistance = 0.05;
  controls.maxDistance = 3.6;
  controls.minPolarAngle = 0.02;          // straight down onto the desk ...
  controls.maxPolarAngle = Math.PI - 0.02; // ... and up from the floor
  controls.rotateSpeed = 0.55;
  controls.dampingFactor = 0.07;
  // touch: one finger looks around, two fingers pan (the pinch itself is our own dolly, below)
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.PAN };
  if (matchMedia("(pointer: coarse)").matches) { controls.rotateSpeed = 0.42; controls.panSpeed = 0.5; }

  /* the camera lives in the room box; its orbit point may sit on the walls and floor */
  const CAM_BOX = new THREE.Box3(V(-2.55, 0.15, -2.0), V(2.55, 2.7, 2.0));
  const TGT_BOX = new THREE.Box3(V(-2.78, 0.0, -2.25), V(2.78, 2.95, 2.18));
  /** how far from o (inside box) one can go along unit d before leaving the box */
  const boxReach = (o: THREE.Vector3, d: THREE.Vector3, b: THREE.Box3) => {
    let t = Infinity;
    for (const a of ["x", "y", "z"] as const) {
      if (d[a] > 1e-9) t = Math.min(t, (b.max[a] - o[a]) / d[a]);
      else if (d[a] < -1e-9) t = Math.min(t, (b.min[a] - o[a]) / d[a]);
    }
    return Math.max(0, t);
  };

  /* zoom: wheel / pinch dolly the camera along the ray under the cursor, so the point under the cursor
     stays put and the camera can get to ~12 cm of any surface. Camera and orbit point move together, so the
     zoom never stalls at a min distance; when it settles, the orbit point drops onto the surface in view. */
  const NEAR_GAP = 0.18;
  const ZS = 0.86;                            // each wheel notch covers 14% of the way to the surface: small, even steps
  const zoomRay = new THREE.Raycaster(); zoomRay.far = 14;
  const zoomNdc = new THREE.Vector2();
  const zoomVel = new THREE.Vector3();        // translation still to apply (eased over a few frames)
  let wheelAcc = 0, wheelX = 0, wheelY = 0;
  const surfaceDist = (rc: THREE.Raycaster, root: THREE.Object3D) => {
    for (const h of rc.intersectObject(root, true)) {
      const o = h.object as THREE.Mesh;
      if (!o.isMesh || !o.visible) continue;          // skips lines (the cove LED), sprites (steam)
      const m = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
      if (!m || m.colorWrite === false || !m.visible || (m.transparent && m.opacity < 0.3)) continue;
      return h.distance;
    }
    return Infinity;
  };
  const setRayAt = (cx: number, cy: number) => {
    const r = renderer.domElement.getBoundingClientRect();
    zoomNdc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    zoomRay.setFromCamera(zoomNdc, camera);
  };
  // n < 0 zooms in (wheel up / pinch out), n > 0 out; |n| ~ wheel notches
  const dollyAt = (n: number, cx: number, cy: number) => {
    setRayAt(cx, cy);
    const dir = zoomRay.ray.direction.clone();
    const from = camera.position.clone().add(zoomVel);
    const hit = surfaceDist(zoomRay, room) - zoomVel.dot(dir);
    let len: number;
    if (n < 0) {
      const gap = Math.max(0, (Number.isFinite(hit) ? hit : 3) - NEAR_GAP);
      len = Math.min(gap, Math.max(0.01, gap * (1 - Math.pow(ZS, -n))));
    } else {
      len = -Math.max(0.04, Math.min(Number.isFinite(hit) ? hit : 2, 3) * (Math.pow(1 / ZS, n) - 1));
    }
    if (Math.abs(len) < 1e-4) return;
    // at a wall / the floor limit the dolly doesn't stop: it slides toward the closest spot to the target it can reach
    const dest = from.clone().addScaledVector(dir, len);
    if (!CAM_BOX.containsPoint(dest)) {
      if (n < 0 && Number.isFinite(hit)) {
        const q = from.clone().addScaledVector(dir, hit).clamp(CAM_BOX.min, CAM_BOX.max);
        dest.copy(from).lerp(q, 1 - Math.pow(ZS, -n));
      } else dest.clamp(CAM_BOX.min, CAM_BOX.max);
    }
    zoomVel.add(dest.sub(from));
  };
  // after a zoom: put the orbit point on whatever is in the middle of the view (the view itself doesn't move)
  const repivot = () => {
    setRayAt(...centerPx());
    const dir = zoomRay.ray.direction;
    const h = surfaceDist(zoomRay, room);
    const dist = THREE.MathUtils.clamp(Number.isFinite(h) ? h : camera.position.distanceTo(controls.target), 0.1, Math.min(3, boxReach(camera.position, dir, TGT_BOX)));
    controls.target.copy(camera.position).addScaledVector(dir, Math.max(0.05, dist));
  };
  const centerPx = (): [number, number] => { const r = renderer.domElement.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 1 / 3 : e.deltaMode === 2 ? 3 : 1 / 100;
    wheelAcc += THREE.MathUtils.clamp(e.deltaY * k * (e.ctrlKey ? 2 : 1), -3, 3);   // ctrl+wheel: trackpad pinch
    wheelX = e.clientX; wheelY = e.clientY;
    fly = null;
  };
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
  // two-finger pinch on touch screens: the same dolly, toward the midpoint of the fingers
  const touches = new Map<number, [number, number]>();
  let pinchD = 0;
  const pinchDist = () => { const [a, b] = [...touches.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const onTouchDown = (e: PointerEvent) => { if (e.pointerType !== "touch") return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 2) pinchD = pinchDist(); };
  const onTouchMove = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || !touches.has(e.pointerId)) return;
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size !== 2 || pinchD <= 0) return;
    const d2 = pinchDist(), [a, b] = [...touches.values()];
    wheelAcc += -Math.log(d2 / pinchD) / Math.log(1 / ZS);
    wheelX = (a[0] + b[0]) / 2; wheelY = (a[1] + b[1]) / 2; pinchD = d2; fly = null;
  };
  const onTouchUp = (e: PointerEvent) => { touches.delete(e.pointerId); pinchD = touches.size === 2 ? pinchDist() : 0; };
  renderer.domElement.addEventListener("pointerdown", onTouchDown);
  renderer.domElement.addEventListener("pointermove", onTouchMove);
  window.addEventListener("pointerup", onTouchUp);
  window.addEventListener("pointercancel", onTouchUp);
  /* every frame: the camera never leaves the room. Orbiting into a wall shortens the arm instead of
     swinging the view; the orbit point stays on the room's surfaces (not while a zoom is still easing in) */
  const arm = new THREE.Vector3(), armO = new THREE.Vector3();
  const keepInside = (zooming: boolean) => {
    if (!zooming) controls.target.clamp(TGT_BOX.min, TGT_BOX.max);
    if (CAM_BOX.containsPoint(camera.position)) return;
    // orbit point on a wall or out past the room (mid-zoom): just hold the camera at the box
    if (!CAM_BOX.containsPoint(controls.target)) { camera.position.clamp(CAM_BOX.min, CAM_BOX.max); return; }
    armO.copy(controls.target);
    arm.subVectors(camera.position, armO);
    const L = arm.length();
    if (L < 1e-6) { camera.position.copy(armO); return; }
    arm.divideScalar(L);
    camera.position.copy(armO).addScaledVector(arm, Math.max(0, Math.min(L, boxReach(armO, arm, CAM_BOX) - 1e-4)));
  };

  // walk around the room with WASD or the arrow keys, Q / E to go down and up (stops at the walls)
  const onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase(); const step = e.shiftKey ? 0.2 : 0.09;
    if (k === "c" && !(e.target as HTMLElement)?.closest?.("input,textarea")) { setCurtains(curtainTo < 0.5); return; }
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
    const r = new THREE.Vector3(-f.z, 0, f.x); const mv = new THREE.Vector3();
    if (k === "w" || k === "arrowup") mv.add(f); else if (k === "s" || k === "arrowdown") mv.sub(f);
    else if (k === "a" || k === "arrowleft") mv.sub(r); else if (k === "d" || k === "arrowright") mv.add(r);
    else if (k === "q" || k === "pagedown") mv.y -= 0.6; else if (k === "e" || k === "pageup") mv.y += 0.6; else return;
    if ((e.target as HTMLElement)?.closest?.("input,textarea")) return;
    const len = mv.length() * step; mv.normalize();
    const go = Math.min(len, boxReach(camera.position, mv, CAM_BOX));
    mv.multiplyScalar(go); camera.position.add(mv); controls.target.add(mv); fly = null; e.preventDefault();
  };
  window.addEventListener("keydown", onKey);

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

  const hemi = new THREE.HemisphereLight(0xdfe9ff, 0xd8d0c4, 0.9);   // ground bounce off the white tiles, not brown
  // a soft studio reflection so steel, chrome and screens read as metal instead of black
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
  pmrem.dispose();
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
  sun.position.set(-6, 9, -10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(tier === "high" ? 2048 : 1024, tier === "high" ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  scene.add(hemi, sun);

  /* ── the room, item by item from his photos (study room of the flat, 7th floor) ──
       back wall:  full-height sliding glass to the balcony, black aluminium frame, dark granite jamb
       left wall:  the wardrobe (loft cabinets, two sliding doors with black pulls and a ribbed sage band,
                   open shelves with curved fronts and three chevron-handle drawers), then the teak door
       right wall: the study unit (white wall cabinets with sage edges, curved sage niche shelf, desk), certificates
       front wall: the living-room TV unit (fluted panel, white rounded panel, floating console, wood-clad column)
       ceiling:    two-level false ceiling with a rounded cove LED, downlights, a globe pendant by the door
       floor:      large glossy white tiles, black granite strip at the door, grey skirting */
  const room = new THREE.Group();
  scene.add(room);
  const rbox = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, r = 0.012) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2)), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const wallMat = std("#f4f3ef", 0.92), gypsum = std("#fbfaf7", 0.9), skirting = std("#c9cbcd", 0.4);
  const frameMat = std("#1f2226", 0.35, 0.6), granite = std("#3a3c40", 0.25, 0.1);
  const laminateW = std("#efeeea", 0.32), sage = std("#a9b8ad", 0.55), sageRib = std("#b7c6bb", 0.6);
  const metal = std("#3b3f46", 0.4, 0.6), steel = std("#c9ccd1", 0.25, 0.9), black = std("#141414", 0.4);
  // V-shaped (chevron) handle, as on all his cabinets
  const chevron = (x: number, y: number, z: number, ry: number, s = 1) => {
    const g = new THREE.Group();
    for (const k of [-1, 1]) { const arm = box(0.07 * s, 0.012, 0.012, black, k * 0.03 * s, 0, 0); arm.rotation.z = k * 0.55; g.add(arm); }
    g.position.set(x, y, z); g.rotation.y = ry;
    return g;
  };
  // modular white switchboard
  const switchboard = (x: number, y: number, z: number, ry: number, n = 4) => {
    const g = new THREE.Group();
    g.add(rbox(0.09 * n + 0.04, 0.12, 0.012, std("#fbfbfa", 0.3), 0, 0, 0, 0.004));
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.09;
      g.add(rbox(0.07, 0.09, 0.008, std("#f2f2f0", 0.35), x, 0, 0.008, 0.003));
      if (n >= 4 && i === n - 1) {        // a 3-pin socket in the last module
        for (const [px, py, r] of [[0, 0.022, 0.007], [-0.016, -0.01, 0.005], [0.016, -0.01, 0.005]] as const) {
          const hole = new THREE.Mesh(new THREE.CircleGeometry(r, 16), std("#2a2a2a", 0.6)); hole.position.set(x + px, py, 0.0125); g.add(hole);
        }
        continue;
      }
      const rocker = rbox(0.03, 0.05, 0.01, std("#f7f7f5", 0.3), x, 0.005, 0.016, 0.003); rocker.rotation.x = 0.12; g.add(rocker);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0025, 12), new THREE.MeshBasicMaterial({ color: 0xff5a36 })); dot.position.set(x, -0.033, 0.0125); g.add(dot);
    }
    g.position.set(x, y, z); g.rotation.y = ry;
    return g;
  };

  /* floor */
  const tiles = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = "#efede8"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {                       // soft grey veining, like vitrified marble-look tiles
      g.strokeStyle = `rgba(150,148,142,${0.04 + Math.random() * 0.06})`; g.lineWidth = 1 + Math.random() * 3;
      g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (Math.random() - 0.3) * 140; y += (Math.random() - 0.5) * 90; g.lineTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = "#d9d6cf"; g.lineWidth = 3; g.strokeRect(0, 0, w, h / 2); g.strokeRect(0, h / 2, w, h / 2);
  });
  tiles.tex.wrapS = tiles.tex.wrapT = THREE.RepeatWrapping; tiles.tex.repeat.set(5.6 / 1.2, 4.4 / 1.2);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 4.4), new THREE.MeshPhysicalMaterial({ map: tiles.tex, roughness: 0.1, clearcoat: 0.7, clearcoatRoughness: 0.08 }));
  floor.position.set(0, -0.06, 0); floor.receiveShadow = true;
  room.add(floor);
  room.add(box(0.2, 0.006, 0.95, granite, -2.7, 0.003, 1.35));          // granite strip at the door
  room.add(box(5.6, 0.09, 0.012, skirting, 0, 0.045, 2.19), box(0.012, 0.09, 3.03, skirting, -2.79, 0.045, -0.685), box(0.012, 0.09, 0.33, skirting, -2.79, 0.045, 2.035), box(0.012, 0.09, 4.4, skirting, 2.79, 0.045, 0));
  room.add(box(1.1, 0.09, 0.012, skirting, -2.25, 0.045, -2.194), box(1.1, 0.09, 0.012, skirting, 2.25, 0.045, -2.194));

  /* walls */
  room.add(box(0.12, 3, 4.6, wallMat, -2.86, 1.5, 0), box(0.12, 3, 4.6, wallMat, 2.86, 1.5, 0), box(5.84, 3, 0.12, wallMat, 0, 1.5, 2.26));
  room.add(box(1.22, 3, 0.14, wallMat, -2.31, 1.5, -2.27), box(1.22, 3, 0.14, wallMat, 2.31, 1.5, -2.27), box(3.4, 0.45, 0.14, wallMat, 0, 2.78, -2.27));
  room.add(box(3.4, 0.3, 0.42, gypsum, 0, 2.86, -2.06));                 // beam bulkhead over the window, as in his photo

  /* window: full-height sliding glass, black aluminium, dark granite jamb */
  room.add(box(0.09, 2.58, 0.18, granite, -1.74, 1.27, -2.22), box(0.09, 2.58, 0.18, granite, 1.74, 1.27, -2.22), box(3.56, 0.08, 0.2, granite, 0, 0.02, -2.22));
  room.add(box(3.4, 0.05, 0.12, frameMat, 0, 2.53, -2.27), box(3.4, 0.05, 0.12, frameMat, 0, 0.07, -2.27));
  for (const x of [-1.68, -0.6, -0.54, 0.54, 0.6, 1.68]) room.add(box(0.05, 2.46, 0.06, frameMat, x, 1.3, -2.27 + (Math.abs(x) < 0.7 && Math.abs(x) > 0.57 ? 0.03 : 0)));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(3.36, 2.44), new THREE.MeshPhysicalMaterial({ color: 0xdfeefa, transparent: true, opacity: 0.08, roughness: 0.04, metalness: 0.1, depthWrite: false }));
  glass.position.set(0, 1.3, -2.25);
  room.add(glass);
  room.add(rbox(0.03, 0.22, 0.03, steel, -0.5, 1.1, -2.22, 0.008), rbox(0.03, 0.22, 0.03, steel, 0.5, 1.1, -2.22, 0.008));   // sliding pulls
  room.add(box(0.02, 0.06, 0.015, steel, -0.57, 1.1, -2.235), box(0.02, 0.06, 0.015, steel, 0.57, 1.1, -2.235));             // latches

  /* beige pleated curtains: drawn to the sides, they slide shut over the window (click them, press C, or the HUD button) */
  const curtains: { mesh: THREE.Mesh; rings: THREE.Mesh[]; side: number }[] = [];
  const CURTAIN_EDGE = 1.775, CURTAIN_W = 0.95, CURTAIN_SHUT = 1.79;
  let curtainK = 1, curtainTo = 1;        // 1 open, 0 closed
  const layoutCurtains = (k: number) => {
    const w = CURTAIN_W + (1 - k) * (CURTAIN_SHUT - CURTAIN_W);
    for (const c of curtains) {
      c.mesh.scale.x = w / CURTAIN_W; c.mesh.position.x = c.side * (CURTAIN_EDGE - w / 2);
      c.rings.forEach((r, i) => { r.position.x = c.side * (CURTAIN_EDGE - 0.03 - i * ((w - 0.06) / 11)); });
    }
  };
  const setCurtains = (open: boolean) => { curtainTo = open ? 1 : 0; cb.onCurtains?.(open); };
  {
    const cg = new THREE.PlaneGeometry(0.95, 2.62, 48, 1).translate(0, -1.31, 0);   // pivot at the rings
    const cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 52) * 0.035);
    cg.computeVertexNormals();
    const cm = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.95, side: THREE.DoubleSide });
    const ringGeo = new THREE.TorusGeometry(0.022, 0.004, 8, 20);
    for (const side of [-1, 1]) {         // hem 1.5 cm off the floor, top at the rings; each panel hangs from the rod end
      const c = new THREE.Mesh(cg, cm); c.position.set(side * 1.3, 2.635, -2.08); c.castShadow = true; c.receiveShadow = true; c.name = "curtain"; room.add(c);
      const rings = Array.from({ length: 12 }, () => { const r = new THREE.Mesh(ringGeo, steel); r.rotation.y = Math.PI / 2; r.position.set(0, 2.66, -2.08); room.add(r); return r; });
      curtains.push({ mesh: c, rings, side });
    }
    room.add(seg(V(-1.8, 2.66, -2.08), V(1.8, 2.66, -2.08), 0.012, steel));
    for (const k of [-1, 1]) {
      room.add(ball(0.025, steel, V(k * 1.83, 2.66, -2.08)));
      room.add(box(0.015, 0.05, 0.13, steel, k * 1.65, 2.685, -2.135));
    }
    layoutCurtains(1);
  }

  /* balcony: tiled slab, glass railing in a dark frame with steel bars, terracotta and grey side walls, bird net */
  const balTiles = tiles.tex.clone(); balTiles.repeat.set(4.8, 1.25); balTiles.needsUpdate = true;
  room.add(box(5.8, 0.18, 1.5, new THREE.MeshStandardMaterial({ map: balTiles, color: 0xe2d8ca, roughness: 0.35 }), 0, -0.09, -3.0));
  const drain = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), std("#8b8d90", 0.5, 0.6));
  drain.rotation.x = -Math.PI / 2; drain.position.set(2.4, 0.002, -3.6); room.add(drain);
  room.add(box(0.25, 3.0, 1.5, std("#b4653c", 0.8), -2.95, 1.5, -3.0), box(0.25, 3.0, 1.5, std("#9e9b94", 0.9), 2.95, 1.5, -3.0));
  const rail = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 0.03), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ea, transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false }));
  rail.position.set(0, 0.5, -3.72);
  room.add(rail, box(5.8, 0.05, 0.06, frameMat, 0, 1.02, -3.72));
  for (const y of [0.25, 0.5, 0.75]) room.add(seg(V(-2.85, y, -3.68), V(2.85, y, -3.68), 0.012, steel));
  const netTex = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = "rgba(240,240,240,.55)"; g.lineWidth = 2; for (let k = 0; k <= w; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, h); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(w, k); g.stroke(); } });
  netTex.tex.wrapS = netTex.tex.wrapT = THREE.RepeatWrapping; netTex.tex.repeat.set(30, 10);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.9), new THREE.MeshBasicMaterial({ map: netTex.tex, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
  net.position.set(0, 1.98, -3.74);
  room.add(net);
  // the building below: terracotta panels between grey fins, a balcony on every floor
  room.add(box(7.5, FLOOR_DROP, 4.8, std("#b4653c", 0.85), 0, -FLOOR_DROP / 2 - 0.18, -0.3));
  for (const x of [-3.4, 3.4]) room.add(box(1.0, FLOOR_DROP + 3.2, 5.6, std("#9e9b94", 0.95), x, -FLOOR_DROP / 2 + 1.4, -0.7));
  for (let f = 1; f <= 6; f++) {
    room.add(box(5.8, 0.16, 1.5, std("#d9cfc0", 0.7), 0, -f * 3 - 0.09, -3.0));
    const r = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 0.03), rail.material);
    r.position.set(0, -f * 3 + 0.5, -3.72);
    room.add(r, box(5.8, 0.05, 0.06, frameMat, 0, -f * 3 + 1.02, -3.72));
  }

  /* ceiling: slab, a lowered border with a rounded inner edge, warm cove LED, downlights, globe pendant */
  room.add(box(5.84, 0.1, 4.6, gypsum, 0, 3.05, 0));
  const rr = (w: number, h: number, r: number) => { const s2 = new THREE.Shape(); const x = -w / 2, y = -h / 2;
    s2.moveTo(x + r, y); s2.lineTo(x + w - r, y); s2.quadraticCurveTo(x + w, y, x + w, y + r); s2.lineTo(x + w, y + h - r); s2.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s2.lineTo(x + r, y + h); s2.quadraticCurveTo(x, y + h, x, y + h - r); s2.lineTo(x, y + r); s2.quadraticCurveTo(x, y, x + r, y); return s2; };
  const border = rr(5.6, 4.4, 0.01); border.holes.push(new THREE.Path(rr(4.2, 2.9, 0.65).getPoints(48)));
  const borderGeo = new THREE.ExtrudeGeometry(border, { depth: 0.14, bevelEnabled: false });
  borderGeo.rotateX(Math.PI / 2);
  const borderMesh = new THREE.Mesh(borderGeo, gypsum);
  borderMesh.position.set(0, 2.98, 0.0); borderMesh.receiveShadow = true;
  room.add(borderMesh);
  const covePts = rr(4.12, 2.82, 0.62).getPoints(96).map((p) => V(p.x, 2.86, p.y));
  const cove = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(covePts.slice(0, -1), true), 192, 0.006, 6, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 1.6), toneMapped: false }));
  room.add(cove);
  const coveGlow = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.7), new THREE.MeshBasicMaterial({ color: 0xffe6c0, transparent: true, opacity: 0.16, depthWrite: false }));
  coveGlow.rotation.x = Math.PI / 2; coveGlow.position.set(0, 2.99, 0);
  room.add(coveGlow);
  const downMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3e0, emissiveIntensity: 1.4 });
  for (const [x, z] of [[-2.45, -1.2], [-2.45, 0.6], [2.45, -1.2], [2.45, 0.6], [-1.2, 1.95], [1.2, 1.95]] as const) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.07, 24), std("#e8e8e6", 0.4));
    const dl = new THREE.Mesh(new THREE.CircleGeometry(0.055, 24), downMat);
    for (const o of [ring, dl]) { o.rotation.x = Math.PI / 2; o.position.set(x, 2.835, z); room.add(o); }
  }
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2dd, emissiveIntensity: 1.1, roughness: 0.3 }));
  globe.position.set(-1.9, 2.2, 1.35);
  room.add(globe, seg(V(-1.9, 2.33, 1.35), V(-1.9, 2.98, 1.35), 0.004, std("#333")));
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.025, 24), std("#f2f0ec", 0.4)); canopy.position.set(-1.9, 2.828, 1.35); room.add(canopy);
  const globeLight = new THREE.PointLight(0xfff0d8, 0.5, 4, 2); globeLight.position.copy(globe.position); room.add(globeLight);
  const ceilingLight = new THREE.PointLight(0xfff1dc, 0.7, 7, 1.6);
  ceilingLight.position.set(0, 2.6, 0.2);
  room.add(ceilingLight);

  /* left wall: the wardrobe (from his two wardrobe photos) */
  const WX = -2.8 + 0.3;                     // wardrobe centre line, 0.6 deep
  const ward = new THREE.Group();
  ward.add(rbox(0.6, 2.74, 2.2, sage, WX, 1.37, -1.10, 0.01));                      // carcass with sage edging, back wall to z 0
  ward.add(box(0.62, 0.08, 2.75, std("#dad8d2", 0.5), WX, 0.04, -0.825));           // plinth
  ward.add(box(0.6, 0.1, 2.75, sage, WX, 2.79, -0.825));                            // filler up to the false ceiling
  // the open shelf bay on the door side: drawer base, side, back, top and a loft box above it
  ward.add(box(0.6, 2.74, 0.025, sage, WX, 1.37, 0.555), box(0.02, 1.0, 0.55, std("#e9e7e2", 0.6), -2.79, 1.45, 0.28));
  ward.add(box(0.6, 0.025, 0.56, sage, WX, 1.96, 0.28), box(0.6, 0.78, 0.56, sage, WX, 2.35, 0.28), box(0.58, 0.9, 0.55, laminateW, WX - 0.01, 0.53, 0.28));
  // loft cabinets: three doors
  for (const z of [-1.62, -0.82, -0.02]) { ward.add(rbox(0.03, 0.56, 0.76, laminateW, WX + 0.31, 2.42, z, 0.006)); ward.add(chevron(WX + 0.335, 2.18, z, Math.PI / 2, 0.9)); }
  ward.add(box(0.02, 0.03, 2.4, sage, WX + 0.31, 2.11, -0.78));
  // two sliding doors with a ribbed sage band and black vertical pulls
  const ribTex = canvasTex(256, 64, (g, w, h) => { for (let x = 0; x < w; x += 8) { g.fillStyle = (x / 8) % 2 ? "#b7c6bb" : "#a3b3a8"; g.fillRect(x, 0, 8, h); } });
  ribTex.tex.wrapS = THREE.RepeatWrapping; ribTex.tex.repeat.set(4, 1);
  for (const [z, dz] of [[-1.48, 0.0], [-0.66, 0.03]] as const) {
    ward.add(rbox(0.03, 1.12, 0.86, laminateW, WX + 0.315 + dz, 1.5, z, 0.006));
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.86), new THREE.MeshStandardMaterial({ map: ribTex.tex, roughness: 0.6 }));
    rib.position.set(WX + 0.316 + dz, 0.82, z); ward.add(rib);
    ward.add(rbox(0.03, 0.48, 0.86, laminateW, WX + 0.315 + dz, 0.42, z, 0.006));
    ward.add(rbox(0.025, 0.3, 0.03, black, WX + 0.345 + dz, 1.35, z + (dz ? -0.36 : 0.36), 0.008));
  }
  // open shelves with curved fronts and three drawers, on the door side
  for (let k = 0; k < 4; k++) {
    const shelfC = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.025, 32, 1, false, 0, Math.PI), std("#e6e4df", 0.4));
    shelfC.position.set(WX + 0.05, 1.05 + k * 0.28, 0.30); shelfC.scale.set(0.9, 1, 0.75); shelfC.rotation.y = -Math.PI / 2;
    ward.add(shelfC, box(0.55, 0.025, 0.28, std("#e6e4df", 0.4), WX, 1.05 + k * 0.28, 0.16));
  }
  for (let k = 0; k < 3; k++) { ward.add(rbox(0.03, 0.27, 0.5, laminateW, WX + 0.315, 0.24 + k * 0.29, 0.28, 0.006)); ward.add(chevron(WX + 0.34, 0.31 + k * 0.29, 0.28, Math.PI / 2)); }
  room.add(ward);
  // the teak door with a black granite frame and steel lever
  const teak = canvasTex(256, 512, (g, w, h) => { g.fillStyle = "#9a6233"; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${60 + Math.random() * 40},${30 + Math.random() * 20},10,${0.15 + Math.random() * 0.2})`; g.lineWidth = 1 + Math.random() * 2; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 10, h / 3, x - 10, (2 * h) / 3, x + 5, h); g.stroke(); } });
  room.add(rbox(0.05, 2.12, 0.86, new THREE.MeshStandardMaterial({ map: teak.tex, roughness: 0.5 }), -2.77, 1.06, 1.35, 0.008));
  room.add(box(0.06, 2.25, 0.09, granite, -2.78, 1.12, 0.88), box(0.06, 2.25, 0.09, granite, -2.78, 1.12, 1.82), box(0.06, 0.09, 1.03, granite, -2.78, 2.2, 1.35));
  room.add(rbox(0.04, 0.03, 0.14, steel, -2.72, 1.02, 1.0, 0.01), rbox(0.03, 0.18, 0.05, steel, -2.74, 0.98, 0.95, 0.008));
  room.add(switchboard(-2.79, 1.25, 0.66, Math.PI / 2, 3));
  for (const y of [0.25, 1.06, 1.87]) room.add(box(0.012, 0.10, 0.025, steel, -2.742, y, 1.765));   // hinges
  room.add(seg(V(-2.6, 0.0, 1.80), V(-2.6, 0.045, 1.80), 0.012, steel));                             // door stopper

  /* right wall: the study unit (white wall cabinets, sage niche shelf with a curved end, desk) */
  // replaced by Varun's desk setup (desk, two monitors, PC tower, cabling, pegboard), loaded below
  room.add(switchboard(2.79, 0.95, 0.35, -Math.PI / 2, 4));
  // the split AC high on the right wall above the pegboard, with its LED and drain pipe
  room.add(rbox(0.25, 0.30, 0.90, std("#f7f7f5", 0.35), 2.675, 2.62, -1.10, 0.04), box(0.02, 0.02, 0.80, std("#d0d0cc", 0.4), 2.545, 2.50, -1.10));
  { const led = new THREE.Mesh(new THREE.CircleGeometry(0.004, 12), new THREE.MeshBasicMaterial({ color: 0x4ade80, toneMapped: false })); led.rotation.y = -Math.PI / 2; led.position.set(2.548, 2.56, -0.80); room.add(led); }
  room.add(seg(V(2.70, 2.47, -0.66), V(2.70, 0.10, -0.66), 0.008, std("#efefec", 0.5)));

  /* desk items: monitor with the live fleet map, laptop with code, keyboard, mouse, mug, phone, lamp, plant */
  const mapScreen = makeMapScreen(), codeScreen = makeCodeScreen();
  const laptop = new THREE.Group();
  laptop.add(rbox(0.36, 0.015, 0.25, std("#9aa3ad", 0.3, 0.7), 0, 0, 0, 0.006));
  const lid = new THREE.Group(); lid.position.set(0, 0.008, -0.125); lid.rotation.x = -0.25;
  lid.add(rbox(0.36, 0.24, 0.012, std("#9aa3ad", 0.3, 0.7), 0, 0.12, 0, 0.005));
  const lscr = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.21), new THREE.MeshStandardMaterial({ map: codeScreen.tex, emissiveMap: codeScreen.tex, emissive: 0xffffff, emissiveIntensity: 0.85 }));
  lscr.position.set(0, 0.12, 0.007); lid.add(lscr); laptop.add(lid);
  laptop.add(box(0.3, 0.002, 0.11, std("#2b2e34", 0.5), 0, 0.0085, 0.03), box(0.11, 0.001, 0.07, std("#8a929b", 0.25, 0.6), 0, 0.0085, 0.085));   // keys, trackpad
  // on top of the notebook, screen turned toward the chair; the charger runs to the back edge of the desk
  laptop.position.set(2.31, 0.776, -0.26); laptop.rotation.y = -Math.PI / 2 - 0.45;
  room.add(laptop);
  room.add(seg(V(2.44, 0.77, -0.33), V(2.72, 0.77, -0.30), 0.0025, std("#f2f2f2", 0.5)), seg(V(2.72, 0.77, -0.30), V(2.75, 0.70, -0.30), 0.0025, std("#f2f2f2", 0.5)));

  // soft key light on his face for the "About me" shot (the desk lamp sits behind his head from there)
  const faceLight = new THREE.PointLight(0xfff4e6, 0, 3.2, 1.5);
  faceLight.position.set(0.75, 1.55, -0.45);
  room.add(faceLight);
  const lampLight = new THREE.PointLight(0xffc98a, 0.6, 4, 2);
  lampLight.position.set(2.45, 1.2, -1.55);
  room.add(lampLight);

  /* chair: turns to face you on "About me"; he sits facing the desk on the right wall */
  const chairMat = std("#1b1c1f", 0.55);
  const swivel = new THREE.Group();
  swivel.position.set(1.72, 0, -0.95); swivel.rotation.y = -Math.PI / 2;
  room.add(swivel);
  const seatTop = new THREE.Group();
  swivel.add(seatTop);
  seatTop.add(rbox(0.5, 0.07, 0.48, chairMat, 0, 0.436, -0.03, 0.03), rbox(0.48, 0.66, 0.06, chairMat, 0, 0.82, 0.25, 0.03));
  for (const sx of [-1, 1]) seatTop.add(rbox(0.05, 0.03, 0.26, chairMat, sx * 0.27, 0.63, -0.02, 0.01), seg(V(sx * 0.27, 0.45, 0.05), V(sx * 0.27, 0.62, 0.0), 0.012, metal));
  swivel.add(seg(V(0, 0.08, 0), V(0, 0.4, 0), 0.03, metal));
  seatTop.add(seg(V(0, 0.44, 0.22), V(0, 0.62, 0.26), 0.018, metal), rbox(0.12, 0.1, 0.02, metal, 0, 0.6, 0.27, 0.006));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 5;
    swivel.add(seg(V(0, 0.09, 0), V(Math.sin(a) * 0.3, 0.06, Math.cos(a) * 0.3), 0.018, metal));
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.022, 16), std("#151516", 0.6));
    wheel.rotation.set(0, a, Math.PI / 2); wheel.position.set(Math.sin(a) * 0.31, 0.026, Math.cos(a) * 0.31); wheel.castShadow = true;
    swivel.add(wheel, box(0.03, 0.03, 0.03, metal, Math.sin(a) * 0.31, 0.055, Math.cos(a) * 0.31));
  }
  room.add(box(2.4, 0.012, 1.7, std("#5b6670", 0.95), 0.6, 0.006, -0.4));   // rug

  /* front wall: TV unit from his living room */
  const fluteTex = canvasTex(256, 256, (g, w, h) => {
    for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, "#3f2f24"); gr.addColorStop(0.5, "#7a5d46"); gr.addColorStop(1, "#3f2f24"); g.fillStyle = gr; g.fillRect(x, 0, 16, h); }
  });
  fluteTex.tex.wrapS = fluteTex.tex.wrapT = THREE.RepeatWrapping; fluteTex.tex.repeat.set(6, 3);
  room.add(new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.75, 0.04), new THREE.MeshStandardMaterial({ map: fluteTex.tex, roughness: 0.7 })).translateX(0.2).translateY(1.38).translateZ(2.18));
  const whitePanel = new THREE.Mesh(new THREE.ShapeGeometry(rr(1.45, 1.4, 0.18)), std("#f6f5f2", 0.35));
  whitePanel.position.set(0.2, 1.45, 2.155); whitePanel.rotation.y = Math.PI;
  room.add(whitePanel);
  const consoleMat = std("#f4f2ee", 0.25);
  room.add(rbox(1.75, 0.3, 0.42, consoleMat, 0.2, 0.52, 1.97, 0.05), rbox(1.79, 0.03, 0.45, std("#4a4038", 0.5), 0.2, 0.685, 1.97, 0.01));
  room.add(box(0.36, 0.22, 0.02, std("#d9d6cf", 0.5), 0.2, 0.52, 1.76));            // open centre niche
  room.add(chevron(-0.35, 0.52, 1.755, Math.PI), chevron(0.75, 0.52, 1.755, Math.PI));
  room.add(rbox(0.24, 2.75, 0.32, new THREE.MeshStandardMaterial({ map: teak.tex, color: 0xb0704a, roughness: 0.5 }), 1.6, 1.38, 2.05, 0.01));  // wood-clad column
  const tvScreen = canvasTex(1280, 720, () => {});
  const tv = new THREE.Group();
  tv.add(rbox(1.2, 0.7, 0.035, std("#0b0b0c", 0.3), 0, 0, 0, 0.01));
  const tvFace = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.66), new THREE.MeshStandardMaterial({ map: tvScreen.tex, emissiveMap: tvScreen.tex, emissive: 0xffffff, emissiveIntensity: 0.9 }));
  tvFace.position.z = -0.019; tvFace.rotation.y = Math.PI;
  tv.add(tvFace);
  tv.position.set(0.2, 1.42, 2.12);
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
  // neon on the fluted panel above the TV
  const neon = canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.font = "600 150px 'Segoe Script', 'Brush Script MT', cursive"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "#ffb347"; g.shadowBlur = 30; g.fillStyle = "#ffe2b0"; g.fillText("{ shubham }", w / 2, h / 2);
  });
  const neonM = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.33), new THREE.MeshBasicMaterial({ map: neon.tex, transparent: true, toneMapped: false, color: new THREE.Color(2.2, 1.6, 1.0) }));
  neonM.position.set(0.2, 2.42, 2.15); neonM.rotation.y = Math.PI;
  room.add(neonM);
  const neonLight = new THREE.PointLight(0xffb060, 0.8, 3, 2); neonLight.position.set(0.2, 2.35, 1.9); room.add(neonLight);

  /* front wall left: whiteboard with the experience timeline, clock above */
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
  const whiteboard = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.78), new THREE.MeshStandardMaterial({ map: wb.tex, roughness: 0.35 }));
  whiteboard.position.set(-1.65, 1.5, 2.185); whiteboard.rotation.y = Math.PI;
  room.add(whiteboard, rbox(1.29, 0.82, 0.02, std("#b8bcc2", 0.3, 0.6), -1.65, 1.5, 2.2, 0.01), box(1.2, 0.03, 0.05, std("#9aa3ad", 0.3, 0.7), -1.65, 1.08, 2.17));
  const clockFace = canvasTex(256, 256, (g) => {
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill(); g.strokeStyle = "#111"; g.lineWidth = 10; g.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillStyle = "#111"; g.fillRect(128 + Math.sin(a) * 96 - 3, 128 - Math.cos(a) * 96 - 8, 6, 16); }
  });
  const clock = new THREE.Group();
  clock.add(new THREE.Mesh(new THREE.CircleGeometry(0.15, 32), new THREE.MeshStandardMaterial({ map: clockFace.tex })));
  const hourP = new THREE.Group(), minP = new THREE.Group();
  hourP.add(box(0.012, 0.08, 0.005, std("#111"), 0, 0.04, 0.004)); minP.add(box(0.008, 0.115, 0.005, std("#111"), 0, 0.057, 0.006)); clock.add(hourP, minP);
  const secP = new THREE.Group(); secP.add(box(0.003, 0.15, 0.003, std("#d62828", 0.5), 0, 0.05, 0.009)); clock.add(secP);
  clock.add(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 8, 48), std("#1d1d1f", 0.4)), ball(0.008, std("#d62828", 0.5), V(0, 0, 0.011)));
  clock.position.set(-1.65, 2.25, 2.19); clock.rotation.y = Math.PI;
  room.add(clock);

  /* right wall, front part: certificate wall, his photo, stack poster */
  function certificate(title: string, school: string, line: string) {
    return canvasTex(800, 600, (g, w, h) => {
      g.fillStyle = "#fbf7ee"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#b08d57"; g.lineWidth = 14; g.strokeRect(24, 24, w - 48, h - 48); g.lineWidth = 3; g.strokeRect(46, 46, w - 92, h - 92);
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
  const certs = new THREE.Group();
  const hang = (tex: THREE.Texture, w: number, h: number, z: number, y: number, frame = "#2a2522") => {
    const f = new THREE.Group();
    f.add(rbox(0.03, h + 0.06, w + 0.06, std(frame, 0.45), 0, 0, 0, 0.006));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
    face.position.x = -0.017; face.rotation.y = -Math.PI / 2;
    f.add(face); f.position.set(2.78, y, z);
    return f;
  };
  certs.add(hang(certificate("Bachelor of Engineering", "Vishwakarma Government Engineering College", "Computer Engineering · CGPA 8.12 · 2024"), 0.56, 0.42, 0.75, 1.75));
  certs.add(hang(certificate("Diploma in Engineering", "Ganpat University, Mehsana", "Computer Engineering · CGPA 9.48 · 2021"), 0.56, 0.42, 1.45, 1.75));
  room.add(certs);
  const selfie = new THREE.TextureLoader().load("/shubham.jpg"); selfie.colorSpace = THREE.SRGBColorSpace;
  room.add(hang(selfie, 0.27, 0.48, 1.1, 1.30, "#f2efe9"));
  const poster = canvasTex(600, 800, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#0f172a"); gr.addColorStop(1, "#1e3a5f");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = "#f3b31c"; g.font = "800 64px system-ui, sans-serif"; g.fillText("MY STACK", 40, 100);
    ["C# · ASP.NET Core", "PostgreSQL", "Apache Kafka", "Redis · Tile38", "Angular", "Docker · Linux"].forEach((s3, i) => { g.fillStyle = i % 2 ? "#93c5fd" : "#e2e8f0"; g.font = "600 40px system-ui, sans-serif"; g.fillText(s3, 40, 200 + i * 90); });
  });
  const posterM = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.8), new THREE.MeshStandardMaterial({ map: poster.tex, roughness: 0.5 }));
  posterM.position.set(2.2, 1.75, 2.185); posterM.rotation.y = Math.PI;
  room.add(posterM, rbox(0.64, 0.84, 0.02, std("#111", 0.5), 2.2, 1.75, 2.2, 0.006));

  /* plants and vases (Poly Haven CC0 models, the optimised copies from Varun's site) */
  const propLoader = new GLTFLoader(); propLoader.setMeshoptDecoder(MeshoptDecoder);
  const placeProp = (file: string, pos: THREE.Vector3, height: number, ry = 0, child?: string) => {
    propLoader.load(`/models/props/${file}.glb`, (g) => {
      let o: THREE.Object3D = g.scene;
      if (child) { const c = g.scene.getObjectByName(child); if (c) { c.removeFromParent(); c.position.set(0, 0, 0); o = new THREE.Group().add(c); } }
      o.rotation.y = ry;
      const bb = new THREE.Box3().setFromObject(o); const sz = bb.getSize(new THREE.Vector3());
      const k = height / Math.max(sz.y, 1e-3); o.scale.setScalar(k);
      const bb2 = new THREE.Box3().setFromObject(o); const c2 = bb2.getCenter(new THREE.Vector3());
      o.position.add(V(pos.x - c2.x, pos.y - bb2.min.y, pos.z - c2.z));
      o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      room.add(o);
    });
  };
  // a tapered ceramic pot with soil; the plant is placed on the soil
  const pot = (x: number, y: number, z: number, r: number, h: number, color: string) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.72, 0), new THREE.Vector2(r, h * 0.92), new THREE.Vector2(r * 1.04, h), new THREE.Vector2(r * 0.94, h), new THREE.Vector2(r * 0.9, h * 0.9)], 40), std(color, 0.55));
    body.castShadow = true; body.receiveShadow = true;
    const soil = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 32), std("#3b2a1e", 1));
    soil.rotation.x = -Math.PI / 2; soil.position.y = h * 0.86;
    g.add(body, soil); g.position.set(x, y, z); room.add(g);
    return V(x, y + h * 0.86, z);
  };
  placeProp("pachira_aquatica_01", pot(-1.0, 0, 1.95, 0.2, 0.38, "#e9e6e1"), 1.15, 0, "pachira_tall");
  placeProp("ceramic_vase_02", V(0.85, 0.7, 1.98), 0.28);
  placeProp("fern_02", pot(-2.2, 0, 1.92, 0.14, 0.26, "#b4653c"), 0.45, Math.PI / 2, "fern_large");

  /* Varun's desk setup and lounge (shared with permission), extracted from his room and placed in this one:
     desk with drawers, two monitors, PC tower with RGB, cable runs, pegboard, toolkit board, lamp, iPad, mug, notebook;
     sofa with cushions and throw, round coffee table, bean bags, round rug */
  const deskG = new THREE.Group(), loungeG = new THREE.Group();
  deskG.rotation.y = -Math.PI / 2; deskG.position.set(0.37, 0, 0.92);
  loungeG.position.set(0, 0, -0.16);
  room.add(deskG, loungeG);
  propLoader.load("/models/props/varun-props.glb", (g) => {
    const VFLIP = new Set(["m21", "m22", "m23", "m29", "m33", "m40", "m41", "m44"]);
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial, n = mat.name;
      if (n === "m16" || n === "m40" || n === "m44") { m.visible = false; return; }   // steam cards, Varun's photo and his trophy
      // the coffee-table mug and a baby bottle are one mesh: cut the bottle off (world x > 0.36), keep the mug
      if (n === "m253") { const c = mat.clone(); c.clippingPlanes = [new THREE.Plane(V(-1, 0, 0), 0.36)]; m.material = c; }
      if (n === "m24") { m.material = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }); m.castShadow = false; return; }
      if (VFLIP.has(n)) for (const t of [mat.map, mat.emissiveMap]) if (t) { t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, -1); t.offset.set(0, 1); }
    });
    const d = g.scene.getObjectByName("varunDesk"), l = g.scene.getObjectByName("varunLounge");
    if (d) {
      deskG.add(d);
      addDeskDetails(d);
    }
    if (l) {
      loungeG.add(l); loungeG.updateMatrixWorld(true);
      // the baby bottle on the coffee table is Varun's family detail, not Shubham's
      const bb = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
      l.traverse((o) => { if (!(o as THREE.Mesh).isMesh) return; bb.setFromObject(o); bb.getCenter(c); bb.getSize(sz);
        if (Math.abs(c.x - 0.45) < 0.13 && Math.abs(c.z - 0.02) < 0.13 && c.y > 0.42 && c.y < 0.66 && sz.y < 0.22 && sz.x < 0.1) o.visible = false; });
    }
  });
  /* his stack on Varun's desk: a quad laid exactly over a surface of the desk group, in the group's own
     coordinates (Varun's room), lifted a few mm off it along its normal; corners are top-left, top-right,
     bottom-left, bottom-right as measured from the exported desk */
  const overlay = (c: [number, number, number][], mat: THREE.Material, lift = 0.003) => {
    const [tl, tr, bl, br] = c.map((p) => V(...p));
    const n = tr.clone().sub(tl).cross(tl.clone().sub(bl)).normalize().multiplyScalar(lift);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([tl, tr, bl, br].flatMap((p) => p.clone().add(n).toArray()), 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    geo.setIndex([0, 2, 1, 2, 3, 1]);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    deskG.add(m);
    return m;
  };
  const screenMat = (tex: THREE.Texture) => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4 });
  // the right monitor shows the live fleet map, the left one his C# code (both screens are angled inwards)
  overlay([[-1.8757, 1.306, -2.1909], [-1.2845, 1.306, -2.1076], [-1.8757, 0.97, -2.1909], [-1.2845, 0.97, -2.1076]], screenMat(mapScreen.tex));
  overlay([[-2.4695, 1.269, -2.0939], [-1.9502, 1.269, -2.2046], [-2.4695, 0.97, -2.0939], [-1.9502, 0.97, -2.2046]], screenMat(codeScreen.tex));
  // the toolkit board above the desk: his stack instead of Varun's design tools
  const STACK: [string, string, string, string?][] = [
    ["C#", "C#", "#7b3fa0"], [".NET", ".NET", "#512bd4"], ["ASP", "ASP.NET Core", "#3d2a8c"], ["NG", "Angular", "#dd0031"], ["TS", "TypeScript", "#3178c6"],
    ["PG", "PostgreSQL", "#336791"], ["Kafka", "Kafka", "#f2f2f2", "#111"], ["Redis", "Redis", "#dc382d"], ["Docker", "Docker", "#2496ed"],
    ["Git", "Git", "#f05032"], ["Linux", "Linux", "#fcc624", "#111"], ["T38", "Tile38", "#14a39a"], ["SR", "SignalR", "#0b6fb8"],
  ];
  const toolkit = canvasTex(1024, 622, (g, w, h) => {
    g.fillStyle = "#2b2b2d"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,.035)"; for (let y = 6; y < h; y += 12) for (let x = 6; x < w; x += 12) g.fillRect(x, y, 2, 2);
    for (const [x, y] of [[22, 22], [w - 22, 22]]) { g.fillStyle = "#8d8f93"; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill(); g.fillStyle = "#444"; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#c62f2f"; g.fillRect(w / 2 - 80, 26, 160, 30);
    g.fillStyle = "#fff"; g.font = "700 18px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("MY STACK", w / 2, 42);
    const rows = [STACK.slice(0, 5), STACK.slice(5, 9), STACK.slice(9)], tile = 104, gap = 190;
    rows.forEach((row, r) => row.forEach(([short, name, bg, fg], i) => {
      const cx = w / 2 + (i - (row.length - 1) / 2) * gap, cy = 140 + r * 176;
      g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 10; g.shadowOffsetY = 4;
      g.fillStyle = bg; g.beginPath(); g.roundRect(cx - tile / 2, cy - tile / 2, tile, tile, 22); g.fill(); g.restore();
      g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 4; g.beginPath(); g.roundRect(cx - tile / 2, cy - tile / 2, tile, tile, 22); g.stroke();
      g.fillStyle = fg ?? "#fff"; g.font = `800 ${short.length > 4 ? 26 : short.length > 2 ? 34 : 44}px system-ui, sans-serif`; g.fillText(short, cx, cy + 2);
      g.fillStyle = "#e5e7eb"; g.font = "600 22px system-ui, sans-serif"; g.fillText(name, cx, cy + tile / 2 + 24);
    }));
  });
  overlay([[-2.0097, 1.9198, -2.3556], [-1.3428, 1.9198, -2.3556], [-2.0097, 1.5152, -2.3556], [-1.3428, 1.5152, -2.3556]], new THREE.MeshStandardMaterial({ map: toolkit.tex, roughness: 0.6 }), 0.002);

  /* Varun's acoustic guitar (shared with permission), leaning on the front wall between the TV console and the
     wood column, next to the sofa. The GLB is centred on the point where its head touches the wall (+x), face to -x. */
  const guitar = new THREE.Group();
  guitar.position.set(1.31, 0, 2.155); guitar.rotation.y = -Math.PI / 2;   // lean toward +z, face the room
  room.add(guitar);
  propLoader.load("/models/props/varun-guitar.glb", (g) => {
    g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    guitar.add(g.scene);
  });

  /* close-up detail around the desk, placed by measuring the loaded desk (rays straight down onto it),
     so nothing floats or cuts into the keyboard, monitors, lamp or notebook that are already there */
  function addDeskDetails(src: THREE.Object3D) {
    deskG.updateMatrixWorld(true);
    // the GLB's steam card in the mug has lost its texture and shows as a dark shard up close (the scene has its own steam)
    const shard = src.getObjectByName("mesh#160"); if (shard) shard.visible = false;
    const detail = new THREE.Group(); detail.name = "deskDetail"; room.add(detail);
    const down = new THREE.Raycaster(), DOWN = V(0, -1, 0), o3 = new THREE.Vector3();
    const surfaceAt = (x: number, z: number, fromY: number) => {
      down.set(o3.set(x, fromY, z), DOWN); down.far = fromY + 0.1;
      for (const h of down.intersectObject(src, true)) {
        const m = h.object as THREE.Mesh, mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
        if (m.isMesh && m.visible && mat?.visible !== false) return h.point.y;
      }
      return 0; // nothing of the desk there: the floor
    };
    const deskBox = new THREE.Box3();
    const top = src.getObjectByName("mesh#120");
    if (top) deskBox.setFromObject(top); else deskBox.set(V(2.04, 0.715, -1.86), V(2.74, 0.75, 0.04));
    const TOP = deskBox.max.y;
    /** first free spot near (px, pz) for a w × d footprint turned by yaw, resting on height `base` (± tol).
        Returns the centre and the height it rests on, or null when there's no room for it. */
    const findSpot = (px: number, pz: number, w: number, d: number, yaw: number, base: number, fromY: number, tol = 0.006, R = 0.12) => {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const test = (cx: number, cz: number) => {
        let y = -Infinity;
        for (const u of [-0.5, -0.17, 0.17, 0.5]) for (const v of [-0.5, -0.17, 0.17, 0.5]) {
          const lx = u * w, lz = v * d, h = surfaceAt(cx + lx * c + lz * s, cz - lx * s + lz * c, fromY);
          if (h < base - 0.003 || h > base + tol) return null;
          y = Math.max(y, h);
        }
        return y;
      };
      for (let r = 0; r <= R; r += 0.015) {
        const n = r ? Math.ceil((2 * Math.PI * r) / 0.015) : 1;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
          const y = test(x, z);
          if (y !== null) return { x, y, z };
        }
      }
      return null;
    };
    const tube = (pts: THREE.Vector3[], r: number, mat: THREE.Material, seg = 120) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.5), seg, r, 6), mat);
      m.castShadow = true; m.receiveShadow = true; detail.add(m); return m;
    };
    const white = std("#f1f1ee", 0.45), cableW = std("#ecebe8", 0.5), cableK = std("#151618", 0.55);
    const cableRed = std("#e0141e", 0.42);      // his OnePlus SUPERVOOC cable: red with white ends

    /* phone, face up, top toward the wall, lock screen lit */
    const phoneSpot = findSpot(2.47, -1.0, 0.16, 0.08, 0.22, TOP, 1.6);
    let port: THREE.Vector3 | null = null;
    if (phoneSpot) {
      const g = new THREE.Group();
      // about 163 x 76 x 8.3 mm, flat glass on a flat aluminium frame, rounded corners
      g.add(rbox(0.163, 0.0083, 0.0765, std("#2b2d31", 0.28, 0.85), 0, 0.00415, 0, 0.0095));                // frame
      g.add(rbox(0.1605, 0.0014, 0.074, new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 }), 0, 0.0078, 0, 0.0088));   // front glass
      g.add(rbox(0.161, 0.0012, 0.0745, std("#3a3d43", 0.55, 0.1), 0, 0.0007, 0, 0.0088));                  // frosted glass back
      const lock = canvasTex(320, 680, () => {});
      let wall: HTMLImageElement | null = null;
      const paint = () => {
        const cx = lock.g, w = 320, h = 680;
        if (wall) { const s2 = Math.max(w / wall.width, h / wall.height); cx.drawImage(wall, (w - wall.width * s2) / 2, (h - wall.height * s2) / 2, wall.width * s2, wall.height * s2); }
        else { const gr = cx.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#0f2a2a"); gr.addColorStop(0.5, "#16584f"); gr.addColorStop(1, "#b5e3c9"); cx.fillStyle = gr; cx.fillRect(0, 0, w, h); }
        if (wall) {
          const top = cx.createLinearGradient(0, 0, 0, 40); top.addColorStop(0, "rgba(14,12,10,1)"); top.addColorStop(0.75, "rgba(14,12,10,.92)"); top.addColorStop(1, "rgba(14,12,10,0)");
          cx.fillStyle = top; cx.fillRect(0, 0, w, 40);
          const now = new Date(), ist = new Date(now.getTime() + (now.getTimezoneOffset() + 330) * 60000);
          cx.fillStyle = "rgba(255,255,255,.92)"; cx.font = "500 13px system-ui, sans-serif";
          cx.textAlign = "left"; cx.fillText(`${String(ist.getHours()).padStart(2, "0")}:${String(ist.getMinutes()).padStart(2, "0")}`, 18, 25);
          cx.textAlign = "right"; cx.fillText("5G  ▮▮▮  61%", w - 16, 25);
          cx.fillStyle = "#000"; cx.beginPath(); cx.arc(w / 2, 21, 8, 0, Math.PI * 2); cx.fill();
          lock.tex.needsUpdate = true; return;
        }
        const sh = cx.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, "rgba(0,0,0,.35)"); sh.addColorStop(0.35, "rgba(0,0,0,0)"); sh.addColorStop(0.7, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.35)");
        cx.fillStyle = sh; cx.fillRect(0, 0, w, h);
        cx.fillStyle = "#000"; cx.beginPath(); cx.arc(w / 2, 22, 9, 0, Math.PI * 2); cx.fill();             // punch-hole selfie camera
        const now = new Date(), ist = new Date(now.getTime() + (now.getTimezoneOffset() + 330) * 60000);
        cx.fillStyle = "rgba(255,255,255,.95)"; cx.textAlign = "center";
        cx.font = "500 14px system-ui, sans-serif"; cx.textAlign = "left"; cx.fillText(`${String(ist.getHours()).padStart(2, "0")}:${String(ist.getMinutes()).padStart(2, "0")}`, 18, 26);
        cx.textAlign = "right"; cx.fillText("5G  ▮▮▮  87%", w - 16, 26); cx.textAlign = "center";
        cx.font = "500 17px system-ui, sans-serif"; cx.fillText(ist.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }), w / 2, 98);
        cx.font = "300 96px system-ui, sans-serif"; cx.fillText(`${String(ist.getHours()).padStart(2, "0")}:${String(ist.getMinutes()).padStart(2, "0")}`, w / 2, 186);
        cx.font = "400 13px system-ui, sans-serif"; cx.fillStyle = "rgba(255,255,255,.8)"; cx.fillText("Ahmedabad  ·  24°  Haze", w / 2, 214);
        const card = (y: number, app: string, msg: string, col: string) => {
          cx.fillStyle = "rgba(255,255,255,.22)"; cx.beginPath(); cx.roundRect(14, y, w - 28, 58, 14); cx.fill();
          cx.fillStyle = col; cx.beginPath(); cx.roundRect(24, y + 12, 22, 22, 6); cx.fill();
          cx.textAlign = "left"; cx.fillStyle = "#fff"; cx.font = "700 12px system-ui, sans-serif"; cx.fillText(app, 54, y + 22);
          cx.font = "400 12px system-ui, sans-serif"; cx.fillStyle = "rgba(255,255,255,.85)"; cx.fillText(msg, 54, y + 42); cx.textAlign = "center";
        };
        card(430, "GitHub", "PR #482 approved: ETA fix", "#24292f");
        card(496, "Kafka lag", "vehicle-positions: 0 behind", "#22c55e");
        cx.fillStyle = "rgba(255,255,255,.9)"; cx.beginPath(); cx.arc(46, h - 52, 20, 0, Math.PI * 2); cx.fill(); cx.beginPath(); cx.arc(w - 46, h - 52, 20, 0, Math.PI * 2); cx.fill();   // torch, camera
        cx.fillStyle = "rgba(255,255,255,.85)"; cx.beginPath(); cx.roundRect(w / 2 - 50, h - 14, 100, 4, 2); cx.fill();
        lock.tex.needsUpdate = true;
      };
      paint(); drawPhone = paint;
      const isl = rbox(0.038, 0.0022, 0.038, std("#1b1c1f", 0.4, 0.5), 0.054, -0.0007, 0.017, 0.011); g.add(isl);
      const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x07080a, roughness: 0.05, metalness: 0.3, clearcoat: 1 });
      const pill = rbox(0.031, 0.0012, 0.014, std("#0c0d0f", 0.3, 0.6), 0.054, -0.0019, 0.0255, 0.0065); g.add(pill);
      const lens = (x: number, z: number, r: number) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.0016, 24), lensMat); c.position.set(x, -0.002, z); g.add(c);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0007, 6, 24), std("#3a3c40", 0.3, 0.9)); rim.rotation.x = Math.PI / 2; rim.position.set(x, -0.0026, z); g.add(rim); };
      lens(0.0625, 0.0255, 0.0052); lens(0.0455, 0.0255, 0.0052); lens(0.0625, 0.008, 0.0052);
      const flash = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.0014, 18), new THREE.MeshStandardMaterial({ color: 0xf3ead2, emissive: 0x332b18, roughness: 0.3 })); flash.position.set(0.0455, -0.002, 0.008); g.add(flash);
      const mark = canvasTex(64, 64, (cx2) => { cx2.clearRect(0, 0, 64, 64); cx2.strokeStyle = "rgba(10,10,12,.9)"; cx2.lineWidth = 4; cx2.strokeRect(12, 16, 32, 32); cx2.fillStyle = "rgba(10,10,12,.9)"; cx2.font = "700 22px system-ui"; cx2.textAlign = "center"; cx2.fillText("1", 28, 41); cx2.fillText("+", 46, 20); });
      const markM = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.012).rotateX(Math.PI / 2).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: mark.tex, transparent: true, roughness: 0.4 }));
      markM.position.set(0.005, -0.0001, 0); g.add(markM);
      if (PHONE_WALLPAPER) { const im = new Image(); im.onload = () => { wall = im; paint(); }; im.src = PHONE_WALLPAPER; }
      // the lit display under the glass: emissive so it glows, with the glass on top for reflections
      const scrG = new THREE.PlaneGeometry(0.0715, 0.1575).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2);
      const scrM = new THREE.Mesh(scrG, new THREE.MeshBasicMaterial({ map: lock.tex, color: 0xcfcfcf }));
      scrM.position.y = 0.0088; g.add(scrM);
      const glare = new THREE.Mesh(scrG, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.05, clearcoat: 1, depthWrite: false }));
      glare.position.y = 0.0091; g.add(glare);
      for (const [x, len, zs] of [[0.028, 0.026, 1], [-0.004, 0.016, 1], [0.034, 0.014, -1]] as const)       // volume, power, and the Plus key on the other side
        g.add(rbox(len, 0.0032, 0.0016, std("#3a3d43", 0.3, 0.85), x, 0.0042, zs * 0.0387, 0.0007));
      g.add(rbox(0.0035, 0.0032, 0.009, std("#08080a", 0.6), -0.0813, 0.0042, 0, 0.0012));                    // USB-C port
      for (const z of [-0.012, -0.016, -0.02, 0.016]) g.add(new THREE.Mesh(new THREE.CircleGeometry(0.0007, 8).rotateY(-Math.PI / 2), std("#050505")).translateX(-0.0816).translateY(0.0042).translateZ(z));   // speaker and mic holes
      // everything turns over about the phone's long axis; the island lifts it 2 mm off the desk when face up
      const flipG = new THREE.Group(); flipG.name = "phone";
      for (const c of [...g.children]) { c.position.y -= 0.0042; flipG.add(c); }
      flipG.position.y = 0.0042 + 0.0029; g.add(flipG); phoneFlip = flipG;
      g.position.set(phoneSpot.x, phoneSpot.y, phoneSpot.z); g.rotation.y = 0.22; g.name = "phone";
      g.traverse((m) => { m.castShadow = true; m.receiveShadow = true; });
      detail.add(g);
      g.updateMatrixWorld(true);
      const plugC = rbox(0.016, 0.0055, 0.011, cableW, 0, 0, 0, 0.0025); plugC.position.copy(V(-0.0895, 0.0071, 0).applyMatrix4(g.matrixWorld)); plugC.rotation.y = 0.22; detail.add(plugC);
      port = V(-0.0975, 0.0071, 0).applyMatrix4(g.matrixWorld);
    }

    /* cable grommet in the desk top behind the keyboard: the phone cable goes down through it */
    const gSpot = findSpot(2.63, -0.9, 0.07, 0.07, 0, TOP, 1.6, 0.002);
    const gr = gSpot ?? { x: 2.63, y: TOP, z: -0.9 };
    if (gSpot) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0035, 8, 40), std("#1d1e21", 0.4, 0.3));
      ring.rotation.x = Math.PI / 2; ring.scale.z = 0.5; ring.position.set(gr.x, TOP + 0.0012, gr.z);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.024, 32), new THREE.MeshBasicMaterial({ color: 0x050505 }));
      hole.rotation.x = -Math.PI / 2; hole.position.set(gr.x, TOP + 0.0006, gr.z);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, deskBox.max.y - deskBox.min.y + 0.012, 24, 1, true), std("#1d1e21", 0.5));
      sleeve.position.set(gr.x, (deskBox.max.y + deskBox.min.y) / 2 - 0.004, gr.z);
      detail.add(ring, hole, sleeve);
    }

    /* power strip on the floor under the desk (Indian three-pin sockets, red rocker switches) */
    const STRIP_L = 0.36;
    const sSpot = findSpot(2.5, -0.85, 0.075, STRIP_L + 0.02, 0, 0, deskBox.min.y - 0.01, 0.004, 0.3);
    if (sSpot) {
      const sx = sSpot.x, sz = sSpot.z, sy = 0;
      detail.add(rbox(0.066, 0.042, STRIP_L, white, sx, sy + 0.021, sz, 0.012));
      const n = 4, pitch = (STRIP_L - 0.06) / n;
      const zAt = (i: number) => sz - STRIP_L / 2 + 0.035 + pitch * (i + 0.5);
      const d0 = new THREE.Object3D();
      const face = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.019, 0.019, 0.002, 28), std("#e4e4e0", 0.5), n);
      const holes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0024, 10), new THREE.MeshBasicMaterial({ color: 0x0a0a0a }), n * 3);
      const rocker = new THREE.InstancedMesh(new RoundedBoxGeometry(0.014, 0.008, 0.02, 2, 0.002), new THREE.MeshStandardMaterial({ color: 0xc41e1e, emissive: 0xff2a1a, emissiveIntensity: 0.35, roughness: 0.4 }), n + 1);
      for (let i = 0; i < n; i++) {
        const z = zAt(i) - 0.01;
        d0.position.set(sx - 0.004, sy + 0.0425, z); d0.rotation.set(0, 0, 0); d0.updateMatrix(); face.setMatrixAt(i, d0.matrix);
        // big earth pin hole on top, two small live/neutral below (toward the user)
        [[0.008, 0], [-0.006, -0.0075], [-0.006, 0.0075]].forEach(([dx, dz], k) => {
          d0.position.set(sx - 0.004 + dx, sy + 0.0432, z + dz); d0.scale.setScalar(k ? 1 : 1.35); d0.updateMatrix(); holes.setMatrixAt(i * 3 + k, d0.matrix); d0.scale.setScalar(1);
        });
        d0.position.set(sx + 0.002, sy + 0.044, z + 0.027); d0.rotation.set(0, 0, i % 3 === 2 ? -0.18 : 0.18); d0.updateMatrix(); rocker.setMatrixAt(i, d0.matrix);
      }
      d0.position.set(sx, sy + 0.044, sz - STRIP_L / 2 + 0.018); d0.rotation.set(0, Math.PI / 2, 0.18); d0.scale.set(1.3, 1, 1.3); d0.updateMatrix(); rocker.setMatrixAt(n, d0.matrix); // master switch
      for (const m of [face, holes, rocker]) { m.castShadow = true; m.receiveShadow = true; detail.add(m); }
      // plugs in sockets 0, 1, 3 (black, the PC and monitors) and the phone charger brick in socket 2
      const plugTops: THREE.Vector3[] = [];
      const plugs = new THREE.InstancedMesh(new RoundedBoxGeometry(0.03, 0.028, 0.034, 3, 0.006), std("#16171a", 0.5), 3);
      [0, 1, 3].forEach((i, k) => {
        d0.position.set(sx - 0.004, sy + 0.0425 + 0.014, zAt(i) - 0.01); d0.rotation.set(0, 0, 0); d0.scale.setScalar(1); d0.updateMatrix(); plugs.setMatrixAt(k, d0.matrix);
        plugTops.push(V(sx + 0.006, sy + 0.064, zAt(i) - 0.01));
      });
      plugs.castShadow = true; detail.add(plugs);
      const brick = rbox(0.038, 0.05, 0.042, white, sx - 0.004, sy + 0.0425 + 0.025, zAt(2) - 0.01, 0.007);
      detail.add(brick);
      // the brick's USB-C lead goes up through the grommet to the phone
      if (port && gSpot) {
        const bt = V(sx - 0.004, sy + 0.0425 + 0.05, zAt(2) - 0.01);
        const under = deskBox.min.y - 0.02;
        const dirP = V(-Math.cos(0.22), 0, Math.sin(0.22)), side = V(Math.sin(0.22), 0, Math.cos(0.22)), Y = TOP + 0.0018;
        const p2 = port.clone().addScaledVector(dirP, 0.012).addScaledVector(side, 0.045).setY(Y);
        const ge = V(gr.x - 0.022, Y, gr.z + 0.012);
        tube([
          port, port.clone().addScaledVector(dirP, 0.01).setY(Y), p2, p2.clone().lerp(ge, 0.5).addScaledVector(side, 0.03), ge,
          V(gr.x - 0.004, TOP - 0.012, gr.z + 0.004), V(gr.x, under, gr.z),
          V(gr.x + 0.03, (under + bt.y) * 0.55, (gr.z + bt.z) / 2), V(bt.x + 0.01, bt.y + 0.09, bt.z), bt,
        ], 0.0019, cableRed, 220);
        // white strain-relief boots at both ends, and the USB-A plug going into the charger
        detail.add(rbox(0.014, 0.02, 0.0085, cableW, bt.x, bt.y + 0.01, bt.z, 0.002));
      }
      // black leads from the plugs up to the cable run at the back of the desk
      plugTops.slice(0, 2).forEach((p, k) => tube([p, V(p.x + 0.02, p.y + 0.06, p.z), V(2.69, 0.16 + k * 0.05, p.z + 0.04), V(2.7, 0.3, -0.9 - k * 0.12), V(2.705, 0.5 + k * 0.05, -1.0 - k * 0.15)], 0.0028, cableK, 60));
      tube([plugTops[2], V(plugTops[2].x + 0.02, plugTops[2].y + 0.05, plugTops[2].z), V(2.7, 0.2, plugTops[2].z + 0.08), V(2.705, 0.42, plugTops[2].z + 0.1)], 0.0028, cableK, 50);
      // the strip's own lead along the floor to the wall and up into the switchboard under the desk
      const s0 = V(sx + 0.01, sy + 0.012, sz + STRIP_L / 2);
      tube([s0, V(sx + 0.02, 0.006, s0.z + 0.06), V(2.74, 0.006, s0.z + 0.12), V(2.755, 0.02, -0.53), V(2.757, 0.2, -0.52), V(2.758, 0.31, -0.52)], 0.003, white, 80);
    }

    /* pen stand behind the keyboard: a sage ceramic cup with pens, a pencil and a highlighter */
    const pSpot = findSpot(2.6, -1.06, 0.08, 0.08, 0, TOP, 1.6, 0.004);
    if (pSpot) {
      const cup = new THREE.Group();
      const ceramic = new THREE.MeshStandardMaterial({ color: 0x8fa596, roughness: 0.45, side: THREE.DoubleSide });
      const wall = new THREE.Mesh(new THREE.LatheGeometry([V(0, 0, 0), V(0.032, 0, 0), V(0.034, 0.004, 0), V(0.035, 0.1, 0), V(0.0315, 0.1, 0), V(0.0305, 0.008, 0), V(0, 0.008, 0)].map((p) => new THREE.Vector2(p.x, p.y)), 40), ceramic);
      cup.add(wall);
      const pens = [
        { c: "#1d4ed8", cap: "#1e3a8a", r: 0.0045, l: 0.145, tilt: 0.14, a: 0.3, hex: false },
        { c: "#111827", cap: "#111827", r: 0.0045, l: 0.145, tilt: 0.12, a: 1.9, hex: false },
        { c: "#dc2626", cap: "#991b1b", r: 0.0045, l: 0.14, tilt: 0.15, a: 3.4, hex: false },
        { c: "#f2c230", cap: "#f2c230", r: 0.0042, l: 0.17, tilt: 0.1, a: 4.6, hex: true },     // pencil
        { c: "#facc15", cap: "#84cc16", r: 0.0075, l: 0.12, tilt: 0.1, a: 5.6, hex: false },    // highlighter
      ];
      const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0), std("#ffffff", 0.35), pens.length);
      const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.12, 1.12, 1, 12).translate(0, 0.5, 0), std("#ffffff", 0.4), pens.length);
      const clip = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), std("#c9ccd1", 0.25, 0.9), pens.length);
      const pd = new THREE.Object3D(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), col = new THREE.Color();
      pens.forEach((p, i) => {
        const fx = Math.cos(p.a) * 0.012, fz = Math.sin(p.a) * 0.012;
        e3.set(Math.sin(p.a) * p.tilt, 0, -Math.cos(p.a) * p.tilt); q.setFromEuler(e3);
        const up = V(0, 1, 0).applyQuaternion(q);
        pd.quaternion.copy(q); pd.position.set(fx, 0.009, fz); pd.scale.set(p.r, p.l * 0.72, p.r); pd.updateMatrix(); body.setMatrixAt(i, pd.matrix); body.setColorAt(i, col.set(p.hex ? "#f2c230" : p.c));
        pd.position.set(fx, 0.009, fz).addScaledVector(up, p.l * 0.72); pd.scale.set(p.r, p.l * 0.28, p.r); pd.updateMatrix(); caps.setMatrixAt(i, pd.matrix); caps.setColorAt(i, col.set(p.hex ? "#e9b7a5" : p.cap));
        const side = V(Math.cos(p.a), 0, Math.sin(p.a)).multiplyScalar(p.r * 1.15);
        pd.position.set(fx, 0.009, fz).addScaledVector(up, p.l * 0.74).add(side); pd.scale.set(p.hex ? 1e-4 : 0.0016, p.l * 0.22, 0.0035); pd.updateMatrix(); clip.setMatrixAt(i, pd.matrix);
      });
      for (const m of [body, caps, clip]) { m.castShadow = true; cup.add(m); }
      cup.position.set(pSpot.x, pSpot.y, pSpot.z);
      cup.traverse((m) => { m.castShadow = true; m.receiveShadow = true; });
      detail.add(cup);
    }

    /* pocket notebook with an elastic band and a pen on it, front-left by the iPad */
    const nSpot = findSpot(2.13, -1.62, 0.1, 0.148, 0.12, TOP, 1.6, 0.004, 0.15);
    if (nSpot) {
      const nb = new THREE.Group();
      const cover = std("#2f4a3a", 0.75);
      nb.add(rbox(0.098, 0.0016, 0.146, cover, 0, 0.0008, 0, 0.004), rbox(0.093, 0.0105, 0.141, std("#efe7d4", 0.9), -0.002, 0.0068, 0, 0.002), rbox(0.098, 0.0016, 0.146, cover, 0, 0.0128, 0, 0.004));
      nb.add(rbox(0.004, 0.0153, 0.1472, std("#121212", 0.6), 0.03, 0.0068, 0, 0.0015));                      // elastic band
      nb.add(box(0.012, 0.0004, 0.05, std("#9b1c1c", 0.7), -0.02, 0.0001, 0.088));                             // ribbon marker
      // a pen lying across it
      const pen = new THREE.Group();
      pen.add(seg(V(-0.065, 0, 0), V(0.05, 0, 0), 0.0045, std("#0f172a", 0.3, 0.4)), seg(V(0.05, 0, 0), V(0.072, 0, 0), 0.0047, std("#c9ccd1", 0.25, 0.9)));
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0045, 0.012, 12), std("#c9ccd1", 0.25, 0.9)); tip.rotation.z = Math.PI / 2; tip.position.x = -0.071; pen.add(tip);
      pen.add(box(0.035, 0.0016, 0.003, std("#c9ccd1", 0.25, 0.9), 0.045, 0.0052, 0));
      pen.position.set(0.005, 0.0145 + 0.0045, -0.01); pen.rotation.y = 0.75;
      nb.add(pen);
      nb.position.set(nSpot.x, nSpot.y, nSpot.z); nb.rotation.y = 0.12;
      nb.traverse((m) => { m.castShadow = true; m.receiveShadow = true; });
      detail.add(nb);
    }

    /* sticky notes on the monitor bezels, measured from the two screen quads */
    const noteTex = (bg: string, lines: string[], ink = "#1f2937") => canvasTex(256, 256, (cx, w, h) => {
      cx.fillStyle = bg; cx.fillRect(0, 0, w, h);
      const sh = cx.createLinearGradient(0, 0, 0, 40); sh.addColorStop(0, "rgba(0,0,0,.08)"); sh.addColorStop(1, "rgba(0,0,0,0)"); cx.fillStyle = sh; cx.fillRect(0, 0, w, 40);
      cx.fillStyle = ink; cx.font = "600 34px 'Segoe Print', 'Comic Sans MS', 'Bradley Hand', cursive";
      lines.forEach((l, i) => cx.fillText(l, 20, 80 + i * 50));
    }).tex;
    const noteGeo = new THREE.PlaneGeometry(0.076, 0.076, 1, 8);
    { const p = noteGeo.attributes.position; for (let i = 0; i < p.count; i++) { const k = (0.038 - p.getY(i)) / 0.076; p.setZ(i, k > 0.3 ? Math.pow(k - 0.3, 2) * 0.03 : 0); } noteGeo.computeVertexNormals(); }
    const stick = (meshName: string, fn: (c: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, w: number, h: number) => [number, number, number, THREE.Texture][]) => {
      const scr = src.getObjectByName(meshName) as THREE.Mesh | undefined;
      if (!scr?.geometry) return;
      const p = scr.geometry.attributes.position, pts: THREE.Vector3[] = [];
      for (let i = 0; i < p.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(scr.matrixWorld));
      const c = pts.reduce((a, b) => a.add(b), V(0, 0, 0)).divideScalar(pts.length);
      const ys = pts.map((v) => v.y), h = Math.max(...ys) - Math.min(...ys);
      const lo = pts.filter((v) => v.y < c.y), hi = pts.filter((v) => v.y >= c.y);
      if (lo.length < 2 || hi.length < 2) return;
      const right = lo[1].clone().sub(lo[0]); if (right.z < 0) right.negate();   // "right" as seen from the chair is +z
      const w = right.length(); right.normalize();
      const up = hi[0].clone().add(hi[1]).multiplyScalar(0.5).sub(lo[0].clone().add(lo[1]).multiplyScalar(0.5)).normalize();
      const n = right.clone().cross(up).normalize(); if (n.x > 0) n.negate();          // facing the room
      const basis = new THREE.Matrix4().makeBasis(right, up, n);
      for (const [u, v, rot, tex] of fn(c, right, up, w, h)) {
        const m = new THREE.Mesh(noteGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide }));
        m.quaternion.setFromRotationMatrix(basis).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rot));
        m.position.copy(c).addScaledVector(right, u).addScaledVector(up, v).addScaledVector(n, 0.007);
        m.castShadow = true; m.receiveShadow = true; detail.add(m);
      }
    };
    stick("mesh#210", (_c, _r, _u, w, h) => [
      [-w / 2 + 0.03, -h / 2 + 0.028, 0.05, noteTex("#fde68a", ["Kafka lag", "alert < 30s", "→ ask Ravi"])],
      [-w / 2 + 0.108, -h / 2 + 0.022, -0.04, noteTex("#fbcfe8", ["Fri: deploy", "AVLS 2.4", "✓ tests"], "#831843")],
    ]);
    stick("mesh#220", (_c, _r, _u, w, h) => [
      [w / 2 - 0.034, h / 2 - 0.03, -0.06, noteTex("#bbf7d0", ["ETA fix", "PR #482", "geofence r"], "#14532d")],
    ]);
  }

  /* PC tower front (measured: x 2.175, z -0.306..-0.129, y 0.05..0.43): two fans with colour-cycling rings and a power LED */
  const rgb: THREE.Mesh[] = [];
  for (const y of [0.17, 0.31]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0025, 8, 48), new THREE.MeshBasicMaterial({ color: 0x7c3aed, toneMapped: false }));
    r.rotation.y = Math.PI / 2; r.position.set(2.171, y, -0.2175); room.add(r); rgb.push(r);
  }
  { const pl = new THREE.Mesh(new THREE.CircleGeometry(0.003, 12).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.6, 2.4), toneMapped: false })); pl.position.set(2.171, 0.41, -0.16); room.add(pl); }
  // monitor standby LEDs, on the bottom bezel near the right corner of each screen (desk-model coordinates)
  for (const [bl, br] of [[V(-1.8757, 0.97, -2.1909), V(-1.2845, 0.97, -2.1076)], [V(-2.4695, 0.97, -2.0939), V(-1.9502, 0.97, -2.2046)]]) {
    const n = br.clone().sub(bl).cross(V(0, 1, 0)).normalize();
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.8, 2.2), toneMapped: false }));
    led.position.copy(br.clone().lerp(bl, 0.05)).setY(0.957).addScaledVector(n, n.z > 0 ? 0.012 : -0.012); deskG.add(led);
  }

  /* on the coffee table (top at y 0.435, centre about 0.35, 0.14): his keys and his OnePlus earbuds case */
  const texL = new THREE.TextureLoader();
  const photoTex = (f: string) => { const t2 = texL.load(f); t2.colorSpace = THREE.SRGBColorSpace; return t2; };
  {
    /* his keys, laid out as in his photo (read from the room's main side: "up" is toward the window):
       a split ring in the middle, the fabric strap going up, the carabiner up-left, the Royal Enfield key to the right,
       the Naruto medallion down-left on its own small ring */
    const keys = new THREE.Group(), TOP = 0.436;
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd4d7db, roughness: 0.18, metalness: 1 });
    const decal = (tex: string, r: number, x: number, y: number, z: number, rot = 0) => {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: photoTex(tex), transparent: true, roughness: 0.25, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
      d.rotation.y = rot; d.position.set(x, y, z); keys.add(d); return d;
    };
    // split rings: two turns of flat wire, slightly apart, so they read as real key rings
    const splitRing = (x: number, z: number, r: number) => {
      for (const dy of [0.0011, 0.0024]) { const o = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0009, 8, 40), chrome); o.rotation.x = Math.PI / 2; o.position.set(x, dy, z); keys.add(o); }
    };
    splitRing(0, 0, 0.0135);
    splitRing(-0.024, 0.026, 0.009);
    // the strap: a folded fabric loop with the photo print, stitched edges, and a metal clamp at the ring end
    const strapTex = photoTex("/models/props/kc-strap.webp");
    const strap = new THREE.Mesh(new RoundedBoxGeometry(0.021, 0.0018, 0.1, 2, 0.0008), new THREE.MeshStandardMaterial({ map: strapTex, roughness: 0.9 }));
    strap.position.set(0.01, 0.0012, -0.066); strap.rotation.y = 0.12; keys.add(strap);
    const clamp = new THREE.Mesh(new RoundedBoxGeometry(0.023, 0.004, 0.015, 2, 0.0012), new THREE.MeshStandardMaterial({ color: 0x5a4c40, roughness: 0.45, metalness: 0.8 }));
    clamp.position.set(0.004, 0.002, -0.017); clamp.rotation.y = 0.12; keys.add(clamp);
    // carabiner: a chrome D-shape outline (extruded with a hole), the brown leather tab with AMNEX on it
    const dShape = (w: number, h: number) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, -h / 2); sh.lineTo(w / 2, -h / 2); sh.quadraticCurveTo(w / 2 + 0.004, 0, w / 2, h / 2); sh.lineTo(-w / 2, h / 2); sh.quadraticCurveTo(-w / 2 - 0.004, 0, -w / 2, -h / 2); return sh; };
    const outer = dShape(0.016, 0.044), hole = dShape(0.0095, 0.034); outer.holes.push(new THREE.Path(hole.getPoints(24)));
    const cara = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.003, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 2 }).rotateX(-Math.PI / 2), chrome);
    cara.position.set(-0.03, 0.0006, -0.04); cara.rotation.y = 0.32; keys.add(cara);
    const tabTex = canvasTex(64, 256, (g2, w2, h2) => { g2.fillStyle = "#6e3b23"; g2.fillRect(0, 0, w2, h2); g2.strokeStyle = "rgba(240,200,150,.55)"; g2.setLineDash([6, 5]); g2.lineWidth = 2; g2.strokeRect(5, 5, w2 - 10, h2 - 10);
      g2.save(); g2.translate(w2 / 2, h2 / 2); g2.rotate(-Math.PI / 2); g2.fillStyle = "rgba(235,190,120,.9)"; g2.font = "600 26px Georgia, serif"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText("AMNEX", 0, 0); g2.restore(); });
    const tab = new THREE.Mesh(new RoundedBoxGeometry(0.0095, 0.0022, 0.036, 2, 0.0008), [std("#5a2f1b", 0.6), std("#5a2f1b", 0.6), new THREE.MeshStandardMaterial({ map: tabTex.tex, roughness: 0.55 }), std("#5a2f1b", 0.6), std("#5a2f1b", 0.6), std("#5a2f1b", 0.6)]);
    tab.position.set(-0.0268, 0.0042, -0.0405); tab.rotation.y = 0.32; keys.add(tab);
    // Royal Enfield key, as in his photo: a round black rubber head with a lug for the ring (with its slot),
    // a domed chrome-rimmed emblem in the middle, a lip where the straight flat blade comes out, a groove along the blade
    const rubber = std("#111113", 0.78);
    const keyG = new THREE.Group();
    const headS = new THREE.Shape(); headS.absarc(0, 0, 0.0175, 0, Math.PI * 2, false);
    const head = new THREE.Mesh(new THREE.ExtrudeGeometry(headS, { depth: 0.0052, bevelEnabled: true, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 3, curveSegments: 48 }).rotateX(-Math.PI / 2), rubber);
    head.position.y = 0.0016; keyG.add(head);
    const lug = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.0072, 0.014, 3, 0.0032), rubber); lug.position.set(-0.0118, 0.0044, -0.0102); lug.rotation.y = 0.75; keyG.add(lug);
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.0065, 0.0024).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050505 })); slot.position.set(-0.0148, 0.0083, -0.0128); slot.rotation.y = 0.75; keyG.add(slot);
    const lip = new THREE.Mesh(new RoundedBoxGeometry(0.006, 0.0064, 0.0165, 2, 0.0022), rubber); lip.position.set(0.0168, 0.0036, 0); keyG.add(lip);
    const emb = new THREE.Mesh(new THREE.CircleGeometry(0.0098, 48).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ map: photoTex("/models/props/kc-relogo.webp"), roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, polygonOffset: true, polygonOffsetFactor: -2 }));
    emb.position.y = 0.0084; emb.rotation.y = Math.PI / 2; keyG.add(emb);   // the domed sticker; text upright with the blade pointing away
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0099, 0.0006, 8, 48), chrome); rim.rotation.x = Math.PI / 2; rim.position.y = 0.0084; keyG.add(rim);
    const steel = new THREE.MeshStandardMaterial({ color: 0xbfc2c6, roughness: 0.32, metalness: 1 });
    const blade = new THREE.Mesh(new RoundedBoxGeometry(0.043, 0.0025, 0.0068, 2, 0.0009), steel); blade.position.set(0.0405, 0.0026, 0); keyG.add(blade);
    const groove = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.0018).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.45, metalness: 1 })); groove.position.set(0.043, 0.0039, 0.0009); keyG.add(groove);
    keyG.position.set(0.043, 0, -0.011); keyG.rotation.y = 0.52; keys.add(keyG);     // head tip on the ring, blade pointing up-right
    // the Naruto medallion (his photo of it) in an enamel-and-metal disc, on the small ring
    const medal = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.0028, 48), new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.3, metalness: 0.9 }));
    medal.position.set(-0.045, 0.0014, 0.05); keys.add(medal);
    decal("/models/props/kc-medal.webp", 0.0215, -0.045, 0.0029, 0.05, 0.3);
    keys.position.set(0.47, TOP, -0.06); keys.rotation.y = 0.0;
    keys.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    room.add(keys);

    // OnePlus earbuds case: a glossy black pebble with fine light speckles, a seam across the lid and the wordmark
    const speck = canvasTex(256, 128, (g2, w2, h2) => { g2.fillStyle = "#0f1013"; g2.fillRect(0, 0, w2, h2); for (let i = 0; i < 260; i++) { g2.fillStyle = `rgba(230,230,230,${0.25 + Math.random() * 0.5})`; g2.fillRect(Math.random() * w2, Math.random() * h2, 1.2, 1.2); } });
    const caseG = new THREE.Group();
    const pebble = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.MeshPhysicalMaterial({ map: speck.tex, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.15 }));
    pebble.scale.set(0.0335, 0.0145, 0.027); caseG.add(pebble);
    // lid seam (a slightly slanted line across the top third) and the wordmark, as one decal on the crown
    const word = canvasTex(512, 384, (g2, w2, h2) => {
      g2.clearRect(0, 0, w2, h2);
      g2.strokeStyle = "rgba(0,0,0,.85)"; g2.lineWidth = 5; g2.beginPath(); g2.moveTo(0, 120); g2.lineTo(w2, 92); g2.stroke();
      g2.strokeStyle = "rgba(255,255,255,.12)"; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(0, 126); g2.lineTo(w2, 98); g2.stroke();
      g2.fillStyle = "rgba(200,200,200,.92)"; g2.font = "600 54px system-ui, sans-serif"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText("ONEPLUS", w2 / 2, 200);
    });
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.0225).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: word.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    wm.position.y = 0.0148; caseG.add(wm);
    caseG.position.set(0.13, TOP + 0.0145, -0.03); caseG.rotation.y = -0.5;
    caseG.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    room.add(caseG);
  }

  let drawPhone: (() => void) | null = null;
  let phoneFlip: THREE.Group | null = null, phoneTo = 0, phoneK = 0;   // 0 screen up, 1 face down (back and cameras up)   // set once the desk is loaded; repaints the phone's lock-screen clock
  /* steam from the mug, soft contact shadows under the furniture */
  const steamTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  // the desk mug and the cup on the coffee table both hold chai (rim heights measured from the loaded models)
  const CUPS = [V(2.17, 0.851, -1.335), V(0.20, 0.511, 0.21)];
  const chai = std("#b5814f", 0.18);
  for (const c of CUPS) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.036, 28), chai); d.rotation.x = -Math.PI / 2; d.position.set(c.x, c.y - 0.007, c.z); room.add(d); }
  const steam = CUPS.flatMap((c, ci) => Array.from({ length: 9 }, (_, i) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex.tex, color: 0xc9cfd6, transparent: true, depthWrite: false, opacity: 0 }));
    sp.userData = { o: i / 9 + Math.random() * 0.05, cup: c, seed: ci * 3.1 + i * 1.7 }; sp.renderOrder = 2; room.add(sp); return sp;
  }));
  const blob = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(0,0,0,.42)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  for (const [x, z, sx, sz] of [[1.72, -0.95, 0.9, 0.9], [2.5, -0.9, 0.9, 2.3], [-2.5, -0.78, 0.9, 2.7], [0.2, 1.97, 2.0, 0.6], [-1.95, -1.85, 0.7, 0.7], [-0.95, 1.95, 0.6, 0.6], [1.31, 1.97, 0.5, 0.42]] as const) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: blob.tex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(x, 0.013, z); room.add(sh);
  }

  /* the character in the chair */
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
      [mat.map, mat.normalMap, mat.roughnessMap].forEach((t2) => t2 && (t2.anisotropy = tier === "high" ? 8 : 4));
      m.receiveShadow = true;
    });
    avatar.add(g.scene);
  });

  /* ── outside, from his balcony photos: a road below, open green land with trees,
        then a row of 10 to 15 storey residential towers, more towers behind ── */
  // night: his own photo from the balcony (field, road, towers) as the view, like Varun's Dwarka window
  const viewTex = (f: string) => { const t = new THREE.TextureLoader().load(f); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const nightTex = viewTex("/models/view-night.webp");
  const VIEW_TEX: Record<Mood, THREE.Texture> = { morning: viewTex("/models/view-morning.webp"), day: viewTex("/models/view-day.webp"), sunset: viewTex("/models/view-sunset.webp"), night: nightTex };
  const nightView = new THREE.Mesh(new THREE.PlaneGeometry(150, 112), new THREE.MeshBasicMaterial({ map: nightTex, fog: false, toneMapped: false }));
  nightView.position.set(-0.4, -8, -62); nightView.visible = false;
  scene.add(nightView);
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
  /* big areas you explore up close (the desk, the lounge, the window) open their section only from the
     marker, so a click while zooming around never flies the camera away; small objects stay clickable */
  const spots: { spot: Spot; obj: THREE.Object3D; at: THREE.Vector3; markerOnly?: boolean }[] = [
    { spot: "projects", obj: tv, at: V(0.2, 1.9, 2.1) },
    { spot: "projects", obj: deskG, at: V(2.5, 1.55, -0.95), markerOnly: true },
    { spot: "about", obj: swivel, at: V(1.72, 1.55, -0.95) },
    { spot: "experience", obj: whiteboard, at: V(-1.65, 2.0, 2.15) },
    { spot: "education", obj: certs, at: V(2.74, 2.1, 1.1) },
    { spot: "stack", obj: posterM, at: V(2.2, 2.25, 2.15) },
    { spot: "contact", obj: loungeG, at: V(0.4, 0.75, 0.25), markerOnly: true },
    { spot: "view", obj: glass, at: V(-1.0, 2.2, -2.2), markerOnly: true },
  ];
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(9, 9);
  const pickables = spots.filter((s) => !s.markerOnly).map((s) => s.obj);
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
    const hit0 = ray.intersectObject(room, true).find((h) => h.object.visible && (h.object as THREE.Mesh).isMesh);
    if (hit0?.object.name === "curtain") { setCurtains(curtainTo < 0.5); return; }
    for (let o: THREE.Object3D | null = hit0?.object ?? null; o; o = o.parent) if (o.name === "phone") { phoneTo = phoneTo < 0.5 ? 1 : 0; return; }
    if (!s) return;
    // only if nothing else is in front of it (e.g. clicking the desk must not open the TV behind it)
    const first = ray.intersectObject(room, true).find((h) => h.object.visible && (h.object as THREE.Mesh).isMesh);
    const sp = first ? spots.find((x) => { let o: THREE.Object3D | null = first.object; while (o) { if (o === x.obj) return true; o = o.parent; } return false; }) : null;
    if (sp && !sp.markerOnly) cb.onPick(sp.spot);
  };
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointerup", onUp);

  /* ── camera flights ── */
  let focused: Spot | null = null;
  let fly: { p0: THREE.Vector3; l0: THREE.Vector3; p1: THREE.Vector3; l1: THREE.Vector3; f0: number; f1: number; t0: number; ms: number } | null = null;
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function focus(s: Spot | null) {
    const base = POSES[s ?? "home"], portrait = camera.aspect < 0.8;
    let pose = portrait && base.portrait ? base.portrait : base;
    // phones: sections without their own portrait shot step back and widen, so the whole object fits the narrow view
    if (portrait && !base.portrait) {
      const pos = pose.look.clone().add(pose.pos.clone().sub(pose.look).multiplyScalar(1.5)).clamp(CAM_BOX.min, CAM_BOX.max);
      pose = { pos, look: pose.look, fov: Math.min(pose.fov + 14, 86) };
    }
    // ... and with a section open, the picture slides up so the object sits above the panel (which covers the lower part)
    shiftTo = portrait && s && !base.portrait ? 0.17 : 0;
    poseFov = pose.fov;
    focused = s;
    if (s === "view") setCurtains(true);
    controls.maxDistance = 3.6;
    zoomVel.set(0, 0, 0); wheelAcc = 0;
    if (reduce) { camera.position.copy(pose.pos); controls.target.copy(pose.look); camera.fov = pose.fov; camera.updateProjectionMatrix(); return; }
    fly = { p0: camera.position.clone(), l0: controls.target.clone(), p1: pose.pos.clone(), l1: pose.look.clone(), f0: camera.fov, f1: pose.fov, t0: performance.now(), ms: 1500 };
  }
  controls.addEventListener("start", () => { fly = null; });

  /* ── morning, day, sunset, night ── */
  const MOODS: Record<Mood, { top: string; mid: string; bot: string; fog: string; sun: number; sunCol: string; hemi: number; exp: number; night: number; lamp: number; sunPos: [number, number, number] }> = {
    // hazy winter morning from his balcony: soft, low, warm-grey light
    morning: { top: "#aab8c6", mid: "#e4e1da", bot: "#d9d0c2", fog: "#d8d6d0", sun: 1.5, sunCol: "#ffe0b8", hemi: 0.85, exp: 1.0, night: 0.08, lamp: 0.5, sunPos: [-9, 4, -10] },
    day: { top: "#5b9be0", mid: "#cfe2f3", bot: "#d8d3c4", fog: "#d4dfe9", sun: 2.4, sunCol: "#fff3dc", hemi: 0.95, exp: 1.0, night: 0, lamp: 0.4, sunPos: [-6, 10, -9] },
    sunset: { top: "#3a4a7a", mid: "#f59e5b", bot: "#e9b27a", fog: "#e8b48a", sun: 1.6, sunCol: "#ffb36b", hemi: 0.6, exp: 1.05, night: 0.55, lamp: 0.6, sunPos: [-9, 3, -10] },
    night: { top: "#050a18", mid: "#12203c", bot: "#1a1d26", fog: "#0e1626", sun: 0.15, sunCol: "#9fb4ff", hemi: 0.2, exp: 1.15, night: 1, lamp: 0.85, sunPos: [6, 10, -8] },
  };
  function setMood(m: Mood) {
    const k = MOODS[m];
    skyU.top.value.set(k.top); skyU.mid.value.set(k.mid); skyU.bot.value.set(k.bot);
    (scene.fog as THREE.Fog).color.set(k.fog);
    sun.intensity = k.sun; sun.color.set(k.sunCol); sun.position.set(...k.sunPos);
    hemi.intensity = k.hemi;
    renderer.toneMappingExposure = k.exp;
    night.value = k.night;
    lampBase = k.lamp;
    stars.visible = false;
    // his own balcony photos for every time of day: day and sunset from his daytime photo, night from his night photo
    (nightView.material as THREE.MeshBasicMaterial).map = VIEW_TEX[m]; (nightView.material as THREE.MeshBasicMaterial).needsUpdate = true;
    // the morning and day photos are shot looking down from the balcony: raise them so the open field shows above the rail
    nightView.position.y = m === "morning" ? 6 : m === "day" ? 2 : -8;
    nightView.visible = true; city.visible = false; sky.visible = false;
    sunDisc.visible = m !== "night" && m !== "morning";   // the morning photo is hazy, no visible sun
    (sunDisc.material as THREE.MeshBasicMaterial).color.set(m === "sunset" ? "#ffb070" : "#fff1c8");
    sunDisc.position.set(m === "sunset" ? -700 : -500, m === "sunset" ? 60 : 240, -2100);
    busLights.forEach((b) => (b.visible = m !== "day"));
    const gm = glass.material as THREE.MeshPhysicalMaterial; gm.opacity = m === "night" ? 0.2 : m === "sunset" ? 0.12 : 0.08; gm.metalness = m === "night" ? 0.55 : 0.1;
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
    camera.fov = poseFov ?? (camera.aspect < 0.8 && shot.portrait ? shot.portrait.fov : shot.fov);
    if (shift > 1e-4) camera.setViewOffset(w, h, 0, h * shift, w, h);
    camera.updateProjectionMatrix();
    composer?.setSize(w, h);
  };
  let shift = 0, shiftTo = 0;     // vertical view offset, as a fraction of the screen height
  let poseFov: number | null = null;
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const clockT = new THREE.Clock();
  const tmp = new THREE.Vector3();
  let lastPhone = 0;
  let lastScreen = 0, raf = 0, lastT = 0, lampBase = 0.4;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    const t = clockT.getElapsedTime();
    const frameDt = Math.min(0.1, t - lastT); lastT = t;
    if (Math.abs(shiftTo - shift) > 1e-4) {
      shift += (shiftTo - shift) * Math.min(1, frameDt * 3.5);
      if (Math.abs(shiftTo - shift) <= 1e-4) shift = shiftTo;
      const w = host.clientWidth, h = host.clientHeight;
      if (shift > 1e-4) camera.setViewOffset(w, h, 0, h * shift, w, h); else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    }
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.t0) / fly.ms), e = ease(k);
      camera.position.lerpVectors(fly.p0, fly.p1, e);
      controls.target.lerpVectors(fly.l0, fly.l1, e);
      camera.fov = fly.f0 + (fly.f1 - fly.f0) * e; camera.updateProjectionMatrix();
      if (k >= 1) fly = null;
    }
    // zoom: one raycast per frame for whatever the wheel / pinch asked for, then ease the dolly in
    if (wheelAcc !== 0) { const n = THREE.MathUtils.clamp(wheelAcc, -1.2, 1.2); dollyAt(n, wheelX, wheelY); wheelAcc = Math.abs(wheelAcc - n) < 0.02 ? 0 : wheelAcc - n; }
    const zooming = zoomVel.lengthSq() > 0;
    if (zooming) {
      tmp.copy(zoomVel).multiplyScalar(reduce ? 1 : 1 - Math.exp(-frameDt * 9));
      camera.position.add(tmp); controls.target.add(tmp); zoomVel.sub(tmp);
      if (zoomVel.lengthSq() < 1e-8) { camera.position.add(zoomVel); controls.target.add(zoomVel); zoomVel.set(0, 0, 0); repivot(); }
    }
    controls.update();
    keepInside(zooming);

    // he glances toward you when your cursor is on the left half, otherwise works
    // he works; open "About me" (or hover him) and the chair swivels round to face you
    const dx = camera.position.x - swivel.position.x, dz = camera.position.z - swivel.position.z;
    const wrapped = Math.atan2(-dx, -dz);
    const atYou = focused === "about" || hovered === "about";
    const goal = atYou ? wrapped - swivel.rotation.y : Math.sin(t * 0.35) * 0.05 + mouseX * 0.03;
    const diff = Math.atan2(Math.sin(goal - seatTop.rotation.y), Math.cos(goal - seatTop.rotation.y));
    seatTop.rotation.y += diff * (reduce ? 1 : 1 - Math.exp(-frameDt * 3.2));
    const lit = focused === "about" ? 1 : 0;
    faceLight.intensity += (lit * 1.6 - faceLight.intensity) * Math.min(1, frameDt * 4);
    lampLight.intensity += ((lit ? 0.1 : lampBase) - lampLight.intensity) * Math.min(1, frameDt * 4);
    avatar.scale.set(1, 1 + (reduce ? 0 : Math.sin(t * 1.6) * 0.004), 1);

    if (t - lastScreen > 0.1) { mapScreen.draw(t); codeScreen.draw(t); drawTv(t); lastScreen = t; }
    steam.forEach((sp) => {
      // wisps rise about 25 cm, curl and widen as they cool, fading in at the rim and out at the top
      const { o, cup, seed } = sp.userData as { o: number; cup: THREE.Vector3; seed: number };
      const k = (t * 0.22 + o) % 1, curl = (0.006 + k * 0.03);
      sp.position.set(cup.x + Math.sin(t * 1.3 + seed + k * 5) * curl, cup.y + 0.012 + k * 0.26, cup.z + Math.cos(t * 1.1 + seed * 1.3 + k * 4) * curl);
      sp.scale.setScalar(0.025 + k * 0.09);
      const mat = sp.material as THREE.SpriteMaterial;
      mat.rotation = seed + t * 0.4; mat.opacity = reduce ? 0 : Math.pow(Math.sin(k * Math.PI), 1.4) * 0.6;
    });
    if (Math.abs(curtainTo - curtainK) > 0.001) { curtainK += (curtainTo - curtainK) * Math.min(1, frameDt * 2.2); layoutCurtains(curtainK); }
    if (drawPhone && t - lastPhone > 20) { drawPhone(); lastPhone = t; }
    if (phoneFlip && Math.abs(phoneTo - phoneK) > 0.001) {
      phoneK += Math.sign(phoneTo - phoneK) * Math.min(Math.abs(phoneTo - phoneK), frameDt * 1.6);
      const e = phoneK * phoneK * (3 - 2 * phoneK);
      phoneFlip.rotation.x = e * Math.PI; phoneFlip.position.y = 0.0042 + 0.0029 * (1 - e) + Math.sin(e * Math.PI) * 0.06;
    }
    // the AC's air keeps the curtains moving a little
    if (!reduce) for (const c of curtains) { c.mesh.rotation.x = Math.sin(t * 0.55 + c.side) * 0.009 + Math.sin(t * 1.6 + c.side * 2) * 0.003; }
    for (const [i, r] of rgb.entries()) (r.material as THREE.MeshBasicMaterial).color.setHSL((t * 0.08 + i * 0.12) % 1, 0.9, 0.55).multiplyScalar(1.6);
    const now = new Date();
    const ist = new Date(now.getTime() + (now.getTimezoneOffset() + 330) * 60000);
    minP.rotation.z = -((ist.getMinutes() + ist.getSeconds() / 60) / 60) * Math.PI * 2;
    secP.rotation.z = -((ist.getSeconds() + ist.getMilliseconds() / 1000) / 60) * Math.PI * 2;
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
    setCurtains,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onTouchDown);
      el.removeEventListener("pointermove", onTouchMove);
      window.removeEventListener("pointerup", onTouchUp);
      window.removeEventListener("pointercancel", onTouchUp);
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
