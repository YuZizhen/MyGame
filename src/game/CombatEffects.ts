import Phaser from "phaser";
import type { MeleeLook, RangedLook } from "./WeaponAppearance";

type Point = { x: number; y: number };
type Arc = { radius: number; facing: number; spread: number };
export type BurstKind = "hit" | "axe-hit" | "critical" | "armor" | "boss" | "stone" | "scorch" | "arc-hit" | "saw-hit" | "frost-hit";

const BURSTS = {
  hit: { color: 0xf7a044, core: 0xffe9ae, count: 10, reach: 42, duration: 220 },
  "axe-hit": { color: 0xf9823a, core: 0xffd69b, count: 14, reach: 61, duration: 290 },
  critical: { color: 0xff7637, core: 0xfff2b8, count: 17, reach: 75, duration: 310 },
  armor: { color: 0x64c9f0, core: 0xe1faff, count: 12, reach: 53, duration: 260 },
  boss: { color: 0xff8548, core: 0xffdda0, count: 16, reach: 80, duration: 325 },
  stone: { color: 0xb08057, core: 0xf1d4a4, count: 8, reach: 33, duration: 215 },
  scorch: { color: 0xf97026, core: 0xffe080, count: 6, reach: 30, duration: 178 },
  "arc-hit": { color: 0x9b91ff, core: 0xc8fbff, count: 10, reach: 48, duration: 234 },
  "saw-hit": { color: 0xcb71f8, core: 0xffdcad, count: 11, reach: 36, duration: 170 },
  "frost-hit": { color: 0x70bffc, core: 0xe0ffff, count: 9, reach: 46, duration: 230 },
} as const;

const SWEEPS = {
  blade: { name: "sweep", color: 0x83cadd, edge: 0xe7faff, duration: 156, glow: 12, width: 15, edgeWidth: 2, speed: 1.9 },
  axe: { name: "axe-sweep", color: 0xf58b3b, edge: 0xffdda6, duration: 285, glow: 24, width: 34, edgeWidth: 4, speed: 1.4 },
  "crystal-saw": { name: "saw-sweep", color: 0xa963ec, edge: 0xffdebc, duration: 145, glow: 18, width: 21, edgeWidth: 3, speed: 1.6 },
  boss: { name: "boss-sweep", color: 0xff5e35, edge: 0xffedc7, duration: 295, glow: 24, width: 32, edgeWidth: 4, speed: 1.55 },
} as const;

const SHOTS = {
  pistol: { name: "shot", color: 0xffbd6b, core: 0xffebc5, tip: 22, flare: 11, halo: 15, duration: 85, tracer: 2 },
  rifle: { name: "rifle-shot", color: 0xf98431, core: 0xffe5a2, tip: 43, flare: 17, halo: 23, duration: 123, tracer: 3 },
} as const;

function transient(scene: Phaser.Scene, name: string, origin: Point): Phaser.GameObjects.Graphics {
  return scene.add.graphics().setPosition(origin.x, origin.y).setDepth(4990).setName(`combat-fx:${name}`);
}

export function showSweep(scene: Phaser.Scene, origin: Point, arc: Arc, look: MeleeLook | "boss" = "blade"): void {
  const style = SWEEPS[look];
  const stroke = transient(scene, style.name, origin);
  const start = arc.facing - arc.spread;
  const end = arc.facing + arc.spread;
  const progress = { value: 0 };
  const paint = () => {
    const t = progress.value;
    const front = Phaser.Math.Linear(start + arc.spread * 0.62, end, Math.min(1, t * style.speed));
    const rear = Phaser.Math.Linear(start, end, Math.max(0, (t - 0.38) / 0.62) * 0.88);
    const fade = 1 - t;
    const radius = arc.radius - 5 + t * 4;
    stroke.clear();
    stroke.lineStyle(style.glow, style.color, 0.15 * fade);
    stroke.beginPath().arc(0, 0, radius - 2, rear, front, false).strokePath();
    stroke.fillStyle(style.color, 0.72 * fade).beginPath().arc(0, 0, radius, rear, front, false);
    for (let step = 12; step >= 0; step -= 1) {
      const along = step / 12;
      const angle = Phaser.Math.Linear(rear, front, along);
      const inner = radius - style.width * Math.sin(along * Math.PI) * (0.5 + along * 0.5);
      stroke.lineTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    }
    stroke.closePath().fillPath();
    stroke.lineStyle(style.edgeWidth, style.edge, fade);
    stroke.beginPath().arc(0, 0, radius, rear + (front - rear) * 0.16, front, false).strokePath();
    for (let spark = 0; spark < 5; spark += 1) {
      const angle = Phaser.Math.Linear(rear, front, (spark + 1) / 6);
      const distance = radius + 5 + (12 + (spark * 7) % 13) * t;
      stroke.lineStyle(2, style.color, fade * 0.8).lineBetween(
        Math.cos(angle - 0.08) * distance, Math.sin(angle - 0.08) * distance,
        Math.cos(angle) * distance, Math.sin(angle) * distance,
      );
    }
  };
  paint();
  scene.tweens.add({
    targets: progress, value: 1, duration: style.duration, ease: "Cubic.easeOut",
    onUpdate: paint, onComplete: () => stroke.destroy(),
  });
}

