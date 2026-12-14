import * as T from "three";
import { glow, mesh, node } from "./model";
import { sealMap } from "./Rites";
import { worldZ } from "./Dungeon";

export type Rite = "charge" | "sweep" | "pulse";
const tau = Math.PI * 2;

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
