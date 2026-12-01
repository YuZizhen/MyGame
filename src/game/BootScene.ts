import Phaser from "phaser";
import actorsUrl from "../assets/vault-art/actors.png";
import entranceUrl from "../assets/vault-art/entrance.jpg";
import gatekeeperUrl from "../assets/vault-art/gatekeeper.png";
import materialsUrl from "../assets/vault-art/materials.jpg";
import { VAULT_ART } from "./VaultArtwork";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("BootScene");
  }

  preload(): void {
    this.load.image(VAULT_ART.actors, actorsUrl);
    this.load.image(VAULT_ART.gatekeeper, gatekeeperUrl);
    this.load.image(VAULT_ART.materials, materialsUrl);
    this.load.image(VAULT_ART.entrance, entranceUrl);
  }

  create(): void {
    const qaMode = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("qa") : null;
    this.scene.start(qaMode ? "GameScene" : "HubScene");
  }
}
