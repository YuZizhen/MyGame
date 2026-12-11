import Phaser from "phaser";
import type { ItemInstance } from "../domain/loadout";
import { weaponArtworkKey } from "./InventoryArtwork";
import { meleeLook, weaponLook, type MeleeLook } from "./WeaponAppearance";

export const HUNTER_ARMS = [
  {
    key: "player-support-arm",
    joint: [172, 96],
    hand: [324, 98],
    outline: [[155, 55], [224, 37], [286, 53], [351, 76], [357, 114],
      [328, 133], [294, 111], [251, 99], [215, 106], [176, 115], [155, 94]],
  },
  {
    key: "player-weapon-arm",
    joint: [209, 248],
    hand: [302, 301],
    outline: [[188, 252], [216, 246], [237, 252], [259, 262], [275, 269],
      [307, 257], [338, 281], [337, 320], [302, 340], [266, 327],
      [220, 320], [190, 291]],
  },
] as const;

// Grip and muzzle coordinates are normalized to each trimmed inventory cutout.
const WEAPON_ART = {
  blade: { size: 63, grip: [0.19, 0.84], angle: 0.39 },
  axe: { size: 57, grip: [0.18, 0.86], angle: 0.78 },
  pistol: { size: 37, grip: [0.15, 0.72], angle: 0, muzzle: [0.96, 0.21], support: [0.31, 0.53] },
  rifle: { size: 65, grip: [0.32, 0.66], angle: 0.63, muzzle: [0.98, 0.051], support: [0.57, 0.45] },
  "ember-projector": { size: 56, grip: [0.17, 0.68], angle: 0.14, muzzle: [0.97, 0.27], support: [0.46, 0.41] },
  "arc-projector": { size: 66, grip: [0.14, 0.67], angle: 0.23, muzzle: [0.98, 0.39], support: [0.58, 0.52] },
  "crystal-staff": { size: 87, grip: [0.39, 0.63], angle: 0.79, muzzle: [0.97, 0.04], support: [0.55, 0.49] },
  "crystal-saw": { size: 65, grip: [0.09, 0.53], angle: 0.08, support: [0.31, 0.21] },
} as const;

const heldWeaponKey = (look: keyof typeof WEAPON_ART) => weaponArtworkKey(look === "ember-projector" ? "ember-nozzle" : look);

type Point = { x: number; y: number };
type Arm = { image: Phaser.GameObjects.Image; joint: Point; hand: Point };
type BodyPose = Point & { width: number; height: number; rotation: number; depth: number; alpha: number; tint: number; visible: boolean };

const SWING = {
  blade: { duration: 190, followThrough: 0.27, start: -0.52, end: 1.20 },
  axe: { duration: 330, followThrough: 0.41, start: -0.94, end: 1.55 },
  "crystal-saw": { duration: 155, followThrough: 0.25, start: -0.21, end: 0.29 },
} as const;

