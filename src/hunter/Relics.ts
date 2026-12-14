import * as T from "three";
import type { Relic } from "./Hunter";
import { band, glow, mesh, node, orb, weld } from "./model";
import { plate } from "./Regalia";

export function relics(grip: T.Bone, chest: T.Bone, metal: T.Material, trim: T.Material, halo: T.Texture) {
  const models = new Map<Relic, T.Group>();
  const ruby = new T.MeshBasicMaterial({ color: 0xff6516 });
  const arc = new T.MeshBasicMaterial({ color: 0xc680ff });
  function item(name: Relic) {
    const model = node(grip, new T.Group());
    models.set(name, model);
    return model;
  }
  const axe = item("axe");
  band(axe, metal, 0.274, 0.045, 0.038, 1.18);
  for (const y of [-0.28, 0.39, 0.61, 0.824]) band(axe, trim, y, 0.06, 0.06, 0.033);
  for (const s of [-1, 1]) {
    plate(axe, metal, [0, 0.67, 0], [s * 0.398, 1.11, 0], 0.164);
    plate(axe, metal, [0, 0.794, 0], [s * 0.397, 0.45, 0], 0.177);
    plate(axe, trim, [s * 0.254, 0.784, 0], [s * 0.399, 1.113, 0], 0.092);
    plate(axe, trim, [s * 0.251, 0.744, 0], [s * 0.399, 0.45, 0], 0.092);
  }
  mesh(axe, new T.OctahedronGeometry(0.109), ruby, 0, 0.76);
  const saw = item("crystal-saw");
  const violet = new T.MeshBasicMaterial({ color: 0xac51ff, toneMapped: false });
  const tooth = new T.MeshBasicMaterial({ color: 0xe8ceff, toneMapped: false });
  mesh(saw, new T.BoxGeometry(0.36, 0.43, 0.29), metal, 0, 0.19);
  for (const s of [-1, 1]) {
    mesh(saw, new T.BoxGeometry(0.055, 0.31, 0.21), trim, s * 0.18, 0.2);
    for (let j = 0; j < 4; j++)
      mesh(saw, new T.BoxGeometry(0.027, 0.024, 0.17), violet, s * 0.21, 0.1 + j * 0.064);
    mesh(saw, new T.BoxGeometry(0.048, 0.056, 0.29), metal, s * 0.226, 0.28, 0.095);
  }
  mesh(saw, new T.BoxGeometry(0.52, 0.068, 0.062), trim, 0, 0.28, 0.252);
  const a = 0.38,
    b = 1.13,
    r = 0.108,
    span = b - a;
  mesh(saw, new T.BoxGeometry(r * 2, span, 0.064), metal, 0, (a + b) * 0.5);
  for (const y of [a, b]) mesh(saw, new T.CylinderGeometry(r, r, 0.065, 16), metal, 0, y).rotation.x = Math.PI / 2;
  for (const z of [-0.036, 0.036]) {
    mesh(saw, new T.BoxGeometry(0.072, span, 0.008), violet, 0, (a + b) * 0.5, z);
    mesh(saw, new T.BoxGeometry(0.014, span, 0.01), tooth, 0, (a + b) * 0.5, z);
  }
  const teeth = node(saw, new T.InstancedMesh(new T.ConeGeometry(0.042, 0.079, 4), tooth.clone(), 26));
  teeth.frustumCulled = false;
  const chips = node(
    saw,
    new T.InstancedMesh(
      new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({
        color: 0xf4a2ff,
        blending: T.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      36,
    ),
  );
  chips.frustumCulled = false;
  const cursor = new T.Object3D();
  const light = node(saw, glow(halo, 0xb142ff, 0.8), 0, b);
  let offset = 0,
    previous = 0;
  function chain(t: number, drive: number) {
    const turn = Math.PI * r,
      length = 2 * (span + turn);
    offset = (offset + Math.min(0.05, t - previous) * drive * 1.48) % length;
    previous = t;
    light.material.opacity = 0.16 + 0.69 * drive;
    violet.color.setRGB(0.26 + drive * 0.28, 0.033, 0.68 + drive * 0.32);
    for (let i = 0; i < teeth.count; i++) {
      const d = (offset + (i * length) / teeth.count) % length;
      const upper = d < span + turn,
        u = upper ? d : d - span - turn;
      const theta = (upper ? 0 : Math.PI) + Math.max(0, u - span) / r;
      const y = upper ? a + Math.min(span, u) : b - Math.min(span, u);
      cursor.position.set(0.129 * Math.cos(theta), y + 0.129 * Math.sin(theta), 0);
      cursor.rotation.z = theta - 1.02;
      cursor.updateMatrix();
      teeth.setMatrixAt(i, cursor.matrix);
    }
    teeth.instanceMatrix.needsUpdate = true;
  }
  const pack = node(chest, new T.Group(), 0, 0.313, -0.41);
  for (const x of [-0.123, 0.123]) {
    const tank = node(pack, new T.Group(), x);
    band(tank, metal, 0, 0.111, 0.111, 0.63);
    for (const y of [-0.26, 0, 0.26]) band(tank, y ? trim : ruby, y, 0.121, 0.121, 0.042);
    orb(tank, ruby, 0, 0.32, 0, 0.083, 0.049, 0.084);
    weld(tank);
  }
  const bursts: T.Sprite[] = [];
  for (const name of ["pistol", "rifle", "arc-projector", "ember-projector"] as const) {
    const model = item(name);
    const fuel = name === "ember-projector",
      lightning = name === "arc-projector";
    const length = name === "pistol" ? 0.63 : 1.07;
    const size = lightning || fuel ? 0.128 : 0.087;
    const energy = lightning ? arc : ruby;
    band(model, metal, 0.22, size, size, 0.71, 0.93, 8);
    band(model, metal, length * 0.67, size * 0.65, size * 0.8, length * 0.69, 0.88, 8);
    for (const y of [0.14, 0.46, length - 0.085, length]) {
      band(model, y === length ? energy : trim, y, size * 1.11, size * 1.11, 0.052, 1, 8);
    }
    if (lightning || fuel) {
      for (const s of [-1, 1]) {
        plate(model, trim, [s * 0.054, 0.45, 0], [s * 0.174, length, 0.006], 0.062);
        plate(model, energy, [s * 0.101, 0.625, 0.037], [s * 0.143, length, 0.019], 0.029);
      }
    } else mesh(model, new T.BoxGeometry(0.173, 0.332, 0.193), metal, 0, 0.206, 0.008);
    bursts.push(node(model, glow(halo, lightning ? 0x9540ff : 0xff830d, 0.67), 0, length + 0.047));
  }
  models.forEach(weld);
  return (look: Relic, hit: number, t: number, drive: number, loaded: boolean) => {
    models.forEach((g, k) => (g.visible = k === look));
    pack.visible = look === "ember-projector";
    bursts.forEach((s) => (s.material.opacity = 0.1 + hit * 0.85));
    if (saw.visible) chain(t, drive);
    chips.visible = loaded && saw.visible;
    if (chips.visible) {
      for (let i = 0; i < chips.count; i++) {
        const u = (t * 4 + i * 0.618) % 1;
        const side = i % 2 ? 1 : -1;
        cursor.position.set(
          side * (0.08 + u * (0.3 + 0.25 * Math.sin(i))),
          0.96 - u * 0.69 + 0.16 * Math.sin(i * 7),
          -u * (1.26 - u),
        );
        cursor.rotation.set(0.7, 0, side * 0.75);
        cursor.scale.setScalar(0.016 * (1 - u));
        cursor.scale.y *= 5;
        cursor.updateMatrix();
        chips.setMatrixAt(i, cursor.matrix);
      }
      chips.instanceMatrix.needsUpdate = true;
    }
  };
}
