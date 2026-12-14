import * as T from "three";
import { glow, line, mesh, node, weld } from "./model";
import { plate } from "./Regalia";

// Bake the cooling fissures once. Only the intensity changes during a cast.
function fissures() {
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 512;
  const ctx = sheet.getContext("2d")!;
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, 512, 512);
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    let x = (i * 197) % 470, y = (i * 127) % 390;
    ctx.moveTo(x, y);
    for (let j = 0; j < 12; j++) {
      x += 23 * Math.sin(7.3 * j + i * 11);
      y += 10 + 8 * Math.cos(j * 2.7 + i);
      ctx.lineTo(x, y);
      if (j % 5 === 2) {
        ctx.lineTo(x - 19, y + 6);
        ctx.lineTo(x - 31, y + 24);
        ctx.moveTo(x, y);
      }
    }
  }
  for (const [width, alpha] of [[18, 0.046], [6, 0.18], [2, 1]]) {
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  const texture = new T.CanvasTexture(sheet);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

// Fractured basalt with a narrow iron death mask. The roots of the spines
// overlap so that gaps only expose the embers recessed under the armour.
export function warden(root: T.Group, body: T.Group, halo: T.Texture, basalt: T.Texture) {
  const stone = (color: number, metalness: number) =>
    new T.MeshStandardMaterial({
      color,
      map: basalt,
      bumpMap: basalt,
      bumpScale: 0.023,
      roughness: 0.62,
      metalness,
      flatShading: true,
    });
  const shale = stone(0xdfd7ce, 0.23),
    iron = stone(0x999591, 0.49),
    rust = stone(0xe6a373, 0.51);
  shale.emissiveMap = fissures();
  shale.emissive.setHex(0xff4008);
  const edge = new T.MeshStandardMaterial({ color: 0x86705b, metalness: 0.76, roughness: 0.47 });
  const heat = new T.MeshBasicMaterial({ color: 0xff4809, toneMapped: false });
  const white = new T.MeshBasicMaterial({ color: 0xffcc79, toneMapped: false });
  // Deform matching vertices identically to keep the silhouette watertight.
  function crag(
    p: T.Group,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    lean = 0,
    tilt = 0,
  ) {
    const g = new T.IcosahedronGeometry(1, 1),
      v = g.getAttribute("position");
    for (let i = 0; i < v.count; i++) {
      const a = v.getX(i),
        b = v.getY(i),
        c = v.getZ(i);
      const k = 1 + 0.127 * Math.sin(11 * a + 4 * b + 7 * c + x * 8);
      v.setXYZ(i, a * k * (1 - 0.48 * b), b * k, c * k * (1 - 0.31 * b));
    }
    g.computeVertexNormals();
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + x * 1.7, uv.getY(i) + z * 2.5);
    const piece = mesh(p, g, m, x, y, z);
    piece.rotation.set(tilt, 0, lean);
    piece.scale.set(w, h, d);
  }
  crag(body, iron, 0, 0.34, -0.15, 0.65, 0.68, 0.47);
  for (let i = 0; i < 5; i++) {
    const z = -0.14 - i * 0.138;
    crag(body, i % 2 ? iron : shale, 0, 0.81 - i * 0.058, z, 0.136, 0.44 - i * 0.044, 0.162, 0.06, -0.79);
  }
  for (const s of [-1, 1]) {
    const hip = node(root, new T.Group(), s * 0.28, 0.53);
    crag(hip, iron, 0, -0.23, 0, 0.224, 0.37, 0.24);
    crag(hip, rust, 0, -0.35, 0.13, 0.177, 0.15, 0.204);
    weld(hip);
    const arm = node(body, new T.Group(), s * 0.568, 0.385, -0.03);
    crag(arm, shale, 0, 0, 0, 0.43, 0.392, 0.425);
    crag(arm, iron, s * 0.16, -0.424, 0.135, 0.228, 0.472, 0.233, -s * 0.21, -0.32);
    for (let j = 0; j < 4; j++) {
      const y = 0.056 - j * 0.14;
      crag(
        arm,
        j === 2 ? rust : shale,
        s * (0.16 + j * 0.044),
        y,
        0.094 + j * 0.056,
        0.233,
        0.29,
        0.198,
        -s * 0.54,
        -0.7,
      );
      const x = s * (0.031 + j * 0.097),
        length = 0.16 + 0.083 * Math.sin(j * 1.19);
      crag(arm, iron, x, -0.676, 0.389, 0.073, 0.215, 0.092, 0.08 * s, -0.68);
      plate(arm, edge, [x, -0.78, 0.483], [x * 0.9, -0.899, 0.483 + length], 0.049);
    }
    for (let j = 0; j < 7; j++) {
      const scale = 0.45 + 0.16 * Math.sin(j * 2.4 + s);
      const x = s * (0.19 + 0.107 * j),
        y = 0.65 - 0.055 * j,
        z = -0.263 - 0.18 * Math.sin(j * 0.91);
      crag(body, j % 3 ? shale : iron, x, y, z, 0.164, scale, 0.195, -s * (0.27 + 0.105 * j), -0.71);
      if (j % 2)
        line(
          body,
          heat,
          0.009,
          [x * 0.75, y - 0.17, z + 0.12],
          [x, y + 0.011, z + 0.145],
          [x + s * 0.087, y + 0.078, z + 0.036],
          [x + s * 0.124, y + 0.186, z - 0.04],
        );
    }
    // Staggered gorget, exposed links and a swept ridge above each eye.
    for (let j = 0; j < 4; j++) {
      crag(
        body,
        j === 1 ? rust : iron,
        s * (0.21 + j * 0.068),
        0.623 - j * 0.109,
        0.229,
        0.155,
        0.31,
        0.171,
        -s * 0.47,
        -0.4,
      );
    }
    for (let j = 0; j < 10; j++) {
      const u = j / 9;
      const link = mesh(
        body,
        new T.TorusGeometry(0.045, 0.012, 5, 10),
        edge,
        s * (0.242 + 0.495 * u),
        0.433 - 0.18 * Math.sin(u * Math.PI),
        0.431 - 0.165 * u,
      );
      link.scale.x = 1.46;
      link.rotation.x = j % 2 ? 0.42 : 1.61;
    }
    crag(body, iron, s * 0.095, 0.635, 0.452, 0.128, 0.31, 0.199, -s * 0.19, -0.69);
    plate(body, shale, [s * 0.191, 0.665, 0.564], [s * 0.067, 0.179, 0.72], 0.106, 0.08);
    plate(body, rust, [0, 0.638, 0.719], [s * 0.257, 0.756, 0.43], 0.061, 0.057);
    line(body, heat, 0.022, [s * 0.012, 0.563, 0.718], [s * 0.11, 0.598, 0.68], [s * 0.174, 0.64, 0.606]);
    line(body, white, 0.007, [s * 0.042, 0.571, 0.722], [s * 0.101, 0.594, 0.695]);
    node(body, glow(halo, 0xff3304, 0.36), s * 0.092, 0.59, 0.738);
    weld(arm);
  }
  plate(body, iron, [0, 0.857, 0.414], [0, 0.162, 0.796], 0.126, 0.141);
  line(body, edge, 0.012, [0, 0.864, 0.411], [0, 0.698, 0.666], [0, 0.162, 0.796]);
  weld(body);
}

