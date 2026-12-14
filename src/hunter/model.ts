import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function node<O extends T.Object3D>(p: T.Object3D, o: O, x = 0, y = 0, z = 0): O {
  p.add(o);
  o.position.set(x, y, z);
  return o;
}

export function mesh(p: T.Object3D, geometry: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0) {
  const m = node(p, new T.Mesh(geometry, mat), x, y, z);
  m.castShadow = m.receiveShadow = !mat.transparent;
  return m;
}

export function orb(
  p: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const m = mesh(p, new T.SphereGeometry(1, 20, 14), mat, x, y, z);
  m.scale.set(w, h, d);
  return m;
}

export function band(
  p: T.Object3D,
  mat: T.Material,
  y: number,
  top: number,
  bottom: number,
  h: number,
  depth = 1,
  sides = 24,
) {
  const m = mesh(p, new T.CylinderGeometry(top, bottom, h, sides), mat, 0, y);
  m.scale.z = depth;
  return m;
}

export function line(p: T.Object3D, mat: T.Material, r: number, ...points: number[][]) {
  const path = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
  return mesh(p, new T.TubeGeometry(path, points.length * 3, r, 7, false), mat);
}

export function glow(map: T.Texture, color: number, size: number) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color,
      fog: false,
      toneMapped: false,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  s.scale.setScalar(size);
  return s;
}

// Merge rigid details within a single joint. Never bake a moving child into its parent.
export function weld(p: T.Object3D) {
  const batches = new Map<T.Material, T.Mesh<T.BufferGeometry, T.Material>[]>();
  for (const m of p.children) {
    if (!(m instanceof T.Mesh) || m instanceof T.SkinnedMesh || m.material.transparent || m.children.length)
      continue;
    if (!batches.has(m.material)) batches.set(m.material, []);
    batches.get(m.material)!.push(m);
  }
  for (const [mat, parts] of batches) {
    if (parts.length < 2) continue;
    const joined = mergeGeometries(
      parts.map((m) => {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
        return g.applyMatrix4(m.matrix);
      }),
    );
    p.remove(...parts);
    mesh(p, joined, mat);
  }
}

export function haloMap() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, a] of [
    [0, 1],
    [0.14, 0.66],
    [0.36, 0.22],
    [0.7, 0.045],
    [1, 0],
  ])
    grad.addColorStop(r, "rgba(255,255,255," + a + ")");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}
