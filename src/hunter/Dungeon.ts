import * as T from "three";
import type { DungeonData } from "../game/types";
import { fireSheet } from "./Surfaces";
import { lavaSwatch } from "../game/VaultArtwork";
import { sealMap } from "./Rites";
import { band, glow, mesh, node, weld } from "./model";

export const PITCH = 0.8;
export const worldZ = (y: number) => y / PITCH;

// The ground is stretched in depth by the inverse projection, so each walkable
// tile still occupies exactly one Phaser tile on both screen axes.
export function dungeonStage(
  scene: T.Scene,
  dungeon: DungeonData,
  image: HTMLImageElement,
  torches: { x: number; y: number }[],
  halo: T.Texture,
) {
  const { width, height, tiles } = dungeon;
  function swatch(col: number, row: number) {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    c.getContext("2d")!.drawImage(image, col * 512, row * 512, 512, 512, 0, 0, 512, 512);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping;
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const stone = swatch(0, 0),
    basalt = swatch(0, 1),
    lava = new T.CanvasTexture(lavaSwatch(image, 1024));
  lava.colorSpace = T.SRGBColorSpace;
  lava.wrapS = lava.wrapT = T.RepeatWrapping;
  lava.repeat.set(width / 14, height / 14);
  const rock = new T.MeshStandardMaterial({
    map: basalt,
    roughness: 0.79,
    color: 0x94847b,
    bumpMap: basalt,
    bumpScale: 0.05,
  });
  const floor = new T.MeshStandardMaterial({
    map: stone,
    color: 0xb7c4d2,
    roughness: 0.81,
    bumpMap: stone,
    bumpScale: 0.03,
  });
  const side = new T.MeshStandardMaterial({ map: basalt, color: 0xbba290, emissive: 0x340900 });
  const iron = new T.MeshStandardMaterial({ color: 0x302b31, metalness: 0.55 });
  const brass = new T.MeshStandardMaterial({ color: 0xb47943, roughness: 0.43, metalness: 0.62 });
  const molten = new T.MeshBasicMaterial({ map: lava, color: new T.Color(3, 1.2, 0.83), toneMapped: false });
  const sea = mesh(
    scene,
    new T.PlaneGeometry(width, worldZ(height)),
    molten,
    width / 2,
    -0.94,
    worldZ(height / 2),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.castShadow = false;
  const flame = fireSheet(0.65);
  const chunks = new Map<number, T.Group>();
  function chunk(x: number, y: number) {
    const id = Math.floor(y / 8) * width + Math.floor(x / 8);
    if (!chunks.has(id))
      chunks.set(id, node(scene, new T.Group(), Math.floor(x / 8) * 8, 0, worldZ(Math.floor(y / 8) * 8)));
    return chunks.get(id)!;
  }
  const block = new T.DodecahedronGeometry(1, 0);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const tile = tiles[y * width + x];
      if (!tile) continue;
      const p = chunk(x, y),
        x0 = x - p.position.x,
        z0 = worldZ(y) - p.position.z;
      const hash = x * 67 + y * 37;
      if (tile === 3 || tile === 4) {
        if (tile === 3) mesh(p, new T.BoxGeometry(1, 0.13, worldZ(1)), iron, x0 + 0.5, -0.81, z0 + worldZ(0.5));
        else node(p, glow(halo, 0xff5208, 3), x0 + 0.5, -0.1, z0 + worldZ(0.5));
        continue;
      }
      const slab = new T.PlaneGeometry(1, worldZ(1));
      const uv = slab.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i)) / 7, (y + 1 - uv.getY(i)) / 7);
      mesh(p, slab, floor, x0 + 0.5, 0, z0 + worldZ(0.5)).rotation.x = -Math.PI / 2;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const neighbor = tiles[(y + dy) * width + x + dx];
        if (neighbor === 1 || neighbor === 2) continue;
        const cx = x0 + 0.5 + dx * 0.49,
          cz = z0 + worldZ(0.5 + dy * 0.49);
        mesh(p, new T.BoxGeometry(dx ? 0.102 : 1.02, 1.12, dx ? worldZ(1.02) : 0.102), side, cx, -0.54, cz);
        const lip = mesh(
          p,
          new T.BoxGeometry(dx ? 0.13 : 1.01, 0.092, dx ? worldZ(1.01) : 0.14),
          rock,
          cx,
          0.011,
          cz,
        );
        lip.rotation.y = 0.025 * Math.sin(hash);
        const v = Math.cos(hash * 1.76);
        const rubble = mesh(p, block.clone(), side, cx + dx * 0.047, -0.64 + 0.16 * v, cz + dy * 0.047);
        rubble.scale.set(0.61 + 0.09 * v, 0.51 + 0.11 * Math.cos(hash), 0.76 - 0.071 * v);
        rubble.rotation.set(0.12 * v, hash * 0.94, 0.29 * v);
      }
      if (tile === 2) {
        for (let i = 0; i < 4; i++) {
          const h = 0.36 + 0.21 * (1 + Math.sin(hash + i * 7));
          const shard = mesh(
            p,
            block.clone(),
            rock,
            x0 + 0.26 + 0.48 * (i % 2),
            h * 0.47,
            z0 + 0.34 + 0.58 * Math.floor(i / 2),
          );
          shard.scale.set(0.43, h, 0.51);
          shard.rotation.set(0.21 * Math.sin(i), hash + i, 0.23 * Math.cos(hash));
        }
      }
    }
  block.dispose();
  for (const { x, y } of torches) {
    const p = chunk(x, y);
    const lamp = node(p, new T.Group(), x - p.position.x, 0, worldZ(y) - p.position.z);
    band(lamp, rock, 0.11, 0.19, 0.28, 0.24, 1, 8);
    band(lamp, iron, 0.62, 0.096, 0.132, 0.93, 1, 8);
    for (const h of [0.34, 0.97, 1.28])
      band(lamp, brass, h, h > 1 ? 0.29 : 0.15, h > 1 ? 0.28 : 0.15, 0.056, 1, 8);
    band(lamp, iron, 1.17, 0.29, 0.1, 0.22, 1, 8);
    mesh(lamp, new T.PlaneGeometry(0.85, 1.23), flame, 0, 2.02, 0.047);
    const aura = node(lamp, glow(halo, 0xff660a, 1.8), 0, 1.83, 0.16);
    aura.material.opacity = 0.46;
    const light = node(lamp, glow(halo, 0xff7317, 3.4), 0, 0.14, 0);
    light.material.opacity = 0.24;
    weld(lamp);
  }
  const seal = sealMap();
  for (const room of [dungeon.startRoom, dungeon.bossRoom]) {
    const p = chunk(room.centerX, room.centerY);
    const x = room.centerX + 0.5 - p.position.x,
      z = worldZ(room.centerY + 0.5) - p.position.z;
    const radius = room.isStart ? 3.15 : 4.08;
    mesh(p, new T.CylinderGeometry(radius, radius + 0.09, 0.089, 64), rock, x, 0.006, z);
    const glyph = mesh(
      p,
      new T.PlaneGeometry(radius * 2.12, radius * 2.12),
      new T.MeshBasicMaterial({
        map: seal,
        transparent: true,
        opacity: 0.43,
        depthWrite: false,
        color: room.isStart ? 0xffba55 : 0xf47539,
        blending: T.AdditiveBlending,
      }),
      x,
      0.057,
      z,
    );
    glyph.rotation.x = -Math.PI / 2;
    mesh(p, new T.RingGeometry(radius - 0.09, radius, 96), brass, x, 0.055, z).rotation.x = -Math.PI / 2;
  }
  for (const p of chunks.values()) weld(p);
  const lamps = [0, 1, 2].map(() => node(scene, new T.PointLight(0xff701b, 0, 5.8)));
  const key = node(scene, new T.DirectionalLight(0xffdfb6, 2.65));
  scene.add(key.target);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 52 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.025;
  key.shadow.bias = -0.00025;
  node(scene, new T.DirectionalLight(0x82cfff, 2.47), -5, 3, -4);
  scene.add(new T.HemisphereLight(0xc6deff, 0xff7142, 1.02));
  const update = (cx: number, cy: number, w: number, h: number, t: number) => {
    for (const p of chunks.values())
      p.visible =
        Math.abs(p.position.x + 4 - cx) < w / 2 + 6 && Math.abs(p.position.z * PITCH + 4 - cy) < h / 2 + 7;
    key.position.set(cx + 6, 16, worldZ(cy) + 7);
    key.target.position.set(cx, 0, worldZ(cy));
    flame.uniforms.clock.value = t;
    const nearest = torches.filter((p) => Math.abs(p.x - cx) < w / 2 + 3 && Math.abs(p.y - cy) < h / 2 + 3);
    const dist = (p: { x: number; y: number }) => (p.x - cx) ** 2 + (p.y - cy) ** 2;
    nearest.sort((a, b) => dist(a) - dist(b));
    lamps.forEach((l, i) => {
      const p = nearest[i];
      // Keep the light below the brass lip so its top doesn't blow out to white.
      if (p) l.position.set(p.x, 0.94, worldZ(p.y));
      l.intensity = p ? 10 + 1.2 * Math.sin(8 * t + i) : 0;
    });
  };
  return { update, basalt };
}
