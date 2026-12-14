import * as T from "three";
import { glow, node } from "./model";
import { worldZ } from "./Dungeon";
import type { BurstKind } from "../game/CombatEffects";

const colors: Record<BurstKind, number> = {
  hit: 0xffb753,
  "axe-hit": 0xff6015,
  critical: 0xff4322,
  boss: 0xff5b13,
  armor: 0x6ccfff,
  stone: 0xd9b587,
  scorch: 0xff7911,
  "arc-hit": 0xb170ff,
  "saw-hit": 0xff52ce,
  "frost-hit": 0x4ffaff,
};

// One instanced draw for the entire burst pool, even on multi-target attacks.
export function impactPool(scene: T.Scene, halo: T.Texture, unit: number) {
  const capacity = 8,
    perImpact = 38;
  const particles = node(
    scene,
    new T.InstancedMesh(
      new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({
        blending: T.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
      capacity * perImpact,
    ),
  );
  particles.frustumCulled = false;
  particles.count = 0;
  const dummy = new T.Object3D(),
    color = new T.Color(),
    white = new T.Color(1, 1, 0.93);
  const pool = Array.from({ length: capacity }, () => {
    const flash = node(scene, glow(halo, 0xffffff, 1));
    flash.visible = false;
    return { flash, x: 0, z: 0, angle: 0, age: 1, duration: 0, scale: 1, ice: false };
  });
  let next = 0;
  function burst(x: number, y: number, angle: number, kind: BurstKind) {
    const p = pool[next++ % capacity];
    p.angle = angle;
    p.x = x / unit;
    p.z = worldZ(y / unit);
    p.age = 0;
    p.scale =
      kind === "critical" || kind === "boss" ? 1.55 : kind === "axe-hit" ? 1.26 : kind === "scorch" ? 0.57 : 0.87;
    p.duration = 0.34 * p.scale + 0.08;
    p.ice = kind === "frost-hit";
    p.flash.position.set(p.x, 0.58, p.z);
    p.flash.material.color.setHex(colors[kind]);
  }
  function update(dt: number) {
    let count = 0;
    for (const p of pool) {
      const u = p.age / p.duration;
      p.flash.visible = u < 1;
      if (u >= 1) continue;
      p.age += dt;
      p.flash.scale.set(3.81 * p.scale * (1 + u), 2.03 * p.scale, 1);
      p.flash.material.opacity = 0.97 * (1 - u) ** 5;
      for (let i = 0; i < perImpact; i++) {
        const random = (i * 0.61803) % 1;
        const a = p.angle + (random - 0.5) * (i % 3 ? 2.63 : Math.PI * 2);
        const speed = (0.48 + ((i * 0.3721) % 1)) * p.scale;
        const distance = (1 - (1 - u) ** 2) * speed * 1.37;
        const height = 0.37 + u * (2.1 + random * 3.6) * p.scale - u * u * 6.7;
        if (height < 0) continue;
        dummy.position.set(p.x + Math.cos(a) * distance, height, p.z + Math.sin(a) * distance);
        dummy.rotation.set(
          Math.atan2(2.74 * (1 - u) * speed, (2.1 + random * 3.6) * p.scale - 13.4 * u),
          Math.PI / 2 - a,
          0,
          "YXZ",
        );
        const r = (p.ice ? 0.052 : 0.024) * p.scale * (1 - u);
        dummy.scale.set(r, r * (3 + random * 6), r);
        dummy.updateMatrix();
        particles.setMatrixAt(count, dummy.matrix);
        color
          .copy(p.flash.material.color)
          .lerp(white, i % 4 ? 0 : 0.86)
          .multiplyScalar(1 - u);
        particles.setColorAt(count++, color);
      }
    }
    particles.count = count;
    particles.visible = count > 0;
    if (count) {
      particles.instanceMatrix.needsUpdate = true;
      particles.instanceColor!.needsUpdate = true;
    }
  }
  return { burst, update };
}
