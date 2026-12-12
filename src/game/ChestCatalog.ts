import type { ChestType } from "./types";

export const CHEST_DETAILS = {
  common: { name: "普通藏品箱", hint: "小型藏品", accent: 0xcba369, searchMs: 1200 },
  armory: { name: "武器箱", hint: "保底弹药 · 有机会取得武器", accent: 0x7fc7e8, searchMs: 1600 },
  medical: { name: "医疗箱", hint: "保底治疗物资 · 品质不受腐化影响", accent: 0xfb827e, searchMs: 1000 },
  reliquary: { name: "高级藏品箱", hint: "高价值藏品", accent: 0xefc26e, searchMs: 2000 },
  hidden: { name: "隐藏藏品箱", hint: "隐藏的高价值藏品", accent: 0xc68ff0, searchMs: 2800 },
  boss: { name: "守门人宝库", hint: "高品质战利品 · 有机会获得赤红雕像", accent: 0xffca81, searchMs: 1800 },
} as const satisfies Record<ChestType, { name: string; hint: string; accent: number; searchMs: number }>;

// Keep the existing spawn order so offsets within each room stay fixed.
export const DUNGEON_CHESTS = [
  [0, "common"], [9, "reliquary"], [6, "armory"], [15, "armory"], [12, "medical"],
  [21, "common"], [2, "common"], [11, "hidden"], [8, "medical"], [17, "reliquary"],
  [14, "hidden"], [23, "common"], [20, "medical"], [4, "hidden"], [1, "armory"],
] as const satisfies readonly (readonly [roomId: number, type: Exclude<ChestType, "boss">])[];
