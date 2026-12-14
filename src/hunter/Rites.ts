import * as T from "three";
import { glow, mesh, node } from "./model";
import type { Relic } from "./Hunter";

const tau = Math.PI * 2;
const { sin, cos } = Math;
const additive = {
  blending: T.AdditiveBlending,
  depthWrite: false,
  transparent: true,
  side: T.DoubleSide,
  toneMapped: false,
};

export function sealMap() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const c = canvas.getContext("2d")!;
  c.translate(384, 384);
  c.strokeStyle = c.fillStyle = "#fff";
  const ring = (r: number, w: number) => {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.lineWidth = w;
    c.stroke();
  };
  ring(357, 3);
  ring(345, 1);
  ring(300, 4);
  ring(274, 1);
  ring(210, 2);
  for (let i = 0; i < 12; i++) {
    c.rotate(tau / 12);
    c.beginPath();
    c.moveTo(0, -368);
    c.lineTo(18, -312);
    c.lineTo(0, -246);
    c.lineTo(-18, -312);
    c.closePath();
    c.stroke();
    c.fillRect(-3, -339, 6, 31);
    c.beginPath();
    c.moveTo(0, -300);
    c.lineTo(181, 105);
    c.lineTo(-181, 105);
    c.closePath();
    c.stroke();
    for (let j = 1; j <= 8; j++) {
      c.save();
      c.rotate((tau * j) / 108);
      c.fillRect(-1, -333, 2, 23);
      c.beginPath();
      c.moveTo(-6, -326);
      c.lineTo(0, -332 + ((i + j) % 5) * 4);
      c.lineTo(6, -326);
      c.stroke();
      c.restore();
    }
  }
  return new T.CanvasTexture(canvas);
}

function crescent() {
  const g = new T.BufferGeometry();
  const points: number[] = [],
    colors: number[] = [],
    faces: number[] = [];
  for (let i = 0; i <= 56; i++) {
    const f = i / 56,
      a = (f - 0.5) * 2.91,
      r = 1.02 - 0.29 * sin(f * Math.PI);
    for (const radius of [r, 0.98, 1, 1.045]) {
      points.push(radius * sin(a), 0.18 * sin(a), radius * cos(a));
      const core = radius === 1;
      colors.push(1, core ? 1 : 0.54, core ? 1 : 0.22, (radius === r || radius > 1 ? 0 : 1) * sin(Math.PI * f));
    }
    if (i > 0) for (let k = 4 * i; k < 4 * i + 3; k++) faces.push(k - 4, k - 3, k, k, k - 3, k + 1);
  }
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  g.setIndex(faces);
  return g;
}