export function showImpact(scene: Phaser.Scene, origin: Point, direction: number, kind: BurstKind): void {
  scene.events.emit("vault:impact", origin.x, origin.y, direction, kind);
  const burst = transient(scene, kind, origin);
  const { color, core, count, reach, duration } = BURSTS[kind];
  const radial = kind === "critical" || kind === "boss";
  const heavy = kind === "axe-hit";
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
    if (radial || heavy || kind === "arc-hit" || kind === "frost-hit") {
      for (let i = 0; i < 6; i++) {
        const a = direction + i * Math.PI / 3;
        const length = reach * (i % 3 ? 0.76 : 1.63) * (1 - t * 0.5);
        const x = Math.cos(a), y = Math.sin(a);
        burst.fillStyle(core, 0.89 * flash).fillTriangle(-y * 5, x * 5, x * length, y * length, y * 5, -x * 5);
      }
    }
    burst.fillStyle(color, 0.24 * flash).fillCircle(0, 0, reach * 0.51);
    burst.fillStyle(core, 0.91 * flash).fillCircle(0, 0, radial ? 12 : 7);
    if (radial || heavy || kind === "armor") {
      const radius = 7 + reach * t * 0.62;
      burst.lineStyle(7, color, 0.18 * fade).strokeCircle(0, 0, radius);
      burst.lineStyle(2, core, 0.86 * fade).strokeCircle(0, 0, radius);
      if (radial) burst.lineStyle(2, color, 0.55 * fade).strokeCircle(0, 0, radius * 0.68);
      if (heavy) burst.fillStyle(color, 0.20 * fade).fillEllipse(0, 6, radius * 2.5, radius * 0.85);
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

export function showShot(scene: Phaser.Scene, origin: Point, end: Point, facing: number, look: keyof typeof SHOTS & RangedLook, weaponMuzzle?: Point): void {
  const style = SHOTS[look];
  const shot = transient(scene, style.name, origin);
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;
  const distance = Math.hypot(dx, dy);
  const muzzle = Math.min(22, distance * 0.5);
  const useWeaponMuzzle = weaponMuzzle
    && Math.hypot(weaponMuzzle.x - origin.x, weaponMuzzle.y - origin.y) < distance;
  const startX = useWeaponMuzzle ? weaponMuzzle.x - origin.x : Math.cos(facing) * muzzle;
  const startY = useWeaponMuzzle ? weaponMuzzle.y - origin.y : Math.sin(facing) * muzzle;
  shot.lineStyle(style.tracer * 3, style.color, 0.26).lineBetween(startX, startY, dx, dy);
  shot.lineStyle(style.tracer, style.core, 0.87).lineBetween(startX, startY, dx, dy);
  shot.fillStyle(style.color, 0.29).fillCircle(startX, startY, style.halo);
  const muzzlePoints = Array.from({ length: 10 }, (_, index) => {
    const angle = facing + index * Math.PI / 5;
    const radius = index === 0 ? style.tip : index % 2 === 0 ? style.flare : 4;
    return { x: startX + Math.cos(angle) * radius, y: startY + Math.sin(angle) * radius };
  });
  shot.fillStyle(style.color, 0.9).fillPoints(muzzlePoints, true);
  shot.fillStyle(style.core, 0.96).fillCircle(startX, startY, style.tracer * 2.5);
  scene.tweens.add({ targets: shot, alpha: 0, duration: style.duration, onComplete: () => shot.destroy() });
  if (look === "rifle") {
    const smoke = scene.add.ellipse(origin.x + startX, origin.y + startY, 22, 12, 0xa4927a, 0.28)
      .setDepth(4989).setRotation(facing).setName("combat-fx:rifle-smoke");
    scene.tweens.add({ targets: smoke, x: smoke.x + Math.cos(facing) * 15, y: smoke.y + Math.sin(facing) * 15,
      scaleX: 1.9, scaleY: 1.65, alpha: 0, duration: 340, onComplete: () => smoke.destroy() });
  }
}

export function showFlameCone(scene: Phaser.Scene, origin: Point, ends: readonly Point[]): void {
  const flames = transient(scene, "ember-cone", origin);
  const progress = { value: 0 };
  const paint = () => {
    const t = progress.value;
    const fade = 1 - t;
    flames.clear();
    const rays = ends.map((end, index) => {
      const flicker = 0.69 + Math.sin(index * 2.7 + t * 10) * 0.14 + 0.16 * t;
      return { x: (end.x - origin.x) * flicker, y: (end.y - origin.y) * flicker };
    });
    flames.fillStyle(0xe4471a, 0.36 * fade).fillPoints([{ x: 0, y: 0 }, ...rays], true);
    for (const [index, ray] of rays.entries()) {
      const head = 0.72 + 0.25 * t;
      const trail = 0.10 + 0.47 * t;
      flames.lineStyle(16 - index % 3 * 3, 0xf76524, 0.48 * fade)
        .lineBetween(ray.x * trail, ray.y * trail, ray.x * head, ray.y * head);
      flames.lineStyle(6 - index % 3, 0xffbf4f, 0.82 * fade)
        .lineBetween(ray.x * trail, ray.y * trail, ray.x * head * 0.84, ray.y * head * 0.84);
      flames.fillStyle(0xffe794, 0.86 * fade).fillCircle(ray.x * head, ray.y * head, 2.5);
    }
  };
  paint();
  scene.tweens.add({ targets: progress, value: 1, duration: 195, onUpdate: paint, onComplete: () => flames.destroy() });
}

export function showArcBolt(scene: Phaser.Scene, start: Point, end: Point, chain = false): void {
  const bolt = transient(scene, "arc-bolt", start);
  const x = end.x - start.x;
  const y = end.y - start.y;
  const angle = Math.atan2(y, x);
  const divisions = Math.max(2, Math.ceil(Math.hypot(x, y) / 35));
  const points = Array.from({ length: divisions + 1 }, (_, index) => {
    const along = index / divisions;
    const jitter = index === 0 || index === divisions ? 0 : (index % 2 ? 1 : -1) * (3 + index * 17 % 9);
    return { x: x * along - Math.sin(angle) * jitter, y: y * along + Math.cos(angle) * jitter };
  });
  bolt.lineStyle(chain ? 10 : 16, 0x7962f1, 0.25).strokePoints(points);
  bolt.lineStyle(chain ? 3 : 5, 0x98a9ff, 0.87).strokePoints(points);
  bolt.lineStyle(2, 0xd8ffff, 1).strokePoints(points);
  bolt.fillStyle(0xd4fdff, 0.88).fillCircle(0, 0, chain ? 4 : 8);
  scene.tweens.add({ targets: bolt, alpha: 0, duration: chain ? 195 : 150, onComplete: () => bolt.destroy() });
}

export function createFlyingCrystal(scene: Phaser.Scene, start: Point, facing: number): Phaser.GameObjects.Graphics {
  const shard = transient(scene, "flying-crystal", start).setRotation(facing);
  shard.fillStyle(0x63aaf4, 0.24).fillEllipse(-4, 0, 55, 15);
  shard.fillStyle(0x8ac5ff, 0.52).fillTriangle(-33, 0, -2, -6, -2, 6);
  shard.fillStyle(0x83daf4, 0.94).fillPoints([{ x: -9, y: 0 }, { x: -1, y: -8 }, { x: 13, y: 0 }, { x: -1, y: 7 }], true);
  shard.fillStyle(0xe6ffff, 1).fillTriangle(-5, 0, -1, -7, 12, 0);
  return shard;
}

export function showFreezeBurst(scene: Phaser.Scene, origin: Point, duration: number): void {
  const ice = transient(scene, "freeze-burst", origin);
  ice.fillStyle(0x94cfff, 0.23).fillEllipse(0, 9, 61, 28);
  ice.lineStyle(2, 0xccedff, 0.89).strokeEllipse(0, 9, 62, 28);
  ice.fillStyle(0x9edafa, 0.88);
  for (const [x, y, width, height] of [[-24, 13, 8, 20], [18, 14, 10, 28], [-5, 21, 12, 17]]) {
    ice.fillTriangle(x - width / 2, y, x + width / 2, y, x, y - height);
  }
  scene.tweens.add({ targets: ice, alpha: 0, duration, onComplete: () => ice.destroy() });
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