export function furnace(model: T.Group, halo: T.Texture) {
  const seams = new Set<T.MeshStandardMaterial>();
  model.traverse((part) => {
    if (part instanceof T.Mesh && part.material.emissiveMap) seams.add(part.material);
  });
  const smoke = node(model, glow(halo, 0xfe3906, 2.1), 0, 1.03, -0.5);
  const ash = new T.BufferGeometry();
  const pos = new T.BufferAttribute(new Float32Array(64 * 3), 3);
  ash.setAttribute("position", pos);
  const sparks = node(
    model,
    new T.Points(
      ash,
      new T.PointsMaterial({
        color: 0xff8233,
        size: 0.023,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    ),
  );
  sparks.frustumCulled = false;
  return (t: number, power: number) => {
    seams.forEach((m) => (m.emissiveIntensity = 1.15 + 0.22 * Math.sin(t * 3) + 6 * power));
    smoke.material.opacity = 0.13 + 0.055 * Math.sin(6 * t) + power * 0.79;
    for (let i = 0; i < pos.count; i++) {
      const f = (i * 0.618 + t * 0.54) % 1;
      pos.setXYZ(
        i,
        0.74 * Math.sin(i * 37) + 0.09 * Math.sin(i + t * 5),
        0.85 + f * (1.28 + power),
        -0.41 + 0.26 * Math.cos(i * 7) - f * 0.31,
      );
    }
    pos.needsUpdate = true;
  };
}
