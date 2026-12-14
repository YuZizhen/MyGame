import Phaser from "phaser";
import { prepareHunterMovement } from "./HunterMovement";

export const VAULT_ART = {
  actors: "vault-actor-art",
  gatekeeper: "vault-gatekeeper-art",
  materials: "vault-material-art",
  entrance: "vault-entrance-art",
} as const;

const ACTOR_FRAMES = [
  { key: "player", width: 82, height: 72, column: 0, row: 0 },
  { key: "scavenger", width: 56, height: 52, column: 1, row: 0 },
  { key: "stalker", width: 64, height: 58, column: 0, row: 1 },
  { key: "brute", width: 80, height: 78, column: 1, row: 1 },
] as const;

function sourceImage(scene: Phaser.Scene, key: string): HTMLImageElement | undefined {
  if (!scene.textures.exists(key)) return undefined;
  const source = scene.textures.get(key).getSourceImage();
  return source instanceof HTMLImageElement ? source : undefined;
}

export function prepareVaultArtwork(scene: Phaser.Scene): void {
  const atlas = sourceImage(scene, VAULT_ART.actors);
  if (atlas) {
    // Both upper poses end well above the brute's shoulder, which reaches the atlas midpoint.
    const splitY = Math.floor(atlas.height * 0.48);
    for (const frame of ACTOR_FRAMES) {
      drawCutout(
        scene,
        `${frame.key}-artwork`,
        frame.width * 2,
        frame.height * 2,
        atlas,
        (frame.column * atlas.width) / 2,
        frame.row ? splitY : 0,
        atlas.width / 2,
        frame.row ? atlas.height - splitY : splitY,
      );
    }
  }
  const boss = sourceImage(scene, VAULT_ART.gatekeeper);
  if (boss) drawCutout(scene, "boss-artwork", 320, 320, boss, 0, 0, boss.width, boss.height, true);
}

function drawCutout(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  source: HTMLImageElement,
  x: number,
  y: number,
  frameWidth: number,
  frameHeight: number,
  mirror = false,
  finish?: (output: CanvasRenderingContext2D) => void,
): void {
  if (scene.textures.exists(key)) return;
  const frame = document.createElement("canvas");
  frame.width = Math.floor(frameWidth);
  frame.height = Math.floor(frameHeight);
  const context = frame.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.drawImage(source, x, y, frameWidth, frameHeight, 0, 0, frame.width, frame.height);
  const { data } = context.getImageData(0, 0, frame.width, frame.height);
  let left = frame.width;
  let right = -1;
  let top = frame.height;
  let bottom = -1;
  for (let py = 0; py < frame.height; py += 1) {
    for (let px = 0; px < frame.width; px += 1) {
      if (data[(py * frame.width + px) * 4 + 3] < 28) continue;
      left = Math.min(left, px);
      right = Math.max(right, px);
      top = Math.min(top, py);
      bottom = Math.max(bottom, py);
    }
  }
  if (right < left || bottom < top) return;
  const trimWidth = right - left + 1;
  const trimHeight = bottom - top + 1;
  const scale = Math.min((width - 4) / trimWidth, (height - 4) / trimHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const output = canvas.getContext("2d");
  if (!output) return;
  const drawnWidth = trimWidth * scale;
  const drawnHeight = trimHeight * scale;
  const leftPadding = (width - drawnWidth) / 2;
  const topPadding = (height - drawnHeight) / 2;
  output.imageSmoothingQuality = "high";
  if (mirror) {
    output.translate(width, 0);
    output.scale(-1, 1);
  }
  output.drawImage(frame, left, top, trimWidth, trimHeight, leftPadding, topPadding, drawnWidth, drawnHeight);
  finish?.(output);
  scene.textures.addCanvas(key, canvas);
  if (key === "player-artwork") {
    prepareHunterMovement(scene, canvas, scale, leftPadding - left * scale, topPadding - top * scale);
  }
}

export interface ActorHitPose {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
}

export function attachActorArtwork(
  scene: Phaser.Scene,
  sprite: Phaser.Physics.Arcade.Sprite,
  hitPose?: () => ActorHitPose | undefined,
): void {
  const key = `${sprite.texture.key}-artwork`;
  if (!scene.textures.exists(key)) return;
  // Keep the existing physics sprite and its dimensions. Only the render image uses the larger texture.
  sprite.cameraFilter = 0x7fffffff;
  const artwork = scene.add.image(sprite.x, sprite.y, key).setName(key);
  const shadow = scene.add
    .image(sprite.x, sprite.y, "vault-contact-shade")
    .setDisplaySize(sprite.displayWidth * 1.45, sprite.displayHeight * 0.85);
  const sync = (): void => {
    const hit = hitPose?.();
    shadow
      .setPosition(sprite.x + 6, sprite.y + sprite.displayHeight * 0.19)
      .setVisible(sprite.visible)
      .setAlpha(sprite.alpha * 0.96);
    if (shadow.depth !== sprite.depth - 1) shadow.setDepth(sprite.depth - 1);
    artwork
      .setVisible(sprite.visible)
      .setPosition(sprite.x + (hit?.x ?? 0), sprite.y + (hit?.y ?? 0))
      .setRotation(sprite.rotation + (hit?.rotation ?? 0))
      .setAlpha(sprite.alpha)
      .setDisplaySize(sprite.displayWidth * (hit?.scaleX ?? 1), sprite.displayHeight * (hit?.scaleY ?? 1));
    if (artwork.depth !== sprite.depth) artwork.setDepth(sprite.depth);
    if (artwork.tintTopLeft !== sprite.tintTopLeft) artwork.setTint(sprite.tintTopLeft);
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, sync);
  sprite.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, sync);
    artwork.destroy();
    shadow.destroy();
  });
  sync();
}

// Bend the repeating lava veins in both axes. A full period wraps seamlessly,
// and the displacement is baked once instead of running a per-frame shader.
export function lavaSwatch(source: HTMLImageElement, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const half = size / 2;
  ctx.drawImage(source, source.width / 2, 0, source.width / 2, source.height / 2, 0, 0, half, half);
  const sample = new Uint32Array(ctx.getImageData(0, 0, half, half).data.buffer);
  const image = ctx.createImageData(size, size);
  const output = new Uint32Array(image.data.buffer);
  const offsets = Array.from({ length: size }, (_, i) => {
    const t = (i * 2 * Math.PI) / size;
    return Math.round(66 * Math.sin(t) + 27 * Math.cos(3 * t) + 8 * Math.sin(7 * t));
  });
  const mirror = (v: number) => (v < half ? v : size - 1 - v);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + size + offsets[y]) % size;
      const v = (y + size - offsets[u]) % size;
      output[y * size + x] = sample[mirror(v) * half + mirror(u)];
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
