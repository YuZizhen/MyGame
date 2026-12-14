import Phaser from "phaser";

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

// Choose the backing buffer at boot. Phaser FIT handles window resizing afterward.
const pixelScale = Math.min(window.innerWidth / VIEW_WIDTH, window.innerHeight / VIEW_HEIGHT)
  * window.devicePixelRatio;
export const RENDER_SCALE = pixelScale > 1.05 ? 1.5 : 1;

export function configureInterface(scene: Phaser.Scene): void {
  scene.cameras.main.setZoom(RENDER_SCALE).centerOn(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
  if (RENDER_SCALE === 1) return;
  const sharpenText = (object: Phaser.GameObjects.GameObject) => {
    if (object instanceof Phaser.GameObjects.Text) object.setResolution(2);
  };
  scene.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, sharpenText);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, sharpenText);
  });
}
