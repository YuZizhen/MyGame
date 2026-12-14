import * as T from "three";
import { band, glow, line, mesh, node, orb, weld } from "./model";
import { pauldron, plate, regalia } from "./Regalia";
import { rites } from "./Rites";
import { relics } from "./Relics";
import type { MeleeLook, RangedLook } from "../game/WeaponAppearance";

export type Relic = MeleeLook | RangedLook;

const { sin, cos, PI } = Math;
const bone = (p: T.Object3D, x = 0, y = 0, z = 0) => node(p, new T.Bone(), x, y, z);
const basic = (color: number) => new T.MeshBasicMaterial({ color });
const steel = (color: number, metalness = 0.62, roughness = 0.36) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });

function mantle(parent: T.Bone, cloth: T.Material) {
  const width = 30,
    rows = 32;
  const g = new T.PlaneGeometry(1, 1, width, rows);
  const pos = g.getAttribute("position");
  const indices: number[] = [],
    weights: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const v = Math.floor(i / (width + 1)) / rows,
      u = ((i % (width + 1)) / width) * 2 - 1;
    const hem = v ** 9 * (0.065 * cos(23 * u) + 0.024 * sin(41 * u) + 0.14 * u * u);
    pos.setXYZ(i, u * (0.32 + v * 0.24), -1.35 * v + hem, 0.14 * u * u - 0.12 * v + 0.038 * cos(16 * u + v * 2));
    const j = Math.min(3, Math.floor(v * 4)),
      f = v * 4 - j;
    indices.push(j, j + 1, 0, 0);
    weights.push(1 - f, f, 0, 0);
  }
  g.computeVertexNormals();
  g.setAttribute("skinIndex", new T.Uint16BufferAttribute(indices, 4));
  g.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
  const cape = node(parent, new T.SkinnedMesh(g, cloth), 0, 0.595, -0.22);
  cape.castShadow = cape.receiveShadow = true;
  cape.frustumCulled = false;
  const spine = [bone(cape)];
  for (let i = 1; i <= 4; i++) spine.push(bone(spine[i - 1], 0, -1.35 / 4));
  cape.updateWorldMatrix(true, true);
  cape.bind(new T.Skeleton(spine), cape.matrixWorld.clone());
  return spine;
}

function embroidered(cloth: T.MeshStandardMaterial, patina: T.Texture) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(patina.image as HTMLCanvasElement, 0, 0);
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "#275464";
  ctx.fillRect(0, 0, 512, 512);
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = "#b98d51";
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.68;
  for (const x of [13, 25, 487, 499]) ctx.strokeRect(x, 0, 1, 512);
  ctx.translate(256, 180);
  ctx.scale(1.58, 1);
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(0, -108);
    ctx.lineTo(49, -9);
    ctx.lineTo(0, 114);
    ctx.moveTo(0, -45);
    ctx.lineTo(16, -9);
    ctx.lineTo(0, 42);
    ctx.moveTo(4, 51);
    ctx.lineTo(82, -48);
    ctx.stroke();
    ctx.scale(-1, 1);
  }
  const m = cloth.clone();
  m.map = new T.CanvasTexture(canvas);
  m.color.set(0xffffff);
  return m;
}

