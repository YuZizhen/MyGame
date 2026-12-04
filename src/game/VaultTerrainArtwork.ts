import type Phaser from "phaser";
import { TERRAIN_TILES, type TerrainFeature } from "./types";
import { VAULT_ART } from "./VaultArtwork";

type Point = { x: number; y: number };
type TerrainEdge = { from: Point; to: Point };
const pointKey = ({ x, y }: Point): string => `${x},${y}`;
const EDGE_PADDING = 6;
const ROCK_HEIGHT = 30;

// Trace the outside of a connected footprint. Shared tile edges never show in the artwork.
function terrainOutline(cells: Point[], tileSize: number, offsetY: number): Path2D {
  const occupied = new Set(cells.map(pointKey));
  const edges = new Map<string, TerrainEdge>();
  for (const { x, y } of cells) {
    const topLeft = { x, y };
    const topRight = { x: x + 1, y };
    const bottomRight = { x: x + 1, y: y + 1 };
    const bottomLeft = { x, y: y + 1 };
    const sides = [
      { from: topLeft, to: topRight, neighbor: { x, y: y - 1 } },
      { from: topRight, to: bottomRight, neighbor: { x: x + 1, y } },
      { from: bottomRight, to: bottomLeft, neighbor: { x, y: y + 1 } },
      { from: bottomLeft, to: topLeft, neighbor: { x: x - 1, y } },
    ];
    for (const edge of sides) {
      if (!occupied.has(pointKey(edge.neighbor))) edges.set(pointKey(edge.from), edge);
    }
  }

  const corners: Point[] = [];
  const start = edges.keys().next().value;
  let edge = start === undefined ? undefined : edges.get(start);
  while (edge && corners.length < edges.size) {
    corners.push(edge.from);
    const next = pointKey(edge.to);
    if (next === start) break;
    edge = edges.get(next);
  }

  const outline = new Path2D();
  corners.forEach((corner, index) => {
    const previous = corners[(index + corners.length - 1) % corners.length];
    const next = corners[(index + 1) % corners.length];
    const bevel = 7 + (corner.x * 19 + corner.y * 13) % 13;
    const x = corner.x * tileSize + EDGE_PADDING;
    const y = corner.y * tileSize + offsetY;
    const beforeX = x + (previous.x - corner.x) * bevel;
    const beforeY = y + (previous.y - corner.y) * bevel;
    if (index === 0) outline.moveTo(beforeX, beforeY);
    else outline.lineTo(beforeX, beforeY);
    const dx = next.x - corner.x;
    const dy = next.y - corner.y;
    const chip = (corner.x * 17 + corner.y * 11 + index * 23) % 13 - 6;
    outline.lineTo(x + dx * bevel, y + dy * bevel);
    outline.lineTo(x + dx * tileSize * 0.46 - dy * chip, y + dy * tileSize * 0.46 + dx * chip);
  });
  outline.closePath();
  return outline;
}

function paintStone(
  context: CanvasRenderingContext2D, outline: Path2D, material: HTMLImageElement | undefined,
  swatch: { x: number; y: number }, color: string,
): void {
  context.save();
  context.clip(outline);
  context.fillStyle = color;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  if (material) {
    const swatchW = material.width / 2;
    const swatchH = material.height / 2;
    context.drawImage(material, swatch.x * swatchW, swatch.y * swatchH, swatchW, swatchH,
      0, 0, context.canvas.width, context.canvas.height);
  }
  context.restore();
}

