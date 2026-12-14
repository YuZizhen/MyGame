import * as T from "three";
import { glow, line, mesh, node, orb } from "./model";

// A creased, tapered plate. Its local Y axis follows the crest, with the ridge facing +Z.
export function plate(
  parent: T.Object3D,
  mat: T.Material,
  origin: number[],
  end: number[],
  width: number,
  rise = 0.04,
) {
  const a = new T.Vector3().fromArray(origin),
    b = new T.Vector3().fromArray(end);
  const direction = b.clone().sub(a);
  const side = direction
    .clone()
    .cross(new T.Vector3(0, 0, 1))
    .normalize()
    .multiplyScalar(width);
  const mid = a.clone().lerp(b, 0.31);
  const peak = mid.clone().add(new T.Vector3(0, 0, rise));
  const geom = new T.BufferGeometry().setFromPoints([a, mid.clone().sub(side), b, mid.clone().add(side), peak]);
  geom.setIndex([0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0, 0, 1, 2, 2, 3, 0]);
  geom.setAttribute("uv", new T.Float32BufferAttribute([0.5, 0, 0, 0.31, 0.5, 1, 1, 0.31, 0.5, 0.31], 2));
  const g = geom.toNonIndexed();
  g.computeVertexNormals();
  return mesh(parent, g, mat);
}

export function regalia(
  head: T.Bone,
  chest: T.Bone,
  hips: T.Bone,
  shade: T.Material,
  gold: T.Material,
  halo: T.Texture,
) {
  const ember = new T.MeshBasicMaterial({ color: 0xff941f, toneMapped: false });
  const core = new T.MeshBasicMaterial({ color: 0xffed9e, toneMapped: false });
  for (const s of [-1, 1]) {
    // Gilded lames and a hanging chain trace the collar from the overhead camera.
    for (let i = 0; i < 5; i++) {
      const a = 0.3 + i * 0.54;
      const x = s * 0.282 * Math.sin(a),
        z = 0.235 * Math.cos(a);
      plate(chest, gold, [x * 0.78, 0.658, z * 0.78], [x * 1.32, 0.518, z * 1.32], 0.042, 0.022);
      orb(chest, ember, x, 0.617, z, 0.014, 0.014, 0.014);
    }
    line(chest, gold, 0.009, [s * 0.273, 0.605, 0.134], [s * 0.175, 0.463, 0.23], [s * 0.053, 0.482, 0.252]);
    for (let i = 0; i < 4; i++) {
      const y = 0.426 - i * 0.052;
      orb(chest, gold, s * 0.187, y, 0.17, 0.013, 0.013, 0.013);
    }
    // Crown blades sweep back so the face is still legible from above.
    for (let i = 0; i < 3; i++) {
      const x = 0.104 + 0.035 * i;
      const top = [s * (0.236 + 0.057 * i), 0.589 - i * 0.081, -0.236 - i * 0.054];
      plate(head, shade, [s * x, 0.213 - i * 0.043, 0.091 - i * 0.06], top, 0.073);
      line(
        head,
        gold,
        0.011,
        [s * x, 0.216 - i * 0.043, 0.101 - i * 0.06],
        [s * (x + 0.111), 0.346 - i * 0.053, 0.012 - i * 0.068],
        top,
      );
      line(
        head,
        ember,
        0.006,
        [s * x, 0.23 - i * 0.043, 0.108 - i * 0.06],
        [s * (x + 0.094), 0.347 - i * 0.053, 0.015 - i * 0.068],
        top,
      );
    }
    plate(head, shade, [0, 0.192, 0.233], [s * 0.204, 0.32, 0.127], 0.061, 0.043);
    line(head, gold, 0.009, [0, 0.201, 0.259], [s * 0.083, 0.237, 0.246], [s * 0.183, 0.281, 0.165]);
    plate(head, shade, [s * 0.147, 0.155, 0.185], [s * 0.065, -0.031, 0.21], 0.057, 0.04);
    line(head, ember, 0.006, [s * 0.13, 0.144, 0.205], [s * 0.082, 0.101, 0.232], [s * 0.037, 0.016, 0.238]);
    for (let i = 0; i < 3; i++) {
      const y = 0.5 - i * 0.092;
      plate(chest, shade, [s * 0.214, y + 0.061, 0.111], [s * 0.011, y - 0.093, 0.206], 0.074, 0.045);
      line(
        chest,
        gold,
        0.007,
        [s * 0.231, y + 0.031, 0.133],
        [s * 0.123, y - 0.043, 0.212],
        [s * 0.015, y - 0.09, 0.218],
      );
    }
    for (let i = 0; i < 2; i++) {
      const off = 0.096 + i * 0.11;
      plate(hips, shade, [off * s, 0.018, 0.19], [(off + 0.065) * s, -0.33 + i * 0.066, 0.185], 0.075, 0.057);
      line(hips, gold, 0.008, [off * s, -0.043, 0.24], [(off + 0.065) * s, -0.33 + i * 0.066, 0.185]);
    }
  }
  plate(head, gold, [0, 0.199, 0.255], [0, 0.489, -0.062], 0.063, 0.093);
  plate(head, shade, [0, 0.15, 0.237], [0, -0.018, 0.224], 0.09, 0.046);
  for (const i of [-1, 0, 1]) line(head, gold, 0.006, [i * 0.027, 0.129, 0.262], [i * 0.021, 0.031, 0.256]);
  orb(head, core, 0, 0.293, 0.237, 0.016, 0.034, 0.013);
  node(head, glow(halo, 0xff6303, 0.19), 0, 0.295, 0.248);
  return { ember, core };
}

export function pauldron(
  arm: T.Bone,
  s: number,
  shade: T.Material,
  gold: T.Material,
  ember: T.Material,
  halo: T.Texture,
) {
  for (let i = 0; i < 3; i++) {
    const tip = [s * (0.255 - 0.018 * i), 0.23 - i * 0.059, -0.238 + i * 0.097];
    const root = [s * 0.024, -0.041 - i * 0.037, 0.137];
    plate(arm, shade, root, tip, 0.107, 0.082);
    line(arm, gold, 0.01, root, [s * 0.18, 0.019 - i * 0.052, 0.12], tip);
    line(arm, ember, 0.006, [s * 0.07, -0.015 - i * 0.037, 0.15], [s * 0.164, 0.026 - i * 0.052, 0.119], tip);
  }
  const stud = mesh(arm, new T.OctahedronGeometry(0.052), ember, s * 0.083, 0.018, 0.177);
  for (let i = 0; i < 3; i++) {
    const x = s * (0.099 + 0.046 * i);
    plate(arm, gold, [x, 0.131, -0.05], [x + 0.038 * s, 0.228 - i * 0.024, -0.173], 0.031, 0.024);
    orb(arm, gold, x, 0.049 - i * 0.019, 0.147, 0.014, 0.014, 0.014);
  }
  stud.scale.set(0.78, 1.34, 0.67);
  node(arm, glow(halo, 0xff5308, 0.32), s * 0.086, 0.019, 0.2);
}
