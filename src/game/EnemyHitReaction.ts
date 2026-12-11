import type { ActorHitPose } from "./VaultArtwork";

type ReactionKind = "stumble" | "flinch" | "brace" | "boss";

const REACTIONS = {
  stumble: { duration: 260, offset: 6, tilt: 0.29, squash: 0.12 },
  flinch: { duration: 125, offset: 3, tilt: 0.12, squash: 0.055 },
  brace: { duration: 115, offset: 2, tilt: 0.068, squash: 0.045 },
  boss: { duration: 105, offset: 1, tilt: 0.028, squash: 0.021 },
} as const;

export const AXE_STUMBLE_MS = REACTIONS.stumble.duration;
export const AXE_STUMBLE_RECOVERY_MS = 690;
const PUSH_MS = 175;
const PUSH_SPEED = 290;

export interface EnemyHitReaction {
  kind: ReactionKind;
  startedAt: number;
  direction: number;
}

export function stumbleSpeed(elapsed: number): number {
  return PUSH_SPEED * Math.max(0, 1 - Math.max(0, elapsed) / PUSH_MS);
}

export function enemyHitPose(reaction: EnemyHitReaction | undefined, time: number, facing: number): ActorHitPose | undefined {
  if (!reaction) return undefined;
  const { kind, startedAt, direction } = reaction;
  const { duration, offset, tilt, squash } = REACTIONS[kind];
  const progress = Math.max(0, (time - startedAt) / duration);
  if (progress >= 1) return undefined;
  const strength = (1 - progress) ** 2;
  const side = Math.sin(direction - facing) < -0.15 ? -1 : 1;
  const sway = kind === "stumble" ? Math.cos(progress * Math.PI * 1.7) : 1;
  return {
    x: Math.cos(direction) * offset * strength,
    y: Math.sin(direction) * offset * strength,
    rotation: side * tilt * strength * sway,
    scaleX: 1 - squash * strength,
    scaleY: 1 + squash * strength * 0.5,
  };
}
