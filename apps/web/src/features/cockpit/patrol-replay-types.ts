import type { Phase } from "./AiActivity";
import type { PatrolItem } from "./patrol-matching";

/** 运行态巡检回放的只读视图状态。 */
export interface PatrolReplayState {
  phase: Phase | null;
  items: PatrolItem[];
  step: number;
  note: string;
  loaded: boolean;
  finished?: "playback";
}
