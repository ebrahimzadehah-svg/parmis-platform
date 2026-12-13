/* WebGL pieces of the environment and the light. Shaders are small and deterministic (inputs: frame-derived uniforms). */
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useStage } from './Stage';
import { V3 } from './camera';

export const TEAL = new THREE.Color('#2dd4bf');
export const EMERALD = new THREE.Color('#22a690');

/* ---------- Floor: an engineering grid that fades into haze ---------- */
const floorVert = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const floorFrag = /* glsl */ `
uniform vec3 uColor; uniform vec3 uGlow; uniform vec2 uCenter; uniform float uOpacity; uniform float uCell; uniform float uRadius;
uniform vec2 uPool; uniform float uPoolR; uniform float uPoolI;
varying vec3 vWorld;
float gridLine(vec2 p, float cell, float width) {
  vec2 g = abs(fract(p / cell - 0.5) - 0.5) / fwidth(p / cell);
  return 1.0 - min(min(g.x, g.y) / width, 1.0);
}
void main() {
  vec2 p = vWorld.xz;
  float minor = gridLine(p, uCell, 1.0);
  float major = gridLine(p, uCell * 5.0, 1.2);
  float d = length(p - uCenter);
  float fade = smoothstep(uRadius, uRadius * 0.15, d);
  float pool = exp(-pow(length(p - uPool) / uPoolR, 2.0)) * uPoolI;
  vec3 col = uColor * (minor * 0.35 + major * 0.75) * fade + uGlow * pool * 0.55 + uGlow * pool * (minor*0.5+major) * 0.4;
  float a = clamp((minor * 0.35 + major * 0.75) * fade + pool * 0.6, 0.0, 1.0) * uOpacity;
  gl_FragColor = vec4(col * uOpacity, a);
}`;

export const Floor: React.FC<{ y?: number; opacity?: number; center?: [number, number]; radius?: number; cell?: number; pool?: [number, number]; poolR?: number; poolI?: number }> = ({
  y = -700, opacity = 1, center = [0, 0], radius = 9000, cell = 120, pool = [0, 0], poolR = 1400, poolI = 0,
}) => {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: floorVert, fragmentShader: floorFrag, transparent: true, depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color('#5d7d86') }, uGlow: { value: TEAL.clone() }, uCenter: { value: new THREE.Vector2() },
      uOpacity: { value: 1 }, uCell: { value: 120 }, uRadius: { value: 9000 }, uPool: { value: new THREE.Vector2() }, uPoolR: { value: 1400 }, uPoolI: { value: 0 },
    },
    extensions: { derivatives: true } as never,
  }), []);
  mat.uniforms.uOpacity.value = opacity;
  mat.uniforms.uCenter.value.set(center[0], center[1]);
  mat.uniforms.uRadius.value = radius;
  mat.uniforms.uCell.value = cell;
  mat.uniforms.uPool.value.set(pool[0], pool[1]);
  mat.uniforms.uPoolR.value = poolR;
  mat.uniforms.uPoolI.value = poolI;
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
      <planeGeometry args={[60000, 60000, 1, 1]} />
    </mesh>
  );
};

/* ---------- Haze: a soft vertical gradient wall far behind, gives the horizon a glow ---------- */
const hazeFrag = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
void main(){ float h = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
 float x = 1.0 - pow(abs(vUv.x-0.5)*2.0, 2.0);
 gl_FragColor = vec4(uColor * h * x * uOpacity, h * x * uOpacity); }`;
const uvVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

export const Haze: React.FC<{ pos?: V3; w?: number; h?: number; color?: string; opacity?: number }> = ({ pos = [0, -300, -9000], w = 30000, h = 5000, color = '#0e3a3a', opacity = 1 }) => {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: uvVert, fragmentShader: hazeFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
  }), [color]);
  mat.uniforms.uOpacity.value = opacity;
  return (
    <mesh position={pos} material={mat}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
};

/* ---------- Dust: deterministic motes that catch the light, for depth and parallax ---------- */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const dustVert = /* glsl */ `
uniform float uTime; uniform float uSize; attribute float aSeed; varying float vA;
void main(){
  vec3 p = position;
  p.y += sin(uTime * 0.35 + aSeed * 6.28) * 18.0 + uTime * 6.0 * (aSeed - 0.5);
  p.x += cos(uTime * 0.27 + aSeed * 12.0) * 14.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * (0.6 + aSeed) * (1800.0 / -mv.z);
  vA = 0.25 + 0.75 * fract(aSeed * 7.13);
  gl_Position = projectionMatrix * mv;
}`;
const dustFrag = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; varying float vA;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = smoothstep(0.5, 0.0, d);
 gl_FragColor = vec4(uColor * a * vA * uOpacity, a * vA * uOpacity); }`;

