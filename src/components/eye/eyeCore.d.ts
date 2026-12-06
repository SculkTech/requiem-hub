// Types for the generated Geared Core background port (eyeCore.js).
type NativeImg = { w: number; h: number; px: Int32Array };
export declare const EyeCore: {
  S: {
    buf: Int32Array;
    marked: Uint8Array;
    dirty: Int32Array;
    dirtyCount: number;
    glows: Float32Array;
    glowCount: number;
  };
  init(): void;
  gradeImage(img: NativeImg): void;
  bakeNebula(): NativeImg;
  bakeVignette(): NativeImg;
  bakeGlow(): NativeImg;
  bakeStarsAndVeins(): void;
  paint(t: number): void;
  toAbgr(c: number): number;
};
