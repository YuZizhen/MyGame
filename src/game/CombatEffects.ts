import Phaser from "phaser";

type Point = { x: number; y: number };
type Arc = { radius: number; facing: number; spread: number };
type BurstKind = "hit" | "critical" | "armor" | "boss";

const BURSTS = {
  hit: { color: 0xffad5a, count: 7, reach: 30, duration: 175 },
  critical: { color: 0xffd58a, count: 11, reach: 47, duration: 225 },
  armor: { color: 0x7fd8e6, count: 8, reach: 34, duration: 195 },
  boss: { color: 0xff8548, count: 13, reach: 69, duration: 295 },
} as const;

function transient(scene: Phaser.Scene, name: string, origin: Point): Phaser.GameObjects.Graphics {
  return scene.add.graphics().setPosition(origin.x, origin.y).setDepth(4990).setName(`combat-fx:${name}`);
}

export function showSweep(scene: Phaser.Scene, origin: Point, arc: Arc, boss = false): void {
  const stroke = transient(scene, boss ? "boss-sweep" : "sweep", origin);
  const color = boss ? 0xff8349 : 0xf4af58;
  const duration = boss ? 280 : 195;
  const start = arc.facing - arc.spread;
  const end = arc.facing + arc.spread;
  const progress = { value: 0 };
  const paint = () => {
    const front = Phaser.Math.Linear(start + 0.2, end, progress.value);
    const rear = Math.max(start, front - (boss ? 1.4 : 1.15));
    const fade = 1 - progress.value * 0.82;
    stroke.clear();
    for (let band = 0; band < 3; band += 1) {
      stroke.lineStyle((boss ? 22 : 12) - band * 3, color, (0.12 + band * 0.1) * fade);
      stroke.beginPath().arc(0, 0, arc.radius - 5 - band * 4, rear, front, false).strokePath();
    }
    stroke.lineStyle(boss ? 4 : 3, 0xffe7bc, 0.88 * fade);
    stroke.beginPath().arc(0, 0, arc.radius - 5, rear, front, false).strokePath();
  };
  paint();
  scene.tweens.add({
    targets: progress, value: 1, duration, ease: "Cubic.easeOut",
    onUpdate: paint, onComplete: () => stroke.destroy(),
  });
}

export function showImpact(scene: Phaser.Scene, origin: Point, direction: number, kind: BurstKind): void {
  const burst = transient(scene, kind, origin);
  const { color, count, reach, duration } = BURSTS[kind];
  const sparks = Array.from({ length: count }, (_, index) => {
    const angle = direction + (index / count - 0.5) * (kind === "boss" ? Math.PI * 2 : 2.8);
    return { x: Math.cos(angle), y: Math.sin(angle), speed: reach * (0.55 + (index * 23 % 11) / 20) };
  });
  const progress = { value: 0 };
  const paint = () => {
    const t = progress.value;
    const fade = 1 - t;
    burst.clear();
    burst.fillStyle(color, 0.3 * fade).fillCircle(0, 0, 10 + 14 * t);
    burst.lineStyle(kind === "critical" ? 3 : 2, color, 0.72 * fade).strokeCircle(0, 0, 5 + reach * t * 0.45);
    for (const spark of sparks) {
      const distance = 5 + spark.speed * t;
      const tail = Math.max(0, distance - 11 * fade);
      burst.lineStyle(3, color, 0.85 * fade).lineBetween(spark.x * tail, spark.y * tail, spark.x * distance, spark.y * distance);
      burst.fillStyle(0xffe8c6, fade).fillCircle(spark.x * distance, spark.y * distance, 1.6);
    }
  };
  paint();
  scene.tweens.add({
    targets: progress, value: 1, duration, ease: "Quad.easeOut",
    onUpdate: paint, onComplete: () => burst.destroy(),
  });
}

export function showShot(scene: Phaser.Scene, origin: Point, end: Point, facing: number, weaponMuzzle?: Point): void {
  const shot = transient(scene, "shot", origin);
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;
  const distance = Math.hypot(dx, dy);
  const muzzle = Math.min(22, distance * 0.5);
  const useWeaponMuzzle = weaponMuzzle
    && Math.hypot(weaponMuzzle.x - origin.x, weaponMuzzle.y - origin.y) < distance;
  const startX = useWeaponMuzzle ? weaponMuzzle.x - origin.x : Math.cos(facing) * muzzle;
  const startY = useWeaponMuzzle ? weaponMuzzle.y - origin.y : Math.sin(facing) * muzzle;
  shot.lineStyle(8, 0xdf6d2e, 0.26).lineBetween(startX, startY, dx, dy);
  shot.lineStyle(2, 0xffdda0, 0.87).lineBetween(startX, startY, dx, dy);
  shot.fillStyle(0xff9138, 0.36).fillCircle(startX, startY, 15);
  shot.fillStyle(0xffe8aa, 0.9).fillCircle(startX, startY, 6);
  scene.tweens.add({ targets: shot, alpha: 0, duration: 105, onComplete: () => shot.destroy() });
}

export function showBossShockwave(scene: Phaser.Scene, origin: Point, radius: number): void {
  const wave = transient(scene, "boss-wave", origin);
  const progress = { value: 0 };
  const paint = () => {
    const front = Phaser.Math.Linear(25, radius, progress.value);
    const fade = 1 - progress.value * 0.94;
    wave.clear();
    wave.lineStyle(20, 0xf0693c, 0.26 * fade).strokeCircle(0, 0, front);
    wave.lineStyle(4, 0xffb473, 0.85 * fade).strokeCircle(0, 0, front);
    wave.lineStyle(2, 0xffdaaa, 0.64 * fade).strokeCircle(0, 0, Math.max(4, front - 18));
  };
  paint();
  scene.tweens.add({
    targets: progress, value: 1, duration: 380, ease: "Cubic.easeOut",
    onUpdate: paint, onComplete: () => wave.destroy(),
  });
}
