import Phaser from "phaser";
import { prepareHunterMovement } from "./HunterMovement";
import type { DungeonData } from "./types";

export const VAULT_ART = {
  actors: "vault-actor-art",
  gatekeeper: "vault-gatekeeper-art",
  materials: "vault-material-art",
  scenery: "vault-scenery-art",
  caveProps: "vault-cave-props",
  entrance: "vault-entrance-art",
} as const;

const ACTOR_FRAMES = [
  { key: "player", width: 82, height: 72, column: 0, row: 0 },
  { key: "scavenger", width: 56, height: 52, column: 1, row: 0 },
  { key: "stalker", width: 64, height: 58, column: 0, row: 1 },
  { key: "brute", width: 80, height: 78, column: 1, row: 1 },
] as const;

export const SCENERY_TEXTURES = {
  seal: "vault-bronze-seal",
  column: "vault-cave-column",
  boulders: "vault-fallen-boulders",
  torchBase: "vault-torch-base",
  torchFlame: "vault-torch-flame",
  hotRubble: "vault-hot-rubble",
} as const;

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
      drawCutout(scene, `${frame.key}-artwork`, frame.width * 2, frame.height * 2, atlas,
        frame.column * atlas.width / 2, frame.row ? splitY : 0, atlas.width / 2,
        frame.row ? atlas.height - splitY : splitY);
    }
  }
  const boss = sourceImage(scene, VAULT_ART.gatekeeper);
  if (boss) drawCutout(scene, "boss-artwork", 320, 320, boss, 0, 0, boss.width, boss.height, true);

  const scenery = sourceImage(scene, VAULT_ART.scenery);
  if (scenery) drawCutout(scene, SCENERY_TEXTURES.seal, 448, 448, scenery,
    scenery.width / 2, scenery.height / 2, scenery.width / 2, scenery.height / 2);

  const cave = sourceImage(scene, VAULT_ART.caveProps);
  if (!cave) return;
  const materials = sourceImage(scene, VAULT_ART.materials);
  // These rectangles separate the fire from its brazier and keep the rock bases intact.
  const frames = [
    { key: SCENERY_TEXTURES.column, source: [104, 0, 450, 613], size: [340, 480], stone: true },
    { key: SCENERY_TEXTURES.boulders, source: [624, 60, 574, 553], size: [340, 330], stone: true },
    { key: SCENERY_TEXTURES.torchBase, source: [216, 801, 204, 437], size: [114, 254], stone: false },
    { key: SCENERY_TEXTURES.torchFlame, source: [251, 617, 139, 189], size: [91, 125], stone: false },
    { key: SCENERY_TEXTURES.hotRubble, source: [610, 744, 585, 419], size: [340, 237], stone: true },
  ] as const;
  for (const { key, source: [x, y, width, height], size: [outWidth, outHeight], stone } of frames) {
    const finish = stone && materials ? (output: CanvasRenderingContext2D) => blendCaveStone(output, materials) : undefined;
    drawCutout(scene, key, outWidth, outHeight, cave, x, y, width, height, false, finish);
  }
  if (!scene.textures.exists(SCENERY_TEXTURES.column)) return;
  const column = scene.textures.get(SCENERY_TEXTURES.column).getSourceImage();
  if (!(column instanceof HTMLCanvasElement)) return;
  const crownKey = `${SCENERY_TEXTURES.column}-crown`;
  if (scene.textures.exists(crownKey)) return;
  const crown = scene.textures.createCanvas(crownKey, 340, 480);
  if (!crown) return;
  crown.context.drawImage(column, 0, 0);
  const darkness = crown.context.createLinearGradient(0, 0, 0, 480);
  darkness.addColorStop(0, "rgba(0,0,0,0)");
  darkness.addColorStop(0.23, "rgba(0,0,0,1)");
  darkness.addColorStop(0.64, "rgba(0,0,0,1)");
  darkness.addColorStop(0.86, "rgba(0,0,0,0)");
  crown.context.globalCompositeOperation = "destination-in";
  crown.context.fillStyle = darkness;
  crown.context.fillRect(0, 0, 340, 480);
  crown.context.globalCompositeOperation = "source-over";
  crown.refresh();

  const foot = scene.textures.createCanvas(`${SCENERY_TEXTURES.column}-foot`, 340, 480);
  if (!foot) return;
  foot.context.drawImage(column, 0, 0);
  const blend = foot.context.createLinearGradient(0, 0, 0, 480);
  blend.addColorStop(0.65, "rgba(0,0,0,0)");
  blend.addColorStop(0.85, "rgba(0,0,0,1)");
  foot.context.globalCompositeOperation = "destination-in";
  foot.context.fillStyle = blend;
  foot.context.fillRect(0, 0, 340, 480);
  foot.context.globalCompositeOperation = "source-over";
  foot.refresh();
}

