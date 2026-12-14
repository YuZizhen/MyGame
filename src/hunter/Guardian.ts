import * as T from "three";
import { glow, line, mesh, node, weld } from "./model";
import { plate } from "./Regalia";
import { sealMap } from "./Rites";
import { worldZ } from "./Dungeon";

export type Rite = "charge" | "sweep" | "pulse";
const tau = Math.PI * 2;

export function guardianArmor(body: T.Group, s: number, black: T.Material, gold: T.Material, fire: T.Material) {
  // Taper each horn along its own curved spine, with bands following the tangent.
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(0.16 * s, 0.68, 0.28),
    new T.Vector3(0.43 * s, 0.81, 0.26),
    new T.Vector3(0.62 * s, 1.06, 0.07),
    new T.Vector3(0.58 * s, 1.25, -0.15),
    new T.Vector3(0.39 * s, 1.36, -0.32),
  ]);
  const radius = (f: number) => 0.154 * Math.pow(1 - f, 0.72);
  for (let i = 0; i < 16; i++) {
    const f = i / 16,
      a = curve.getPointAt(f),
      b = curve.getPointAt(f + 1 / 16);
    const middle = a.clone().lerp(b, 0.5);
    const part = mesh(
      body,
      new T.CylinderGeometry(radius(f + 1 / 16), radius(f) * 1.07, a.distanceTo(b) * 1.07, 10),
      i === 2 || i === 7 || i > 12 ? gold : i === 4 || i === 10 ? fire : black,
    );
    part.position.copy(middle);
    part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize());
  }
  for (let i = 0; i < 3; i++) {
    const y = 0.52 - i * 0.11;
    plate(body, gold, [s * 0.25, y, 0.394], [s * (0.18 - i * 0.041), y - 0.227, 0.536], 0.061, 0.057);
    plate(body, black, [s * 0.221, y, 0.446], [s * (0.17 - i * 0.041), y - 0.214, 0.554], 0.052);
    const from = [s * (0.21 + i * 0.063), 0.55 - i * 0.08, -0.12];
    const to = [s * (0.72 + i * 0.19), 1.02 - i * 0.19, -0.74 + i * 0.086];
    plate(body, black, from, to, 0.163, 0.093);
    line(body, gold, 0.023, from, [s * (0.54 + i * 0.102), 0.76 - i * 0.113, -0.237], to);
    line(body, fire, 0.014, from, [s * (0.49 + i * 0.102), 0.78 - i * 0.113, -0.208], to);
  }
  line(body, gold, 0.023, [0, 0.59, 0.55], [s * 0.145, 0.685, 0.531], [s * 0.31, 0.727, 0.406]);
  plate(body, gold, [0, 0.605, 0.569], [s * 0.03, 0.925, 0.194], 0.071, 0.074);
  plate(body, fire, [0, 0.639, 0.587], [s * 0.017, 0.874, 0.307], 0.033, 0.067);
}

// Independent of the shoulders so the eclipse turns continuously through a slam.
export function eclipse(model: T.Group, halo: T.Texture) {
  const ring = node(model, new T.Group(), 0, 1.23, -0.53);
  ring.rotation.x = -0.71;
  const gilded = new T.MeshStandardMaterial({ color: 0xe6a154, metalness: 0.69, roughness: 0.32 });
  const fire = new T.MeshBasicMaterial({ color: 0xff6b0e, toneMapped: false });
  for (const r of [0.86, 0.98, 1.026])
    mesh(ring, new T.TorusGeometry(r, r === 0.98 ? 0.034 : 0.011, 6, 88), r === 0.98 ? gilded : fire);
  for (let i = 0; i < 48; i++) {
    const a = (i * tau) / 48,
      long = i % 4 === 0;
    const spike = mesh(
      ring,
      new T.OctahedronGeometry(1),
      long ? gilded : fire,
      Math.sin(a) * 1.035,
      Math.cos(a) * 1.035,
    );
    spike.rotation.z = -a;
    spike.scale.set(long ? 0.061 : 0.013, long ? 0.214 : 0.048, 0.03);
    if (long) node(ring, glow(halo, 0xff5109, 0.44), spike.position.x, spike.position.y);
  }
  weld(ring);
  return (t: number, power: number) => {
    ring.rotation.z = t * 0.32 + power * 0.36;
    ring.scale.setScalar(1 + power * 0.171);
    fire.color.setRGB(1, 0.135 + 0.55 * power, 0.008 + 0.17 * power);
  };
}

