import Phaser from "phaser";

const HUNTER_ART = "player-artwork";
const HUNTER_TORSO = "player-walk-torso";
const STEP_DISTANCE = 38;
const MAX_FRAME_MOVEMENT = 32;
interface LegJoint {
  x: number;
  y: number;
  soleX: number;
  soleY: number;
}

// Coordinates on the hunter's source illustration. Each joint lies under the
// torso so the legs can swing without exposing their cut edges.
const LEGS = [
  {
    key: "player-walk-rear-leg",
    joint: [129, 253],
    sole: [94, 337],
    outline: [[125, 237], [151, 254], [146, 271], [125, 293], [107, 305],
      [125, 341], [115, 363], [78, 363], [52, 326], [51, 299], [75, 273], [107, 253]],
  },
  {
    key: "player-walk-front-leg",
    joint: [225, 204],
    sole: [287, 220],
    outline: [[219, 185], [250, 194], [276, 197], [304, 191], [324, 200],
      [326, 219], [301, 236], [263, 246], [236, 239], [214, 222]],
  },
] as const;

export function prepareHunterMovement(
  scene: Phaser.Scene,
  source: HTMLCanvasElement,
  scale: number,
  left: number,
  top: number,
): void {
  if (scene.textures.exists(HUNTER_TORSO)) return;
  const texture = (key: string) => scene.textures.createCanvas(key, source.width, source.height)!;
  const torso = texture(HUNTER_TORSO);
  torso.context.drawImage(source, 0, 0);
  for (const leg of LEGS) {
    const outline = new Path2D();
    for (const [index, [x, y]] of leg.outline.entries()) {
      const px = left + x * scale;
      const py = top + y * scale;
      if (index === 0) outline.moveTo(px, py);
      else outline.lineTo(px, py);
    }
    outline.closePath();
    torso.context.globalCompositeOperation = "destination-out";
    torso.context.fill(outline);

    const legTexture = texture(leg.key);
    legTexture.context.save();
    legTexture.context.clip(outline);
    legTexture.context.drawImage(source, 0, 0);
    legTexture.context.restore();
    legTexture.refresh();
    // Origins within the padded, trimmed texture. The sole is relative to the joint.
    legTexture.get().customData = {
      x: (left + leg.joint[0] * scale) / source.width,
      y: (top + leg.joint[1] * scale) / source.height,
      soleX: (leg.sole[0] - leg.joint[0]) * scale / source.width,
      soleY: (leg.sole[1] - leg.joint[1]) * scale / source.height,
    };
  }
  torso.refresh();
}

export function attachHunterMovement(
  scene: Phaser.Scene,
  player: Phaser.Physics.Arcade.Sprite,
  shadow: Phaser.GameObjects.Ellipse,
  isRolling: () => boolean,
): boolean {
  if (!scene.textures.exists(HUNTER_TORSO)) return false;
  player.cameraFilter = 0x7fffffff;
  const artwork = scene.add.image(player.x, player.y, HUNTER_ART).setName(HUNTER_ART);
  const legs = LEGS.map((leg) => {
    const image = scene.add.image(player.x, player.y, leg.key).setName(leg.key);
    const joint = image.frame.customData as LegJoint;
    return { image: image.setOrigin(joint.x, joint.y), joint };
  });
  let previousX = player.x;
  let previousY = player.y;
  let travel = 0;
  let lastMotionAt = -Infinity;
  let directionX = 0;
  let directionY = 0;

  const sync = (time: number): void => {
    const dx = player.x - previousX;
    const dy = player.y - previousY;
    previousX = player.x;
    previousY = player.y;
    const distance = Math.hypot(dx, dy);
    const speed = player.body?.velocity.length() ?? 0;
    const canWalk = player.visible && !isRolling() && speed > 0 && distance <= MAX_FRAME_MOVEMENT;
    if (!canWalk) lastMotionAt = -Infinity;
    else if (distance > 0.12) {
      lastMotionAt = time;
      directionX = dx / distance;
      directionY = dy / distance;
    }
    // Arcade Physics can skip a tick between rendered frames on high refresh displays.
    const moving = canWalk && time - lastMotionAt < 50;
    const before = Math.floor(travel / STEP_DISTANCE);
    travel = moving ? (travel + distance) % (2 * STEP_DISTANCE) : 0;
    const contact = Math.floor(travel / STEP_DISTANCE);
    const phase = Math.PI * travel / STEP_DISTANCE;
    const stride = moving ? Phaser.Math.Clamp(speed / 180, 0.4, 1) : 0;
    const bounce = Math.abs(Math.sin(phase)) * 3 * stride;
    const sway = Math.cos(phase) * 0.06 * stride;
    const facing = player.rotation;
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    const width = player.displayWidth;
    const height = player.displayHeight;
    const renderY = player.y - bounce;
    const depth = player.depth;

    const artworkKey = moving ? HUNTER_TORSO : HUNTER_ART;
    if (artwork.texture.key !== artworkKey) artwork.setTexture(artworkKey);
    artwork.setPosition(player.x, renderY)
      .setRotation(facing + sway)
      .setDisplaySize(width, height)
      .setVisible(player.visible)
      .setAlpha(player.alpha);
    if (artwork.depth !== depth) artwork.setDepth(depth);
    if (artwork.tintTopLeft !== player.tintTopLeft) artwork.setTint(player.tintTopLeft);
    shadow.setPosition(player.x + 3, player.y + 20).setScale(1 - bounce * 0.026);
    shadow.setAlpha(player.alpha * (1 - bounce * 0.06));
    if (shadow.depth !== depth - 1) shadow.setDepth(depth - 1);

    legs.forEach(({ image, joint }, index) => {
      image.setVisible(moving);
      if (!moving) return;
      const legPhase = phase + index * Math.PI;
      const swing = Math.cos(legPhase) * stride;
      const lift = Math.max(0, Math.sin(legPhase)) * 6 * stride;
      const jointX = (joint.x - 0.5) * width;
      const jointY = (joint.y - 0.5) * height;
      const x = player.x + jointX * cos - jointY * sin + directionX * 4 * swing;
      const y = renderY + jointX * sin + jointY * cos + directionY * 4 * swing - lift;
      const rotation = facing + swing * 0.19;
      image.setPosition(x, y).setRotation(rotation).setDisplaySize(width, height).setAlpha(player.alpha);
      if (image.depth !== depth - 0.2) image.setDepth(depth - 0.2);
      if (image.tintTopLeft !== player.tintTopLeft) image.setTint(player.tintTopLeft);

      if (contact !== before && before === index) {
        const footX = joint.soleX * width;
        const footY = joint.soleY * height;
        const footCos = Math.cos(rotation);
        const footSin = Math.sin(rotation);
        showStepDust(scene, x + footX * footCos - footY * footSin,
          y + lift + footX * footSin + footY * footCos, directionX, directionY);
        scene.game.events.emit("audio:event", "player.footstep");
      }
    });
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, sync);
  player.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, sync);
    artwork.destroy();
    legs.forEach(({ image }) => image.destroy());
  });
  sync(0);
  return true;
}

function showStepDust(scene: Phaser.Scene, x: number, y: number, dx: number, dy: number): void {
  const dust = scene.add.ellipse(x, y, 13, 6, 0xb59c7e, 0.36).setName("player-footstep");
  dust.setDepth(y - 1).setRotation(Math.atan2(dy, dx));
  scene.tweens.add({
    targets: dust,
    x: x - dx * 8,
    y: y - dy * 8,
    scaleX: 1.8,
    scaleY: 1.6,
    alpha: 0,
    duration: 280,
    onComplete: () => dust.destroy(),
  });
}
