import Phaser from "phaser";
import actorsUrl from "../assets/vault-art/actors-v2.png";
import cavePropsUrl from "../assets/vault-art/cave-props.webp";
import chestsUrl from "../assets/vault-art/chests.webp";
import crystalArmoryUrl from "../assets/vault-art/crystal-armory.webp";
import entranceUrl from "../assets/vault-art/entrance.jpg";
import gatekeeperUrl from "../assets/vault-art/gatekeeper-v2.png";
import inventoryGearUrl from "../assets/vault-art/inventory-gear.png";
import inventorySuppliesUrl from "../assets/vault-art/inventory-supplies.png";
import materialsUrl from "../assets/vault-art/materials-v2.jpg";
import preparationHunterUrl from "../assets/vault-art/preparation-hunter.png";
import relicWeaponsUrl from "../assets/vault-art/relic-weapons.png";
import sceneryUrl from "../assets/vault-art/scenery-v2.png";
import specialtyChestsUrl from "../assets/vault-art/specialty-chests.webp";
import { VAULT_ART } from "./VaultArtwork";
import { INVENTORY_ATLASES, prepareInventoryArtwork } from "./InventoryArtwork";
import { CHEST_ATLAS, SPECIALTY_CHEST_ATLAS, prepareChestArtwork } from "./ChestArtwork";
import { PREPARATION_HUNTER } from "./PreparationHunter";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("BootScene");
  }

  preload(): void {
    this.load.image(VAULT_ART.actors, actorsUrl);
    this.load.image(CHEST_ATLAS, chestsUrl);
    this.load.image(SPECIALTY_CHEST_ATLAS, specialtyChestsUrl);
    this.load.image(VAULT_ART.gatekeeper, gatekeeperUrl);
    this.load.image(VAULT_ART.materials, materialsUrl);
    this.load.image(VAULT_ART.scenery, sceneryUrl);
    this.load.image(VAULT_ART.caveProps, cavePropsUrl);
    this.load.image(VAULT_ART.entrance, entranceUrl);
    this.load.spritesheet(PREPARATION_HUNTER, preparationHunterUrl, { frameWidth: 443, frameHeight: 887 });
    this.load.image(INVENTORY_ATLASES.gear, inventoryGearUrl);
    this.load.image(INVENTORY_ATLASES.supplies, inventorySuppliesUrl);
    this.load.image(INVENTORY_ATLASES.relics, relicWeaponsUrl);
    this.load.image(INVENTORY_ATLASES.armory, crystalArmoryUrl);
  }

  create(): void {
    prepareInventoryArtwork(this);
    prepareChestArtwork(this);
    const qaMode = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("qa") : null;
    this.scene.start(qaMode ? "GameScene" : "HubScene");
  }
}
