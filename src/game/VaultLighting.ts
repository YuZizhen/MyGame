import Phaser from "phaser";
const SHADE = "vault-contact-shade";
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

export function lightVault(scene: Phaser.Scene): void {
  prepareFalloff(scene, SHADE, "1,4,7");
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
