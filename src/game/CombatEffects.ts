import Phaser from "phaser";

type Point = { x: number; y: number };
type Arc = { radius: number; facing: number; spread: number };
type BurstKind = "hit" | "critical" | "armor" | "boss" | "stone";

const BURSTS = {
  hit: { color: 0xf7a044, core: 0xffe9ae, count: 10, reach: 42, duration: 220 },
  critical: { color: 0xff7637, core: 0xfff2b8, count: 17, reach: 75, duration: 310 },
  armor: { color: 0x64c9f0, core: 0xe1faff, count: 12, reach: 53, duration: 260 },
  boss: { color: 0xff8548, core: 0xffdda0, count: 16, reach: 80, duration: 325 },
  stone: { color: 0xb08057, core: 0xf1d4a4, count: 8, reach: 33, duration: 215 },
} as const;

function transient(scene: Phaser.Scene, name: string, origin: Point): Phaser.GameObjects.Graphics {
  return scene.add.graphics().setPosition(origin.x, origin.y).setDepth(4990).setName(`combat-fx:${name}`);
}

export function showSweep(scene: Phaser.Scene, origin: Point, arc: Arc, boss = false): void {
  const stroke = transient(scene, boss ? "boss-sweep" : "sweep", origin);
  const color = boss ? 0xff5e35 : 0xf7a242;
  const duration = boss ? 295 : 210;
  const start = arc.facing - arc.spread;
  const end = arc.facing + arc.spread;
  const progress = { value: 0 };
  const paint = () => {
    const t = progress.value;
    const front = Phaser.Math.Linear(start + arc.spread * 0.62, end, Math.min(1, t * 1.55));
    const rear = Phaser.Math.Linear(start, end, Math.max(0, (t - 0.38) / 0.62) * 0.88);
    const fade = 1 - t;
    const radius = arc.radius - 5 + t * 4;
    stroke.clear();
    stroke.lineStyle(boss ? 24 : 18, color, 0.15 * fade);
    stroke.beginPath().arc(0, 0, radius - 2, rear, front, false).strokePath();
    stroke.fillStyle(color, 0.72 * fade).beginPath().arc(0, 0, radius, rear, front, false);
    for (let step = 12; step >= 0; step -= 1) {
      const along = step / 12;
      const angle = Phaser.Math.Linear(rear, front, along);
      const inner = radius - (boss ? 32 : 24) * Math.sin(along * Math.PI) * (0.5 + along * 0.5);
      stroke.lineTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    }
    stroke.closePath().fillPath();
    stroke.lineStyle(boss ? 4 : 3, 0xffedc7, fade);
    stroke.beginPath().arc(0, 0, radius, rear + (front - rear) * 0.16, front, false).strokePath();
    for (let spark = 0; spark < 5; spark += 1) {
      const angle = Phaser.Math.Linear(rear, front, (spark + 1) / 6);
      const distance = radius + 5 + (12 + (spark * 7) % 13) * t;
      stroke.lineStyle(2, color, fade * 0.8).lineBetween(
        Math.cos(angle - 0.08) * distance, Math.sin(angle - 0.08) * distance,
        Math.cos(angle) * distance, Math.sin(angle) * distance,
      );
    }
  };
  paint();
  scene.tweens.add({
    targets: progress, value: 1, duration, ease: "Cubic.easeOut",
    onUpdate: paint, onComplete: () => stroke.destroy(),
  });
}

export function showImpact(scene: Phaser.Scene, origin: Point, direction: number, kind: BurstKind): void {
  const burst = transient(scene, kind, origin);
  const { color, core, count, reach, duration } = BURSTS[kind];
  const radial = kind === "critical" || kind === "boss";
  const sparks = Array.from({ length: count }, (_, index) => {
    const angle = direction + (index / count - 0.5) * (radial ? Math.PI * 2 : 2.45);
    return { x: Math.cos(angle), y: Math.sin(angle), speed: reach * (0.55 + (index * 23 % 11) / 20) };
  });
  const progress = { value: 0 };
  const paint = () => {
    const t = progress.value;
    const fade = 1 - t;
    burst.clear();
    const flash = fade ** 3;
    burst.fillStyle(color, 0.24 * flash).fillCircle(0, 0, reach * 0.51);
    burst.fillStyle(core, 0.91 * flash).fillCircle(0, 0, radial ? 12 : 7);
    if (radial || kind === "armor") {
      const radius = 7 + reach * t * 0.62;
      burst.lineStyle(7, color, 0.18 * fade).strokeCircle(0, 0, radius);
      burst.lineStyle(2, core, 0.86 * fade).strokeCircle(0, 0, radius);
      if (radial) burst.lineStyle(2, color, 0.55 * fade).strokeCircle(0, 0, radius * 0.68);
    }
    for (const spark of sparks) {
      const distance = 5 + spark.speed * t;
      const tail = Math.max(0, distance - (radial ? 29 : 19) * fade);
      burst.lineStyle(radial ? 5 : 4, color, 0.53 * fade).lineBetween(spark.x * tail, spark.y * tail, spark.x * distance, spark.y * distance);
      burst.lineStyle(1.5, core, fade).lineBetween(spark.x * (tail + distance) / 2, spark.y * (tail + distance) / 2, spark.x * distance, spark.y * distance);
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
  shot.fillStyle(0xff9138, 0.29).fillCircle(startX, startY, 22);
  const muzzlePoints = Array.from({ length: 10 }, (_, index) => {
    const angle = facing + index * Math.PI / 5;
    const radius = index === 0 ? 29 : index % 2 === 0 ? 13 : 4;
    return { x: startX + Math.cos(angle) * radius, y: startY + Math.sin(angle) * radius };
  });
  shot.fillStyle(0xff9b43, 0.9).fillPoints(muzzlePoints, true);
  shot.fillStyle(0xfff0bd, 0.96).fillCircle(startX, startY, 6);
  scene.tweens.add({ targets: shot, alpha: 0, duration: 115, onComplete: () => shot.destroy() });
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
