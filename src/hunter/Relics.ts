import * as T from "three";
import type { Relic } from "./Hunter";
import { band, glow, mesh, node, orb, weld } from "./model";
import { plate } from "./Regalia";

export function relics(grip: T.Bone, chest: T.Bone, metal: T.Material, trim: T.Material, halo: T.Texture) {
  const models = new Map<Relic, T.Group>();
  const ruby = new T.MeshBasicMaterial({ color: 0xff6516 });
  const frost = new T.MeshBasicMaterial({ color: 0x9bf6ff });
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
  band(saw, metal, 0.375, 0.109, 0.042, 1.13, 1, 8);
  const wheel = node(saw, new T.Group(), 0, 0.805);
  mesh(wheel, new T.CylinderGeometry(0.31, 0.31, 0.084, 24), metal).rotation.x = Math.PI / 2;
  mesh(wheel, new T.TorusGeometry(0.24, 0.012, 5, 30), frost, 0, 0, 0.047);
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    plate(
      wheel,
      frost,
      [0.246 * Math.sin(a), 0.246 * Math.cos(a), 0],
      [0.389 * Math.sin(a + 0.22), 0.389 * Math.cos(a + 0.22), 0],
      0.062,
    );
  }
  weld(wheel);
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
  return (look: Relic, hit: number, t: number) => {
    models.forEach((g, k) => (g.visible = k === look));
    pack.visible = look === "ember-projector";
    bursts.forEach((s) => (s.material.opacity = 0.1 + hit * 0.85));
    wheel.rotation.z = t * 3 + hit * 5;
  };
}
