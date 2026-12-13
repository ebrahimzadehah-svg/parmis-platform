/* Render surface: a 1920×1080 page that shows one frame of one composition.
   ?comp=Film&frame=120   → static frame (scrubbing, stills)
   window.__setFrame(n)   → used by scripts/render.mjs; resolves once every layer has drawn that frame. */
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { FrameProvider } from './engine/frame';
import { COMPOSITIONS } from './compositions';
import { WIDTH, HEIGHT } from './engine/camera';

declare global { interface Window { __setFrame?: (f: number) => Promise<void>; __ready?: Promise<void>; __duration?: number } }

const q = new URLSearchParams(location.search);
const comp = COMPOSITIONS[q.get('comp') ?? 'PoC'];
const raf = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

const App: React.FC = () => {
  const [frame, setFrame] = useState(Number(q.get('frame') ?? 0));
  useEffect(() => {
    window.__setFrame = async (f: number) => {
      setFrame(f);
      await raf(); await raf(); await raf(); // React commit → WebGL layers draw on the next frame → composite
    };
  }, []);
  const C = comp.component;
  return (
    <div style={{ position: 'relative', width: WIDTH, height: HEIGHT, overflow: 'hidden', background: '#030608' }}>
      <FrameProvider frame={frame}><C /></FrameProvider>
    </div>
  );
};

window.__duration = comp.durationInFrames;
window.__ready = Promise.all([
  document.fonts.load('600 100px "Inter Variable"'),
  document.fonts.load('400 20px "Inter Variable"'),
]).then(() => document.fonts.ready).then(() => undefined);
createRoot(document.getElementById('root')!).render(<App />);
