/* Camera choreography. A shot is a list of keys (frame, position, target, fov, roll). Between keys the camera follows a
   non-uniform Catmull-Rom spline in time, so velocity is continuous across keys (no stop-and-go); a key marked `hold`
   gets a zero tangent (the camera settles there). World units are CSS pixels: with the default fov a plane of
   1920 x 1080 at z = 0 seen from z = FOCAL fills the frame at 1:1, which keeps DOM text crisp. */
import * as THREE from 'three';

export const WIDTH = 1920;
export const HEIGHT = 1080;
export const FOV = 35;
export const FOCAL = HEIGHT / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)); // ≈ 1712.6

export type V3 = [number, number, number];
export interface CamKey {
  f: number;
  pos: V3;
  target: V3;
  fov?: number;
  roll?: number; // degrees
  hold?: boolean;
}
export interface CamState {
  pos: V3;
  target: V3;
  fov: number;
  roll: number;
}

function hermite(p0: number, p1: number, m0: number, m1: number, t: number, dt: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * dt * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * dt * m1;
}

function channel(keys: CamKey[], get: (k: CamKey) => number, frame: number): number {
  if (frame <= keys[0].f) return get(keys[0]);
  const last = keys[keys.length - 1];
  if (frame >= last.f) return get(last);
  let i = 0;
  while (i < keys.length - 2 && frame > keys[i + 1].f) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const tangent = (j: number) => {
    const k = keys[j];
    if (k.hold || j === 0 || j === keys.length - 1) return 0;
    const prev = keys[j - 1];
    const next = keys[j + 1];
    return (get(next) - get(prev)) / (next.f - prev.f);
  };
  const dt = b.f - a.f;
  const t = (frame - a.f) / dt;
  return hermite(get(a), get(b), tangent(i), tangent(i + 1), t, dt);
}

export function sampleCamera(keys: CamKey[], frame: number): CamState {
  const c = (fn: (k: CamKey) => number) => channel(keys, fn, frame);
  return {
    pos: [c((k) => k.pos[0]), c((k) => k.pos[1]), c((k) => k.pos[2])],
    target: [c((k) => k.target[0]), c((k) => k.target[1]), c((k) => k.target[2])],
    fov: c((k) => k.fov ?? FOV),
    roll: c((k) => k.roll ?? 0),
  };
}

/** A three.js camera placed from a state (used by both the WebGL layers and the DOM layer). */
export function makeCamera(state: CamState): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(state.fov, WIDTH / HEIGHT, 1, 100000);
  applyCamera(cam, state);
  return cam;
}

export function applyCamera(cam: THREE.PerspectiveCamera, state: CamState) {
  cam.fov = state.fov;
  cam.aspect = WIDTH / HEIGHT;
  cam.near = 1;
  cam.far = 100000;
  cam.position.set(...state.pos);
  cam.up.set(0, 1, 0);
  cam.lookAt(new THREE.Vector3(...state.target));
  if (state.roll) cam.rotateZ(THREE.MathUtils.degToRad(state.roll));
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
}

/* --- DOM in the same 3D space (the CSS3DRenderer construction, written out so React owns the elements) --- */
const eps = (v: number) => (Math.abs(v) < 1e-10 ? 0 : v);

export function cameraCss(cam: THREE.PerspectiveCamera) {
  const fovPx = cam.projectionMatrix.elements[5] * (HEIGHT / 2);
  const e = cam.matrixWorldInverse.elements;
  const m = `matrix3d(${eps(e[0])},${eps(-e[1])},${eps(e[2])},${eps(e[3])},${eps(e[4])},${eps(-e[5])},${eps(e[6])},${eps(e[7])},${eps(e[8])},${eps(-e[9])},${eps(e[10])},${eps(e[11])},${eps(e[12])},${eps(-e[13])},${eps(e[14])},${eps(e[15])})`;
  return { perspective: `${fovPx}px`, transform: `translateZ(${fovPx}px) ${m} translate(${WIDTH / 2}px,${HEIGHT / 2}px)` };
}

export function objectCss(matrixWorld: THREE.Matrix4) {
  const e = matrixWorld.elements;
  return `translate(-50%,-50%) matrix3d(${eps(e[0])},${eps(e[1])},${eps(e[2])},${eps(e[3])},${eps(-e[4])},${eps(-e[5])},${eps(-e[6])},${eps(-e[7])},${eps(e[8])},${eps(e[9])},${eps(e[10])},${eps(e[11])},${eps(e[12])},${eps(e[13])},${eps(e[14])},${eps(e[15])})`;
}

export function composeMatrix(pos: V3, rotDeg: V3 = [0, 0, 0], scale = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(...(rotDeg.map((d) => THREE.MathUtils.degToRad(d)) as V3), 'YXZ'),
  );
  m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(scale, scale, scale));
  return m;
}

/** Distance from the camera to a point along the view axis (for depth of field). */
export function viewDepth(cam: THREE.PerspectiveCamera, p: V3) {
  const v = new THREE.Vector3(...p).applyMatrix4(cam.matrixWorldInverse);
  return -v.z;
}

/* --- easing --- */
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t: number) => t * t * t;
export const easeOutBack = (t: number) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
/** Progress of a frame inside [start, start + dur], eased. */
export const prog = (frame: number, start: number, dur: number, ease: (t: number) => number = easeOutCubic) =>
  ease(clamp01((frame - start) / dur));
