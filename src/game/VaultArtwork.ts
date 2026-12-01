import Phaser from "phaser";
import type { DungeonData } from "./types";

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

export function installActorTextures(scene: Phaser.Scene): void {
  const atlas = sourceImage(scene, VAULT_ART.actors);
  if (atlas) {
    const columnWidth = atlas.width / 2;
    // The top row has clear space above the lower silhouettes, including the brute's shoulder.
    const splitY = Math.floor(atlas.height * 0.475);
    for (const frame of ACTOR_FRAMES) {
      const top = frame.row === 0 ? 0 : splitY;
      drawActor(scene, frame.key, frame.width, frame.height, atlas,
        frame.column * columnWidth, top, columnWidth, frame.row === 0 ? splitY : atlas.height - splitY);
    }
  }
  const boss = sourceImage(scene, VAULT_ART.gatekeeper);
  if (boss) drawActor(scene, "boss", 160, 160, boss, 0, 0, boss.width, boss.height, true);
}

function drawActor(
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
  output.imageSmoothingQuality = "high";
  if (mirror) {
    output.translate(width, 0);
    output.scale(-1, 1);
  }
  output.drawImage(frame, left, top, trimWidth, trimHeight,
    (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
  // Keep the procedural texture keys and native dimensions so sprite bodies keep the same offsets.
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
}

const TILE_TEXTURE = "vault-art-tiles";
const SWATCH_TILES = 4;
const TILES_PER_SWATCH = SWATCH_TILES * SWATCH_TILES;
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
  const texture = scene.textures.createCanvas(TILE_TEXTURE, TILES_PER_SWATCH * stride, 4 * stride);
  if (!texture) return false;
  const { context } = texture;
  const sourceWidth = source.width / (SWATCH_TILES * 2);
  const sourceHeight = source.height / (SWATCH_TILES * 2);
  context.imageSmoothingQuality = "high";
  for (let material = 0; material < 4; material += 1) {
    for (let tile = 0; tile < TILES_PER_SWATCH; tile += 1) {
      const sx = (material % 2 * SWATCH_TILES + tile % SWATCH_TILES) * sourceWidth;
      const sy = (Math.floor(material / 2) * SWATCH_TILES + Math.floor(tile / SWATCH_TILES)) * sourceHeight;
      const x = tile * stride + PADDING;
      const y = material * stride + PADDING;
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