// Reuse the same buffers every swing. Gameplay supplies action timing and facing.
export function rites(root: T.Group, halo: T.Texture, inDungeon: boolean) {
  const seal = sealMap();
  const group = node(root, new T.Group());
  if (inDungeon) group.scale.set(0.98, 0.89, 0.98);
  const sigil = new T.MeshBasicMaterial({ ...additive, map: seal });
  const disc = mesh(group, new T.PlaneGeometry(1, 1), sigil, 0, 0.029);
  disc.rotation.x = -Math.PI / 2;
  const blast = new T.MeshBasicMaterial({ ...additive, vertexColors: true });
  const arc = crescent();
  const slashes = [0, 1, 2].map(() => mesh(group, arc, blast));
  const flash = node(root, new T.PointLight(0xff7022, 0, 4), 0, 1, 0.95);
  const pulse = node(group, glow(halo, 0xff8a12, 2), 0, 0.84, 1);
  const frost = new T.MeshStandardMaterial({
    color: 0x3eeafa,
    emissive: 0x0078bb,
    flatShading: true,
    metalness: 0.32,
    roughness: 0.16,
  });
  const shards = node(group, new T.InstancedMesh(new T.OctahedronGeometry(1), frost, 18));
  const motes = node(
    group,
    new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial(additive), 84),
  );
  const dummy = new T.Object3D();
  motes.frustumCulled = shards.frustumCulled = false;
  const idle = node(
    root,
    new T.Points(
      new T.BufferGeometry(),
      new T.PointsMaterial({ ...additive, map: halo, size: inDungeon ? 5 : 0.093, color: 0xff972f }),
    ),
  );
  const dust = new T.BufferAttribute(new Float32Array(34 * 3), 3);
  idle.geometry.setAttribute("position", dust);
  idle.frustumCulled = false;
  return (t: number, attack: number, roll: number, look: Relic) => {
    const ice = look === "crystal-staff" || look === "crystal-saw";
    const color = ice ? 0x45dbff : look === "arc-projector" ? 0xb98aff : 0xff8124;
    idle.material.color.set(color);
    for (let i = 0; i < dust.count; i++) {
      const f = (i * 0.638 + t * 0.45) % 1,
        a = i * 5 - t * 1.23,
        r = 0.48 + 0.37 * sin(7 * i + f);
      dust.setXYZ(i, r * sin(a), 1.93 * f, r * cos(a) - 0.15);
    }
    dust.needsUpdate = true;
    const phase = roll || attack;
    const shot = !roll && ["pistol", "rifle", "arc-projector", "ember-projector"].includes(look);
    disc.visible = !shot;
    motes.visible = !shot;
    group.visible = phase > 0 && phase < 1;
    if (!group.visible) {
      flash.intensity = 0;
      return;
    }
    const peak = sin(phase * Math.PI);
    const radial = roll > 0 || ice;
    const size = roll ? 1.85 : ice ? 3.32 : 2.85;
    disc.scale.setScalar(size * (0.62 + 0.54 * phase));
    disc.rotation.z = t * (ice ? -1.65 : 1.8);
    sigil.color.set(color);
    sigil.opacity = peak * (radial ? 0.94 : 0.47);
    flash.color.set(color);
    flash.intensity = peak ** 4 * (shot ? 4 : look === "axe" ? 16 : 10);
    pulse.material.color.set(color);
    pulse.material.opacity = shot ? 0 : peak ** 3 * 0.7;
    pulse.position.set(1.29 * sin((phase - 0.5) * 4), 0.89, 1.21 * cos((phase - 0.5) * 4));
    blast.color.set(ice ? 0x99faff : look === "blade" ? 0xa6faff : 0xffa041);
    blast.opacity = peak ** 2;
    slashes.forEach((m, i) => {
      m.rotation.set(0.09 + i * 0.13, (phase - 0.5) * 3.8 - i * 0.25, 0.37 - i * 0.47, "YXZ");
      m.position.y = 0.78 + i * 0.24;
      m.scale.setScalar((1.11 + peak * 0.64 - i * 0.17) * (look === "axe" ? 1.19 : 1));
      m.visible =
        !roll && (!ice || i === 0) && !["pistol", "rifle", "arc-projector", "ember-projector"].includes(look);
    });
    shards.visible = ice && !roll;
    if (shards.visible)
      for (let i = 0; i < shards.count; i++) {
        const a = (i * tau) / shards.count,
          f = Math.max(0, sin(Math.PI * T.MathUtils.clamp((phase - 0.18 - (i % 3) * 0.071) * 1.51, 0, 1)));
        const h = (0.26 + 0.31 * (1 + cos(i * 13.17))) * f;
        dummy.position.set(1.22 * sin(a), h * 0.61, 1.22 * cos(a));
        dummy.scale.set(0.116 * f, h, 0.121 * f);
        dummy.rotation.set(0.42, a, 0.18, "YXZ");
        dummy.updateMatrix();
        shards.setMatrixAt(i, dummy.matrix);
      }
    shards.instanceMatrix.needsUpdate = true;
    motes.material.color.set(ice ? 0xa3faff : 0xffb13c);
    motes.material.opacity = peak;
    for (let i = 0; i < motes.count; i++) {
      const a = i * 8.201,
        f = T.MathUtils.clamp(phase * 1.55 - (i % 8) * 0.072, 0, 1);
      const r = (0.43 + f * (1.2 + 0.69 * cos(i))) * (roll ? 0.67 : 1);
      const h = 0.08 + sin(f * Math.PI) * (0.54 + 0.94 * (0.5 + 0.5 * cos(17 * i)));
      const s = sin(f * Math.PI) * 0.017;
      dummy.position.set(sin(a) * r, h, cos(a) * r);
      dummy.rotation.set(f * 2.2, a, 0, "YXZ");
      dummy.scale.set(s, s * (ice ? 6 : 4), s);
      dummy.updateMatrix();
      motes.setMatrixAt(i, dummy.matrix);
    }
    motes.instanceMatrix.needsUpdate = true;
  };
}
