/* The stage: one camera shared by three layers.
     1. background WebGL (floor grid, haze, dust) — environment and depth cues
     2. DOM in 3D (real PAX interface, type, devices) — crisp vector text at any scale
     3. foreground WebGL, screen-blended (light beams, flares) — the light that connects modules
   Every layer is a pure function of the frame (Remotion renders frame by frame), so pause, seek and re-render are exact. */
import React, { createContext, useContext, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { AbsoluteFill, useCurrentFrame } from './frame';
import * as THREE from 'three';
import {
  applyCamera, cameraCss, CamKey, CamState, composeMatrix, HEIGHT, makeCamera, objectCss, sampleCamera, V3, viewDepth, WIDTH,
} from './camera';

interface StageCtx {
  frame: number;
  state: CamState;
  cam: THREE.PerspectiveCamera;
  focus: number; // focal distance for depth of field (world units)
  aperture: number; // blur px per unit of relative defocus
}
const Ctx = createContext<StageCtx | null>(null);
export const useStage = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useStage outside Stage');
  return c;
};

function GlCamera({ state, frame }: { state: CamState; frame: number }) {
  const cam = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  applyCamera(cam, state);
  React.useLayoutEffect(() => { invalidate(); }, [frame, invalidate]);
  return null;
}

/* One WebGL layer: renders on demand (once per frame change), keeps its buffer for capture, follows the page DPR. */
const Layer: React.FC<{ transparent: boolean; bg?: string; state: CamState; frame: number; blend?: React.CSSProperties['mixBlendMode']; children: React.ReactNode }> = ({ transparent, bg, state, frame, blend, children }) => (
  <Canvas frameloop="demand" dpr={typeof window === 'undefined' ? 1 : window.devicePixelRatio}
    gl={{ antialias: true, alpha: transparent, premultipliedAlpha: false, preserveDrawingBuffer: true }}
    camera={{ fov: state.fov, position: state.pos, near: 1, far: 100000 }} resize={{ scroll: false, debounce: 0 }}
    style={{ position: 'absolute', inset: 0, width: WIDTH, height: HEIGHT, mixBlendMode: blend, pointerEvents: 'none' }}>
    {!transparent && bg && <color attach="background" args={[bg]} />}
    <GlCamera state={state} frame={frame} />
    {children}
  </Canvas>
);

export interface StageProps {
  keys: CamKey[];
  /** Focus distance per frame; defaults to the distance to the camera target. */
  focusAt?: (frame: number, state: CamState) => number;
  aperture?: number;
  background?: React.ReactNode; // three.js children
  foreground?: React.ReactNode; // three.js children (screen-blended)
  children?: React.ReactNode; // DOM planes
  bg?: string;
}

export const Stage: React.FC<StageProps> = ({ keys, focusAt, aperture = 7, background, foreground, children, bg = '#030608' }) => {
  const frame = useCurrentFrame();
  const state = useMemo(() => sampleCamera(keys, frame), [keys, frame]);
  const cam = useMemo(() => makeCamera(state), [state]);
  const focus = focusAt
    ? focusAt(frame, state)
    : Math.hypot(state.target[0] - state.pos[0], state.target[1] - state.pos[1], state.target[2] - state.pos[2]);
  const css = cameraCss(cam);
  const ctx: StageCtx = { frame, state, cam, focus, aperture };
  return (
    <Ctx.Provider value={ctx}>
      <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>
        {background && <Layer transparent={false} bg={bg} state={state} frame={frame}>{background}</Layer>}
        <div style={{ position: 'absolute', inset: 0, perspective: css.perspective, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', width: WIDTH, height: HEIGHT, transformStyle: 'preserve-3d', transform: css.transform }}>
            {children}
          </div>
        </div>
        {foreground && <Layer transparent state={state} frame={frame} blend="screen">{foreground}</Layer>}
      </AbsoluteFill>
    </Ctx.Provider>
  );
};

/* A DOM element placed in world space. `dof` adds depth-of-field blur by its distance from the focal plane. */
export interface PlaneProps {
  pos: V3;
  rot?: V3;
  scale?: number;
  w: number;
  h: number;
  opacity?: number;
  dof?: boolean;
  maxBlur?: number;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}
export const Plane: React.FC<PlaneProps> = ({ pos, rot = [0, 0, 0], scale = 1, w, h, opacity = 1, dof = true, maxBlur = 14, style, children }) => {
  const { cam, focus, aperture } = useStage();
  if (opacity <= 0.001) return null;
  const m = composeMatrix(pos, rot, scale);
  const depth = viewDepth(cam, pos);
  if (depth < 20) return null; // behind or at the camera
  const blur = dof ? Math.min(maxBlur, (Math.abs(depth - focus) / Math.max(focus, 1)) * aperture * 2.2) : 0;
  return (
    <div style={{
      position: 'absolute', left: 0, top: 0, width: w, height: h, transform: objectCss(m), opacity,
      filter: blur > 0.35 ? `blur(${blur.toFixed(2)}px)` : undefined, backfaceVisibility: 'hidden', ...style,
    }}>
      {children}
    </div>
  );
};
