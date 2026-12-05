export function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Float32Array;
export function mat4LookAt(eye: number[], target: number[], up: number[]): Float32Array;
export function mat4Mul(a: Float32Array, b: Float32Array): Float32Array;
export function mat4Invert(m: Float32Array): Float32Array | null;
export function projectPoint(mvp: Float32Array, x: number, y: number, z: number, w: number, h: number): { sx: number; sy: number; depth: number; w: number } | null;
export function screenToWorldRay(mx: number, my: number, w: number, h: number, invVP: Float32Array | null, eye: number[]): { o: number[]; d: number[] } | null;
export function rayIntersectsAABB(o: number[], d: number[], bMin: number[], bMax: number[]): number | null;
export const CANVAS_ENV_THEMES: Record<string, { label: string; shortName: string; [k: string]: any }>;
export class WebGLGlbRenderer {
  gl: WebGL2RenderingContext | null;
  canvas: HTMLCanvasElement;
  hostState: any;
  lruCache: Map<string, any>;
  activeKey: string | null;
  lastDrawCalls: number;
  loaderOverlayState: any;
  loaderNormHint: any;
  constructor(gl: WebGL2RenderingContext | null, canvas: HTMLCanvasElement, hostState?: any);
  setMaxLru(n: number): void;
  setLoaderNormHintFromBounds(bounds6: number[]): void;
  loadGlb(url: string, opts?: any): Promise<any>;
  loadCampusLineArtUrl(url: string, focusKeys?: Set<string>): Promise<any>;
  hasCampusLineArtForActive(key?: string): boolean;
  buildProceduralCampusLineArt(entry: any, focusKeys?: Set<string>): void;
  retagCampusLineArtFocusKeys(focusKeys: Set<string>): void;
  applyDeclarativeSceneSpec(sceneSpec: any, tier?: string): void;
  getActiveEntry(): any;
  getActiveBuildings(): any[];
  hasActivePipes(): boolean;
  modelPosToNorm(mx: number, my: number, mz: number): [number, number, number];
  render(
    proj: Float32Array,
    view: Float32Array,
    w: number,
    h: number,
    hoveredNodeName?: string | null,
    eyePos?: number[],
    showPipes?: boolean,
    pipeLook?: string,
    isolatedKey?: string | null,
    pipeFlowEnabled?: boolean,
    invVP?: Float32Array | null,
    envThemeKey?: string,
    envAtmosphere?: any,
    activeFloorSlice?: any,
    statusFilter?: string,
  ): void;
}