export function guardianRites(scene: T.Scene, unit: number, halo: T.Texture) {
  const ground = node(scene, new T.Group());
  ground.scale.z = worldZ(1);
  const material = new T.MeshBasicMaterial({
    map: sealMap(),
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
  });
  const seal = mesh(ground, new T.PlaneGeometry(2, 2), material);
  seal.rotation.x = -Math.PI / 2;
  const flare = node(ground, glow(halo, 0xff5906, 5), 0, 1.24);
  const sparkMat = new T.MeshBasicMaterial({
    color: 0xffba42,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const sparks = node(ground, new T.InstancedMesh(new T.OctahedronGeometry(1), sparkMat, 108));
  sparks.frustumCulled = false;
  const jets = Array.from({ length: 18 }, (_, i) => {
    const jet = node(ground, glow(halo, i % 3 ? 0xff4306 : 0xffa314, 1));
    jet.material.rotation = (Math.PI / 18) * Math.sin(i * 4);
    return jet;
  });
  const temp = new T.Object3D();
  let cast: { kind: Rite; start: number; duration: number; angle: number; fired?: number } | undefined;
  ground.visible = false;
  return {
    begin(kind: Rite, start: number, duration: number, angle: number) {
      cast = { kind, start, duration, angle };
    },
    fire(time: number) {
      if (cast) cast.fired = time;
    },
    update(x: number, y: number, now: number, visible: boolean) {
      ground.visible = false;
      if (!cast || !visible) return;
      const { start, duration, kind, angle, fired } = cast;
      const pulse = kind === "pulse",
        charge = kind === "charge";
      const u = T.MathUtils.clamp((now - start) / duration, 0, 1);
      const v = fired === undefined ? 0 : (now - fired) / (charge ? 680 : 500);
      if (v >= 1) {
        cast = undefined;
        return;
      }
      const power = fired === undefined ? u : 1 - v;
      ground.visible = true;
      ground.position.set(x / unit, 0.098, worldZ(y / unit));
      const radius = (pulse ? 365 : charge ? 100 : 190) / unit;
      const r = radius * (0.31 + 0.69 * u);
      seal.scale.setScalar(r);
      seal.rotation.z = now * 0.0016;
      material.color.set(pulse ? 0xff4713 : charge ? 0xff8a28 : 0xff3716);
      material.opacity = power * (pulse ? 0.84 : 0.5);
      flare.material.opacity = power * 0.54;
      sparkMat.opacity = power;
      const burst = Math.sin(Math.sqrt(v) * Math.PI);
      jets.forEach((jet, i) => {
        const a = angle + (i / 18 - 0.5) * (pulse ? tau : charge ? 1.6 : 2.7) + (charge ? Math.PI : 0);
        const d = radius * (0.76 + 0.23 * v);
        const h = (0.63 + 0.33 * Math.sin(i * 19.7)) * (power * 0.64 + burst * 3.6);
        jet.position.set(Math.cos(a) * d, h * 0.21, Math.sin(a) * d);
        jet.scale.set(0.46 + burst * 0.86, h, 1);
        jet.material.opacity = power * 0.48 + burst * 0.52;
      });
      for (let i = 0; i < sparks.count; i++) {
        const f = i / sparks.count,
          rand = (i * 0.61803) % 1;
        const a = angle + (f - 0.5) * (pulse ? tau : charge ? 1.6 : 2.7) + (charge ? Math.PI : 0);
        const d =
          fired === undefined
            ? r * (0.97 - 0.55 * rand * (1 - u))
            : radius * (0.34 + 0.66 * Math.sin(v * 1.57)) * (1 - 0.26 * rand);
        const h =
          fired === undefined ? ((now * 0.002 + rand) % 1) * power : Math.sin(v * Math.PI) * (1 + rand * 1.4);
        temp.position.set(Math.cos(a) * d, h, Math.sin(a) * d);
        temp.rotation.set(0, Math.PI / 2 - a, charge ? 1.36 : 0.47, "YXZ");
        const k = (0.014 + 0.034 * rand) * (1 + burst);
        temp.scale.set(k, k * (2 + 6 * power), k);
        temp.updateMatrix();
        sparks.setMatrixAt(i, temp.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
      return { power, angle: pulse ? undefined : angle, kind, released: fired !== undefined };
    },
  };
}
