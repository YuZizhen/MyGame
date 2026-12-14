import * as T from "three";
import { impactPool } from "./Impact";
import type Phaser from "phaser";
import type { ChestType, DungeonData } from "../game/types";
import { CHEST_DETAILS } from "../game/ChestCatalog";
import { enemyHitPose, type EnemyHitReaction } from "../game/EnemyHitReaction";
import { hunter, type Relic } from "./Hunter";
import { creature } from "./Creatures";
import { guardianRites } from "./Guardian";
import { dungeonStage, PITCH, worldZ } from "./Dungeon";
import { glow, haloMap, mesh, node, weld } from "./model";
import { patinaMap, reflections } from "./Surfaces";

interface Enemy {
  kind: Parameters<typeof creature>[0];
  sprite: Phaser.Physics.Arcade.Sprite;
  dead: boolean;
  windupEndsAt: number;
  hitReaction?: EnemyHitReaction;
  chill?: { frozenUntil: number };
}
interface Chest {
  type: ChestType;
  container: Phaser.GameObjects.Container;
  marker: Phaser.GameObjects.Graphics;
  lid: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
}
interface VaultData {
  dungeon: DungeonData;
  image: HTMLImageElement;
  torches: { x: number; y: number }[];
  player: Phaser.Physics.Arcade.Sprite;
  enemies: Enemy[];
  chests: Chest[];
  tileSize: number;
}

function coffer(type: ChestType, halo: T.Texture, patina: T.Texture) {
  const root = new T.Group(),
    lid = node(root, new T.Group(), 0, 0.44, -0.36);
  const color = CHEST_DETAILS[type].accent;
  const metal = new T.MeshStandardMaterial({ map: patina, color, metalness: 0.72, roughness: 0.53 });
  const panel = new T.MeshStandardMaterial({
    map: patina,
    bumpMap: patina,
    bumpScale: 0.003,
    color: type === "common" ? 0x522719 : type === "medical" ? 0x992d25 : 0x262837,
  });
  const bright = new T.MeshBasicMaterial({ color, toneMapped: false });
  mesh(root, new T.BoxGeometry(1.27, 0.45, 0.76), panel, 0, 0.213);
  mesh(lid, new T.BoxGeometry(1.29, 0.236, 0.77), panel, 0, 0.119, 0.36);
  for (const x of [-0.56, 0.56, 0]) {
    mesh(root, new T.BoxGeometry(0.094, 0.47, 0.804), metal, x, 0.22);
    mesh(lid, new T.BoxGeometry(0.1, 0.252, 0.807), metal, x, 0.128, 0.36);
  }
  for (const y of [0.04, 0.436]) mesh(root, new T.BoxGeometry(1.34, 0.069, 0.83), metal, 0, y);
  mesh(root, new T.BoxGeometry(1.21, 0.014, 0.697), bright, 0, 0.453);
  for (const y of [0.047, 0.212])
    for (const z of [-0.024, 0.748]) mesh(lid, new T.BoxGeometry(1.31, 0.048, 0.055), metal, 0, y, z);
  for (const x of [-0.56, 0, 0.56])
    for (const z of [0.058, 0.664]) mesh(lid, new T.OctahedronGeometry(0.037), metal, x, 0.255, z);
  mesh(root, new T.OctahedronGeometry(0.127), bright, 0, 0.38, 0.441);
  if (type === "medical") {
    mesh(lid, new T.BoxGeometry(0.48, 0.014, 0.126), bright, 0, 0.27, 0.36);
    mesh(lid, new T.BoxGeometry(0.126, 0.014, 0.48), bright, 0, 0.27, 0.36);
  }
  if (type === "boss" || type === "reliquary")
    for (const x of [-0.39, 0.39]) mesh(lid, new T.OctahedronGeometry(0.111), bright, x, 0.26, 0.36);
  if (type === "hidden") root.scale.setScalar(0.86);
  if (type === "boss") root.scale.setScalar(1.19);
  const shine = node(root, glow(halo, color, 1.74), 0, 0.49, 0.49);
  weld(root);
  weld(lid);
  return { root, lid, shine };
}

function release(scene: T.Scene) {
  const resources = new Set<{ dispose(): void }>();
  if (scene.environment) resources.add(scene.environment);
  scene.traverse((object) => {
    if (object instanceof T.SkinnedMesh) resources.add(object.skeleton);
    if (object instanceof T.InstancedMesh) resources.add(object);
    if (object instanceof T.DirectionalLight) resources.add(object.shadow);
    if (!(object instanceof T.Mesh || object instanceof T.Points || object instanceof T.Sprite)) return;
    resources.add(object.geometry);
    resources.add(object.material);
    for (const prop of Object.values(object.material)) if (prop instanceof T.Texture) resources.add(prop);
  });
  resources.forEach((r) => r.dispose());
}

