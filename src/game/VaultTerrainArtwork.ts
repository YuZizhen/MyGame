import Phaser from "phaser";
import { contactShadow } from "./VaultLighting";
import { TERRAIN_TILES, type TerrainFeature } from "./types";
import { SCENERY_TEXTURES, VAULT_ART } from "./VaultArtwork";

type Point = { x: number; y: number };
type TerrainEdge = { from: Point; to: Point };
const pointKey = ({ x, y }: Point): string => `${x},${y}`;
const EDGE_PADDING = 6;
export interface CaveColumn {
  crown: Phaser.GameObjects.Image;
  halfWidth: number;
  height: number;
}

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
  if (tile === TERRAIN_TILES.rock) {
    context.save();
    context.clip(outline);
    context.fillStyle = "rgba(5, 10, 11, 0.18)";
    context.fillRect(0, 0, width, height);
    context.translate(width * 0.51, height * 0.76);
    context.scale(width * 0.53, height * 0.67);
    const shadow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, "rgba(3, 8, 9, 0.76)");
    shadow.addColorStop(0.58, "rgba(3, 8, 9, 0.42)");
    shadow.addColorStop(1, "rgba(3, 8, 9, 0)");
    context.fillStyle = shadow;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
    return;
  }

  context.lineWidth = 6;
  context.strokeStyle = "#141719";
  context.stroke(outline);
  const cliffHeight = tile === TERRAIN_TILES.pit ? 54 : 25;
  const bottom = new Path2D();
  bottom.addPath(outline, new DOMMatrix().translate(0, cliffHeight));
  paintStone(context, outline, material, { x: 0, y: 1 }, "#2d3238");
  context.save();
  context.clip(outline);
  context.fillStyle = "rgba(3, 5, 8, 0.45)";
  context.fillRect(0, 0, width, height);
  paintStone(context, bottom, material, { x: 1, y: 0 }, "#df5215");
  context.save();
  context.clip(bottom);
  const heat = context.createRadialGradient(width * 0.55, height * 0.71, 6, width * 0.55, height * 0.71, width * 0.74);
  heat.addColorStop(0, "rgba(255, 124, 22, 0.42)");
  heat.addColorStop(0.65, "rgba(187, 43, 10, 0.24)");
  heat.addColorStop(1, "rgba(5, 2, 2, 0.7)");
  context.fillStyle = heat;
  context.fillRect(0, 0, width, height);
  context.restore();
  context.shadowColor = "#ff5300";
  context.shadowBlur = 18;
  context.strokeStyle = "rgba(255, 105, 16, 0.55)";
  context.lineWidth = 2;
  context.stroke(bottom);
  context.shadowBlur = 0;
  context.strokeStyle = "rgba(8,9,10,0.8)";
  context.lineWidth = 18;
  context.stroke(outline);
  context.restore();
  // Broken rock faces along the rim share the wall texture.
  if (material) {
    const pattern = context.createPattern(material, "repeat");
    pattern?.setTransform(new DOMMatrix().translate(0, -height).scale(width * 2 / material.width, height * 2 / material.height));
    context.strokeStyle = pattern ?? "#2d2927";
    context.lineWidth = 10;
    context.setLineDash([11, 2, 26, 1, 8, 2, 17, 1]);
    context.stroke(outline);
    context.setLineDash([]);
  }
  context.strokeStyle = "rgba(228, 143, 80, 0.21)";
  context.lineWidth = 1;
  context.stroke(outline);
}

export function drawVaultTerrain(scene: Phaser.Scene, features: TerrainFeature[], tileSize: number): CaveColumn[] {
  const source = scene.textures.get(VAULT_ART.materials).getSourceImage();
  const material = source instanceof HTMLImageElement ? source : undefined;
  const columns: CaveColumn[] = [];
  let rockIndex = 0;
  for (const { tile, cells } of features) {
    const left = Math.min(...cells.map(({ x }) => x));
    const top = Math.min(...cells.map(({ y }) => y));
    const local = cells.map(({ x, y }) => ({ x: x - left, y: y - top }));
    const width = (Math.max(...local.map(({ x }) => x)) + 1) * tileSize;
    const height = (Math.max(...local.map(({ y }) => y)) + 1) * tileSize;
    const offsetY = EDGE_PADDING;
    const key = `vault-terrain-${tile}:${local.map(pointKey).join(";")}`;
    if (!scene.textures.exists(key)) {
      const texture = scene.textures.createCanvas(key, width + 2 * EDGE_PADDING, height + offsetY + EDGE_PADDING);
      if (!texture) continue;
      paintTerrain(texture.context, terrainOutline(local, tileSize, offsetY), tile, material);
      texture.refresh();
    }
    scene.add.image(left * tileSize - EDGE_PADDING, top * tileSize - offsetY, key).setOrigin(0)
      .setDepth(-964).setName(`vault-terrain:${tile}`);
    const x = left * tileSize + width / 2;
    const y = top * tileSize + height;
    if (tile === TERRAIN_TILES.rock) {
      contactShadow(scene, x + 12, y - height * 0.24, width * 1.47, height * 0.92);
      const useColumn = rockIndex++ % 2 === 0;
      const crownKey = `${SCENERY_TEXTURES.column}-crown`;
      const footKey = `${SCENERY_TEXTURES.column}-foot`;
      if (useColumn && scene.textures.exists(crownKey) && scene.textures.exists(footKey)) {
        const visualHeight = Math.max(330, height * 1.82);
        const visualWidth = width * 1.06;
        const crown = scene.add.image(x, y - 2, crownKey).setOrigin(0.5, 1)
          .setDisplaySize(visualWidth, visualHeight).setDepth(y - 1).setName("vault-cavern-column");
        scene.add.image(x, y - 2, footKey).setOrigin(0.5, 1)
          .setDisplaySize(visualWidth, visualHeight).setDepth(y).setName("vault-column-foot");
        columns.push({ crown, halfWidth: visualWidth / 2, height: visualHeight });
      } else if (scene.textures.exists(SCENERY_TEXTURES.boulders)) {
        scene.add.image(x, y - 4, SCENERY_TEXTURES.boulders).setOrigin(0.5, 1)
          .setDisplaySize(width * 1.04, height * 1.22).setFlipX(left % 2 === 0)
          .setDepth(y - 2).setName("vault-fallen-rocks");
      }
    } else {
      const glow = scene.add.image(x, y - height * 0.32, "soft_glow").setTint(0xff713b)
        .setDisplaySize(width * 1.75, height * 1.38).setDepth(-961).setAlpha(0.48)
        .setBlendMode(Phaser.BlendModes.ADD);
      scene.tweens.add({ targets: glow, alpha: 0.74, duration: 680 + (top % 7) * 100, yoyo: true, repeat: -1 });
      if (scene.textures.exists(SCENERY_TEXTURES.hotRubble)) {
        const lowerLip = cells.filter(({ y: cellY }) => cellY === top + height / tileSize - 1);
        const lipX = (lowerLip[0].x + 0.5) * tileSize;
        scene.add.image(lipX, y - 3, SCENERY_TEXTURES.hotRubble).setOrigin(0.5, 1)
          .setDisplaySize(62, 43).setFlipX(left % 2 === 0).setDepth(-962);
      }
    }
  }
  return columns;
}