export function hunter(scene: T.Scene, halo: T.Texture, patina: T.Texture, inDungeon = false) {
  const iron = steel(0x394352, 0.76, 0.39),
    shade = steel(0x182135, 0.78, 0.33),
    gold = steel(0xb7773d, 0.72, 0.44);
  const edge = steel(0xffda88, 0.65, 0.29),
    leather = steel(0x442823, 0.09, 0.79),
    boot = steel(0x211a1d, 0.1, 0.7);
  const cloth = steel(0x255966, 0.03, 0.97),
    dark = basic(0x08070a),
    light = basic(0xffb548);
  const crystal = new T.MeshStandardMaterial({
    color: 0x00a6ef,
    emissive: 0x006fbf,
    roughness: 0.18,
    metalness: 0.25,
    flatShading: true,
  });
  cloth.side = T.DoubleSide;
  for (const m of [iron, gold, shade, leather, boot, cloth, edge]) {
    m.map = patina;
    m.bumpMap = patina;
    m.bumpScale = m === cloth ? 0.002 : 0.00084;
  }
  const root = node(scene, new T.Group());
  const effects = rites(root, halo, inDungeon);
  function contact(w: number, d: number) {
    const m = mesh(
      root,
      new T.PlaneGeometry(w, d),
      new T.MeshBasicMaterial({
        color: 0x030408,
        map: halo,
        transparent: true,
        opacity: 0.93,
        depthWrite: false,
      }),
      0,
      0.018,
    );
    m.rotation.x = -PI / 2;
    return m;
  }
  contact(2.21, 1.45);
  const pivot = bone(root),
    hips = bone(pivot),
    chest = bone(hips, 0, 0.02);
  const cape = mantle(chest, embroidered(cloth, patina));
  // Overlapping cuirass plates and the raised brass borders follow the ribs.
  band(chest, leather, 0.28, 0.286, 0.21, 0.53, 0.71);
  for (let i = 0; i < 4; i++) {
    const y = 0.14 + 0.094 * i,
      r = 0.211 + 0.016 * i;
    band(chest, iron, y, r, r + 0.028, 0.125, 0.74);
    band(chest, gold, y - 0.058, r + 0.026, r + 0.031, 0.016, 0.74);
  }
  orb(chest, iron, 0, 0.445, 0, 0.313, 0.201, 0.208);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = 0.3 + 0.087 * i;
      line(
        chest,
        i === 2 ? edge : gold,
        0.012,
        [0, y - 0.067, 0.196],
        [0.149 * s, y, 0.164],
        [s * 0.26, y + 0.052, 0.09],
      );
    }
    line(chest, shade, 0.018, [0.018 * s, 0.24, 0.18], [0.1 * s, 0.41, 0.185], [s * 0.2, 0.544, 0.139]);
    orb(chest, gold, s * 0.206, 0.498, 0.126, 0.03, 0.03, 0.03);
  }
  band(hips, leather, 0.028, 0.248, 0.268, 0.131, 0.78);
  for (const y of [-0.033, 0.093]) band(hips, gold, y, 0.267, 0.27, 0.014, 0.78);
  for (let i = 0; i < 14; i++)
    orb(hips, gold, 0.268 * sin(i * 0.449), 0.035, 0.206 * cos(i * 0.449), 0.015, 0.015, 0.015);
  mesh(hips, new T.BoxGeometry(0.118, 0.109, 0.035), gold, 0, 0.03, 0.211);
  mesh(hips, new T.BoxGeometry(0.087, 0.074, 0.039), boot, 0, 0.03, 0.211);
  for (const s of [-1, 1]) {
    const pouch = bone(hips, 0.23 * s, -0.061, 0.124);
    pouch.rotation.y = s * 0.72;
    mesh(pouch, new T.BoxGeometry(0.14, 0.155, 0.078), leather);
    mesh(pouch, new T.BoxGeometry(0.145, 0.067, 0.08), boot, 0, 0.04, 0.01);
    orb(pouch, gold, 0, 0.012, 0.054, 0.012, 0.013, 0.01);
    weld(pouch);
  }
  const lamp = bone(hips, 0.323, -0.144, 0.013);
  band(lamp, light, 0, 0.058, 0.053, 0.14, 1, 6);
  for (const s of [-1, 1]) {
    band(lamp, gold, s * 0.081, 0.074, 0.074, 0.03, 1, 6);
    for (const t of [-1, 1]) line(lamp, shade, 0.008, [s * 0.039, -0.07, t * 0.043], [s * 0.039, 0.07, t * 0.043]);
  }
  line(lamp, gold, 0.009, [-0.043, 0.08, 0], [-0.026, 0.157, 0], [0.039, 0.08, 0]);
  node(lamp, glow(halo, 0xff770e, 0.62), 0, 0, 0.064);
  node(lamp, new T.PointLight(0xff821e, 0.65, 0.84), 0, 0, 0.11);
  // The cowl frames the dark visor, with a narrow incandescent slit.
  const head = bone(chest, 0, 0.635, 0.024);
  orb(head, cloth, 0, 0.173, -0.025, 0.206, 0.237, 0.2);
  orb(head, shade, 0, 0.149, 0.043, 0.178, 0.195, 0.17);
  orb(head, dark, 0, 0.145, 0.087, 0.171, 0.156, 0.147);
  for (const s of [-1, 1]) {
    line(
      head,
      cloth,
      0.044,
      [0, 0.366, 0.041],
      [s * 0.142, 0.303, 0.102],
      [s * 0.179, 0.149, 0.101],
      [s * 0.142, 0.009, 0.122],
    );
    line(
      head,
      gold,
      0.012,
      [0, 0.238, 0.239],
      [s * 0.127, 0.264, 0.177],
      [s * 0.161, 0.159, 0.154],
      [s * 0.095, 0.01, 0.181],
    );
    const eye = orb(head, light, s * 0.065, 0.184, 0.22, 0.055, 0.012, 0.013);
    eye.rotation.z = s * 0.18;
    eye.rotation.y = s * 0.42;
    node(head, glow(halo, 0xff5206, 0.196), s * 0.056, 0.18, 0.23);
    line(head, iron, 0.018, [s * 0.01, -0.006, 0.188], [s * 0.069, 0.073, 0.216], [s * 0.138, 0.135, 0.182]);
  }
  line(head, gold, 0.012, [0, 0.35, 0.144], [0, 0.245, 0.239], [0, 0.128, 0.243]);
  for (let i = 0; i < 3; i++) {
    const wrap = mesh(
      chest,
      new T.TorusGeometry(0.245 - i * 0.017, 0.061, 9, 40),
      cloth,
      0,
      0.594 + i * 0.043,
      0.011,
    );
    wrap.rotation.x = PI / 2 - 0.17;
    wrap.rotation.y = i % 2 ? 0.22 : -0.2;
    wrap.scale.y = 0.8;
  }
  const jewel = mesh(chest, new T.OctahedronGeometry(0.078), gold, 0, 0.477, 0.211);
  jewel.scale.set(0.78, 1.23, 0.47);
  mesh(chest, new T.OctahedronGeometry(0.04), light, 0, 0.48, 0.24);
  node(chest, glow(halo, 0xff6508, 0.46), 0, 0.48, 0.27);

  const { ember, core } = regalia(head, chest, hips, shade, gold, halo);
  const limbs = [-1, 1].map((s) => {
    const thigh = bone(hips, 0.146 * s, -0.036, 0),
      shin = bone(thigh, 0, -0.43);
    const foot = bone(shin, 0, -0.431);
    band(thigh, boot, -0.21, 0.135, 0.105, 0.432, 0.99);
    band(thigh, iron, -0.125, 0.147, 0.155, 0.234, 0.99, 12);
    for (const y of [-0.14, -0.233]) band(thigh, gold, y, 0.156, 0.158, 0.015, 0.99, 12);
    band(shin, boot, -0.242, 0.092, 0.078, 0.37);
    band(shin, iron, -0.203, 0.125, 0.094, 0.301, 0.98, 12);
    for (const y of [-0.062, -0.296, -0.349])
      band(shin, gold, y, y > -0.1 ? 0.13 : 0.098, y > -0.1 ? 0.13 : 0.098, 0.019);
    orb(shin, iron, 0, -0.01, 0.043, 0.124, 0.136, 0.112);
    plate(shin, shade, [0, 0.076, 0.127], [0.02 * s, -0.313, 0.105], 0.095, 0.058);
    line(shin, gold, 0.009, [0, 0.067, 0.152], [0, -0.048, 0.188], [0.02 * s, -0.31, 0.105]);
    line(shin, gold, 0.011, [-0.106, 0.021, 0.096], [0, 0.052, 0.151], [0.106, 0.021, 0.096]);
    orb(foot, boot, 0, -0.027, 0.061, 0.114, 0.095, 0.203);
    orb(foot, iron, 0, -0.04, 0.168, 0.113, 0.069, 0.124);
    band(foot, leather, 0.028, 0.098, 0.105, 0.051);
    orb(foot, boot, 0, -0.098, 0.075, 0.119, 0.039, 0.211);
    const arm = bone(chest, 0.331 * s, 0.525),
      fore = bone(arm, 0, -0.333),
      fist = bone(fore, 0, -0.302);
    band(arm, boot, -0.171, 0.116, 0.083, 0.352);
    orb(arm, iron, 0, 0.025, 0, 0.177, 0.157, 0.177);
    pauldron(arm, s, shade, gold, ember, halo);
    for (let i = 0; i < 3; i++) {
      const y = 0.041 - 0.081 * i,
        r = 0.184 - 0.013 * i;
      band(arm, i === 0 ? shade : iron, y, r - 0.032, r, 0.095, 0.99, 12);
      band(arm, gold, y - 0.045, r, r + 0.004, 0.015, 0.99, 12);
    }
    for (let i = 0; i < 10; i++)
      orb(arm, edge, 0.173 * sin(i * 0.628), 0.021, 0.173 * cos(i * 0.628), 0.012, 0.012, 0.012);
    orb(fore, boot, 0, 0, 0, 0.095, 0.107, 0.094);
    band(fore, iron, -0.15, 0.116, 0.073, 0.25, 1, 12);
    for (let i = 0; i < 4; i++)
      band(fore, i % 3 ? shade : gold, -0.048 - i * 0.067, 0.12 - i * 0.011, 0.119 - i * 0.011, 0.024, 1, 12);
    orb(fist, boot, 0, -0.015, 0, 0.082, 0.093, 0.086);
    for (let i = 0; i < 4; i++) orb(fist, leather, -0.048 + i * 0.031, -0.039, 0.046, 0.02, 0.056, 0.037);
    [thigh, shin, foot, arm, fore, fist].forEach(weld);
    return { s, thigh, shin, foot, arm, fore, fist, shadow: contact(0.73, 0.89) };
  });
  [chest, hips, lamp, head].forEach(weld);

  const grip = bone(limbs[0].fist),
    blade = bone(grip),
    staff = bone(grip);
  band(blade, leather, -0.013, 0.031, 0.031, 0.36);
  band(blade, gold, 0.161, 0.061, 0.058, 0.084);
  orb(blade, gold, 0, -0.202, 0, 0.048, 0.062, 0.048);
  line(
    blade,
    gold,
    0.032,
    [-0.222, 0.228, 0],
    [-0.142, 0.197, 0],
    [0, 0.164, 0],
    [0.142, 0.197, 0],
    [0.222, 0.228, 0],
  );
  const metal = steel(0xc1d2d9, 0.44, 0.24);
  band(blade, metal, 0.64, 0.053, 0.09, 0.946, 0.44, 4);
  band(blade, metal, 1.19, 0, 0.053, 0.16, 0.44, 4);
  line(blade, gold, 0.009, [0, 0.177, 0.032], [0, 0.62, 0.042], [0, 1.1, 0.012]);
  for (const s of [-1, 1]) {
    line(blade, edge, 0.006, [s * 0.09, 0.188, 0], [s * 0.072, 0.62, 0], [s * 0.053, 1.11, 0]);
    plate(blade, shade, [0, 0.145, 0.033], [s * 0.272, 0.344, 0.021], 0.056);
    line(blade, ember, 0.009, [0, 0.142, 0.066], [s * 0.128, 0.217, 0.071], [s * 0.27, 0.343, 0.028]);
    line(blade, core, 0.007, [s * 0.044, 0.216, 0.034], [s * 0.033, 0.66, 0.031], [0, 1.253, 0.006]);
    for (let i = 0; i < 6; i++)
      line(blade, ember, 0.006, [0, 0.31 + i * 0.101, 0.047], [s * 0.036, 0.346 + i * 0.101, 0.034]);
  }
  node(blade, glow(halo, 0xff4600, 0.55), 0, 0.22, 0.071);
  const bladeAura = node(blade, glow(halo, 0xff6600, 0.41), 0, 0.8, 0.06);
  band(staff, shade, 0.186, 0.032, 0.026, 1.81);
  for (const y of [-0.715, -0.53, 0.68, 0.87, 0.981]) band(staff, gold, y, 0.048, 0.052, 0.046);
  for (const s of [-1, 1]) {
    line(staff, gold, 0.025, [0, 0.874, 0], [s * 0.152, 1.103, 0], [s * 0.134, 1.31, 0]);
    line(staff, iron, 0.017, [0, 0.772, 0], [s * 0.193, 1.029, 0], [s * 0.174, 1.216, 0]);
  }
  const gem = mesh(staff, new T.OctahedronGeometry(0.117), crystal, 0, 1.217);
  gem.scale.y = 2;
  const orbit = node(staff, new T.Group(), 0, 1.22);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    mesh(orbit, new T.OctahedronGeometry(0.039), crystal, 0.229 * cos(a), 0.229 * sin(a), 0).scale.y = 1.62;
  }
  mesh(orbit, new T.TorusGeometry(0.229, 0.007, 5, 36), gold);
  weld(orbit);
  const flare = node(staff, glow(halo, 0x209eff, 1.25), 0, 1.217);
  const shine = node(grip, new T.PointLight(0x40dfff, 2, 3), 0, 1.185);
  weld(staff);
  weld(blade);
  const tip = bone(grip, 0, 1.26);
  const equip = relics(grip, chest, shade, gold, halo);
  const aim = new T.Quaternion();
  const sight = new T.Quaternion();
  const toeHeight = 0.131;
  return {
    root,
    tip,
    pose(
      t: number,
      phase: number,
      run: number,
      roll: number,
      attack: number,
      look: Relic,
      reload = 0,
      drive = 0,
      loaded = false,
    ) {
      const magic = look === "crystal-staff";
      const fold = sin(PI * roll),
        hit = sin(PI * attack) ** 2,
        gait = run * (1 - fold);
      const wind = sin(PI * Math.min(attack / 0.38, 1)),
        slash = sin(PI * Math.max(0, (attack - 0.27) / 0.73)) * (magic ? 0.4 : 1);
      pivot.rotation.x = 2 * PI * roll;
      pivot.position.y = 1.007 - 0.46 * fold - 0.049 * gait * Math.cos(phase * 2) - 0.071 * hit;
      hips.rotation.y = 0.09 * sin(phase) * gait;
      chest.rotation.set(
        0.04 + gait * 0.17 + 0.88 * fold + 0.14 * hit,
        0.16 - 0.18 * sin(phase) * gait + 0.65 * slash - 0.63 * wind,
        0.06 * sin(phase) * gait,
      );
      head.rotation.set(-0.06 - 0.14 * gait + 0.024 * sin(t * 2.3) + fold * 0.51, -chest.rotation.y * 0.72, 0);
      chest.scale.y = 1 + 0.013 * sin(2.3 * t);
      lamp.rotation.x = sin(phase) * 0.38 * gait + 0.08 * sin(t * 2);
      cape.forEach((b, i) => {
        b.rotation.x =
          (i === 0 ? 0.33 + gait * 0.45 : 0.057) +
          0.064 * sin(t * 3 - i * 0.76) +
          0.061 * gait * cos(phase - i * 0.79) -
          0.29 * fold;
        b.rotation.z = 0.034 * sin(t * 2.2 - i * 0.76) + 0.041 * gait * sin(phase - i);
      });
      for (const { s, thigh, shin, foot, arm, fore, shadow } of limbs) {
        const swing = cos(phase) * s * gait;
        const lift = Math.max(0, -sin(phase) * s) * gait;
        const z = 0.082 * s + 0.342 * swing - 0.054 * hit;
        const h = pivot.position.y - 0.036 - toeHeight - 0.245 * lift;
        const bend = Math.acos(Math.min(1, Math.hypot(h, z) / 0.861));
        const hip = -Math.atan2(z, h) - bend;
        thigh.rotation.set(T.MathUtils.lerp(hip, -1.96, fold), s * 0.13, s * 0.109);
        shin.rotation.x = T.MathUtils.lerp(2 * bend, 2.2, fold);
        foot.rotation.x = -hip - 2 * bend + 0.53 * lift + fold * 0.37;
        shadow.position.set(s * 0.232, 0.018, z + 0.055);
        shadow.visible = fold < 0.1;
        const main = s < 0;
        arm.rotation.order = "YXZ";
        arm.rotation.set(
          -0.11 + 0.46 * swing - 0.79 * fold - (main ? 0.82 * hit : 0.21 * wind),
          main ? (magic ? -0.22 : -1.24) * wind + 0.88 * slash : -0.11,
          s * (0.205 + (main ? 0.19 : 0.015) + 0.17 * hit),
        );
        fore.rotation.x =
          -(main ? 0.885 : 0.43) - 0.24 * gait - 0.84 * fold + (main ? 0.39 * slash : 0) - 0.45 * reload;
      }
      grip.rotation.set(
        (magic ? 1.61 : 2.34) + (magic ? 1.32 : 0.61) * hit - 0.81 * wind - 0.035 * sin(t * 2),
        -0.12,
        1.06 - 0.92 * hit,
      );
      if (look === "pistol" || look === "rifle" || look === "ember-projector" || look === "arc-projector") {
        // Cancel the wrist's gait rotation to keep the held relic pointing at the cursor.
        const { arm, fore } = limbs[0];
        arm.rotation.set(-0.89 + 0.31 * hit, -0.05, -0.13);
        fore.rotation.x = -0.54 - 0.78 * reload;
        limbs[1].arm.rotation.set(-0.79, -0.67, 0.08);
        limbs[1].fore.rotation.x = -0.91;
        aim.copy(hips.quaternion).multiply(chest.quaternion).multiply(arm.quaternion).multiply(fore.quaternion);
        grip.quaternion
          .copy(aim.invert())
          .multiply(sight.setFromEuler(new T.Euler(Math.PI / 2 - 0.11 * hit - 0.85 * reload, 0.19, 0, "YXZ")));
      }
      if (look === "crystal-saw") {
        const tremor = drive * sin(87 * t) * (loaded ? 0.033 : 0.011);
        chest.rotation.x += drive * 0.16;
        const { arm, fore } = limbs[0];
        arm.rotation.set(-0.69 - 0.23 * drive + tremor, 0.38, -0.11);
        fore.rotation.x = -0.67;
        limbs[1].arm.rotation.set(-1.04 - tremor, -0.58, 0.11);
        limbs[1].fore.rotation.x = -0.87;
        aim.copy(hips.quaternion).multiply(chest.quaternion).multiply(arm.quaternion).multiply(fore.quaternion);
        grip.quaternion
          .copy(aim.invert())
          .multiply(
            sight.setFromEuler(new T.Euler(Math.PI / 2 + 0.32 * (1 - drive) + tremor, 0.025, -0.09, "YXZ")),
          );
      }
      equip(look, hit, t, drive, loaded);
      blade.visible = look === "blade";
      staff.visible = magic;
      orbit.rotation.set(0.4 * sin(t * 3), t * 1.7, t * 1.35);
      bladeAura.material.opacity = 0.29 + 0.12 * sin(5 * t) + 0.56 * hit;
      flare.scale.setScalar(0.97 + 0.14 * sin(4 * t) + hit);
      shine.intensity = magic ? 1.9 + hit * 5 : 0;
      grip.scale.setScalar(1 - fold * 0.81);
      effects(t, attack, roll, look);
    },
  };
}
