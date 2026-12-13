/* Our own frame clock (replaces Remotion; ADR-096 addendum): the film is a pure function of the frame number.
   The renderer (scripts/render.mjs) sets the frame, waits until every layer has drawn, then captures. */
import React, { createContext, useContext } from 'react';

const FrameCtx = createContext(0);
export const FrameProvider: React.FC<{ frame: number; children: React.ReactNode }> = ({ frame, children }) => (
  <FrameCtx.Provider value={frame}>{children}</FrameCtx.Provider>
);
export const useCurrentFrame = () => useContext(FrameCtx);

export const AbsoluteFill: React.FC<{ style?: React.CSSProperties; children?: React.ReactNode }> = ({ style, children }) => (
  <div style={{ position: 'absolute', inset: 0, ...style }}>{children}</div>
);
