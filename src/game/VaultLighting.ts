import Phaser from "phaser";
import type { DungeonData } from "./types";
import { SCENERY_TEXTURES, VAULT_ART } from "./VaultArtwork";

const SHADE = "vault-contact-shade";
const LIGHT = "vault-soft-light";
const SIGHT = "vault-sight";

// Bake the falloffs once. The same sprites work with Canvas and WebGL.
function prepareFalloff(scene: Phaser.Scene, key: string, color: string): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, 256, 256);
  if (!texture) return;
  const ctx = texture.context;
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [radius, alpha] of [[0, 1], [0.24, 0.82], [0.56, 0.32], [0.82, 0.055], [1, 0]]) {
    gradient.addColorStop(radius, `rgba(${color},${alpha})`);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  texture.refresh();
}

export function contactShadow(scene: Phaser.Scene, x: number, y: number, width: number, height: number) {
  return scene.add.image(x, y, SHADE).setDisplaySize(width, height).setAlpha(0.88).setDepth(-940);
}

function drawEntrySeal(scene: Phaser.Scene, x: number, y: number): void {
  if (!scene.textures.exists(SCENERY_TEXTURES.seal)) return;
  const key = "vault-entry-inlay";
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 600, 600);
    if (!texture) return;
    const ctx = texture.context;
    ctx.translate(300, 300);
    ctx.scale(1, 0.81);
    // Engrave the outer brass ring into the stone with a recessed dark edge.
    for (const [radius, width, color] of [
      [233, 31, "#0b1013"], [233, 26, "#393632"], [233, 22, "#161c20"],
      [246, 2, "#ad8050"], [219, 2, "#8e643e"], [259, 1, "#a77549"],
    ] as const) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (let i = 0; i < 96; i++, ctx.rotate(Math.PI / 48)) {
      ctx.fillStyle = i % 4 ? "#826342" : "#e5b875";
      ctx.fillRect(-1, 225, 2, i % 4 ? 6 : 15);
      if (i % 12) continue;
      ctx.beginPath();
      ctx.moveTo(0, 218);
      ctx.lineTo(10, 233);
      ctx.lineTo(0, 251);
      ctx.lineTo(-10, 233);
      ctx.closePath();
      ctx.fillStyle = "#161d20";
      ctx.fill();
      ctx.strokeStyle = "#bd905d";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#ffd394";
      ctx.shadowBlur = 13;
      ctx.shadowColor = "#ff7b1e";
      ctx.fillRect(-3, 230, 6, 9);
      ctx.shadowBlur = 0;
    }
    texture.refresh();
  }
  contactShadow(scene, x, y + 18, 555, 427).setDepth(-968);
  scene.add.image(x, y, key).setDepth(-967).setAlpha(0.62);
  scene.add.image(x, y, SCENERY_TEXTURES.seal).setDisplaySize(438, 438).setDepth(-966).setAlpha(0.82);
  for (const dx of [-192, 192]) {
    for (const dy of [-139, 139]) {
      scene.add.image(x + dx, y + dy, "soft_glow").setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.48).setDepth(-960).setDisplaySize(122, 98);
    }
  }
}

