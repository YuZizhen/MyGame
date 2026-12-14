import Phaser from "phaser";
import type { ItemInstance } from "../domain/loadout";
import { attachHunterWeapons, HUNTER_ARMS } from "./HunterWeapons";

const HUNTER_ART = "player-artwork";
const HUNTER_READY = "player-ready-body";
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
  const point = ([x, y]: readonly [number, number]) => ({
    x: (left + x * scale) / source.width,
    y: (top + y * scale) / source.height,
  });
  const cutPart = (key: string, shape: readonly (readonly [number, number])[], base: Phaser.Textures.CanvasTexture) => {
    const outline = new Path2D();
    for (const [index, [x, y]] of shape.entries()) {
      const px = left + x * scale;
      const py = top + y * scale;
      if (index === 0) outline.moveTo(px, py);
      else outline.lineTo(px, py);
    }
    outline.closePath();
    base.context.save();
    base.context.globalCompositeOperation = "destination-out";
    base.context.fill(outline);
    base.context.restore();

    const part = texture(key);
    part.context.save();
    part.context.clip(outline);
    part.context.drawImage(source, 0, 0);
    part.context.restore();
    part.refresh();
    return part.get();
  };
  const ready = texture(HUNTER_READY);
  ready.context.drawImage(source, 0, 0);
  for (const arm of HUNTER_ARMS) {
    const joint = point(arm.joint);
    const hand = point(arm.hand);
    cutPart(arm.key, arm.outline, ready).customData = {
      joint,
      hand: { x: hand.x - joint.x, y: hand.y - joint.y },
    };
  }
  ready.refresh();
  const torso = texture(HUNTER_TORSO);
  torso.context.drawImage(ready.getCanvas(), 0, 0);
  for (const leg of LEGS) {
    const joint = point(leg.joint);
    const sole = point(leg.sole);
    // Origins within the padded, trimmed texture. The sole is relative to the joint.
    cutPart(leg.key, leg.outline, torso).customData = {
      ...joint,
      soleX: sole.x - joint.x,
      soleY: sole.y - joint.y,
    };
  }
  torso.refresh();
}

export function attachHunterMovement(
  scene: Phaser.Scene,
  player: Phaser.Physics.Arcade.Sprite,
  shadow: Phaser.GameObjects.Image,
  currentPose: () => { rolling: boolean; weapon?: ItemInstance; reload: number },
) {
  if (!scene.textures.exists(HUNTER_TORSO)) return undefined;
  player.cameraFilter = 0x7fffffff;
  const artwork = scene.add.image(player.x, player.y, HUNTER_ART).setName(HUNTER_ART);
  const legs = LEGS.map((leg) => {
    const image = scene.add.image(player.x, player.y, leg.key).setName(leg.key);
    const joint = image.frame.customData as LegJoint;
    return { image: image.setOrigin(joint.x, joint.y), joint };
  });
  const weapons = attachHunterWeapons(scene);
  let previousX = player.x;
  let previousY = player.y;
  let travel = 0;
  let lastMotionAt = -Infinity;
  let directionX = 0;
  let directionY = 0;

  const sync = (time: number): void => {
    const { rolling, weapon, reload } = currentPose();
    const dx = player.x - previousX;
    const dy = player.y - previousY;
    previousX = player.x;
    previousY = player.y;
    const distance = Math.hypot(dx, dy);
    const speed = player.body?.velocity.length() ?? 0;
    const canWalk = player.visible && !rolling && speed > 0 && distance <= MAX_FRAME_MOVEMENT;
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

    const artworkKey = moving ? HUNTER_TORSO : HUNTER_READY;
    if (artwork.texture.key !== artworkKey) artwork.setTexture(artworkKey);
    artwork.setPosition(player.x, renderY)
      .setRotation(facing + sway)
      .setDisplaySize(width, height)
      .setVisible(player.visible)
      .setAlpha(player.alpha);
    if (artwork.depth !== depth) artwork.setDepth(depth);
    if (artwork.tintTopLeft !== player.tintTopLeft) artwork.setTint(player.tintTopLeft);
    shadow.setPosition(player.x + 6, player.y + 13).setDisplaySize(104 - bounce * 3, 64 - bounce * 2);
    shadow.setAlpha(player.alpha * (1 - bounce * 0.06));
    if (shadow.depth !== depth - 1) shadow.setDepth(depth - 1);
    weapons.render({
      x: player.x, y: renderY, rotation: facing + sway, width, height, depth,
      alpha: player.alpha, visible: player.visible, tint: player.tintTopLeft,
    }, time, weapon, reload, Math.sin(phase) * stride);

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
    weapons.destroy();
  });
  sync(0);
  return weapons;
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