export const Dust: React.FC<{ count?: number; box?: V3; center?: V3; opacity?: number; size?: number; seed?: number }> = ({
  count = 1400, box = [9000, 3000, 9000], center = [0, 0, -1500], opacity = 0.7, size = 3.2, seed = 7,
}) => {
  const { frame } = useStage();
  const geo = useMemo(() => {
    const r = rng(seed);
    const pos = new Float32Array(count * 3);
    const s = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = center[0] + (r() - 0.5) * box[0];
      pos[i * 3 + 1] = center[1] + (r() - 0.5) * box[1];
      pos[i * 3 + 2] = center[2] + (r() - 0.5) * box[2];
      s[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
    return g;
  }, [count, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSize: { value: size }, uColor: { value: new THREE.Color('#9fe8dc') }, uOpacity: { value: opacity } },
  }), [size]);
  mat.uniforms.uTime.value = frame / 30;
  mat.uniforms.uOpacity.value = opacity;
  return <points geometry={geo} material={mat} />;
};

/* ---------- Beam: a ribbon of light from A to B, drawn from `from` to `to` (0..1) of its length ---------- */
const beamFrag = /* glsl */ `
uniform vec3 uColor; uniform float uIntensity; uniform float uFrom; uniform float uTo; uniform float uFlat; varying vec2 vUv;
void main(){
  float along = vUv.x;
  if (along < uFrom || along > uTo) discard;
  float across = abs(vUv.y - 0.5) * 2.0;
  float core = exp(-pow(across / 0.06, 2.0));
  float glow = exp(-pow(across / 0.45, 2.0)) * 0.35;
  float head = mix(smoothstep(uTo - 0.18, uTo, along) * 0.8 + 0.2, 1.0, uFlat);
  float tail = smoothstep(uFrom, uFrom + 0.05, along);
  float k = (core * 1.6 + glow) * head * tail * uIntensity;
  vec3 col = mix(uColor, vec3(1.0), core * 0.7);
  gl_FragColor = vec4(col * k, k);
}`;

export const Beam: React.FC<{ a: V3; b: V3; width?: number; from?: number; to?: number; intensity?: number; color?: THREE.Color; flat?: boolean }> = ({
  a, b, width = 60, from = 0, to = 1, intensity = 1, color = TEAL, flat = false,
}) => {
  const { cam } = useStage();
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: uvVert, fragmentShader: beamFrag, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: color.clone() }, uIntensity: { value: 1 }, uFrom: { value: 0 }, uTo: { value: 1 }, uFlat: { value: 0 } },
  }), [color]);
  mat.uniforms.uIntensity.value = intensity;
  mat.uniforms.uFrom.value = from;
  mat.uniforms.uTo.value = to;
  mat.uniforms.uFlat.value = flat ? 1 : 0;
  // camera-facing ribbon
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A).normalize();
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const toCam = cam.position.clone().sub(mid).normalize();
  const side = dir.clone().cross(toCam).normalize().multiplyScalar(width / 2);
  const verts = new Float32Array([
    ...A.clone().sub(side).toArray(), ...B.clone().sub(side).toArray(), ...B.clone().add(side).toArray(), ...A.clone().add(side).toArray(),
  ]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  }, []);
  (geo.attributes.position as THREE.BufferAttribute).set(verts);
  geo.attributes.position.needsUpdate = true;
  geo.computeBoundingSphere();
  if (intensity <= 0.001 || to <= from) return null;
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={10} />;
};

/* ---------- Glow: a camera-facing soft light (flares, beam heads, impacts) ---------- */
const glowFrag = /* glsl */ `
uniform vec3 uColor; uniform float uIntensity; varying vec2 vUv;
void main(){ vec2 c = vUv - 0.5; float d = length(c) * 2.0;
 float k = (exp(-d*d*18.0) * 1.2 + exp(-d*d*3.0) * 0.35) * uIntensity;
 float streak = exp(-pow(c.y*60.0,2.0)) * exp(-abs(c.x)*3.0) * 0.6 * uIntensity;
 vec3 col = mix(uColor, vec3(1.0), clamp(exp(-d*d*40.0),0.0,1.0));
 gl_FragColor = vec4(col * (k + streak), k + streak); }`;

export const Glow: React.FC<{ pos: V3; size?: number; intensity?: number; color?: THREE.Color }> = ({ pos, size = 400, intensity = 1, color = TEAL }) => {
  const { cam } = useStage();
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: uvVert, fragmentShader: glowFrag, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: color.clone() }, uIntensity: { value: 1 } },
  }), [color]);
  mat.uniforms.uIntensity.value = intensity;
  if (intensity <= 0.001) return null;
  return (
    <mesh position={pos} quaternion={cam.quaternion} material={mat} renderOrder={11}>
      <planeGeometry args={[size, size]} />
    </mesh>
  );
};

/* ---------- RingLine: a thin flat circle of light (the ecosystem wheel's rings) ---------- */
export const RingLine: React.FC<{ center: V3; radius: number; opacity?: number; tube?: number; color?: THREE.Color }> = ({ center, radius, opacity = 0.4, tube = 3, color = TEAL }) => {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: color.clone(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), [color]);
  mat.opacity = opacity;
  if (opacity <= 0.001) return null;
  return (
    <mesh position={center} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
      <torusGeometry args={[radius, tube, 6, 256]} />
    </mesh>
  );
};