function prepareRim(scene: Phaser.Scene, tileSize: number, variant: number, face: boolean, corner = false): string {
  const key = `vault-rim-${variant}-${face}-${corner}`;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, tileSize, tileSize * 2);
  if (!texture) return key;
  const ctx = texture.context;
  const source = scene.textures.exists(VAULT_ART.materials)
    ? scene.textures.get(VAULT_ART.materials).getSourceImage() : undefined;
  const stone = source instanceof HTMLImageElement ? source : undefined;
  ctx.translate(0, tileSize);
  // A quarter of an ellipse joins perpendicular walls, including the deeper southern face.
  const depth = face ? 53 : 28;
  if (corner) {
    ctx.translate(tileSize / 2, 0);
    ctx.scale(28, depth);
    ctx.beginPath();
    ctx.moveTo(-0.08, -0.08);
    ctx.lineTo(1, -0.08);
    for (let i = 1; i < 8; i++) {
      const angle = i * Math.PI / 16;
      const radius = 0.96 + Math.sin(i * 17 + variant * 3) * 0.09;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.lineTo(-0.08, 1);
    ctx.closePath();
    ctx.clip();
    if (stone) {
      ctx.drawImage(stone, variant * stone.width / 16, stone.height * 0.6, stone.width / 22, stone.height / 9,
        -0.1, -0.1, 1.2, 1.2);
    }
  } else {
    paintStraightEdge(ctx, stone, tileSize, depth, variant);
  }
  const rim = corner
    ? ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    : ctx.createLinearGradient(0, 0, 0, -depth);
  rim.addColorStop(0, "rgba(6,9,10,0.76)");
  rim.addColorStop(0.12, "rgba(181,153,115,0.12)");
  rim.addColorStop(0.22, "rgba(8,15,19,0.28)");
  rim.addColorStop(0.68, "rgba(6,9,13,0.6)");
  rim.addColorStop(1, face ? "rgba(196,56,9,0.4)" : "rgba(17,14,15,0.59)");
  ctx.fillStyle = rim;
  ctx.fillRect(-tileSize, -tileSize, tileSize * 2, tileSize * 2);
  texture.refresh();
  return key;
}

function paintStraightEdge(
  ctx: CanvasRenderingContext2D, stone: HTMLImageElement | undefined, tileSize: number, depth: number, variant: number,
): void {
  const shadow = ctx.createLinearGradient(0, 0, 0, tileSize);
  shadow.addColorStop(0, "rgba(2,5,9,0.91)");
  shadow.addColorStop(0.35, "rgba(4,8,11,0.4)");
  shadow.addColorStop(1, "rgba(4,8,11,0)");
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, tileSize, tileSize);
  // Local +Y points into the room. The exposed south face catches lava light.
  ctx.beginPath();
  ctx.moveTo(0, 3);
  for (let i = 1; i < 8; i++) {
    ctx.lineTo(i * tileSize / 8, 3 + Math.sin(i * 17 + variant * 5) * 3);
  }
  ctx.lineTo(tileSize, 3);
  ctx.lineTo(tileSize, -depth);
  for (let i = 7; i > 0; i--) {
    ctx.lineTo(i * tileSize / 8, -depth + Math.cos(i * 13 + variant * 3) * 6);
  }
  ctx.lineTo(0, -depth);
  ctx.closePath();
  ctx.clip();
  if (stone) {
    ctx.drawImage(stone, variant * stone.width / 16, stone.height * 0.6, stone.width / 14, stone.height / 9,
      0, -depth - 7, tileSize, depth + 14);
  }
}