function blendCaveStone(output: CanvasRenderingContext2D, materials: HTMLImageElement): void {
  const { width, height } = output.canvas;
  const sample = document.createElement("canvas");
  sample.width = width;
  sample.height = height;
  const stone = sample.getContext("2d");
  if (!stone) return;
  stone.drawImage(materials, 0, materials.height / 2, materials.width / 2, materials.height / 2, 0, 0, width, height);
  const quarry = stone.getImageData(0, 0, width, height).data;
  const sprite = output.getImageData(0, 0, width, height);
  const rock = sprite.data;

  // Keep the original facets and alpha, bringing in the wall material's grain and color.
  for (let pixel = 0; pixel < rock.length; pixel += 4) {
    if (rock[pixel + 3] === 0) continue;
    const red = rock[pixel];
    const green = rock[pixel + 1];
    const blue = rock[pixel + 2];
    const luma = red * 0.22 + green * 0.66 + blue * 0.12;
    const heat = Phaser.Math.Clamp((red - blue - 19) / 62, 0, 1);
    const surface = luma - Math.max(0, luma - 38) * 0.40 + (quarry[pixel + 1] - 42) * 0.21;
    const x = (pixel / 4) % width;
    const y = Math.floor(pixel / 4 / width);
    const footMix = Math.max(0, (y / height - 0.73) / 0.27);
    const reflectedLight = (1 - x / width) * footMix * 7;
    const neutral = surface * (1 - footMix * 0.19);
    const moss = (quarry[pixel + 1] - quarry[pixel]) * 0.32;
    rock[pixel] = Phaser.Math.Linear(neutral - 4 + reflectedLight, red, heat);
    rock[pixel + 1] = Phaser.Math.Linear(neutral + moss + reflectedLight * 0.55, green, heat);
    rock[pixel + 2] = Phaser.Math.Linear(neutral + moss + 1, blue, heat);
  }
  output.putImageData(sprite, 0, 0);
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
  scene: Phaser.Scene, sprite: Phaser.Physics.Arcade.Sprite, hitPose?: () => ActorHitPose | undefined,
): void {
  const key = `${sprite.texture.key}-artwork`;
  if (!scene.textures.exists(key)) return;
  // Keep the existing physics sprite and its dimensions. Only the render image uses the larger texture.
  sprite.cameraFilter = 0x7fffffff;
  const artwork = scene.add.image(sprite.x, sprite.y, key).setName(key);
  const shadow = scene.add.image(sprite.x, sprite.y, "vault-contact-shade")
    .setDisplaySize(sprite.displayWidth * 1.45, sprite.displayHeight * 0.85);
  const sync = (): void => {
    const hit = hitPose?.();
    shadow.setPosition(sprite.x + 6, sprite.y + sprite.displayHeight * 0.19)
      .setVisible(sprite.visible).setAlpha(sprite.alpha * 0.96);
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

const TILE_TEXTURE = "vault-art-tiles";
const SWATCH_TILES = 8;
const TILES_PER_SWATCH = SWATCH_TILES * SWATCH_TILES;
const ATLAS_COLUMNS = 16;
const PADDING = 1;

function isMirroredTile(coordinate: number): boolean {
  return Math.floor(coordinate / SWATCH_TILES) % 2 === 1;
}

function swatchCoordinate(coordinate: number): number {
  const position = coordinate % SWATCH_TILES;
  return isMirroredTile(coordinate) ? SWATCH_TILES - 1 - position : position;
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
    const t = i * 2 * Math.PI / size;
    return Math.round(66 * Math.sin(t) + 27 * Math.cos(3 * t) + 8 * Math.sin(7 * t));
  });
  const mirror = (v: number) => v < half ? v : size - 1 - v;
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

const LAVA_OFFSET = 2 * TILES_PER_SWATCH;
const LAVA_SIDE = SWATCH_TILES * 2;

function prepareMaterialTiles(scene: Phaser.Scene, tileSize: number): boolean {
  if (scene.textures.exists(TILE_TEXTURE)) return true;
  const source = sourceImage(scene, VAULT_ART.materials);
  if (!source) return false;
  const stride = tileSize + PADDING * 2;
  const texture = scene.textures.createCanvas(TILE_TEXTURE,
    ATLAS_COLUMNS * stride, (LAVA_OFFSET + LAVA_SIDE ** 2) / ATLAS_COLUMNS * stride);
  if (!texture) return false;
  const { context } = texture;
  const sourceWidth = source.width / (SWATCH_TILES * 2);
  const sourceHeight = source.height / (SWATCH_TILES * 2);
  context.imageSmoothingQuality = "high";
  const materials = [
    { image: source, side: SWATCH_TILES, left: 0, top: 0, w: sourceWidth, h: sourceHeight, offset: 0 },
    { image: source, side: SWATCH_TILES, left: source.width / 2, top: source.height / 2,
      w: sourceWidth, h: sourceHeight, offset: TILES_PER_SWATCH },
    { image: lavaSwatch(source, LAVA_SIDE * tileSize), side: LAVA_SIDE, left: 0, top: 0,
      w: tileSize, h: tileSize, offset: LAVA_OFFSET },
  ];
  for (const { image, side, left, top, w, h, offset } of materials) {
    for (let tile = 0; tile < side ** 2; tile += 1) {
      const sx = left + tile % side * w;
      const sy = top + Math.floor(tile / side) * h;
      const index = offset + tile;
      const x = index % ATLAS_COLUMNS * stride + PADDING;
      const y = Math.floor(index / ATLAS_COLUMNS) * stride + PADDING;
      context.drawImage(image, sx, sy, w, h, x, y, tileSize, tileSize);
      // Extrude border pixels so linear filtering can't sample unpainted gaps between tiles.
      const canvas = texture.getCanvas();
      context.drawImage(canvas, x, y, 1, tileSize, x - 1, y, 1, tileSize);
      context.drawImage(canvas, x + tileSize - 1, y, 1, tileSize, x + tileSize, y, 1, tileSize);
      context.drawImage(canvas, x - 1, y, stride, 1, x - 1, y - 1, stride, 1);
      context.drawImage(canvas, x - 1, y + tileSize - 1, stride, 1, x - 1, y + tileSize, stride, 1);
    }
  }
  texture.refresh();
  return true;
}

export function drawMaterialLayer(
  scene: Phaser.Scene,
  dungeon: DungeonData,
  tileSize: number,
): boolean {
  if (!prepareMaterialTiles(scene, tileSize)) return false;
  const { bossRoom, width, height, tiles } = dungeon;
  const data = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
    if (!tiles[y * width + x]) return LAVA_OFFSET + y % LAVA_SIDE * LAVA_SIDE + x % LAVA_SIDE;
    const bossFloor = x >= bossRoom.x && x < bossRoom.x + bossRoom.width
      && y >= bossRoom.y && y < bossRoom.y + bossRoom.height;
    return (bossFloor ? TILES_PER_SWATCH : 0) + swatchCoordinate(y) * SWATCH_TILES + swatchCoordinate(x);
  }));
  const map = scene.make.tilemap({ data, tileWidth: tileSize, tileHeight: tileSize });
  const set = map.addTilesetImage(TILE_TEXTURE, TILE_TEXTURE, tileSize, tileSize, PADDING, PADDING * 2, 0);
  if (!set) {
    map.destroy();
    return false;
  }
  const layer = map.createLayer(0, set);
  if (!layer) {
    map.destroy();
    return false;
  }
  // Mirror alternate repeats to join the same edges of each material swatch.
  layer.forEachTile((tile) => {
    if (tile.index >= LAVA_OFFSET) return;
    tile.flipX = isMirroredTile(tile.x);
    tile.flipY = isMirroredTile(tile.y);
  });
  layer.setDepth(-990).setAlpha(0.76);
  return true;
}
