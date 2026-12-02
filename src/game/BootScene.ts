import Phaser from "phaser";
import actorsUrl from "../assets/vault-art/actors-v2.png";
import entranceUrl from "../assets/vault-art/entrance.jpg";
import gatekeeperUrl from "../assets/vault-art/gatekeeper-v2.png";
import inventoryGearUrl from "../assets/vault-art/inventory-gear.png";
import inventorySuppliesUrl from "../assets/vault-art/inventory-supplies.png";
import materialsUrl from "../assets/vault-art/materials-v2.jpg";
import sceneryUrl from "../assets/vault-art/scenery-v2.png";
import { VAULT_ART } from "./VaultArtwork";
import { INVENTORY_ATLASES, prepareInventoryArtwork } from "./InventoryArtwork";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("BootScene");
  }

  preload(): void {
    this.load.image(VAULT_ART.actors, actorsUrl);
    this.load.image(VAULT_ART.gatekeeper, gatekeeperUrl);
    this.load.image(VAULT_ART.materials, materialsUrl);
    this.load.image(VAULT_ART.scenery, sceneryUrl);
    this.load.image(VAULT_ART.entrance, entranceUrl);
    this.load.image(INVENTORY_ATLASES.gear, inventoryGearUrl);
    this.load.image(INVENTORY_ATLASES.supplies, inventorySuppliesUrl);
  }

  create(): void {
    prepareInventoryArtwork(this);
    const qaMode = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("qa") : null;
    this.scene.start(qaMode ? "GameScene" : "HubScene");
  }
}