export function lightVault(scene: Phaser.Scene, dungeon: DungeonData, tileSize: number): void {
  prepareFalloff(scene, SHADE, "1,4,7");
  prepareFalloff(scene, LIGHT, "65,133,161");
  const { tiles, width, height } = dungeon;
  const rims = Array.from({ length: 4 }, (_, side) =>
    Array.from({ length: 6 }, (_, variant) => prepareRim(scene, tileSize, variant, side === 2)));
  const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let row = 1; row < height - 1; row++) {
    for (let col = 1; col < width - 1; col++) {
      if (tiles[row * width + col] !== 1) continue;
      const hash = col * 31 + row * 47;
      directions.forEach(([dx, dy], side) => {
        if (tiles[(row + dy) * width + col + dx] !== 0) return;
        const x = (col + 0.5 + dx / 2) * tileSize;
        const y = (row + 0.5 + dy / 2) * tileSize;
        scene.add.image(x, y, rims[side][hash % 6]).setAngle(side * 90).setDepth(-972);
        // Cap exposed corners where two perpendicular rock faces meet.
        const [nextX, nextY] = directions[(side + 1) % 4];
        if (tiles[(row + nextY) * width + col + nextX] === 0) {
          const cornerX = x + nextX * tileSize / 2;
          const cornerY = y + nextY * tileSize / 2;
          const south = dy + nextY > 0;
          const cap = prepareRim(scene, tileSize, hash % 6, south, true);
          scene.add.image(cornerX, cornerY, cap).setFlip(dx + nextX < 0, !south).setDepth(-972);
        }
        if (hash % 4 === 0) {
          scene.add.image(x + dx * 48, y + dy * 48, "soft_glow").setDisplaySize(318, 230)
            .setAlpha(0.36).setDepth(-971).setBlendMode(Phaser.BlendModes.ADD);
        }
      });
    }
  }
  for (const room of dungeon.rooms) {
    const x = (room.centerX + 0.5) * tileSize;
    const y = (room.centerY + 0.5) * tileSize;
    const size = Math.min(room.width, room.height) * tileSize;
    scene.add.image(x - size * 0.19, y - size * 0.22, LIGHT).setDisplaySize(size * 1.12, size * 0.8)
      .setRotation(-0.56).setDepth(-959).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.21);
    if (room.isStart) drawEntrySeal(scene, x, y);
  }
  // A single camera-local emitter keeps work independent of dungeon size.
  scene.add.particles(scene.scale.width / 2, scene.scale.height / 2, "soft_glow", {
    x: { min: -860, max: 860 }, y: { min: -480, max: 590 },
    lifespan: { min: 1900, max: 4700 }, frequency: 85,
    speedY: { min: -52, max: -17 }, speedX: { min: 5, max: 31 },
    scale: { min: 0.025, max: 0.075 }, alpha: { start: 1, end: 0 },
    blendMode: Phaser.BlendModes.ADD,
  }).setDepth(4900).setScrollFactor(0).setName("vault-embers");
}

// A low-resolution exploration mask is interpolated by the renderer. The current
// sight aperture moves independently from the tile-based minimap discovery.
export class VaultFog {
  private readonly memory: CanvasRenderingContext2D;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private lastX = Infinity;
  private lastY = Infinity;
  private lastRadius = 0;

  constructor(scene: Phaser.Scene, width: number, height: number, tileSize: number) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const memory = canvas.getContext("2d");
    const surface = scene.textures.exists(SIGHT)
      ? scene.textures.get(SIGHT) as Phaser.Textures.CanvasTexture
      : scene.textures.createCanvas(SIGHT, width * 3, height * 3);
    if (!memory || !surface) throw new Error("Cannot create dungeon fog");
    this.texture = surface;
    this.memory = memory;
    memory.fillStyle = "#04070c";
    memory.fillRect(0, 0, width, height);
    memory.globalCompositeOperation = "destination-out";
    memory.fillStyle = "rgba(0,0,0,0.38)";
    scene.add.image(0, 0, SIGHT).setOrigin(0).setDisplaySize(width * tileSize, height * tileSize).setDepth(5000);
  }

  reveal(x: number, y: number): void {
    this.memory.fillRect(x, y, 1, 1);
  }

  follow(x: number, y: number, radius: number, force = false): void {
    if (!force && Math.hypot(this.lastX - x, this.lastY - y) < 0.075 && Math.abs(this.lastRadius - radius) < 0.05) return;
    this.lastX = x;
    this.lastY = y;
    this.lastRadius = radius;
    const ctx = this.texture.context;
    const { width, height } = ctx.canvas;
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(this.memory.canvas, 0, 0, width, height);
    ctx.globalCompositeOperation = "destination-out";
    const aperture = ctx.createRadialGradient(x * 3, y * 3, 0, x * 3, y * 3, radius * 3.25);
    aperture.addColorStop(0, "#000");
    aperture.addColorStop(0.46, "rgba(0,0,0,0.98)");
    aperture.addColorStop(0.74, "rgba(0,0,0,0.81)");
    aperture.addColorStop(0.9, "rgba(0,0,0,0.43)");
    aperture.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aperture;
    ctx.fillRect(0, 0, width, height);
    this.texture.refresh();
  }
}
