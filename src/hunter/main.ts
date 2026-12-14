import * as T from "three";
import { arena, WALK_RADIUS } from "./Arena";
import { hunter } from "./Hunter";
import { haloMap, node } from "./model";

const canvas = document.querySelector("canvas")!;
const status = document.getElementById("status")!;
const buttons = (id: string) => document.getElementById(id)!;

async function start() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 1, 0.06, 55);
  const halo = haloMap();
  const stage = await arena(scene, halo);
  const hero = hunter(scene, halo, stage.patina);
  hero.root.rotation.y = 0.41;

  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio, 1920 / Math.max(w, h)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);
  const held = new Set<string>();
  const near = 5.24;
  let azimuth = 0,
    tilt = 0.29,
    distance = near,
    goalTilt = tilt,
    goalDistance = distance;
  let battle = false,
    magic = false;
  let stride = 0,
    motion = 0,
    elapsed = 0,
    rollTime = 0,
    attackTime = 0;
  const step = new T.Vector3(),
    rollDir = new T.Vector3();
  const rollLength = 0.59,
    attackLength = 0.69;
  const effect = new T.MeshBasicMaterial({
    color: 0xffb244,
    transparent: true,
    vertexColors: true,
    opacity: 0.65,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const trail = node(scene, new T.Mesh(new T.BufferGeometry(), effect));
  const ribbon = new T.BufferAttribute(new Float32Array(3 * 2 * 14), 3);
  const triangles: number[] = [];
  for (let i = 0; i < 26; i += 2) triangles.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  trail.geometry.setAttribute("position", ribbon);
  const fade = new T.BufferAttribute(new Float32Array(4 * 2 * 14), 4);
  for (let i = 0; i < fade.count; i++) fade.setXYZW(i, 1, 1, 1, (i % 2 ? 0.04 : 1) * (1 - Math.floor(i / 2) / 13));
  trail.geometry.setAttribute("color", fade);
  trail.geometry.setIndex(triangles);
  trail.frustumCulled = false;
  const tip = new T.Vector3(),
    base = new T.Vector3();
  let strokeStarted = false;

  function setCamera(combat: boolean) {
    battle = combat;
    goalTilt = combat ? 1.035 : 0.29;
    goalDistance = combat ? 11.8 : near;
    azimuth = 0;
    buttons("portrait").setAttribute("aria-pressed", String(!combat));
    buttons("battle").setAttribute("aria-pressed", String(combat));
  }
  function equip(useStaff: boolean) {
    magic = useStaff;
    attackTime = 0;
    buttons("sword").setAttribute("aria-pressed", String(!magic));
    buttons("staff").setAttribute("aria-pressed", String(magic));
  }
  buttons("sword").onclick = () => equip(false);
  buttons("staff").onclick = () => equip(true);
  buttons("portrait").onclick = () => setCamera(false);
  buttons("battle").onclick = () => setCamera(true);
  function moveDirection() {
    step.set(+held.has("KeyD") - +held.has("KeyA"), 0, +held.has("KeyS") - +held.has("KeyW"));
    step.normalize().applyAxisAngle(T.Object3D.DEFAULT_UP, azimuth);
  }
  function attack() {
    if (!rollTime && !attackTime) {
      attackTime = attackLength;
      strokeStarted = false;
    }
  }
  window.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    held.add(e.code);
    if (e.code === "Space") {
      e.preventDefault();
      attack();
    }
    if (e.code === "KeyC") setCamera(!battle);
    if (e.code === "Digit1" || e.code === "Digit2") equip(e.code === "Digit2");
    if (e.code.startsWith("Shift") && !rollTime) {
      moveDirection();
      rollDir.copy(step);
      if (!step.lengthSq()) rollDir.set(0, 0, 1).applyQuaternion(hero.root.quaternion);
      hero.root.rotation.y = Math.atan2(rollDir.x, rollDir.z);
      rollTime = rollLength;
      attackTime = 0;
    }
  });
  window.addEventListener("keyup", (e) => held.delete(e.code));
  window.addEventListener("blur", () => held.clear());
  let startX = 0,
    startY = 0,
    originYaw = 0,
    originTilt = 0;
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    startX = e.clientX;
    startY = e.clientY;
    originYaw = azimuth;
    originTilt = goalTilt;
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    azimuth = originYaw - (e.clientX - startX) * 0.008;
    goalTilt = T.MathUtils.clamp(originTilt + (e.clientY - startY) * 0.006, 0.07, 1.41);
  };
  canvas.onpointerup = (e) => {
    if (canvas.hasPointerCapture(e.pointerId) && Math.hypot(startX - e.clientX, startY - e.clientY) < 4) attack();
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    goalDistance = T.MathUtils.clamp(goalDistance * Math.exp(e.deltaY * 0.001), 3.35, 15);
  };
  // Keep the sweep attached to the real grip instead of drawing a screen-space arc.
  function updateSweep(progress: number) {
    trail.visible = progress > 0.21 && progress < 0.94;
    if (!trail.visible) return;
    hero.tip.getWorldPosition(tip);
    hero.tip.parent!.getWorldPosition(base);
    base.lerp(tip, 0.63);
    const data = ribbon.array;
    data.copyWithin(6, 0, data.length - 6);
    tip.toArray(data, 0);
    base.toArray(data, 3);
    if (!strokeStarted) for (let i = 6; i < data.length; i += 6) data.copyWithin(i, 0, 6);
    strokeStarted = true;
    ribbon.needsUpdate = true;
    effect.color.set(magic ? 0x36caff : 0xffb244);
    effect.opacity = 0.63 * Math.sin((Math.PI * (progress - 0.21)) / 0.73);
  }

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.084, Math.max(0, now - last) / 1000);
    last = now;
    elapsed += dt;
    moveDirection();
    const location = hero.root.position;
    const oldX = location.x,
      oldZ = location.z;
    if (rollTime) {
      const from = rollTime / rollLength;
      rollTime = Math.max(0, rollTime - dt);
      location.addScaledVector(
        rollDir,
        1.12 * (Math.cos((Math.PI * rollTime) / rollLength) - Math.cos(Math.PI * from)),
      );
    } else if (step.lengthSq()) {
      const target = Math.atan2(step.x, step.z),
        diff = target - hero.root.rotation.y;
      hero.root.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-21 * dt));
      location.addScaledVector(step, dt * (attackTime ? 1.25 : 3.16));
    }
    location.clampLength(0, WALK_RADIUS);
    const travel = Math.hypot(location.x - oldX, location.z - oldZ);
    stride += rollTime ? 0 : travel * 3.92;
    motion = T.MathUtils.damp(motion, rollTime || !dt ? 0 : Math.min(1, travel / dt / 3.16), 17, dt);
    attackTime = Math.max(0, attackTime - dt);
    const progress = attackTime ? 1 - attackTime / attackLength : 0;
    hero.pose(
      elapsed,
      stride,
      motion,
      rollTime ? 1 - rollTime / rollLength : 0,
      progress,
      magic ? "crystal-staff" : "blade",
    );
    updateSweep(progress);
    tilt = T.MathUtils.damp(tilt, goalTilt, 8, dt);
    distance = T.MathUtils.damp(distance, goalDistance, 8, dt);
    const radius = distance * Math.max(1, 0.88 / camera.aspect);
    const elevation = Math.max(tilt, Math.acos(Math.min(1, 6.25 / radius)));
    camera.position.setFromSphericalCoords(radius, Math.PI / 2 - elevation, azimuth).add(location);
    camera.position.y += 1.01;
    camera.lookAt(location.x, 1.01, location.z);
    stage.update(elapsed, camera, location);
    renderer.render(scene, camera);
    if (!status.hidden) status.hidden = true;
    const action = rollTime ? "roll" : attackTime ? "attack" : motion > 0.12 ? "run" : "idle";
    if (canvas.dataset.action !== action) canvas.dataset.action = action;
  });
}
start().catch((error) => {
  console.error(error);
  status.textContent = "3D 试演启动失败，请确认浏览器支持 WebGL 2 或返回前厅。";
});