function paintTerrain(
  context: CanvasRenderingContext2D, outline: Path2D, tile: TerrainFeature["tile"], material: HTMLImageElement | undefined,
): void {
  const { width, height } = context.canvas;
  context.lineJoin = "round";
  context.lineWidth = 6;
  context.strokeStyle = "#15171a";
  context.stroke(outline);
  if (tile === TERRAIN_TILES.rock) {
    const face = new Path2D();
    for (let lift = 0; lift <= ROCK_HEIGHT; lift += 5) {
      face.addPath(outline, new DOMMatrix().translate(0, -lift));
    }
    paintStone(context, face, material, { x: 0, y: 1 }, "#38444a");
    context.fillStyle = "rgba(6, 10, 12, 0.44)";
    context.fill(face);

    const summit = new Path2D();
    summit.addPath(outline, new DOMMatrix().translate(width * 0.035, -ROCK_HEIGHT).scale(0.93, 1));
    paintStone(context, summit, material, { x: 0, y: 0 }, "#4f6066");
    const shade = context.createLinearGradient(0, 0, width, height);
    shade.addColorStop(0, "rgba(140, 170, 175, 0.24)");
    shade.addColorStop(1, "rgba(0, 7, 9, 0.37)");
    context.fillStyle = shade;
    context.fill(summit);
    const light = context.createLinearGradient(0, 0, width, height);
    light.addColorStop(0, "rgba(190, 216, 217, 0.34)");
    light.addColorStop(1, "rgba(25, 37, 39, 0.55)");
    context.strokeStyle = light;
    context.lineWidth = 3;
    context.stroke(summit);
    return;
  }

  const molten = tile === TERRAIN_TILES.lava;
  paintStone(context, outline, material, molten ? { x: 1, y: 0 } : { x: 0, y: 1 }, molten ? "#a43b14" : "#1c2024");
  const depth = context.createLinearGradient(0, EDGE_PADDING, 0, height - EDGE_PADDING);
  depth.addColorStop(0, molten ? "rgba(255, 94, 22, 0.36)" : "rgba(0, 3, 8, 0.1)");
  depth.addColorStop(0.75, molten ? "rgba(141, 25, 6, 0.19)" : "rgba(1, 3, 6, 0.98)");
  depth.addColorStop(1, molten ? "rgba(255, 124, 45, 0.27)" : "rgba(5, 9, 14, 0.91)");
  context.fillStyle = depth;
  context.fill(outline);

  const rim = context.createLinearGradient(0, 0, 0, height);
  rim.addColorStop(0, molten ? "#45302a" : "#171a20");
  rim.addColorStop(1, molten ? "#945437" : "#68787f");
  context.save();
  context.clip(outline);
  context.globalAlpha = molten ? 0.4 : 0.34;
  context.lineWidth = 14;
  context.strokeStyle = rim;
  context.stroke(outline);
  context.restore();
  context.strokeStyle = rim;
  context.lineWidth = 2;
  context.stroke(outline);
}

export function drawVaultTerrain(scene: Phaser.Scene, features: TerrainFeature[], tileSize: number): void {
  const source = scene.textures.get(VAULT_ART.materials).getSourceImage();
  const material = source instanceof HTMLImageElement ? source : undefined;
  for (const { tile, cells } of features) {
    const left = Math.min(...cells.map(({ x }) => x));
    const top = Math.min(...cells.map(({ y }) => y));
    const local = cells.map(({ x, y }) => ({ x: x - left, y: y - top }));
    const width = (Math.max(...local.map(({ x }) => x)) + 1) * tileSize;
    const height = (Math.max(...local.map(({ y }) => y)) + 1) * tileSize;
    const raised = tile === TERRAIN_TILES.rock;
    const offsetY = EDGE_PADDING + (raised ? ROCK_HEIGHT : 0);
    const key = `vault-terrain-${tile}:${local.map(pointKey).join(";")}`;
    if (!scene.textures.exists(key)) {
      const texture = scene.textures.createCanvas(key, width + 2 * EDGE_PADDING, height + offsetY + EDGE_PADDING);
      if (!texture) continue;
      paintTerrain(texture.context, terrainOutline(local, tileSize, offsetY), tile, material);
      texture.refresh();
    }
    scene.add.image(left * tileSize - EDGE_PADDING, top * tileSize - offsetY, key).setOrigin(0)
      .setDepth(raised ? top * tileSize + height - 4 : -964).setName(`vault-terrain:${tile}`);
  }
}