export function attachHunterWeapons(scene: Phaser.Scene) {
  const [support, primary] = HUNTER_ARMS.map(({ key }): Arm => {
    const image = scene.add.image(0, 0, key).setName(key);
    const { joint, hand } = image.frame.customData as Pick<Arm, "joint" | "hand">;
    return { image: image.setOrigin(joint.x, joint.y), joint, hand };
  });
  const weapon = scene.add.image(0, 0, weaponArtworkKey("blade")).setName("player-held-weapon");
  const pack = scene.add.image(0, 0, weaponArtworkKey("ember-pack")).setName("player-ember-pack").setVisible(false);
  const hose = scene.add.graphics().setName("player-ember-hose").setVisible(false);
  let swing: { startedAt: number; look: MeleeLook; temporary: boolean } | undefined;
  let shotAt = -Infinity;
  let shotLook: ReturnType<typeof weaponLook> | undefined;
  let muzzle: Point | undefined;

  const render = (pose: BodyPose, time: number, item: ItemInstance | undefined, reload: number, stride: number): void => {
    if (!pose.visible) {
      support.image.setVisible(false);
      primary.image.setVisible(false);
      weapon.setVisible(false);
      pack.setVisible(false);
      hose.setVisible(false);
      muzzle = undefined;
      return;
    }
    const motion = swing ? SWING[swing.look] : undefined;
    const elapsed = swing && motion ? Math.max(0, (time - swing.startedAt) / motion.duration) : 1;
    if (elapsed >= 1) swing = undefined;
    const look = swing?.temporary ? swing.look : weaponLook(item);
    const art = WEAPON_ART[look];
    const key = heldWeaponKey(look);
    const ranged = "muzzle" in art;
    const rifle = look === "rifle" || look === "arc-projector";
    const recoil = ranged && shotLook === look ? Phaser.Math.Clamp(1 - (time - shotAt) / (rifle ? 154 : 100), 0, 1) ** 2 : 0;
    const reloadTilt = ranged ? reload * 0.58 : 0;
    let swingArc = 0;
    if (!ranged && swing && motion) {
      swingArc = elapsed <= motion.followThrough
        ? Phaser.Math.Linear(motion.start, motion.end, Phaser.Math.Easing.Cubic.Out(elapsed / motion.followThrough))
        : motion.end * ((1 - elapsed) / (1 - motion.followThrough)) ** 2;
    }
    const armAngle = ranged ? -0.60 + reloadTilt + recoil * (rifle ? 0.11 : 0.22) : -0.18 + stride * 0.12 + swingArc * 0.58;
    const transformed = (x: number, y: number): Point => ({
      x: pose.x + x * Math.cos(pose.rotation) - y * Math.sin(pose.rotation),
      y: pose.y + x * Math.sin(pose.rotation) + y * Math.cos(pose.rotation),
    });
    const shoulder = (arm: Arm) => transformed((arm.joint.x - 0.5) * pose.width, (arm.joint.y - 0.5) * pose.height);
    const firingShoulder = shoulder(primary);
    if (ranged) {
      const kick = recoil * (rifle ? 8 : 3);
      firingShoulder.x -= Math.cos(pose.rotation) * kick;
      firingShoulder.y -= Math.sin(pose.rotation) * kick;
    }
    const held = placeArm(primary, pose, firingShoulder, pose.rotation + armAngle, 1, pose.depth + 0.2);

    if (weapon.texture.key !== key) weapon.setTexture(key);
    weapon.setOrigin(...art.grip)
      .setScale(art.size * pose.width / 82 / Math.max(weapon.width, weapon.height))
      .setPosition(held.x, held.y)
      .setRotation(pose.rotation + art.angle + (ranged ? reloadTilt - recoil * (rifle ? 0.13 : 0.29) : swingArc))
      .setVisible(scene.textures.exists(key))
      .setAlpha(pose.alpha);
    if (weapon.depth !== pose.depth + 0.1) weapon.setDepth(pose.depth + 0.1);
    if (weapon.tintTopLeft !== pose.tint) weapon.setTint(pose.tint);
    const shoulderPoint = shoulder(support);
    if ("support" in art) {
      const brace = weaponPoint(weapon, art.support);
      const x = brace.x - shoulderPoint.x;
      const y = brace.y - shoulderPoint.y;
      const handX = support.hand.x * pose.width;
      const handY = support.hand.y * pose.height;
      const rotation = Math.atan2(y, x) - Math.atan2(handY, handX);
      const reach = Math.hypot(x, y) / Math.hypot(handX, handY);
      placeArm(support, pose, shoulderPoint, rotation, Phaser.Math.Clamp(reach, 0.63, 1.3), pose.depth + 0.19);
      muzzle = ranged && weapon.visible ? weaponPoint(weapon, art.muzzle) : undefined;
    } else {
      // Tuck the far arm against the coat in melee, with a small counter-swing for balance.
      const tuckedAngle = 2.33 - stride * 0.09 - swingArc * 0.13;
      placeArm(support, pose, shoulderPoint, pose.rotation + tuckedAngle, 0.69, pose.depth - 0.1);
      muzzle = undefined;
    }

    const showPack = look === "ember-projector" && weapon.visible;
    pack.setVisible(showPack);
    hose.setVisible(showPack);
    if (showPack) {
      const center = transformed(-23, 0);
      pack.setPosition(center.x, center.y).setRotation(pose.rotation - Math.PI / 2)
        .setScale(pose.width * 0.55 / Math.max(pack.width, pack.height)).setAlpha(pose.alpha);
      if (pack.depth !== pose.depth + 0.045) pack.setDepth(pose.depth + 0.045);
      if (pack.tintTopLeft !== pose.tint) pack.setTint(pose.tint);
      const outlet = transformed(-32, 9);
      const curve = transformed(-13, 39);
      const intake = weaponPoint(weapon, [0.075, 0.94]);
      const points = new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(outlet), new Phaser.Math.Vector2(curve), new Phaser.Math.Vector2(intake),
      ).getPoints(12);
      if (hose.depth !== pose.depth + 0.07) hose.setDepth(pose.depth + 0.07);
      hose.clear().setAlpha(pose.alpha).lineStyle(5, 0x171310, 0.92).strokePoints(points)
        .lineStyle(1.5, 0xa56830, 0.82).strokePoints(points);
    }
  };

  return {
    render,
    swing(time: number, meleeWeapon: ItemInstance | undefined, temporary: boolean) {
      swing = { startedAt: time, look: meleeLook(meleeWeapon), temporary };
    },
    shoot(time: number, item: ItemInstance): Point | undefined {
      shotAt = time;
      shotLook = weaponLook(item);
      return weapon.texture.key === heldWeaponKey(shotLook) ? muzzle : undefined;
    },
    destroy() {
      support.image.destroy();
      primary.image.destroy();
      weapon.destroy();
      pack.destroy();
      hose.destroy();
    },
  };
}

function placeArm(arm: Arm, pose: BodyPose, shoulder: Point, rotation: number, reach: number, depth: number): Point {
  const { image, hand } = arm;
  image.setPosition(shoulder.x, shoulder.y).setRotation(rotation)
    .setDisplaySize(pose.width * reach, pose.height * reach)
    .setAlpha(pose.alpha).setVisible(true);
  if (image.depth !== depth) image.setDepth(depth);
  if (image.tintTopLeft !== pose.tint) image.setTint(pose.tint);
  return {
    x: shoulder.x + (hand.x * pose.width * Math.cos(rotation) - hand.y * pose.height * Math.sin(rotation)) * reach,
    y: shoulder.y + (hand.x * pose.width * Math.sin(rotation) + hand.y * pose.height * Math.cos(rotation)) * reach,
  };
}

function weaponPoint(weapon: Phaser.GameObjects.Image, point: readonly [number, number]): Point {
  const x = (point[0] - weapon.originX) * weapon.displayWidth;
  const y = (point[1] - weapon.originY) * weapon.displayHeight;
  return {
    x: weapon.x + x * Math.cos(weapon.rotation) - y * Math.sin(weapon.rotation),
    y: weapon.y + x * Math.sin(weapon.rotation) + y * Math.cos(weapon.rotation),
  };
}
