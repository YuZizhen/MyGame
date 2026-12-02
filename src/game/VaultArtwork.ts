import Phaser from "phaser";
import { prepareHunterMovement } from "./HunterMovement";
import type { DungeonData } from "./types";

export const VAULT_ART = {
  actors: "vault-actor-art",
  gatekeeper: "vault-gatekeeper-art",
  materials: "vault-material-art",
  scenery: "vault-scenery-art",
  entrance: "vault-entrance-art",
} as const;

const ACTOR_FRAMES = [
  { key: "player", width: 82, height: 72, column: 0, row: 0 },
  { key: "scavenger", width: 56, height: 52, column: 1, row: 0 },
  { key: "stalker", width: 64, height: 58, column: 0, row: 1 },
  { key: "brute", width: 80, height: 78, column: 1, row: 1 },
] as const;

export const SCENERY_TEXTURES = {
  pier: "vault-stone-pier",
  lantern: "vault-lantern-plinth",
  rubble: "vault-broken-plinth",
  seal: "vault-bronze-seal",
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
  if (!scenery) return;
  Object.values(SCENERY_TEXTURES).forEach((key, index) => {
    const size = key === SCENERY_TEXTURES.seal ? 448 : 256;
    drawCutout(scene, key, size, size, scenery,
      index % 2 * scenery.width / 2, Math.floor(index / 2) * scenery.height / 2,
      scenery.width / 2, scenery.height / 2);
  });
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
  scene.textures.addCanvas(key, canvas);
  if (key === "player-artwork") {
    prepareHunterMovement(scene, canvas, scale, leftPadding - left * scale, topPadding - top * scale);
  }
}

export function attachActorArtwork(scene: Phaser.Scene, sprite: Phaser.Physics.Arcade.Sprite): void {
  const key = `${sprite.texture.key}-artwork`;
  if (!scene.textures.exists(key)) return;
  // Keep the existing physics sprite and its dimensions. Only the render image uses the larger texture.
  sprite.cameraFilter = 0x7fffffff;
  const artwork = scene.add.image(sprite.x, sprite.y, key).setName(key);
  const sync = (): void => {
    artwork
      .setVisible(sprite.visible)
      .setPosition(sprite.x, sprite.y)
      .setRotation(sprite.rotation)
      .setAlpha(sprite.alpha)
      .setDisplaySize(sprite.displayWidth, sprite.displayHeight);
    if (artwork.depth !== sprite.depth) artwork.setDepth(sprite.depth);
    if (artwork.tintTopLeft !== sprite.tintTopLeft) artwork.setTint(sprite.tintTopLeft);
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, sync);
  sprite.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, sync);
    artwork.destroy();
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

function prepareMaterialTiles(scene: Phaser.Scene, tileSize: number): boolean {
  if (scene.textures.exists(TILE_TEXTURE)) return true;
  const source = sourceImage(scene, VAULT_ART.materials);
  if (!source) return false;
  const stride = tileSize + PADDING * 2;
  const texture = scene.textures.createCanvas(TILE_TEXTURE,
    ATLAS_COLUMNS * stride, 4 * TILES_PER_SWATCH / ATLAS_COLUMNS * stride);
  if (!texture) return false;
  const { context } = texture;
  const sourceWidth = source.width / (SWATCH_TILES * 2);
  const sourceHeight = source.height / (SWATCH_TILES * 2);
  context.imageSmoothingQuality = "high";
  for (let material = 0; material < 4; material += 1) {
    for (let tile = 0; tile < TILES_PER_SWATCH; tile += 1) {
      const sx = (material % 2 * SWATCH_TILES + tile % SWATCH_TILES) * sourceWidth;
      const sy = (Math.floor(material / 2) * SWATCH_TILES + Math.floor(tile / SWATCH_TILES)) * sourceHeight;
      const index = material * TILES_PER_SWATCH + tile;
      const x = index % ATLAS_COLUMNS * stride + PADDING;
      const y = Math.floor(index / ATLAS_COLUMNS) * stride + PADDING;
      context.drawImage(source, sx, sy, sourceWidth, sourceHeight, x, y, tileSize, tileSize);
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
  isLavaEdge: (x: number, y: number) => boolean,
): boolean {
  if (!prepareMaterialTiles(scene, tileSize)) return false;
  const { bossRoom, width, height, tiles } = dungeon;
  const data = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
    const ground = tiles[y * width + x] !== 0;
    const bossFloor = x >= bossRoom.x && x < bossRoom.x + bossRoom.width
      && y >= bossRoom.y && y < bossRoom.y + bossRoom.height;
    const wall = y < height - 1 && tiles[(y + 1) * width + x] === 1;
    const material = ground ? (bossFloor ? 3 : 0) : wall ? 2 : isLavaEdge(x, y) ? 1 : -1;
    if (material < 0) return -1;
    return material * TILES_PER_SWATCH + swatchCoordinate(y) * SWATCH_TILES + swatchCoordinate(x);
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
    tile.flipX = isMirroredTile(tile.x);
    tile.flipY = isMirroredTile(tile.y);
  });
  layer.setDepth(-990).setAlpha(0.9);
  return true;
}
