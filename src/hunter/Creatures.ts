import * as T from "three";
import { band, glow, line, mesh, node, orb, weld } from "./model";
import { warden, furnace } from "./Warden";
import type { Rite } from "./Guardian";
import { plate } from "./Regalia";

type Kind = "brute" | "boss" | "scavenger" | "stalker";

// Build one rig per species and share the meshes across visible instances.
export function creature(kind: Kind, halo: T.Texture, basalt: T.Texture) {
  const boss = kind === "boss",
    heavy = kind === "brute",
    swift = kind === "stalker";
  const hue = swift ? 0xc649ff : heavy ? 0xffac31 : 0xff3817;
  const armor = new T.MeshStandardMaterial({
    color: swift ? 0x593877 : heavy ? 0x594335 : 0x673232,
    metalness: 0.44,
    roughness: 0.51,
    flatShading: true,
  });
  const coal = new T.MeshStandardMaterial({ color: 0x232432, roughness: 0.68, flatShading: true });
  const rim = new T.MeshStandardMaterial({ color: 0xac8270, metalness: 0.64 });
  const hot = new T.MeshBasicMaterial({ color: hue, toneMapped: false });
  const root = new T.Group();
  const body = node(root, new T.Group(), 0, 0.59);
  const shadow = mesh(
    root,
    new T.PlaneGeometry(2.3, 1.66),
    new T.MeshBasicMaterial({ map: halo, color: 0x030206, transparent: true, depthWrite: false }),
    0,
    0.068,
  );
  shadow.rotation.x = -Math.PI / 2;
  if (boss) warden(root, body, halo, basalt);
  else {
    const chest = mesh(body, new T.DodecahedronGeometry(0.445, 1), armor, 0, 0.21);
    chest.scale.set(1.03, 1.18, 0.78);
    const head = mesh(body, new T.IcosahedronGeometry(0.28, 1), coal, 0, 0.545, 0.235);
    head.scale.z = 1.11;
    const core = mesh(body, new T.OctahedronGeometry(0.17), hot, 0, 0.237, 0.306);
    core.scale.x = 0.66;
    node(body, glow(halo, hue, 0.87), 0, 0.245, 0.37);
    for (const s of [-1, 1]) {
      const eye = orb(body, hot, 0.095 * s, 0.576, 0.533, 0.091, 0.032, 0.028);
      eye.rotation.z = s * 0.28;
      node(body, glow(halo, hue, 0.27), s * 0.105, 0.56, 0.54);
      plate(body, rim, [s * 0.06, 0.65, 0.431], [s * 0.367, 0.91, 0.126], 0.089, 0.065);
      plate(body, armor, [s * 0.17, 0.534, 0.424], [s * 0.099, 0.236, 0.51], 0.091);
      const hip = node(root, new T.Group(), s * 0.21, 0.54, 0.016);
      const leg = mesh(hip, new T.DodecahedronGeometry(0.185), coal, 0, -0.249);
      leg.scale.set(0.97, 1.69, 1.06);
      const claw = node(body, new T.Group(), s * 0.415, 0.261);
      mesh(claw, new T.DodecahedronGeometry(heavy ? 0.285 : 0.196), armor);
      const paw = mesh(claw, new T.DodecahedronGeometry(0.17), coal, s * 0.129, -0.268, 0.119);
      paw.scale.set(heavy ? 1.25 : 0.84, 1.82, 1.12);
      for (let i = 0; i < 3; i++) {
        plate(claw, rim, [s * (0.052 + 0.065 * i), -0.31, 0.177], [s * (0.043 + 0.089 * i), -0.681, 0.386], 0.048);
        const spike = [s * (0.28 + 0.085 * i), 0.394 - 0.067 * i, -0.144 - 0.096 * i];
        plate(claw, armor, [s * 0.08, 0, 0.106], spike, 0.12);
        if (heavy) plate(claw, hot, [s * 0.09, 0.05, 0.164], spike, 0.032);
      }
      if (swift)
        for (let i = 0; i < 4; i++)
          plate(body, armor, [s * 0.28, 0.246, 0], [s * (0.8 + 0.15 * i), 0.66 - i * 0.125, -0.7], 0.134);
      for (let i = 0; i < 3; i++) {
        const y = 0.38 - i * 0.103;
        line(body, rim, 0.016, [s * 0.343, y + 0.032, 0.132], [s * 0.237, y, 0.282], [s * 0.069, y - 0.09, 0.36]);
        const end = [s * (0.27 + i * 0.07), 0.32 - i * 0.117, -0.204];
        plate(claw, coal, [0, 0.022 - i * 0.1, 0.191], end, heavy ? 0.16 : 0.091, 0.084);
        line(claw, rim, 0.017, [0, 0.03 - i * 0.1, 0.212], [s * 0.193, 0.15 - i * 0.095, 0.184], end);
        if (swift)
          line(
            body,
            hot,
            0.013,
            [s * 0.32, 0.26, 0],
            [s * 0.594, 0.436 - i * 0.067, -0.23],
            [s * (0.8 + 0.15 * i), 0.66 - i * 0.125, -0.7],
          );
      }
      if (!heavy) plate(body, rim, [s * 0.135, 0.46, 0.491], [s * 0.104, 0.283, 0.627], 0.046);
      if (heavy) band(claw, rim, -0.32, 0.211, 0.198, 0.061, 1, 10).position.set(s * 0.13, -0.32, 0.12);
      weld(claw);
    }
    weld(body);
  }
  const size = boss ? 2.43 : heavy ? 1.29 : swift ? 0.82 : 0.91;
  return () => {
    const model = root.clone();
    const torso = model.children[0],
      legs = model.children.filter((o) => o instanceof T.Group && o !== torso),
      arms = torso.children.filter((o) => o instanceof T.Group);
    const frost = node(model, glow(halo, 0x60caff, 1.96), 0, 0.82);
    const hit = node(model, glow(halo, 0xffbf70, 2.26), 0, 1, 0.22);
    model.scale.setScalar(size);
    const embers = boss ? furnace(model, halo) : undefined;
    return {
      model,
      animate(
        t: number,
        speed: number,
        windup: boolean,
        frozen: boolean,
        flash: boolean,
        tilt: number,
        cast?: { power: number; kind: Rite; released: boolean },
      ) {
        const bob = frozen ? 0 : Math.sin(t * (speed > 0.01 ? (boss ? 8 : 14) : boss ? 1.8 : 3));
        torso.position.y = 0.62 + bob * (speed > 0.01 ? 0.061 : 0.027) + (swift ? 0.167 : 0);
        torso.rotation.set((windup ? -0.38 : 0.224) + speed * 0.11, 0, tilt + bob * 0.05);
        legs.forEach((leg, i) => (leg.rotation.x = (i === 0 ? -1 : 1) * 0.81 * bob * speed));
        arms.forEach(
          (arm, i) =>
            (arm.rotation.x = windup ? -1.94 : -0.28 + (i === 0 ? 1 : -1) * (boss ? 0.24 : 0.52) * bob * speed),
        );
        embers?.(t, cast?.power ?? 0);
        if (cast) {
          const { power, kind, released } = cast;
          const weight = power * (released ? -1 : 1);
          if (kind === "sweep") torso.rotation.y += weight * 0.92;
          else torso.rotation.x += kind === "charge" ? power * 0.57 : -weight * 0.45;
          torso.position.y -= kind === "charge" ? power * 0.17 : 0;
          arms.forEach((arm, i) => {
            arm.rotation.x -=
              kind === "pulse" ? weight * 2.37 : power * (kind === "charge" ? 0.79 : i ? 1.56 : 0.43);
          });
        }
        frost.visible = frozen;
        hit.visible = flash || windup;
        hit.material.opacity = flash ? 0.97 : 0.53;
      },
    };
  };
}
