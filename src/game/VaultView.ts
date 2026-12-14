import Phaser from "phaser";
import type { createVault } from "../hunter/Vault";

export type VaultRenderer = ReturnType<typeof createVault>;
const preference = "ashen-vault.view";
export function uses3D(scene: Phaser.Scene) {
  const override = new URLSearchParams(location.search).get("view");
  if (!scene.registry.has(preference)) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(preference);
    } catch {
      /* Storage may be disabled. */
    }
    const mode = override ?? saved;
    scene.registry.set(preference, mode === "3d" || (mode !== "2d" && scene.game.renderer.type === Phaser.WEBGL));
  }
  return scene.registry.get(preference) === true;
}

export function set3D(scene: Phaser.Scene, on: boolean) {
  scene.registry.set(preference, on);
  try {
    localStorage.setItem(preference, on ? "3d" : "2d");
  } catch {
    /* Keep the choice for this session. */
  }
}

// Leave physics, attack warnings, loot markers, visibility and the HUD on the
// original canvas. Switch the world layer only after WebGL has a valid frame.
export function mountVault(
  scene: Phaser.Scene,
  data: Parameters<typeof createVault>[0],
  covered: Phaser.GameObjects.GameObject[],
  frame: (renderer: VaultRenderer) => void,
  bind: (renderer?: VaultRenderer) => void,
) {
  const camera = scene.cameras.main;
  const canvas = document.createElement("canvas");
  canvas.className = "vault3d";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = scene.game.canvas.width;
  canvas.height = scene.game.canvas.height;
  let live = true,
    view: VaultRenderer | undefined;
  const original = covered.map((o) => o.cameraFilter);
  function stop() {
    live = false;
    camera.off(Phaser.Cameras.Scene2D.Events.PRE_RENDER, render);
    bind();
    view?.dispose();
    view = undefined;
  }
  function fallback(error: unknown) {
    if (!live) return;
    console.warn("3D 地牢已切回 2.5D", error);
    stop();
    camera.setBackgroundColor("#080b0f");
    covered.forEach((o, i) => (o.cameraFilter = original[i]));
    for (const c of data.chests) for (const child of c.container.list) child.cameraFilter &= ~camera.id;
    scene.registry.set(preference, false);
    scene.game.events.emit("hud:banner", "3D 渲染不可用，已切回 2.5D");
  }
  function render() {
    if (!live || !view) return;
    try {
      frame(view);
    } catch (error) {
      fallback(error);
    }
  }
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
  import("../hunter/Vault")
    .then(({ createVault }) => {
      if (!live) return;
      view = createVault(data, canvas);
      frame(view);
      scene.game.canvas.parentElement!.appendChild(canvas);
      camera.ignore(covered);
      camera.setBackgroundColor("rgba(0,0,0,0)");
      bind(view);
      camera.on(Phaser.Cameras.Scene2D.Events.PRE_RENDER, render);
    })
    .catch(fallback);
}
