import React from 'react';
import { Composition, continueRender, delayRender } from 'remotion';
import '@fontsource-variable/inter';
import '@fontsource-variable/vazirmatn';
import { PoC } from './scenes/PoC';
import { POC, FPS } from './engine/timeline';
import { WIDTH, HEIGHT } from './engine/camera';

// Wait for the variable fonts before any frame is captured (no fallback-font frames).
const fontHandle = delayRender('fonts');
Promise.all([
  document.fonts.load('600 100px "Inter Variable"'),
  document.fonts.load('400 20px "Inter Variable"'),
  document.fonts.load('600 100px "Vazirmatn Variable"'),
]).then(() => document.fonts.ready).then(() => continueRender(fontHandle));

export const Root: React.FC = () => (
  <>
    <Composition id="PoC" component={PoC} durationInFrames={POC.durationInFrames} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ lang: 'en' as const, withAudio: true }} />
    <Composition id="PoC-fa" component={PoC} durationInFrames={POC.durationInFrames} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ lang: 'fa' as const, withAudio: true }} />
    <Composition id="PoC-fr" component={PoC} durationInFrames={POC.durationInFrames} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ lang: 'fr' as const, withAudio: true }} />
  </>
);
