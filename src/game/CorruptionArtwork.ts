import type Phaser from "phaser";

export function createCorruptionAura(scene: Phaser.Scene): Phaser.GameObjects.Image {
  const key = "corruption-aura";
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 256, 256)!;
    const { context } = texture;
    const gradient = context.createRadialGradient(128, 128, 29, 128, 128, 128);
    gradient.addColorStop(0, "rgba(110, 39, 159, 0)");
    gradient.addColorStop(0.38, "rgba(139, 60, 203, 0.26)");
    gradient.addColorStop(0.61, "rgba(172, 93, 244, 0.50)");
    gradient.addColorStop(0.68, "rgba(194, 117, 255, 0.56)");
    gradient.addColorStop(0.77, "rgba(155, 70, 233, 0.24)");
    gradient.addColorStop(1, "rgba(107, 25, 175, 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    texture.refresh();
  }
  return scene.add.image(0, 0, key).setName(key).setVisible(false);
}

export function createCorruptionVignette(scene: Phaser.Scene): Phaser.GameObjects.Image {
  const key = "corruption-vignette";
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 256, 256)!;
    const { context } = texture;
    const gradient = context.createRadialGradient(128, 128, 66, 128, 128, 180);
    gradient.addColorStop(0, "rgba(88, 19, 137, 0)");
    gradient.addColorStop(0.45, "rgba(107, 33, 165, 0.11)");
    gradient.addColorStop(0.8, "rgba(117, 29, 179, 0.33)");
    gradient.addColorStop(1, "rgba(91, 20, 149, 0.64)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    texture.refresh();
  }
  return scene.add.image(0, 0, key).setName(key).setOrigin(0).setDepth(-1).setVisible(false);
}