export function createVault(data: VaultData, canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const scene = new T.Scene();
  function dispose() {
    release(scene);
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    canvas.remove();
  }
  try {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.11;
    scene.background = new T.Color(0x070b12);
    scene.environment = reflections();
    scene.environmentIntensity = 0.65;
    const camera = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 85);
    const halo = haloMap();
    const stage = dungeonStage(scene, data.dungeon, data.image, data.torches, halo);
    const patina = patinaMap();
    const hero = hunter(scene, halo, patina, true);
    const hurt = node(hero.root, glow(halo, 0xff3615, 2.42), 0, 1.17);
    const { tileSize: unit, player } = data;
    const guardian = guardianRites(scene, unit, halo);
    const impacts = impactPool(scene, halo, unit);
    const molds = new Map<Enemy["kind"], ReturnType<typeof creature>>();
    const enemies = data.enemies.map((e) => {
      let spawn = molds.get(e.kind);
      if (!spawn) {
        spawn = creature(e.kind, halo, stage.basalt);
        molds.set(e.kind, spawn);
      }
      const rig = spawn();
      scene.add(rig.model);
      return { e, ...rig };
    });
    const boxes = new Map<Chest, ReturnType<typeof coffer>>();
    let elapsed = 0,
      stride = 0,
      travel = 0,
      px = player.x,
      py = player.y,
      previous = 0;
    let strike: { start: number; duration: number; look: Relic } | undefined;
    let cutting = false,
      loaded = false,
      drive = 0;
    return {
      dispose,
      guardian,
      impact: impacts.burst,
      saw(active: boolean, contact: boolean) {
        cutting = active;
        loaded = contact;
        if (active) strike = undefined;
      },
      swing(time: number, look: Relic, interval: number) {
        strike = { start: time, duration: Math.min(interval, look === "axe" ? 620 : 460), look };
      },
      render(
        cam: Phaser.Cameras.Scene2D.Camera,
        time: number,
        look: Relic,
        roll: number,
        heading: number,
        reload: number,
        paused: boolean,
      ) {
        if (renderer.getContext().isContextLost()) throw new Error("WebGL context lost");
        const dt = paused ? 0 : Math.min(0.09, Math.max(0, time - previous) / 1000);
        previous = time;
        elapsed += dt;
        impacts.update(dt);
        const w = cam.width / cam.zoom / unit,
          h = cam.height / cam.zoom / unit;
        // Use Phaser's final camera transform, including follow lag, zoom and shake.
        const mid = cam.getWorldPoint(cam.width / 2, cam.height / 2);
        const cx = mid.x / unit,
          cy = mid.y / unit;
        camera.left = -w / 2;
        camera.right = w / 2;
        camera.top = h / 2;
        camera.bottom = -h / 2;
        camera.updateProjectionMatrix();
        camera.position.set(cx, 32 * PITCH, worldZ(cy) + 32 * Math.sqrt(1 - PITCH * PITCH));
        camera.lookAt(cx, 0, worldZ(cy));
        stage.update(cx, cy, w, h, elapsed);
        const distance = Math.hypot(px - player.x, py - player.y);
        px = player.x;
        py = player.y;
        if (distance < unit && !roll) stride += (distance / unit) * 3.92;
        travel = T.MathUtils.damp(
          travel,
          roll ? 0 : Math.min(1, (player.body?.velocity.length() ?? 0) / 180),
          17,
          dt,
        );
        if (strike && time - strike.start >= strike.duration) strike = undefined;
        const action = strike && !roll ? T.MathUtils.clamp((time - strike.start) / strike.duration, 0, 1) : 0;
        hero.root.position.set(px / unit, 0.05, worldZ(py / unit + 0.47));
        hero.root.rotation.y = Math.PI / 2 - heading;
        hurt.visible = player.isTinted;
        hurt.material.opacity = 0.74;
        drive = T.MathUtils.damp(drive, cutting ? 1 : 0, 19, dt);
        hero.pose(elapsed, stride, travel, roll, action, strike?.look ?? look, reload, drive, loaded);
        const near = (x: number, y: number) =>
          Math.abs(x / unit - cx) < w / 2 + 2 && Math.abs(y / unit - cy) < h / 2 + 3;
        for (const { e, model, animate } of enemies) {
          const s = e.sprite;
          model.visible = !e.dead && s.active && s.visible && near(s.x, s.y);
          const cast = e.kind === "boss" ? guardian.update(s.x, s.y, time, model.visible) : undefined;
          if (!model.visible) continue;
          const pose = enemyHitPose(e.hitReaction, time, s.rotation);
          model.position.set(
            (s.x + (pose?.x ?? 0)) / unit,
            0.025,
            worldZ((s.y + (pose?.y ?? 0)) / unit + 0.42 * model.scale.x),
          );
          model.rotation.y = Math.PI / 2 - (cast?.angle ?? s.rotation);
          animate(
            elapsed,
            Math.min(1, (s.body?.velocity.length() ?? 0) / 96),
            time < e.windupEndsAt,
            time < (e.chill?.frozenUntil ?? 0),
            s.isTinted,
            pose?.rotation ?? 0,
            cast,
          );
        }
        for (const chest of data.chests) {
          const { container } = chest;
          let box = boxes.get(chest);
          if (!box) {
            box = coffer(chest.type, halo, patina);
            boxes.set(chest, box);
            scene.add(box.root);
            cam.ignore(container.list.filter((child) => child !== chest.marker));
          }
          box.root.visible = container.active && container.visible && near(container.x, container.y);
          if (!box.root.visible) continue;
          box.root.position.set(container.x / unit, 0.025, worldZ(container.y / unit + 0.18));
          box.lid.rotation.x = chest.lid.y * 0.079;
          box.shine.material.opacity = chest.glow.alpha;
        }
        renderer.render(scene, camera);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
