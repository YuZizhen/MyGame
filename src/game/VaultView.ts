import Phaser from "phaser";
import { createVault } from "../hunter/Vault";

export type VaultRenderer = ReturnType<typeof createVault>;
let prepared: HTMLCanvasElement | undefined;

// Reserve the actual rendering context before the profile commits any gear.
export function prepareVaultCanvas() {
  if (!prepared) prepared = document.createElement("canvas");
  const gl = prepared.getContext("webgl2", { antialias: true, alpha: false });
  if (gl && !gl.isContextLost()) return true;
  prepared = undefined;
  return false;
}

export function mountVault(
  scene: Phaser.Scene,
  data: Parameters<typeof createVault>[0],
  covered: Phaser.GameObjects.GameObject[],
  frame: (renderer: VaultRenderer) => void,
  bind: (renderer?: VaultRenderer) => void,
) {
  const camera = scene.cameras.main;
  const parent = scene.game.canvas.parentElement!;
  const retry = document.createElement("button");
  retry.className = "vault-retry";
  retry.textContent = "3D 画面中断，行动已暂停 · 点击重试";
  let live = true;
  let view: VaultRenderer | undefined;
  camera.ignore(covered);
  camera.setBackgroundColor("rgba(0,0,0,0)");

  function release() {
    if (view) scene.events.off("vault:impact", view.impact);
    camera.off(Phaser.Cameras.Scene2D.Events.PRE_RENDER, render);
    bind();
    view?.dispose();
    view = undefined;
  }

  function interrupt(error: unknown) {
    console.warn("3D 地牢渲染中断", error);
    release();
    scene.scene.pause();
    parent.appendChild(retry);
    retry.focus();
  }

  function render() {
    if (!live || !view) return;
    try {
      frame(view);
    } catch (error) {
      interrupt(error);
    }
  }

  function start() {
    if (!live) return;
    try {
      const canvas = prepared ?? document.createElement("canvas");
      prepared = undefined;
      canvas.className = "vault3d";
      canvas.setAttribute("aria-hidden", "true");
      canvas.width = scene.game.canvas.width;
      canvas.height = scene.game.canvas.height;
      view = createVault(data, canvas);
      frame(view);
      parent.appendChild(canvas);
      bind(view);
      scene.events.on("vault:impact", view.impact);
      camera.on(Phaser.Cameras.Scene2D.Events.PRE_RENDER, render);
      if (retry.isConnected) {
        retry.remove();
        scene.scene.resume();
        document.getElementById("game-shell")?.focus();
      }
    } catch (error) {
      interrupt(error);
    }
  }
  retry.onclick = start;
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    live = false;
    retry.remove();
    release();
  });
  start();
}
