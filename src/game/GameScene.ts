import Phaser from "phaser";
import { createFlyingCrystal, showArcBolt, showBossShockwave, showFlameCone, showFreezeBurst, showImpact, showShot, showSweep, type BurstKind } from "./CombatEffects";
import { meleeLook, rangedLook } from "./WeaponAppearance";
import { applyCrystalChill, chilledMovement, type CrystalChill } from "./CrystalChill";
import { crystalContactDistance } from "./CrystalProjectile";
import { AXE_STUMBLE_MS, AXE_STUMBLE_RECOVERY_MS, enemyHitPose, stumbleSpeed, type EnemyHitReaction } from "./EnemyHitReaction";
import { corruptionEffects, itemCorruption } from "./Corruption";
import { createCorruptionAura } from "./CorruptionArtwork";
import { attachHunterMovement } from "./HunterMovement";
import { attachActorArtwork, drawMaterialLayer, prepareVaultArtwork, SCENERY_TEXTURES } from "./VaultArtwork";
import { dressVaultWalls, markVaultPassages } from "./VaultScenery";
import { drawVaultTerrain, type CaveColumn } from "./VaultTerrainArtwork";
import { absorbArmorDamage, equipArmorFromContainer, repairArmor, unequipArmor } from "../domain/armor";
import {
  ASSAULT_RIG,
  BASIC_RIG,
  EXPEDITION_BACKPACK,
  autoPlaceItem,
  containerCapacity,
  containerUsedCells,
  createEmptyContainer,
  discardStoredItem,
  equipWeaponFromContainer,
  isRangedWeapon,
  itemCurrentValue,
  listContainerItems,
  loadoutAmmoCount,
  loadoutCorruption,
  loadoutMedicineCount,
  moveStoredItem,
  moveStoredItemToPosition,
  rotateStoredItem,
  settleExtraction,
  unequipWeaponToContainer,
  weaponSlotFor,
  type ExtractionMode,
  type ExtractionResult,
  type ItemInstance,
  type LoadoutState,
  type StoredContainerSlot,
  type WeaponStats,
} from "../domain/loadout";
import { consumeAmmo, consumeMedicine, findQuickMedicine, listMedicineSelections, type MedicineSelection } from "../domain/combatInventory";
import { AMMO_INFO, ARC_CHAIN_DAMAGE_MULTIPLIER, ARC_CHAIN_LIMIT, ARC_CHAIN_RANGE, FLAME_SPREAD } from "../domain/relicWeapons";
import {
  commitExtraction,
  commitRunLoss,
  createDefaultProfile,
  loadProfile,
  previewDeployment,
  type PlayerProfile,
  type ProfileLoadStatus,
} from "../profile/profileStore";
import { generateDungeon } from "./DungeonGenerator";
import { generateChestLoot, lootRevealDuration, rollEnemyChest } from "./LootSystem";
import { layoutChestItems, type ChestGridCell } from "./ChestGrid";
import { createChestArtwork } from "./ChestArtwork";
import { CHEST_DETAILS, DUNGEON_CHESTS } from "./ChestCatalog";
import { traceTerrain } from "./TerrainTrace";
import type {
  ChestType,
  DungeonData,
  DungeonRoom,
  ExtractionOutcomeUi,
  ExtractionPreview,
  ExtractionUiState,
  HudState,
  LootItem,
  LootRarity,
  LootUiState,
  ProfileSummaryUi,
  RuntimeMapState,
} from "./types";

const TILE_SIZE = 64;
const PLAYER_SPEED = 180;
const RELOAD_MOVE_MULTIPLIER = 0.6;
const PLAYER_MAX_HP = 100;
const DEFAULT_VISION_RADIUS = 8;
const BOSS_VISION_RADIUS = 13;
const MOB_ALERT_RANGE = 4 * TILE_SIZE;
const MOB_LEASH_RANGE = 7 * TILE_SIZE;
const MOB_SIGHT_MEMORY_MS = 1500;
const CRYSTAL_SPEED = 960;
const STARTER_WEAPON_STATS: WeaponStats = { kind: "melee", damage: 18, attackIntervalMs: 520, critChance: 0 };

type MobKind = "scavenger" | "stalker" | "brute" | "boss";

interface WorldPoint {
  x: number;
  y: number;
}

interface FlyingCrystal {
  artwork: Phaser.GameObjects.Graphics;
  direction: WorldPoint;
  remaining: number;
  stats: WeaponStats;
}

interface MobPatrol {
  roomId: number;
  home: WorldPoint;
  chestId: string;
  lastSeen?: WorldPoint & { until: number };
  trail: WorldPoint[];
  returning: boolean;
  corruption?: number;
}

interface MobCombatState {
  sprite: Phaser.Physics.Arcade.Sprite;
  kind: MobKind;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackRange: number;
  attackInterval: number;
  windup: number;
  nextAttackAt: number;
  windupEndsAt: number;
  telegraph?: Phaser.GameObjects.Arc;
  avoidanceDirection: 1 | -1;
  dead: boolean;
  hitReaction?: EnemyHitReaction;
  chill?: CrystalChill;
  stumble?: { elapsed: number; direction: number };
  canStumbleAt: number;
}

type MobState = MobCombatState & ({ isBoss: true } | { isBoss: false; patrol: MobPatrol });

interface ChestState {
  id: string;
  type: ChestType;
  roomId: number;
  container: Phaser.GameObjects.Container;
  lid: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  seamGlow: Phaser.GameObjects.Image;
  marker: Phaser.GameObjects.Graphics;
  loot: LootItem[];
  lootCorruption?: number;
  cells: Map<string, ChestGridCell>;
  revealedItemIds: Set<string>;
  opened: boolean;
  searchDuration: number;
}

interface LootItemSearchState {
  chestId: string;
  itemId: string;
  startedAt: number;
  duration: number;
}

interface ReloadAction {
  weaponId: string;
  startedAt: number;
  completesAt: number;
}

interface MedicalAction {
  selection: MedicineSelection;
  startedAt: number;
  completesAt: number;
}

interface ArmorRepairAction {
  kit: ItemInstance;
  source: StoredContainerSlot;
  armorId: string;
  startedAt: number;
  completesAt: number;
}

interface ControlKeys {
  up: Phaser.Input.Keyboard.Key;
  left: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  attack: Phaser.Input.Keyboard.Key;
  roll: Phaser.Input.Keyboard.Key;
  interact: Phaser.Input.Keyboard.Key;
  usePotion: Phaser.Input.Keyboard.Key;
  repairArmor: Phaser.Input.Keyboard.Key;
  emergencyMelee: Phaser.Input.Keyboard.Key;
  restart: Phaser.Input.Keyboard.Key;
}

interface LoadoutItemPayload {
  source: StoredContainerSlot;
  itemId: string;
}

interface LoadoutDropPayload extends LoadoutItemPayload {
  target: StoredContainerSlot;
  pocketId: string;
  x: number;
  y: number;
}

export class GameScene extends Phaser.Scene {
  private dungeon!: DungeonData;
  private caveColumns: CaveColumn[] = [];
  private worldWidth = 0;
  private worldHeight = 0;
  private wallGroup!: Phaser.Physics.Arcade.StaticGroup;
  private chestBlockerGroup!: Phaser.Physics.Arcade.StaticGroup;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private player!: Phaser.Physics.Arcade.Sprite;
  private playerShadow!: Phaser.GameObjects.Ellipse;
  private corruptionAura!: Phaser.GameObjects.Image;
  private corruptionIntensity = 0;
  private hunterArtwork?: ReturnType<typeof attachHunterMovement>;
  private playerLantern!: Phaser.GameObjects.Image;
  private controls!: ControlKeys;
  private mobs: MobState[] = [];
  private chests: ChestState[] = [];
  private loadout!: LoadoutState;
  private runId = "";
  private boss!: MobState;
  private fogGraphics!: Phaser.GameObjects.Graphics;
  private mapState!: RuntimeMapState;
  private exploredRooms = new Set<number>();
  private hp = PLAYER_MAX_HP;
  private reloadAction?: ReloadAction;
  private attackTrigger?: { pointer: Phaser.Input.Pointer; downTime: number };
  private flyingCrystals: FlyingCrystal[] = [];
  private aimDistance = 200;
  private medicalAction?: MedicalAction;
  private repairAction?: ArmorRepairAction;
  private selectedWeaponSlot: 1 | 2 = 1;
  private selectedMedicineId?: string;
  private facing = 0;
  private attackReadyAt = 0;
  private rollReadyAt = 0;
  private rollingUntil = 0;
  private rollDirection = new Phaser.Math.Vector2(1, 0);
  private invulnerableUntil = 0;
  private controlLockedUntil = 0;
  private lastFogUpdate = 0;
  private lastFogTileX = Number.NaN;
  private lastFogTileY = Number.NaN;
  private lastFogRadiusStep = Number.NaN;
  private lastHudUpdate = 0;
  private visionRadius = DEFAULT_VISION_RADIUS;
  private bossEncounterActive = false;
  private bossDefeated = false;
  private bossAttackCounter = 0;
  private bossBusyUntil = 0;
  private bossChargingUntil = 0;
  private bossChargeTarget = new Phaser.Math.Vector2();
  private bossChargeHit = false;
  private fullExitPortal?: Phaser.GameObjects.Arc;
  private fullExitRing?: Phaser.GameObjects.Arc;
  private dropPackExitPortal?: Phaser.GameObjects.Arc;
  private dropPackExitRing?: Phaser.GameObjects.Arc;
  private availableExtractionMode?: ExtractionMode;
  private searchGraphics!: Phaser.GameObjects.Graphics;
  private searchChest?: ChestState;
  private searchStartedAt = 0;
  private searchRequiresRelease = false;
  private nearbyChest?: ChestState;
  private lootPanelOpen = false;
  private extractionPanelOpen = false;
  private activeLootChest?: ChestState;
  private lootChestPage = 0;
  private qaLootChest?: ChestState;
  private qaTakeFirstLoot = false;
  private qaMoveFirstToRig = false;
  private qaRotateFirstLoot = false;
  private qaDiscardFirstLoot = false;
  private qaOpenExtraction = false;
  private qaExtractionMode?: ExtractionMode;
  private pendingDiscard?: { itemId: string; expiresAt: number };
  private lootItemSearch?: LootItemSearchState;
  private lastLootSearchUiAt = 0;
  private loadoutDragActive = false;
  private returnedLootCounter = 0;
  private pauseMenuOpen = false;
  private runState: "playing" | "won" | "lost" = "playing";
  private currentObjective = "探索灰烬地穴，寻找遗迹守门人";

  constructor() {
    super("GameScene");
  }

  create(data?: { runId?: string }): void {
    this.registry.set("appMode", "run");
    const searchParams = new URLSearchParams(window.location.search);
    const qaMode = import.meta.env.DEV ? searchParams.get("qa") : null;
    this.resetRuntimeState(data?.runId, Boolean(qaMode && !data?.runId));
    this.applyActiveRunLoadout();
    this.createTextures();
    this.dungeon = generateDungeon();
    this.worldWidth = this.dungeon.width * TILE_SIZE;
    this.worldHeight = this.dungeon.height * TILE_SIZE;

    this.physics.world.setBounds(0, 0, this.worldWidth, this.worldHeight);
    this.cameras.main.setBounds(0, 0, this.worldWidth, this.worldHeight);
    this.cameras.main.setBackgroundColor("#080b0f");
    this.cameras.main.roundPixels = false;

    this.drawDungeon();
    this.createWalls();
    this.createPlayer();
    this.createDropPackExitPortal();
    this.createChests();
    this.createEnemies();
    this.createFog();
    this.createControls();

    this.physics.add.collider(this.player, this.wallGroup);
    this.physics.add.collider(this.enemyGroup, this.wallGroup);
    this.physics.add.collider(this.player, this.enemyGroup);
    this.physics.add.collider(this.player, this.chestBlockerGroup);
    this.physics.add.collider(this.enemyGroup, this.chestBlockerGroup);
    this.physics.add.collider(this.enemyGroup, this.enemyGroup);

    this.cameras.main.setZoom(1);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);

    this.mapState = {
      revision: 0,
      width: this.dungeon.width,
      height: this.dungeon.height,
      tiles: this.dungeon.tiles,
      explored: new Array<boolean>(this.dungeon.tiles.length).fill(false),
      playerTileX: this.dungeon.startRoom.centerX,
      playerTileY: this.dungeon.startRoom.centerY,
      bossTileX: this.dungeon.bossRoom.centerX,
      bossTileY: this.dungeon.bossRoom.centerY,
      bossDiscovered: false,
      bossActive: false,
      dropPackExitTileX: this.dungeon.dropPackExitRoom.centerX,
      dropPackExitTileY: this.dungeon.dropPackExitRoom.centerY,
      chests: this.chests.map((chest) => ({
        id: chest.id,
        tileX: Math.floor(chest.container.x / TILE_SIZE),
        tileY: Math.floor(chest.container.y / TILE_SIZE),
        discovered: false,
        opened: false,
        type: chest.type,
      })),
    };
    this.registry.set("mapState", this.mapState);

    if (qaMode === "extract-drop") {
      this.player.setPosition(this.dropPackExitPortal!.x, this.dropPackExitPortal!.y + 80);
      this.cameras.main.centerOn(this.player.x, this.player.y);
    } else if (
      qaMode === "boss" || qaMode === "exit" || qaMode === "extract" || qaMode === "extract-normal"
    ) {
      this.player.setPosition(
        (this.dungeon.bossRoom.centerX + 0.5) * TILE_SIZE,
        (this.dungeon.bossRoom.centerY + 0.5) * TILE_SIZE + 260,
      );
      this.cameras.main.centerOn(this.player.x, this.player.y);
      if (qaMode === "exit" || qaMode === "extract" || qaMode === "extract-normal") {
        this.damageMob(this.boss, this.boss.maxHp);
      }
    }
    if (
      (qaMode === "chest" || qaMode === "loot" || qaMode === "pickup" || qaMode === "rig" || qaMode === "rotate" || qaMode === "discard") &&
      this.chests[0]
    ) {
      const qaChest = this.chests[0];
      this.rollChestContents(qaChest, 0, 9);
      // Keep the inventory regression fixture eligible for both the pack and the chest rig.
      qaChest.loot[0] = generateChestLoot(qaChest.id, "medical", 0)[0];
      for (const mob of this.mobs) {
        if (!mob.isBoss && Phaser.Math.Distance.Between(mob.sprite.x, mob.sprite.y, qaChest.container.x, qaChest.container.y) < 360) {
          mob.dead = true;
          mob.sprite.disableBody(true, true);
        }
      }
      this.player.setPosition(qaChest.container.x - 86, qaChest.container.y + 18);
      this.cameras.main.centerOn(this.player.x, this.player.y);
      if (qaMode === "loot" || qaMode === "pickup" || qaMode === "rig" || qaMode === "rotate" || qaMode === "discard") {
        qaChest.opened = true;
        qaChest.lid.y = -17;
        qaChest.lid.scaleY = 0.58;
        this.qaLootChest = qaChest;
        this.qaTakeFirstLoot = qaMode !== "loot";
        this.qaMoveFirstToRig = qaMode === "rig";
        this.qaRotateFirstLoot = qaMode === "rotate";
        this.qaDiscardFirstLoot = qaMode === "discard";
      }
    }

    this.discoverRoom(this.dungeon.startRoom);
    this.updateFog(true);

    this.refreshProfileSummary();
    if (!this.scene.isActive("HudScene")) {
      this.scene.launch("HudScene");
    }
    this.game.events.emit("hud:reset");
    this.game.events.emit("hud:banner", "灰烬地穴\n找到并击败遗迹守门人");
    this.emitHudState();

    if (qaMode?.startsWith("extract")) {
      const bossChest = this.chests.find((chest) => chest.type === "boss");
      if (bossChest) {
        this.rollChestContents(bossChest);
        bossChest.revealedItemIds.add(bossChest.loot[0].id);
        this.handleLootTake({ chestId: bossChest.id, itemId: bossChest.loot[0].id });
      }
      this.qaOpenExtraction = true;
      this.qaExtractionMode = qaMode === "extract-normal" ? "normal" : qaMode === "extract-drop" ? "drop_pack" : undefined;
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.handlePointerAttack, this);
      this.input.keyboard?.off("keydown", this.handlePanelKeyDown, this);
      this.game.events.off("input:inventory-toggle", this.handleInventoryShortcut, this);
      this.game.events.off("input:loot-close", this.handleLootCloseShortcut, this);
      this.game.events.off("loot:take", this.handleLootTake, this);
      this.game.events.off("loot:page", this.changeLootPage, this);
      this.game.events.off("loadout:item-action", this.handleLoadoutItemAction, this);
      this.game.events.off("loadout:item-repair", this.handleRepairItem, this);
      this.game.events.off("loadout:item-drop", this.handleLoadoutItemDrop, this);
      this.game.events.off("loadout:drag-state", this.handleLoadoutDragState, this);
      this.game.events.off("loadout:item-rotate", this.handleLoadoutItemRotate, this);
      this.game.events.off("loadout:item-discard", this.handleLoadoutItemDiscard, this);
      this.game.events.off("extraction:choose", this.handleExtractionChoice, this);
      this.game.events.off("pause:resume", this.handlePauseResume, this);
      if (this.pauseMenuOpen) this.releasePausedSystems();
    });
    this.game.events.on("loot:take", this.handleLootTake, this);
    this.game.events.on("loot:page", this.changeLootPage, this);
    this.game.events.on("input:loot-close", this.handleLootCloseShortcut, this);
    this.game.events.on("loadout:item-action", this.handleLoadoutItemAction, this);
    this.game.events.on("loadout:item-repair", this.handleRepairItem, this);
    this.game.events.on("loadout:item-drop", this.handleLoadoutItemDrop, this);
    this.game.events.on("loadout:drag-state", this.handleLoadoutDragState, this);
    this.game.events.on("loadout:item-rotate", this.handleLoadoutItemRotate, this);
    this.game.events.on("loadout:item-discard", this.handleLoadoutItemDiscard, this);
    this.game.events.on("extraction:choose", this.handleExtractionChoice, this);
    this.game.events.on("pause:resume", this.handlePauseResume, this);
  }

  update(time: number, delta: number): void {
    this.playerLantern.setPosition(this.player.x, this.player.y + 8);
    this.corruptionAura.setPosition(this.player.x, this.player.y + 10);
    if (!this.pauseMenuOpen) {
      for (const { crown, halfWidth, height } of this.caveColumns) {
        const behind = this.player.y < crown.y && this.player.y > crown.y - height
          && Math.abs(this.player.x - crown.x) < halfWidth * 0.8;
        crown.alpha = Phaser.Math.Linear(crown.alpha, behind ? 0.18 : 1, Math.min(delta / 110, 1));
      }
      const alpha = Phaser.Math.Linear(this.corruptionAura.alpha, this.corruptionIntensity, Math.min(delta / 130, 1));
      this.corruptionAura.setAlpha(alpha).setVisible(alpha > 0.005)
        .setScale(0.61 + alpha * 0.21 + Math.sin(time * 0.0027) * 0.017, 0.39 + alpha * 0.14);
    }
    if (this.runState !== "playing") {
      for (const { artwork } of this.flyingCrystals) artwork.destroy();
      this.flyingCrystals.length = 0;
      this.player.setVelocity(0, 0);
      if (Phaser.Input.Keyboard.JustDown(this.controls.restart)) this.returnToHub();
      return;
    }

    if (this.pauseMenuOpen) {
      this.player.setVelocity(0, 0);
      return;
    }

    this.updateCombatAction(time);

    if (this.qaOpenExtraction && this.scene.isActive("HudScene")) {
      this.qaOpenExtraction = false;
      this.openExtractionPanel(this.qaExtractionMode ?? "normal");
      if (this.qaExtractionMode) {
        const mode = this.qaExtractionMode;
        this.qaExtractionMode = undefined;
        this.handleExtractionChoice(mode);
      }
    }

    if (this.extractionPanelOpen) {
      this.player.setVelocity(0, 0);
      this.stopActiveMobs("extraction-panel");
      return;
    }

    if (this.qaLootChest && this.scene.isActive("HudScene")) {
      const chest = this.qaLootChest;
      this.qaLootChest = undefined;
      this.openChestPanel(chest);
      if (this.qaTakeFirstLoot && chest.loot[0]) {
        chest.revealedItemIds.add(chest.loot[0].id);
        const itemId = `${this.runId}:${chest.loot[0].id}`;
        this.qaTakeFirstLoot = false;
        this.handleLootTake({ chestId: chest.id, itemId: chest.loot[0].id });
        if (this.qaMoveFirstToRig) {
          this.qaMoveFirstToRig = false;
          this.handleLoadoutItemAction({ source: "backpack", itemId });
        }
        if (this.qaRotateFirstLoot) {
          this.qaRotateFirstLoot = false;
          this.handleLoadoutItemRotate({ source: "backpack", itemId });
        }
        if (this.qaDiscardFirstLoot) {
          this.qaDiscardFirstLoot = false;
          this.handleLoadoutItemDiscard({ source: "backpack", itemId });
        }
      }
    }

    if (this.lootPanelOpen) {
      this.player.setVelocity(0, 0);
      if (this.loadoutDragActive && !this.input.activePointer.isDown) this.loadoutDragActive = false;
      this.updateLootItemSearch(time);
      this.startNextLootItemSearch();
    } else {
      this.updateFacing();
      if (this.updateChestSearch(time)) this.player.setVelocity(0, 0);
      else this.updatePlayer(time);
    }
    this.updateChestLights(time);
    this.updateFlyingCrystals(time, delta);
    this.updateEnemies(time);
    if (this.runState !== "playing") return;
    this.checkRoomDiscovery();
    this.checkBossTrigger();
    this.updateBossCamera();

    if (time - this.lastFogUpdate >= 130) {
      this.lastFogUpdate = time;
      this.updateFog(false);
    }

    if (time - this.lastHudUpdate >= 100) {
      this.lastHudUpdate = time;
      this.emitHudState();
    }
  }

  private resetRuntimeState(requestedRunId: string | undefined, useQaLoadout: boolean): void {
    this.mobs = [];
    this.chests = [];
    this.runId = requestedRunId ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.loadout = {
      weapon: {
        id: `${this.runId}:starter_sword`,
        definitionId: "starter_sword",
        name: "铁誓长剑",
        width: 1,
        height: 3,
        tags: ["weapon"],
        value: 0,
        corruption: 0,
        rarity: "common",
        icon: "blade",
        weaponStats: { ...STARTER_WEAPON_STATS },
      },
      rig: createEmptyContainer(useQaLoadout ? ASSAULT_RIG : BASIC_RIG, "equipped_rig"),
      backpack: useQaLoadout ? createEmptyContainer(EXPEDITION_BACKPACK, "equipped_expedition_backpack") : undefined,
    };
    this.exploredRooms = new Set<number>();
    this.hp = PLAYER_MAX_HP;
    this.reloadAction = undefined;
    this.attackTrigger = undefined;
    this.flyingCrystals = [];
    this.aimDistance = 200;
    this.medicalAction = undefined;
    this.repairAction = undefined;
    this.selectedWeaponSlot = 1;
    this.selectedMedicineId = undefined;
    this.facing = 0;
    this.attackReadyAt = 0;
    this.rollReadyAt = 0;
    this.rollingUntil = 0;
    this.invulnerableUntil = 0;
    this.controlLockedUntil = 0;
    this.lastFogUpdate = 0;
    this.lastFogTileX = Number.NaN;
    this.lastFogTileY = Number.NaN;
    this.lastFogRadiusStep = Number.NaN;
    this.lastHudUpdate = 0;
    this.visionRadius = DEFAULT_VISION_RADIUS;
    this.bossEncounterActive = false;
    this.bossDefeated = false;
    this.bossAttackCounter = 0;
    this.bossBusyUntil = 0;
    this.bossChargingUntil = 0;
    this.bossChargeHit = false;
    this.fullExitPortal = undefined;
    this.fullExitRing = undefined;
    this.dropPackExitPortal = undefined;
    this.dropPackExitRing = undefined;
    this.availableExtractionMode = undefined;
    this.searchChest = undefined;
    this.searchStartedAt = 0;
    this.searchRequiresRelease = false;
    this.nearbyChest = undefined;
    this.lootPanelOpen = false;
    this.registry.set("lootPanelOpen", false);
    this.pauseMenuOpen = false;
    this.registry.set("pauseMenuOpen", false);
    this.extractionPanelOpen = false;
    this.activeLootChest = undefined;
    this.qaLootChest = undefined;
    this.qaTakeFirstLoot = false;
    this.qaMoveFirstToRig = false;
    this.qaRotateFirstLoot = false;
    this.qaDiscardFirstLoot = false;
    this.qaOpenExtraction = false;
    this.qaExtractionMode = undefined;
    this.pendingDiscard = undefined;
    this.lootItemSearch = undefined;
    this.lastLootSearchUiAt = 0;
    this.loadoutDragActive = false;
    this.returnedLootCounter = 0;
    this.runState = "playing";
    this.currentObjective = "探索灰烬地穴，寻找遗迹守门人";
  }

  private applyActiveRunLoadout(): void {
    const loaded = loadProfile(window.localStorage);
    if (loaded.profile.activeRun?.id !== this.runId) return;
    const items = loaded.profile.activeRun.deployedItems.map((deployedItem) =>
      deployedItem.maxQuantity && deployedItem.quantity !== undefined
        ? { ...deployedItem, deployedAmmoValue: deployedItem.value * deployedItem.quantity / deployedItem.maxQuantity }
        : deployedItem);
    const packed = previewDeployment(items, loaded.profile.activeRun.containerChoice);
    if (!packed) return;
    this.loadout = { ...this.loadout, ...packed };
    for (const item of items) {
      if (item.armorStats) {
        this.loadout = { ...this.loadout, armor: item };
        continue;
      }
      if (item.tags.includes("weapon")) {
        const property = weaponSlotFor(item) === "ranged" ? "rangedWeapon" : "weapon";
        this.loadout = { ...this.loadout, [property]: { ...item, tags: [...item.tags], weaponStats: item.weaponStats ? { ...item.weaponStats } : undefined } };
        continue;
      }
    }
  }

  private createTextures(): void {
    if (this.textures.exists("solid")) return;

    const graphics = this.add.graphics();
    graphics.fillStyle(0xffffff).fillRect(0, 0, 2, 2);
    graphics.generateTexture("solid", 2, 2);
    graphics.clear();

    const glowTexture = this.textures.createCanvas("soft_glow", 160, 160);
    if (!glowTexture) throw new Error("Unable to create glow texture");
    const glowContext = glowTexture.context;
    const glowGradient = glowContext.createRadialGradient(80, 80, 0, 80, 80, 80);
    glowGradient.addColorStop(0, "rgba(255, 190, 100, 0.72)");
    glowGradient.addColorStop(0.35, "rgba(227, 139, 54, 0.24)");
    glowGradient.addColorStop(1, "rgba(227, 139, 54, 0)");
    glowContext.fillStyle = glowGradient;
    glowContext.fillRect(0, 0, 160, 160);
    glowTexture.refresh();

    graphics.fillStyle(0x18212b);
    graphics.fillPoints(
      [
        new Phaser.Geom.Point(18, 18),
        new Phaser.Geom.Point(42, 14),
        new Phaser.Geom.Point(54, 36),
        new Phaser.Geom.Point(42, 58),
        new Phaser.Geom.Point(18, 54),
        new Phaser.Geom.Point(10, 36),
      ],
      true,
    );
    graphics.fillStyle(0x89939a).fillCircle(37, 26, 10);
    graphics.fillStyle(0x544a42).fillCircle(31, 37, 11);
    graphics.fillStyle(0xced6d8).fillRect(43, 33, 27, 6);
    graphics.fillTriangle(70, 30, 80, 36, 70, 42);
    graphics.fillStyle(0xe38b36).fillRect(40, 23, 10, 3);
    graphics.fillStyle(0x28201a).fillRect(42, 31, 7, 10);
    graphics.generateTexture("player", 82, 72);
    graphics.clear();

    graphics.fillStyle(0x2f493f).fillCircle(26, 26, 21);
    graphics.fillStyle(0x18251f).fillTriangle(10, 16, 18, 2, 24, 18);
    graphics.fillTriangle(30, 18, 38, 2, 44, 17);
    graphics.fillStyle(0xd05c45).fillCircle(34, 22, 4);
    graphics.fillStyle(0xe7d0a3).fillRect(37, 28, 15, 4);
    graphics.generateTexture("scavenger", 56, 52);
    graphics.clear();

    graphics.fillStyle(0x5c3640).fillCircle(29, 29, 25);
    graphics.fillStyle(0x2a1820).fillTriangle(8, 20, 22, 2, 28, 23);
    graphics.fillStyle(0xf28b58).fillCircle(39, 23, 5);
    graphics.fillStyle(0x8e5964).fillRect(30, 37, 29, 7);
    graphics.generateTexture("stalker", 64, 58);
    graphics.clear();

    graphics.fillStyle(0x454b4d).fillCircle(39, 39, 34);
    graphics.fillStyle(0x24292b).fillRect(12, 29, 54, 24);
    graphics.fillStyle(0x9aa3a6).fillRect(47, 34, 27, 10);
    graphics.fillStyle(0xd98632).fillCircle(48, 29, 6);
    graphics.generateTexture("brute", 80, 78);
    graphics.clear();

    graphics.fillStyle(0x1b2023);
    graphics.fillPoints(
      [
        new Phaser.Geom.Point(80, 6),
        new Phaser.Geom.Point(132, 28),
        new Phaser.Geom.Point(154, 80),
        new Phaser.Geom.Point(132, 132),
        new Phaser.Geom.Point(80, 154),
        new Phaser.Geom.Point(28, 132),
        new Phaser.Geom.Point(6, 80),
        new Phaser.Geom.Point(28, 28),
      ],
      true,
    );
    graphics.lineStyle(8, 0x596267, 1).strokeCircle(80, 80, 52);
    graphics.fillStyle(0x30383c).fillRect(4, 53, 42, 54);
    graphics.fillRect(114, 53, 42, 54);
    graphics.fillStyle(0x36b7a2).fillCircle(80, 80, 22);
    graphics.fillStyle(0xb9eee4).fillCircle(74, 73, 7);
    graphics.generateTexture("boss", 160, 160);
    graphics.destroy();
    prepareVaultArtwork(this);
  }

  private drawDungeon(): void {
    let graphics = this.add.graphics().setDepth(-1000);
    graphics.fillStyle(0x100705).fillRect(0, 0, this.worldWidth, this.worldHeight);
    const tileAt = (x: number, y: number): number =>
      x >= 0 && y >= 0 && x < this.dungeon.width && y < this.dungeon.height
        ? this.dungeon.tiles[y * this.dungeon.width + x]
        : 0;
    const isFloor = (x: number, y: number): boolean => tileAt(x, y) === 1;
    const isLavaEdge = (x: number, y: number): boolean => {
      if (tileAt(x, y) !== 0) return false;
      for (let offsetY = -2; offsetY <= 2; offsetY += 1) {
        for (let offsetX = -2; offsetX <= 2; offsetX += 1) {
          if (Math.abs(offsetX) + Math.abs(offsetY) <= 2 && isFloor(x + offsetX, y + offsetY)) return true;
        }
      }
      return false;
    };
    const hasMaterialArt = drawMaterialLayer(this, this.dungeon, TILE_SIZE, isLavaEdge);
    const hasScenery = this.textures.exists(SCENERY_TEXTURES.torchBase);

    // 不可进入的岩浆外缘：深色熔岩带先连成片，再叠少量亮纹，避免出现方格贴图感。
    for (let y = 0; y < this.dungeon.height; y += 1) {
      let runStart = -1;
      for (let x = 0; x <= this.dungeon.width; x += 1) {
        const lava = x < this.dungeon.width && isLavaEdge(x, y);
        if (lava && runStart === -1) runStart = x;
        if ((!lava || x === this.dungeon.width) && runStart !== -1) {
          graphics.fillStyle(0x541b12, 0.94).fillRect(
            runStart * TILE_SIZE,
            y * TILE_SIZE,
            (x - runStart) * TILE_SIZE + 1,
            TILE_SIZE + 1,
          );
          graphics.fillStyle(0x9f321b, 0.34).fillRoundedRect(
            runStart * TILE_SIZE + 7,
            y * TILE_SIZE + 12,
            Math.max(10, (x - runStart) * TILE_SIZE - 14),
            TILE_SIZE - 24,
            18,
          );
          runStart = -1;
        }
      }
    }
    for (let y = 0; y < this.dungeon.height; y += 1) {
      for (let x = 0; x < this.dungeon.width; x += 1) {
        if (hasMaterialArt || !isLavaEdge(x, y)) continue;
        const pixelX = x * TILE_SIZE;
        const pixelY = y * TILE_SIZE;
        if ((x + y) % 2 === 0) {
          graphics.fillStyle(0x6b2115, 0.58).fillEllipse(pixelX + 32, pixelY + 32, 112, 78);
        }
        if ((x * 17 + y * 29) % 5 !== 0) continue;
        graphics.fillStyle(0xe65a24, 0.38).fillEllipse(pixelX + 32, pixelY + 34, 48, 22);
        graphics.lineStyle(3, 0xf08a38, 0.58);
        graphics.beginPath()
          .moveTo(pixelX + 9, pixelY + 30)
          .lineTo(pixelX + 25, pixelY + 23 + ((x + y) % 9))
          .lineTo(pixelX + 43, pixelY + 38)
          .lineTo(pixelX + 58, pixelY + 28)
          .strokePath();
        if ((x * 13 + y * 7) % 5 === 0) {
          graphics.fillStyle(0xffcc68, 0.72).fillCircle(pixelX + 27, pixelY + 28, 3);
        }
      }
    }

    // 连续铺地，逻辑网格不再直接显示为方形地砖。
    graphics.fillStyle(0x242a2d);
    for (let y = 0; y < this.dungeon.height; y += 1) {
      let runStart = -1;
      for (let x = 0; x <= this.dungeon.width; x += 1) {
        const isGroundTile = x < this.dungeon.width && tileAt(x, y) !== 0;
        if (isGroundTile && runStart === -1) runStart = x;
        if ((!isGroundTile || x === this.dungeon.width) && runStart !== -1) {
          graphics.fillRect(runStart * TILE_SIZE, y * TILE_SIZE, (x - runStart) * TILE_SIZE + 1, TILE_SIZE + 1);
          runStart = -1;
        }
      }
    }

    graphics = this.add.graphics().setDepth(-970);

    // 房间级磨损、灰尘与长裂缝，避免重复的小方格纹理。
    for (const room of this.dungeon.rooms) {
      const left = room.x * TILE_SIZE;
      const top = room.y * TILE_SIZE;
      const width = room.width * TILE_SIZE;
      const height = room.height * TILE_SIZE;
      const centerX = (room.centerX + 0.5) * TILE_SIZE;
      const centerY = (room.centerY + 0.5) * TILE_SIZE;

      graphics.fillStyle(room.id % 3 === 0 ? 0x343b3e : 0x1e2427, 0.12);
      graphics.fillEllipse(
        centerX + ((room.id * 37) % 120) - 60,
        centerY + ((room.id * 53) % 100) - 50,
        Math.min(width * 0.58, 460),
        Math.min(height * 0.42, 300),
      );
      graphics.fillStyle(0x12171a, 0.2);
      graphics.fillEllipse(left + width * 0.28, top + height * 0.7, 110 + (room.id % 4) * 24, 52 + (room.id % 3) * 16);

      for (let crack = 0; crack < 2 + (room.id % 3); crack += 1) {
        const startX = left + 70 + ((room.id * 97 + crack * 149) % Math.max(100, width - 140));
        const startY = top + 70 + ((room.id * 71 + crack * 113) % Math.max(100, height - 140));
        graphics.lineStyle(2 + (crack % 2), 0x0e1316, 0.44);
        graphics.beginPath();
        graphics.moveTo(startX, startY);
        graphics.lineTo(startX + 34, startY + 15);
        graphics.lineTo(startX + 63, startY + 54);
        graphics.lineTo(startX + 96, startY + 66);
        graphics.strokePath();
        graphics.lineStyle(1, 0x4b5559, 0.14);
        graphics.beginPath().moveTo(startX + 35, startY + 16).lineTo(startX + 21, startY + 45).strokePath();
      }

      if (!hasScenery && room.id % 3 === 1 && !room.isBoss) {
        const glow = this.add
          .image(left + 76, top + 76, "soft_glow")
          .setTint(0xd98632)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0.11)
          .setScale(1.15)
          .setDepth(-850);
        this.tweens.add({ targets: glow, alpha: 0.17, scale: 1.22, duration: 1700 + room.id * 23, yoyo: true, repeat: -1 });
      }
    }

    // 少量余烬裂缝与碎石让相同轮廓的房间仍有局部差异。
    for (let y = 1; y < this.dungeon.height - 1; y += 1) {
      for (let x = 1; x < this.dungeon.width - 1; x += 1) {
        if (!isFloor(x, y) || (x * 37 + y * 61) % 47 !== 0) continue;
        const pixelX = x * TILE_SIZE;
        const pixelY = y * TILE_SIZE;
        graphics.fillStyle(0x151719, 0.55).fillEllipse(pixelX + 24, pixelY + 42, 34, 16);
        graphics.fillStyle(0x48494a, 0.72).fillCircle(pixelX + 20, pixelY + 37, 7);
        graphics.fillStyle(0x2e3031, 0.8).fillCircle(pixelX + 31, pixelY + 43, 5);
        if ((x + y) % 3 === 0) {
          graphics.lineStyle(2, 0xb54422, 0.58)
            .beginPath()
            .moveTo(pixelX + 8, pixelY + 18)
            .lineTo(pixelX + 27, pixelY + 26)
            .lineTo(pixelX + 46, pixelY + 17)
            .strokePath();
        }
      }
    }

    // 墙脚环境遮蔽、墙面和墙顶高光，让可行走区域拥有明确厚度。
    for (let y = 0; y < this.dungeon.height; y += 1) {
      for (let x = 0; x < this.dungeon.width; x += 1) {
        if (!isFloor(x, y)) continue;
        const pixelX = x * TILE_SIZE;
        const pixelY = y * TILE_SIZE;
        if (tileAt(x, y - 1) === 0) {
          graphics.fillStyle(0x06090b, 0.62).fillRect(pixelX, pixelY, TILE_SIZE, 18);
          graphics.fillStyle(0x141b21, hasMaterialArt ? 0.68 : 1).fillRect(pixelX, pixelY - 28, TILE_SIZE, 28);
          graphics.fillStyle(0x3a4247, hasMaterialArt ? 0.46 : 1).fillRect(pixelX, pixelY - 40, TILE_SIZE, 13);
          graphics.lineStyle(3, 0x69747a, 0.62).beginPath().moveTo(pixelX + 4, pixelY - 39).lineTo(pixelX + 48, pixelY - 39).strokePath();
          if ((x * 7 + y * 11) % 3 === 0) {
            graphics.lineStyle(2, 0x11171a, 0.8).beginPath().moveTo(pixelX + 25, pixelY - 35).lineTo(pixelX + 20, pixelY - 28).strokePath();
          }
        }
        if (tileAt(x, y + 1) === 0) {
          graphics.fillStyle(0x06090b, 0.5).fillRect(pixelX, pixelY + TILE_SIZE - 15, TILE_SIZE, 15);
          graphics.lineStyle(8, 0x171d21, 0.9).beginPath().moveTo(pixelX, pixelY + TILE_SIZE).lineTo(pixelX + TILE_SIZE, pixelY + TILE_SIZE).strokePath();
          graphics.lineStyle(3, 0x465057, 0.45).beginPath().moveTo(pixelX + 5, pixelY + TILE_SIZE - 4).lineTo(pixelX + 55, pixelY + TILE_SIZE - 4).strokePath();
        }
        if (tileAt(x - 1, y) === 0) {
          graphics.fillStyle(0x06090b, 0.48).fillRect(pixelX, pixelY, 16, TILE_SIZE);
          graphics.lineStyle(8, 0x20272b, 0.95).beginPath().moveTo(pixelX, pixelY).lineTo(pixelX, pixelY + TILE_SIZE).strokePath();
          graphics.lineStyle(3, 0x566167, 0.4).beginPath().moveTo(pixelX + 4, pixelY + 7).lineTo(pixelX + 4, pixelY + 53).strokePath();
        }
        if (tileAt(x + 1, y) === 0) {
          graphics.fillStyle(0x06090b, 0.55).fillRect(pixelX + TILE_SIZE - 16, pixelY, 16, TILE_SIZE);
          graphics.lineStyle(8, 0x171d21, 0.95).beginPath().moveTo(pixelX + TILE_SIZE, pixelY).lineTo(pixelX + TILE_SIZE, pixelY + TILE_SIZE).strokePath();
        }
      }
    }

    this.caveColumns = drawVaultTerrain(this, this.dungeon.terrain, TILE_SIZE);
    const passageTorches = markVaultPassages(this, this.dungeon, TILE_SIZE);
    dressVaultWalls(this, this.dungeon, TILE_SIZE, passageTorches, this.caveColumns);

    for (const room of this.dungeon.rooms) {
      if (!room.isBoss) continue;
      const centerX = (room.centerX + 0.5) * TILE_SIZE;
      const centerY = (room.centerY + 0.5) * TILE_SIZE;
      if (this.textures.exists(SCENERY_TEXTURES.seal)) {
        this.add.image(centerX, centerY, SCENERY_TEXTURES.seal)
          .setDisplaySize(560, 560).setAlpha(0.83).setDepth(-965).setName("vault-arena-seal");
        continue;
      }
      graphics.lineStyle(12, 0x334047, 0.8).strokeCircle(centerX, centerY, 360);
      graphics.lineStyle(4, 0x36b7a2, 0.42).strokeCircle(centerX, centerY, 250);
      for (let index = 0; index < 8; index += 1) {
        const angle = (index / 8) * Math.PI * 2;
        graphics.fillStyle(0x36b7a2, 0.45);
        graphics.fillCircle(centerX + Math.cos(angle) * 300, centerY + Math.sin(angle) * 300, 10);
      }
    }
  }

  private createWalls(): void {
    this.wallGroup = this.physics.add.staticGroup();
    for (let y = 0; y < this.dungeon.height; y += 1) {
      let runStart = -1;
      for (let x = 0; x <= this.dungeon.width; x += 1) {
        const isWall = x < this.dungeon.width && this.dungeon.tiles[y * this.dungeon.width + x] !== 1;
        if (isWall && runStart === -1) runStart = x;
        if ((!isWall || x === this.dungeon.width) && runStart !== -1) {
          const runLength = x - runStart;
          const wall = this.wallGroup
            .create((runStart + runLength / 2) * TILE_SIZE, (y + 0.5) * TILE_SIZE, "solid")
            .setVisible(false)
            .setDisplaySize(runLength * TILE_SIZE, TILE_SIZE);
          wall.refreshBody();
          runStart = -1;
        }
      }
    }
  }

  private createPlayer(): void {
    const startX = (this.dungeon.startRoom.centerX + 0.5) * TILE_SIZE;
    const startY = (this.dungeon.startRoom.centerY + 0.5) * TILE_SIZE;
    this.playerShadow = this.add.ellipse(startX, startY + 20, 54, 24, 0x050709, 0.55).setDepth(5);
    this.corruptionIntensity = 0;
    this.corruptionAura = createCorruptionAura(this).setPosition(startX, startY).setDepth(4).setAlpha(0);
    this.playerLantern = this.add.image(startX, startY + 8, "soft_glow")
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(-890).setScale(1.12).setAlpha(0.4);
    this.player = this.physics.add.sprite(startX, startY, "player").setDepth(6);
    this.player.setCircle(18, 23, 18).setCollideWorldBounds(true);
    this.hunterArtwork = attachHunterMovement(this, this.player, this.playerShadow, () => {
      const reload = this.reloadAction;
      const progress = reload
        ? Phaser.Math.Clamp((this.time.now - reload.startedAt) / (reload.completesAt - reload.startedAt), 0, 1)
        : 0;
      return {
        rolling: this.time.now < this.rollingUntil,
        weapon: this.selectedWeaponSlot === 2 ? this.loadout.rangedWeapon : this.loadout.weapon,
        reload: Math.sin(progress * Math.PI),
      };
    });
    if (!this.hunterArtwork) attachActorArtwork(this, this.player);
  }

  private createDropPackExitPortal(): void {
    const exitX = (this.dungeon.dropPackExitRoom.centerX + 0.5) * TILE_SIZE;
    const exitY = (this.dungeon.dropPackExitRoom.centerY + 0.5) * TILE_SIZE;
    this.dropPackExitPortal = this.add.circle(exitX, exitY, 54, 0xc87532, 0.24).setDepth(exitY - 2);
    this.dropPackExitRing = this.add.circle(exitX, exitY, 72, 0xc87532, 0.04)
      .setStrokeStyle(6, 0xe3a154, 0.9).setDepth(exitY - 3);
    this.decorateExitPortal(exitX, exitY, 0xe3a154);
    this.tweens.add({
      targets: this.dropPackExitRing,
      scale: 1.16,
      alpha: 0.3,
      yoyo: true,
      repeat: -1,
      duration: 1100,
      ease: "Sine.easeInOut",
    });
  }

  private decorateExitPortal(x: number, y: number, accent: number): void {
    const stone = this.add.graphics().setDepth(y - 4);
    stone.fillStyle(0x0e1216, 0.88).fillCircle(x, y, 83);
    stone.lineStyle(2, accent, 0.46).strokeCircle(x, y, 82);
    stone.lineStyle(2, accent, 0.34).strokeCircle(x, y, 46);
    for (let index = 0; index < 8; index += 1) {
      const angle = index * Math.PI / 4;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      stone.lineStyle(index % 2 ? 2 : 4, accent, 0.75).lineBetween(
        x + cos * 67, y + sin * 67, x + cos * 88, y + sin * 88,
      );
    }
    const light = this.add.image(x, y, "soft_glow").setTint(accent)
      .setDepth(y - 1).setBlendMode(Phaser.BlendModes.ADD).setScale(1.3).setAlpha(0.28);
    this.tweens.add({ targets: light, alpha: 0.55, duration: 1450, yoyo: true, repeat: -1 });
  }

  private createEnemies(): void {
    this.enemyGroup = this.physics.add.group();

    for (const room of this.dungeon.rooms) {
      if (room.isStart || room.isBoss) continue;
      const count = 2 + ((room.id * 5 + room.gridY) % 3);
      for (let index = 0; index < count; index += 1) {
        const kind: MobKind =
          room.id % 6 === 0 && index === 0
            ? "brute"
            : (room.id + index) % 4 === 0
              ? "stalker"
              : "scavenger";
        const preferredX = room.x + 2 + ((room.id * 7 + index * 4) % Math.max(1, room.width - 4));
        const preferredY = room.y + 2 + ((room.id * 3 + index * 5) % Math.max(1, room.height - 4));
        const tile = this.findWalkableRoomTile(room, preferredX, preferredY, 0, 4);
        const home = { x: (tile.x + 0.5) * TILE_SIZE, y: (tile.y + 0.5) * TILE_SIZE };
        this.spawnMob(kind, home.x, home.y, {
          roomId: room.id,
          home,
          chestId: `chest_enemy_${room.id}_${index}`,
          trail: [],
          returning: false,
        });
      }
    }

    const bossX = (this.dungeon.bossRoom.centerX + 0.5) * TILE_SIZE;
    const bossY = (this.dungeon.bossRoom.centerY + 0.5) * TILE_SIZE;
    this.boss = this.spawnMob("boss", bossX, bossY);
    this.boss.sprite.setAlpha(0.85);
  }

  private createChests(): void {
    this.chestBlockerGroup = this.physics.add.staticGroup();
    DUNGEON_CHESTS.forEach(([roomId, type], index) => {
      const room = this.dungeon.rooms[roomId];
      const offsetX = index % 2 === 0 ? -room.width * TILE_SIZE * 0.23 : room.width * TILE_SIZE * 0.23;
      const offsetY = ((index % 3) - 1) * TILE_SIZE * 1.2;
      const preferredX = room.centerX + offsetX / TILE_SIZE;
      const preferredY = room.centerY + offsetY / TILE_SIZE;
      const tile = this.findWalkableRoomTile(room, preferredX, preferredY, 1);
      const x = (tile.x + 0.5) * TILE_SIZE;
      const y = (tile.y + 0.5) * TILE_SIZE;
      this.chests.push(this.createChest(`chest_${room.id}`, type, room.id, x, y));
    });
  }

  private findWalkableRoomTile(
    room: DungeonRoom,
    preferredX: number,
    preferredY: number,
    clearance = 0,
    minimumChestDistanceTiles = 0,
  ): { x: number; y: number } {
    const originX = Phaser.Math.Clamp(Math.round(preferredX), room.x, room.x + room.width - 1);
    const originY = Phaser.Math.Clamp(Math.round(preferredY), room.y, room.y + room.height - 1);
    const isWalkable = (x: number, y: number): boolean => {
      if (
        x - clearance < room.x
        || y - clearance < room.y
        || x + clearance >= room.x + room.width
        || y + clearance >= room.y + room.height
      ) return false;
      for (let offsetY = -clearance; offsetY <= clearance; offsetY += 1) {
        for (let offsetX = -clearance; offsetX <= clearance; offsetX += 1) {
          if (this.dungeon.tiles[(y + offsetY) * this.dungeon.width + x + offsetX] !== 1) return false;
        }
      }
      if (minimumChestDistanceTiles > 0) {
        const worldX = (x + 0.5) * TILE_SIZE;
        const worldY = (y + 0.5) * TILE_SIZE;
        const tooClose = this.chests.some((chest) =>
          Phaser.Math.Distance.Between(worldX, worldY, chest.container.x, chest.container.y)
            < minimumChestDistanceTiles * TILE_SIZE,
        );
        if (tooClose) return false;
      }
      return true;
    };
    if (isWalkable(originX, originY)) return { x: originX, y: originY };

    const maxRadius = Math.max(room.width, room.height);
    for (let radius = 1; radius <= maxRadius; radius += 1) {
      for (let offset = -radius; offset <= radius; offset += 1) {
        const candidates = [
          { x: originX + offset, y: originY - radius },
          { x: originX + offset, y: originY + radius },
          { x: originX - radius, y: originY + offset },
          { x: originX + radius, y: originY + offset },
        ];
        const match = candidates.find((candidate) => isWalkable(candidate.x, candidate.y));
        if (match) return match;
      }
    }
    if (minimumChestDistanceTiles > 0) {
      return this.findWalkableRoomTile(room, preferredX, preferredY, clearance, 0);
    }
    return { x: room.centerX, y: room.centerY };
  }

  private createChest(
    id: string, type: ChestType, roomId: number, x: number, y: number,
    dropped = false,
  ): ChestState {
    if (!dropped) {
      this.chestBlockerGroup
        .create(x, y + 10, "solid")
        .setDisplaySize(86, 52)
        .setAlpha(0)
        .refreshBody();
    }
    return {
      id,
      type,
      roomId,
      ...createChestArtwork(this, type, x, y),
      loot: [],
      cells: new Map(),
      revealedItemIds: new Set<string>(),
      opened: false,
      searchDuration: CHEST_DETAILS[type].searchMs,
    };
  }

  private rollChestContents(chest: ChestState, corruption = loadoutCorruption(this.loadout), seed?: number): void {
    if (chest.lootCorruption !== undefined) return;
    const lootCorruption = chest.type === "medical" ? 0 : corruption;
    chest.loot = generateChestLoot(chest.id, chest.type, seed ?? Phaser.Math.RND.integer(), lootCorruption);
    chest.lootCorruption = lootCorruption;
  }

  private registerNewChest(chest: ChestState, discovered: boolean): void {
    this.chests.push(chest);
    this.mapState.chests.push({
      id: chest.id,
      tileX: Math.floor(chest.container.x / TILE_SIZE),
      tileY: Math.floor(chest.container.y / TILE_SIZE),
      discovered,
      opened: false,
      type: chest.type,
    });
    this.markMapDirty();
  }

  private updateChestSearch(time: number): boolean {
    if (!this.controls.interact.isDown) this.searchRequiresRelease = false;
    const nearest = this.findNearbyChest();
    if (nearest !== this.nearbyChest) {
      this.nearbyChest = nearest;
      if (nearest && !nearest.opened) this.game.events.emit("audio:event", "container.proximity.enter");
    }

    if (!nearest) {
      this.cancelChestSearch();
      return false;
    }

    if (nearest.opened) {
      if (!this.searchRequiresRelease && Phaser.Input.Keyboard.JustDown(this.controls.interact)) {
        this.openChestPanel(nearest);
        return true;
      }
      return false;
    }

    if (!this.controls.interact.isDown) {
      this.cancelChestSearch();
      return false;
    }
    if (this.searchRequiresRelease) return false;

    if (this.searchChest !== nearest) {
      this.cancelChestSearch();
      this.searchChest = nearest;
      this.searchStartedAt = time;
      const payload = { containerId: nearest.id };
      this.game.events.emit("audio:event", "container.search.start", payload);
      this.game.events.emit("audio:event", "container.search.loop.start", payload);
    }

    const progress = Phaser.Math.Clamp((time - this.searchStartedAt) / nearest.searchDuration, 0, 1);
    this.drawChestSearchProgress(nearest, progress);
    nearest.lid.y = -5 * progress;
    nearest.lid.rotation = -0.045 * Math.sin(progress * Math.PI * 4) * (1 - progress * 0.4);

    if (progress >= 1) {
      this.finishChestSearch(nearest);
      return true;
    }
    return true;
  }

  private updateChestLights(time: number): void {
    for (const chest of this.chests) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.0027 + chest.roomId);
      const searching = chest === this.searchChest;
      const hasContents = !chest.opened || chest.loot.length > 0;
      const intensity = chest.opened ? 0.46 : 1;
      chest.glow.setAlpha(hasContents ? (0.54 + pulse * 0.20 + (searching ? 0.14 : 0)) * intensity : 0);
      chest.seamGlow.setAlpha(hasContents ? (0.25 + pulse * 0.26 + (searching ? 0.2 : 0)) * intensity : 0);
      chest.marker.setVisible(hasContents && !searching).setAlpha(chest.opened ? 0.66 : 0.92);
    }
  }

  private findNearbyChest(): ChestState | undefined {
    let nearest: ChestState | undefined;
    let nearestDistance = 118;
    for (const chest of this.chests) {
      if (!chest.container.active || (chest.opened && chest.loot.length === 0)) continue;
      const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, chest.container.x, chest.container.y);
      if (distance < nearestDistance) {
        nearest = chest;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  private drawChestSearchProgress(chest: ChestState, progress: number): void {
    this.searchGraphics.clear();
    this.searchGraphics.fillStyle(0x080b0f, 0.82).fillCircle(chest.container.x, chest.container.y - 74, 26);
    this.searchGraphics.lineStyle(5, 0x293238, 0.9).strokeCircle(chest.container.x, chest.container.y - 74, 20);
    this.searchGraphics.lineStyle(5, 0xe9a646, 1);
    this.searchGraphics.beginPath();
    this.searchGraphics.arc(
      chest.container.x,
      chest.container.y - 74,
      20,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * progress,
      false,
    );
    this.searchGraphics.strokePath();
  }

  private cancelChestSearch(): void {
    if (!this.searchChest) return;
    const payload = { containerId: this.searchChest.id };
    this.game.events.emit("audio:event", "container.search.loop.stop", payload);
    this.game.events.emit("audio:event", "container.search.cancel", payload);
    if (!this.searchChest.opened) {
      this.tweens.add({ targets: this.searchChest.lid, y: 0, rotation: 0, duration: 140 });
    }
    this.searchChest = undefined;
    this.searchStartedAt = 0;
    this.searchGraphics.clear();
  }

  private finishChestSearch(chest: ChestState): void {
    this.rollChestContents(chest);
    const audioPayload = { containerId: chest.id };
    this.game.events.emit("audio:event", "container.search.loop.stop", audioPayload);
    this.game.events.emit("audio:event", "container.search.complete", audioPayload);
    chest.opened = true;
    this.tweens.add({ targets: chest.lid, y: -17, scaleY: 0.58, rotation: -0.08, duration: 330, ease: "Back.easeOut" });
    this.spawnChestSparkles(chest);
    const marker = this.mapState.chests.find((entry) => entry.id === chest.id);
    if (marker) {
      marker.opened = true;
      this.markMapDirty();
    }
    this.game.events.emit("audio:event", "container.open", audioPayload);
    this.game.events.emit("hud:banner", `${CHEST_DETAILS[chest.type].name}已开启`);
    this.searchChest = undefined;
    this.searchStartedAt = 0;
    this.searchGraphics.clear();
    this.time.delayedCall(320, () => this.openChestPanel(chest));
  }

  private spawnChestSparkles(chest: ChestState): void {
    for (let index = 0; index < 6; index += 1) {
      const angle = -Math.PI + (index / 5) * Math.PI;
      const sparkle = this.add
        .rectangle(chest.container.x, chest.container.y - 18, 7, 7, CHEST_DETAILS[chest.type].accent, 0.95)
        .setRotation(angle)
        .setDepth(chest.container.y + 2);
      this.tweens.add({
        targets: sparkle,
        x: chest.container.x + Math.cos(angle) * (38 + index * 5),
        y: chest.container.y - 48 - Math.sin(angle) * 22,
        alpha: 0,
        rotation: angle + Math.PI,
        duration: 460 + index * 35,
        onComplete: () => sparkle.destroy(),
      });
    }
  }

  private canOpenLoadout(): boolean {
    return this.runState === "playing" && !this.bossEncounterActive;
  }

  private rejectLoadoutOpen(): void {
    this.game.events.emit("hud:banner", "首领交战中无法整理负载");
  }

  private openChestPanel(chest: ChestState): void {
    this.cancelCombatAction();
    if (!this.canOpenLoadout()) {
      this.rejectLoadoutOpen();
      return;
    }
    this.lootPanelOpen = true;
    this.registry.set("lootPanelOpen", true);
    this.pendingDiscard = undefined;
    this.activeLootChest = chest;
    this.lootChestPage = 0;
    this.emitLootState();
    this.startNextLootItemSearch();
  }

  private openInventoryPanel(): void {
    if (!this.canOpenLoadout()) {
      this.rejectLoadoutOpen();
      return;
    }
    this.lootPanelOpen = true;
    this.registry.set("lootPanelOpen", true);
    this.pendingDiscard = undefined;
    this.activeLootChest = undefined;
    this.emitLootState();
  }

  private closeLootPanel(): void {
    this.cancelLootItemSearch();
    this.loadoutDragActive = false;
    this.lootPanelOpen = false;
    this.registry.set("lootPanelOpen", false);
    this.pendingDiscard = undefined;
    this.activeLootChest = undefined;
    this.game.events.emit("loot:state", {
      open: false,
      chestItems: [],
      loadout: this.loadout,
    } satisfies LootUiState);
  }

  private emitLootState(): void {
    const chest = this.activeLootChest;
    if (chest) chest.cells = layoutChestItems(chest.loot, chest.cells);
    const chestPages = chest ? Math.max(0, ...Array.from(chest.cells.values(), (cell) => cell.page)) + 1 : 1;
    this.lootChestPage = Phaser.Math.Clamp(this.lootChestPage, 0, chestPages - 1);
    const state: LootUiState = {
      open: this.lootPanelOpen,
      chestId: chest?.id,
      chestName: chest ? CHEST_DETAILS[chest.type].name : "行囊",
      chestType: chest?.type,
      chestCorruption: chest?.lootCorruption,
      chestItems: chest?.loot ?? [],
      chestCells: chest?.cells,
      chestPage: this.lootChestPage,
      chestPages,
      revealedItemIds: chest ? [...chest.revealedItemIds] : undefined,
      searchingItemId: this.lootItemSearch?.itemId,
      searchProgress: this.lootItemSearch
        ? Phaser.Math.Clamp((this.time.now - this.lootItemSearch.startedAt) / this.lootItemSearch.duration, 0, 1)
        : undefined,
      loadout: this.loadout,
    };
    this.game.events.emit("loot:state", state);
  }

  private changeLootPage(page: number): void {
    if (!this.lootPanelOpen || !this.activeLootChest) return;
    this.lootChestPage = page;
    this.emitLootState();
  }

  private handleLootTake(payload: { chestId: string; itemId: string; target?: StoredContainerSlot }): void {
    const chest = this.chests.find((entry) => entry.id === payload.chestId);
    const item = chest?.loot.find((entry) => entry.id === payload.itemId);
    if (!chest || !item) return;
    if (!chest.revealedItemIds.has(item.id)) {
      this.startLootItemSearch(chest, item);
      return;
    }
    const target = payload.target ?? (this.loadout.backpack ? "backpack" : "rig");
    const label = target === "rig" ? "胸挂" : "背包";
    const container = this.loadout[target];
    if (!container) {
      this.showLoadoutMessage(`当前未装备${label}`);
      return;
    }
    const itemInstance = this.toItemInstance(item);
    const placement = autoPlaceItem(container, itemInstance);
    if (!placement.ok) {
      this.showLoadoutMessage(`${label}没有能放下 ${item.width}×${item.height} 物品的空隔舱空间`);
      this.game.events.emit("audio:event", "loot.item.pickup_failed");
      return;
    }
    this.loadout = { ...this.loadout, [target]: placement.value };
    chest.loot = chest.loot.filter((entry) => entry.id !== item.id);
    chest.revealedItemIds.delete(item.id);
    this.game.events.emit("audio:event", "loot.item.pickup", { rarity: item.rarity });
    this.emitLootState();
    this.showLoadoutMessage(`已将 ${item.name} 拾取到${label} · ${item.width}×${item.height}`);
    this.emitHudState();
  }

  private startLootItemSearch(chest: ChestState, item: LootItem): void {
    if (this.loadoutDragActive) {
      this.showLoadoutMessage("请先放下正在拖动的物品");
      return;
    }
    if (this.lootItemSearch?.chestId === chest.id && this.lootItemSearch.itemId === item.id) return;
    this.cancelLootItemSearch();
    this.lootItemSearch = {
      chestId: chest.id,
      itemId: item.id,
      startedAt: this.time.now,
      duration: lootRevealDuration(item.rarity),
    };
    this.lastLootSearchUiAt = 0;
    this.game.events.emit("audio:event", "loot.search.item.start", { containerId: chest.id });
    this.emitLootState();
  }

  private updateLootItemSearch(time: number): void {
    const search = this.lootItemSearch;
    if (!search) return;
    if (!Number.isFinite(time) || !Number.isFinite(search.startedAt) || !Number.isFinite(search.duration) || search.duration <= 0) {
      throw new Error(`[LOOT_SEARCH_INVALID_TIME] invalid search timing: update=${time}, start=${search.startedAt}, duration=${search.duration}`);
    }
    if (time < search.startedAt - 1000) {
      throw new Error(`[LOOT_SEARCH_TIMEBASE_MISMATCH] update time ${time} is behind search start ${search.startedAt}`);
    }
    if (this.activeLootChest && this.activeLootChest.id !== search.chestId) {
      throw new Error(`[LOOT_SEARCH_CHEST_MISMATCH] active=${this.activeLootChest.id}, search=${search.chestId}, item=${search.itemId}`);
    }
    const chest = this.activeLootChest?.id === search.chestId ? this.activeLootChest : undefined;
    const item = chest?.loot.find((entry) => entry.id === search.itemId);
    if (!chest || !item) {
      this.cancelLootItemSearch();
      this.startNextLootItemSearch();
      return;
    }
    if (time - search.startedAt >= search.duration) {
      chest.revealedItemIds.add(item.id);
      this.lootItemSearch = undefined;
      this.game.events.emit("audio:event", "loot.search.item.reveal", {
        containerId: chest.id,
        rarity: item.rarity,
      });
      this.spawnLootRevealEcho(chest, item.rarity);
      this.emitLootState();
      this.showLoadoutMessage(`发现 ${item.name} · ${item.width}×${item.height}`);
      this.time.delayedCall(220, () => this.startNextLootItemSearch());
      return;
    }
    if (time - this.lastLootSearchUiAt >= 80) {
      this.lastLootSearchUiAt = time;
      this.game.events.emit("loot:search-progress", {
        itemId: search.itemId,
        progress: Phaser.Math.Clamp((time - search.startedAt) / search.duration, 0, 1),
      });
    }
  }

  private startNextLootItemSearch(): void {
    if (!this.lootPanelOpen || this.lootItemSearch || this.loadoutDragActive) return;
    const chest = this.activeLootChest;
    const nextItem = chest?.loot.find((item) => !chest.revealedItemIds.has(item.id));
    if (chest && nextItem) this.startLootItemSearch(chest, nextItem);
  }

  private handleLoadoutDragState(active: boolean): void {
    this.loadoutDragActive = active;
    if (active) {
      this.cancelLootItemSearch();
      return;
    }
    this.time.delayedCall(0, () => this.startNextLootItemSearch());
  }

  private cancelLootItemSearch(): void {
    if (!this.lootItemSearch) return;
    this.game.events.emit("audio:event", "loot.search.item.cancel", {
      containerId: this.lootItemSearch.chestId,
    });
    this.lootItemSearch = undefined;
    this.lastLootSearchUiAt = 0;
  }

  private spawnLootRevealEcho(chest: ChestState, rarity: LootRarity): void {
    const color = { common: 0xb5bec1, magic: 0x4d9fdc, rare: 0xa56de2, red: 0xc84843 }[rarity];
    const height = { common: 18, magic: 28, rare: 42, red: 56 }[rarity];
    const glow = this.add.graphics().setDepth(chest.container.y + 3);
    glow.fillStyle(color, rarity === "common" ? 0.12 : 0.2);
    glow.fillEllipse(chest.container.x, chest.container.y - 18, 30, 10);
    glow.fillTriangle(
      chest.container.x - 11,
      chest.container.y - 18,
      chest.container.x + 11,
      chest.container.y - 18,
      chest.container.x,
      chest.container.y - 18 - height,
    );
    this.tweens.add({
      targets: glow,
      alpha: 0,
      y: -8,
      duration: rarity === "red" ? 650 : 420,
      ease: "Sine.easeOut",
      onComplete: () => glow.destroy(),
    });
  }

  private handleLoadoutItemAction(payload: {
    source: StoredContainerSlot | "weapon" | "rangedWeapon" | "armor";
    itemId: string;
  }): void {
    if (!this.lootPanelOpen) return;
    const previousLoadout = this.loadout;
    let result: ReturnType<typeof unequipWeaponToContainer>;
    let successMessage: string;
    const storageLabel = this.loadout.backpack ? "背包" : "胸挂";

    if (payload.source === "armor") {
      if (this.loadout.armor?.id !== payload.itemId) return;
      result = unequipArmor(this.loadout);
      successMessage = `已卸下护甲 · ${storageLabel}`;
    } else if (payload.source === "weapon" || payload.source === "rangedWeapon") {
      const slot = payload.source === "rangedWeapon" ? "ranged" : "melee";
      const equipped = this.loadout[payload.source];
      if (equipped?.id !== payload.itemId) return;
      result = equipped?.value === 0
        ? { ok: true, value: { ...this.loadout, [payload.source]: undefined } }
        : unequipWeaponToContainer(this.loadout, slot);
      successMessage = equipped.value === 0 ? "已卸下武器" : `已卸下武器 · ${storageLabel}`;
    } else {
      const sourceContainer = this.loadout[payload.source];
      const item = sourceContainer
        ? listContainerItems(sourceContainer).find((entry) => entry.id === payload.itemId)
        : undefined;
      if (!item) return;
      if (item.tags.includes("weapon")) {
        const equippableLoadout = weaponSlotFor(item) === "melee" && this.loadout.weapon?.value === 0
          ? { ...this.loadout, weapon: undefined }
          : this.loadout;
        result = equipWeaponFromContainer(equippableLoadout, item.id, payload.source);
        successMessage = `已装备 ${item.name}`;
      } else if (item.armorStats) {
        result = equipArmorFromContainer(this.loadout, item.id, payload.source);
        successMessage = `已穿戴 ${item.name}`;
      } else {
        const target: StoredContainerSlot = payload.source === "backpack" ? "rig" : "backpack";
        result = moveStoredItem(this.loadout, item.id, payload.source, target);
        successMessage = `已将 ${item.name} 移入${target === "rig" ? "胸挂" : "背包"}`;
      }
    }

    if (!result.ok) {
      this.showLoadoutMessage(
        result.error === "weapon_required"
          ? "该物品不能装备为武器"
          : result.error === "container_missing"
            ? "缺少目标容器"
            : "目标容器没有合适的隔舱空间",
      );
      this.game.events.emit("audio:event", "inventory.item.reject");
      return;
    }
    this.loadout = result.value;
    if (!this.loadout.rangedWeapon) this.selectedWeaponSlot = 1;
    if (this.loadout === previousLoadout) return;
    this.pendingDiscard = undefined;
    this.game.events.emit("audio:event", "inventory.item.place");
    this.emitLootState();
    this.showLoadoutMessage(successMessage);
    this.emitHudState();
  }

  private handleLoadoutItemRotate(payload: LoadoutItemPayload): void {
    if (!this.lootPanelOpen) return;
    const sourceContainer = this.loadout[payload.source];
    const item = sourceContainer
      ? listContainerItems(sourceContainer).find((entry) => entry.id === payload.itemId)
      : undefined;
    if (!item) return;
    const result = rotateStoredItem(this.loadout, item.id, payload.source);
    if (!result.ok) {
      this.showLoadoutMessage(`${item.name} 在当前口袋无法旋转`);
      this.game.events.emit("audio:event", "inventory.item.reject");
      return;
    }
    this.loadout = result.value;
    this.pendingDiscard = undefined;
    this.game.events.emit("audio:event", "inventory.item.rotate");
    this.emitLootState();
    this.showLoadoutMessage(`已旋转 ${item.name}`);
  }

  private handleLoadoutItemDrop(payload: LoadoutDropPayload): void {
    if (!this.lootPanelOpen) return;
    const sourceContainer = this.loadout[payload.source];
    const item = sourceContainer
      ? listContainerItems(sourceContainer).find((entry) => entry.id === payload.itemId)
      : undefined;
    if (!item) return;

    const previousLoadout = this.loadout;
    const result = moveStoredItemToPosition(
      previousLoadout,
      item.id,
      payload.source,
      payload.target,
      payload.pocketId,
      payload.x,
      payload.y,
    );
    if (!result.ok) {
      const reason = result.error === "item_not_accepted"
        ? "目标口袋不接受该类物品"
        : result.error === "item_overlaps"
          ? "目标格位已有物品"
          : result.error === "item_outside_pocket"
            ? "物品超出口袋边界"
            : "无法放入目标格位";
      this.game.events.emit("audio:event", "inventory.item.reject");
      this.emitLootState();
      this.showLoadoutMessage(`${item.name}：${reason}`);
      return;
    }
    if (result.value === previousLoadout) return;

    this.loadout = result.value;
    this.pendingDiscard = undefined;
    this.game.events.emit("audio:event", "inventory.item.place");
    this.emitLootState();
    this.showLoadoutMessage(
      `已将 ${item.name} 放入${payload.target === "rig" ? "胸挂" : "背包"}指定格位`,
    );
    this.emitHudState();
  }

  private handleLoadoutItemDiscard(payload: LoadoutItemPayload & { confirmed?: boolean }): void {
    if (!this.lootPanelOpen) return;
    const chest = this.activeLootChest;
    const sourceContainer = this.loadout[payload.source];
    const item = sourceContainer
      ? listContainerItems(sourceContainer).find((entry) => entry.id === payload.itemId)
      : undefined;
    if (!item) return;
    if (!chest && !payload.confirmed && (this.pendingDiscard?.itemId !== item.id || this.time.now > this.pendingDiscard.expiresAt)) {
      this.pendingDiscard = { itemId: item.id, expiresAt: this.time.now + 2500 };
      this.showLoadoutMessage(`再次右键确认：永久丢弃 ${item.name}`);
      return;
    }

    const result = discardStoredItem(this.loadout, item.id, payload.source);
    if (!result.ok) {
      this.showLoadoutMessage("退回物品失败，负载未改变");
      return;
    }
    this.loadout = result.value.loadout;
    if (chest) {
      const returnedItem = this.toReturnedLootItem(result.value.item);
      chest.loot = [...chest.loot, returnedItem];
      chest.revealedItemIds.add(returnedItem.id);
    }
    this.pendingDiscard = undefined;
    this.game.events.emit("audio:event", "inventory.item.place");
    this.emitLootState();
    this.showLoadoutMessage(
      chest ? `已将 ${item.name} 退回宝箱` : `已丢弃 ${item.name}`,
    );
    this.emitHudState();
  }

  private toReturnedLootItem(item: ItemInstance): LootItem {
    this.returnedLootCounter += 1;
    return {
      id: `returned_${this.returnedLootCounter}`,
      instanceId: item.id,
      templateId: item.definitionId,
      name: item.name,
      width: item.width,
      height: item.height,
      rarity: item.rarity ?? "common",
      corruption: item.corruption,
      value: item.value,
      icon: item.icon ?? "pouch",
      tags: [...item.tags],
      weaponStats: item.weaponStats ? { ...item.weaponStats } : undefined,
      quantity: item.quantity,
      maxQuantity: item.maxQuantity,
      ammoType: item.ammoType,
      medicalStats: item.medicalStats ? { ...item.medicalStats } : undefined,
      armorStats: item.armorStats ? { ...item.armorStats } : undefined,
      repairStats: item.repairStats ? { ...item.repairStats } : undefined,
      deployedAmmoValue: item.deployedAmmoValue,
    };
  }

  private showLoadoutMessage(message: string): void {
    this.game.events.emit("loot:message", message);
    this.game.events.emit("hud:banner", message);
  }

  private toItemInstance(item: LootItem): ItemInstance {
    return {
      id: item.instanceId ?? `${this.runId}:${item.id}`,
      definitionId: item.templateId,
      name: item.name,
      width: item.width,
      height: item.height,
      tags: [...item.tags],
      value: item.value,
      corruption: itemCorruption(item),
      rarity: item.rarity,
      icon: item.icon,
      weaponStats: item.weaponStats ? { ...item.weaponStats } : undefined,
      quantity: item.quantity,
      maxQuantity: item.maxQuantity,
      ammoType: item.ammoType,
      medicalStats: item.medicalStats ? { ...item.medicalStats } : undefined,
      armorStats: item.armorStats ? { ...item.armorStats } : undefined,
      repairStats: item.repairStats ? { ...item.repairStats } : undefined,
      deployedAmmoValue: item.deployedAmmoValue,
    };
  }

  private spawnMob(kind: Exclude<MobKind, "boss">, x: number, y: number, patrol: MobPatrol): MobState;
  private spawnMob(kind: "boss", x: number, y: number): MobState;
  private spawnMob(kind: MobKind, x: number, y: number, patrol?: MobPatrol): MobState {
    const configuration = {
      scavenger: { hp: 45, speed: 112, damage: 9, range: 68, interval: 1250, windup: 350, scale: 1 },
      stalker: { hp: 34, speed: 145, damage: 7, range: 62, interval: 1000, windup: 240, scale: 1 },
      brute: { hp: 110, speed: 76, damage: 18, range: 90, interval: 2200, windup: 720, scale: 1 },
      boss: { hp: 900, speed: 82, damage: 20, range: 180, interval: 2500, windup: 650, scale: 1 },
    }[kind];

    const sprite = this.physics.add.sprite(x, y, kind).setScale(configuration.scale).setDepth(6);
    const radius = kind === "boss" ? 54 : kind === "brute" ? 25 : 18;
    const textureSize = kind === "boss" ? 160 : kind === "brute" ? 80 : kind === "stalker" ? 64 : 56;
    sprite.setCircle(radius, textureSize / 2 - radius, textureSize / 2 - radius);
    this.enemyGroup.add(sprite);
    const mob: MobState = {
      sprite,
      kind,
      hp: configuration.hp,
      maxHp: configuration.hp,
      speed: configuration.speed,
      damage: configuration.damage,
      attackRange: configuration.range,
      attackInterval: configuration.interval,
      windup: configuration.windup,
      nextAttackAt: 0,
      windupEndsAt: 0,
      avoidanceDirection: ((Math.floor(x / TILE_SIZE) + Math.floor(y / TILE_SIZE)) % 2 === 0 ? 1 : -1),
      dead: false,
      canStumbleAt: 0,
      ...(patrol ? { isBoss: false, patrol } as const : { isBoss: true } as const),
    };
    attachActorArtwork(this, sprite, () => {
      const time = mob.stumble && mob.hitReaction ? mob.hitReaction.startedAt + mob.stumble.elapsed : this.time.now;
      return enemyHitPose(mob.hitReaction, time, sprite.rotation);
    });
    this.mobs.push(mob);
    return mob;
  }

  private createFog(): void {
    this.fogGraphics = this.add.graphics().setDepth(5000);
    this.searchGraphics = this.add.graphics().setDepth(6100);
  }

  private createControls(): void {
    this.controls = this.input.keyboard!.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      attack: Phaser.Input.Keyboard.KeyCodes.SPACE,
      roll: Phaser.Input.Keyboard.KeyCodes.SHIFT,
      interact: Phaser.Input.Keyboard.KeyCodes.E,
      usePotion: Phaser.Input.Keyboard.KeyCodes.Q,
      repairArmor: Phaser.Input.Keyboard.KeyCodes.H,
      emergencyMelee: Phaser.Input.Keyboard.KeyCodes.V,
      restart: Phaser.Input.Keyboard.KeyCodes.R,
    }) as ControlKeys;
    this.input.keyboard!.addCapture([
      Phaser.Input.Keyboard.KeyCodes.SPACE,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
    ]);
    this.input.keyboard!.on("keydown", this.handlePanelKeyDown, this);
    this.game.events.on("input:inventory-toggle", this.handleInventoryShortcut, this);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.handlePointerAttack, this);
  }

  private handleInventoryShortcut(): void {
    if (this.runState !== "playing" || this.extractionPanelOpen || this.pauseMenuOpen) return;
    if (this.lootPanelOpen) this.closeLootPanel();
    else {
      this.cancelCombatAction("打开行囊，动作已取消");
      this.openInventoryPanel();
    }
  }

  private handleLootCloseShortcut(): void {
    if (!this.lootPanelOpen) return;
    this.searchRequiresRelease = true;
    this.closeLootPanel();
  }

  private handlePanelKeyDown(event: KeyboardEvent): void {
    if (event.repeat || this.runState !== "playing") return;
    if (this.pauseMenuOpen) {
      if (event.code === "Escape") this.game.events.emit("pause:escape");
      return;
    }
    if (this.extractionPanelOpen) {
      if (event.code === "Digit1" || event.code === "Numpad1") {
        if (this.availableExtractionMode) this.handleExtractionChoice(this.availableExtractionMode);
      }
      else if (event.code === "Escape") this.closeExtractionPanel();
      return;
    }
    if (!this.lootPanelOpen) {
      if (event.code === "Escape") this.setPauseMenuOpen(true);
      else if (event.code === "Digit1" || event.code === "Numpad1") this.selectWeaponSlot(1);
      else if (event.code === "Digit2" || event.code === "Numpad2") this.selectWeaponSlot(2);
      else if (event.code === "Digit3" || event.code === "Numpad3") this.selectMedicineSlot();
      else if (event.code === "Digit4" || event.code === "Numpad4") this.game.events.emit("hud:banner", "特殊药剂槽尚未开放");
      return;
    }
    if (event.code === "Escape" || event.code === "KeyE") {
      if (event.code === "KeyE") this.searchRequiresRelease = true;
      this.closeLootPanel();
      return;
    }
    const slotCodes = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"];
    const numpadCodes = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5"];
    const slotIndex = Math.max(slotCodes.indexOf(event.code), numpadCodes.indexOf(event.code));
    const chest = this.activeLootChest;
    const slottedItem = slotIndex < 0 ? undefined : chest?.loot
      .filter((item) => chest.cells.get(item.id)?.page === this.lootChestPage)[slotIndex];
    if (slottedItem && this.activeLootChest) {
      this.handleLootTake({ chestId: this.activeLootChest.id, itemId: slottedItem.id });
    }
  }

  private selectWeaponSlot(slot: 1 | 2): void {
    if (slot === this.selectedWeaponSlot) return;
    const weapon = slot === 1 ? this.loadout.weapon : this.loadout.rangedWeapon;
    if (!weapon) {
      this.game.events.emit("hud:banner", slot === 1 ? "近战武器槽为空" : "远程武器槽为空");
      return;
    }
    this.cancelCombatAction("切换武器，动作已取消");
    this.attackTrigger = undefined;
    this.selectedWeaponSlot = slot;
    this.game.events.emit("hud:banner", `已切换至 ${weapon.name}`);
    this.emitHudState();
  }

  private selectMedicineSlot(): void {
    const selection = findQuickMedicine(this.loadout, this.selectedMedicineId);
    if (!selection) {
      this.game.events.emit("hud:banner", "3 号快捷栏没有医疗物资");
      return;
    }
    this.selectedMedicineId = selection.item.id;
    this.game.events.emit("hud:banner", `已选择 ${selection.item.name} · 按 Q 使用`);
    this.emitHudState();
  }

  private readonly handlePauseResume = (): void => this.setPauseMenuOpen(false);

  private setPauseMenuOpen(open: boolean): void {
    if (this.pauseMenuOpen === open || this.runState !== "playing") return;
    this.pauseMenuOpen = open;
    this.registry.set("pauseMenuOpen", open);
    if (open) {
      this.cancelChestSearch();
      this.cancelLootItemSearch();
      this.player.setVelocity(0, 0);
      this.stopActiveMobs("pause-menu");
      this.physics.world.pause();
      this.tweens.pauseAll();
      this.time.paused = true;
    } else {
      this.releasePausedSystems();
    }
    this.game.events.emit("pause:state", { open, section: "main" });
  }

  private releasePausedSystems(): void {
    this.time.paused = false;
    this.tweens.resumeAll();
    this.physics.world.resume();
    this.pauseMenuOpen = false;
    this.registry.set("pauseMenuOpen", false);
  }

  private updateFacing(): void {
    const pointer = this.input.activePointer;
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    this.aimDistance = Phaser.Math.Distance.BetweenPoints(this.player, point);
    if (this.aimDistance > 12) {
      this.facing = Phaser.Math.Angle.Between(this.player.x, this.player.y, point.x, point.y);
    }
    this.player.setRotation(this.facing);
  }

  private updatePlayer(time: number): void {
    this.playerShadow.setPosition(this.player.x, this.player.y + 20).setDepth(this.player.y - 1);
    this.player.setDepth(this.player.y);

    if (Phaser.Input.Keyboard.JustDown(this.controls.interact)) {
      if (this.tryExit()) return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.controls.usePotion)) this.startMedicalUse(time);
    if (Phaser.Input.Keyboard.JustDown(this.controls.repairArmor)) this.startArmorRepair(time);
    if (Phaser.Input.Keyboard.JustDown(this.controls.restart)) this.startReload(time);
    if (Phaser.Input.Keyboard.JustDown(this.controls.emergencyMelee)) this.performMeleeAttack(time, this.loadout.weapon?.weaponStats ?? STARTER_WEAPON_STATS);

    if (time < this.controlLockedUntil) {
      this.player.setVelocity(0, 0);
      return;
    }

    const input = new Phaser.Math.Vector2(
      Number(this.controls.right.isDown) - Number(this.controls.left.isDown),
      Number(this.controls.down.isDown) - Number(this.controls.up.isDown),
    );

    if (time < this.rollingUntil) {
      this.player.setVelocity(this.rollDirection.x * 460, this.rollDirection.y * 460);
      this.player.setAlpha(0.68 + Math.sin(time * 0.06) * 0.18);
      return;
    }

    this.player.setAlpha(1);
    if (Phaser.Input.Keyboard.JustDown(this.controls.roll) && !this.reloadAction && time >= this.rollReadyAt) {
      this.rollDirection = input.lengthSq() > 0 ? input.normalize() : new Phaser.Math.Vector2(Math.cos(this.facing), Math.sin(this.facing));
      this.rollingUntil = time + 380;
      this.invulnerableUntil = time + 280;
      this.rollReadyAt = time + 3500;
      this.player.setVelocity(this.rollDirection.x * 460, this.rollDirection.y * 460);
      this.game.events.emit("audio:event", "player.dodge");
      return;
    }

    if (input.lengthSq() > 0) input.normalize();
    const attackSlowdown = time < this.attackReadyAt - this.currentWeaponStats().attackIntervalMs * 0.54 ? 0.45 : 1;
    const speed = PLAYER_SPEED * (this.reloadAction ? RELOAD_MOVE_MULTIPLIER : attackSlowdown);
    this.player.setVelocity(input.x * speed, input.y * speed);

    const pressed = Phaser.Input.Keyboard.JustDown(this.controls.attack);
    const trigger = this.attackTrigger;
    const pointerHeld = trigger && trigger.pointer.leftButtonDown() && trigger.pointer.downTime === trigger.downTime;
    if (pressed || (this.repeatsAttackWhenHeld() && (this.controls.attack.isDown || pointerHeld))) this.performAttack(time);
  }

  private startMedicalUse(time: number): void {
    if (time < this.controlLockedUntil || time < this.rollingUntil || this.reloadAction || this.medicalAction || this.repairAction) return;
    if (this.hp >= PLAYER_MAX_HP) {
      this.game.events.emit("hud:banner", "生命已满，无需使用医疗物资");
      return;
    }
    const selection = findQuickMedicine(this.loadout, this.selectedMedicineId);
    if (!selection?.item.medicalStats) {
      this.game.events.emit("hud:banner", "没有可用医疗物资");
      return;
    }
    const duration = Math.round(selection.item.medicalStats.useTimeMs * (selection.quickAccess ? 1 : 1.25));
    this.medicalAction = { selection, startedAt: time, completesAt: time + duration };
    this.controlLockedUntil = time + duration;
    this.player.setVelocity(0, 0);
    this.game.events.emit("hud:banner", `正在使用 ${selection.item.name}`);
    this.emitHudState();
  }

  private handleRepairItem(payload: LoadoutItemPayload): void {
    if (this.lootPanelOpen) this.startArmorRepair(this.time.now, payload);
  }

  private startArmorRepair(time: number, selection?: LoadoutItemPayload): void {
    if (this.runState !== "playing" || time < this.rollingUntil || time < this.controlLockedUntil
      || this.reloadAction || this.medicalAction || this.repairAction) return;
    const armor = this.loadout.armor;
    if (!armor?.armorStats || armor.armorStats.currentDurability === armor.armorStats.maxDurability) {
      this.showLoadoutMessage(armor ? "护甲耐久已满" : "请先穿戴护甲");
      return;
    }
    for (const source of ["rig", "backpack"] as const) {
      if (selection && source !== selection.source) continue;
      const container = this.loadout[source];
      const kit = container && listContainerItems(container).find((item) =>
        item.repairStats && (!selection || item.id === selection.itemId));
      if (!kit?.repairStats) continue;
      this.closeLootPanel();
      this.cancelChestSearch();
      const duration = kit.repairStats.useTimeMs;
      this.repairAction = { kit, source, armorId: armor.id, startedAt: time, completesAt: time + duration };
      this.controlLockedUntil = time + duration;
      this.player.setVelocity(0, 0);
      this.emitHudState();
      return;
    }
    this.showLoadoutMessage("行囊里没有可用的甲修");
  }

  private handlePointerAttack(pointer: Phaser.Input.Pointer): void {
    if (this.lootPanelOpen || this.extractionPanelOpen || this.pauseMenuOpen) return;
    if (!pointer.leftButtonDown()) return;
    this.attackTrigger = this.repeatsAttackWhenHeld() ? { pointer, downTime: pointer.downTime } : undefined;
    this.performAttack(this.time.now);
  }

  private repeatsAttackWhenHeld(): boolean {
    return this.selectedWeaponSlot === 2 ? this.loadout.rangedWeapon?.weaponStats?.ammoType === "fuel"
      : meleeLook(this.loadout.weapon) === "crystal-saw";
  }

  private performAttack(time: number): void {
    if (this.runState !== "playing" || this.pauseMenuOpen || this.reloadAction
      || time < this.attackReadyAt || time < this.controlLockedUntil) return;
    const weaponStats = this.currentWeaponStats();
    if (this.selectedWeaponSlot === 2) {
      this.performRangedAttack(time);
      return;
    }
    this.performMeleeAttack(time, weaponStats);
  }

  private performMeleeAttack(time: number, weaponStats: WeaponStats): void {
    if (this.reloadAction || time < this.attackReadyAt || time < this.controlLockedUntil) return;
    this.attackReadyAt = time + weaponStats.attackIntervalMs;
    const weapon = this.loadout.weapon;
    const look = meleeLook(weapon);
    const axe = look === "axe";
    const saw = look === "crystal-saw";
    this.hunterArtwork?.swing(time, weapon, this.selectedWeaponSlot === 2);
    if (saw) {
      this.performSawCut(weaponStats);
      return;
    }
    this.game.events.emit("audio:event", axe ? "player.melee.axe" : "player.melee.swing");

    const range = 112;
    const halfArc = Phaser.Math.DegToRad(54);
    showSweep(this, this.player, { radius: range, facing: this.facing, spread: halfArc }, look);

    let hit = false;
    let criticalHit = false;
    for (const mob of this.mobs) {
      if (mob.dead || !mob.sprite.active || (mob.isBoss && !this.bossEncounterActive)) continue;
      const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, mob.sprite.x, mob.sprite.y);
      if (distance > range + (mob.isBoss ? 45 : 16)) continue;
      const targetAngle = Phaser.Math.Angle.Between(this.player.x, this.player.y, mob.sprite.x, mob.sprite.y);
      const difference = Math.abs(Phaser.Math.Angle.Wrap(targetAngle - this.facing));
      if (difference > halfArc || !this.hasLineOfSight(mob.sprite.x, mob.sprite.y)) continue;
      const critical = Math.random() < weaponStats.critChance;
      const baseDamage = mob.isBoss ? weaponStats.damage * (5 / 6) : weaponStats.damage;
      showImpact(this, mob.sprite, targetAngle, critical ? "critical" : axe ? "axe-hit" : "hit");
      this.damageMob(mob, Math.round(baseDamage * (critical ? 1.5 : 1)), critical, { direction: targetAngle, axe });
      hit = true;
      criticalHit ||= critical;
    }

    if (hit) {
      this.cameras.main.shake(axe ? 110 : criticalHit ? 89 : 57, axe ? 0.0047 : criticalHit ? 0.0038 : 0.0018);
      this.game.events.emit("audio:event", criticalHit ? "combat.critical" : axe ? "combat.melee.axe-hit" : "combat.melee.hit");
    }
  }

  private performSawCut(stats: WeaponStats): void {
    const range = stats.range ?? 72;
    const spread = Phaser.Math.DegToRad(38);
    showSweep(this, this.player, { radius: range, facing: this.facing, spread }, "crystal-saw");
    this.game.events.emit("audio:event", "weapon.saw.spin");
    let target: MobState | undefined;
    let nearest = Infinity;
    for (const mob of this.mobs) {
      if (!this.canDamageMob(mob)) continue;
      const distance = Phaser.Math.Distance.BetweenPoints(this.player, mob.sprite);
      if (distance >= nearest || distance > range + (mob.isBoss ? 45 : 16)) continue;
      const angle = Phaser.Math.Angle.BetweenPoints(this.player, mob.sprite);
      if (Math.abs(Phaser.Math.Angle.Wrap(angle - this.facing)) > spread || !this.hasLineOfSight(mob.sprite.x, mob.sprite.y)) continue;
      target = mob;
      nearest = distance;
    }
    if (!target) return;
    const critical = this.hitWithWeapon(target, this.player, stats, "saw-hit", target.isBoss ? 5 / 6 : 1);
    this.game.events.emit("audio:event", critical ? "combat.critical" : "weapon.saw.cut");
  }

  private canDamageMob(mob: MobState): boolean {
    return !mob.dead && mob.sprite.active && (!mob.isBoss || this.bossEncounterActive);
  }

  private performRangedAttack(time: number): void {
    const weapon = this.loadout.rangedWeapon;
    const stats = weapon?.weaponStats;
    if (!weapon || !stats || stats.kind !== "ranged" || !stats.ammoType) return;
    const loadedAmmo = stats.loadedAmmo ?? 0;
    if (loadedAmmo <= 0) {
      if (loadoutAmmoCount(this.loadout, stats.ammoType) > 0) this.startReload(time);
      else {
        if (stats.ammoType === "fuel") this.attackReadyAt = time + 400;
        this.game.events.emit("audio:event", "weapon.empty");
        this.game.events.emit("hud:banner", `${AMMO_INFO[stats.ammoType].name}耗尽 · 按 1 切换近战武器`);
      }
      return;
    }
    this.attackReadyAt = time + stats.attackIntervalMs;
    this.loadout = { ...this.loadout, rangedWeapon: { ...weapon, weaponStats: { ...stats, loadedAmmo: loadedAmmo - 1 } } };
    const range = stats.range ?? 720;
    const look = rangedLook(weapon);
    const visualMuzzle = this.hunterArtwork?.shoot(time, weapon);
    if (look === "crystal-staff") {
      const aimDistance = Math.min(range, this.aimDistance);
      const aim = { x: this.player.x + Math.cos(this.facing) * aimDistance, y: this.player.y + Math.sin(this.facing) * aimDistance };
      const origin = visualMuzzle && Phaser.Math.Distance.BetweenPoints(this.player, visualMuzzle) + 12 < aimDistance
        && this.hasLineOfSight(visualMuzzle.x, visualMuzzle.y) ? visualMuzzle : this.player;
      const angle = origin === this.player ? this.facing : Phaser.Math.Angle.BetweenPoints(origin, aim);
      this.flyingCrystals.push({
        artwork: createFlyingCrystal(this, origin, angle),
        direction: { x: Math.cos(angle), y: Math.sin(angle) },
        remaining: range - Phaser.Math.Distance.BetweenPoints(this.player, origin), stats,
      });
      this.game.events.emit("audio:event", "weapon.frost.cast");
      this.emitHudState();
      return;
    }
    const visibleMobs = this.mobs.filter((mob) => this.canDamageMob(mob));
    const targets = visibleMobs
      .map((mob) => ({
        mob,
        distance: Phaser.Math.Distance.Between(this.player.x, this.player.y, mob.sprite.x, mob.sprite.y),
        angle: Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(this.player.x, this.player.y, mob.sprite.x, mob.sprite.y) - this.facing)),
      }))
      .filter((entry) => entry.distance <= range && entry.angle <= (look === "ember-projector" ? FLAME_SPREAD : Phaser.Math.DegToRad(10))
        && this.hasLineOfSight(entry.mob.sprite.x, entry.mob.sprite.y));
    if (look === "ember-projector") {
      const origin = visualMuzzle && this.hasLineOfSight(visualMuzzle.x, visualMuzzle.y) ? visualMuzzle : this.player;
      const ends = Array.from({ length: 9 }, (_, index) => {
        const direction = this.facing + FLAME_SPREAD * (index / 4 - 1);
        const end = { x: this.player.x + Math.cos(direction) * range, y: this.player.y + Math.sin(direction) * range };
        return traceTerrain(this.dungeon, TILE_SIZE, origin, end) ?? end;
      });
      showFlameCone(this, origin, ends);
      this.game.events.emit("audio:event", "weapon.ember.spray");
      for (const { mob } of targets) this.hitWithWeapon(mob, this.player, stats, "scorch");
      this.emitHudState();
      return;
    }
    const target = targets.sort((first, second) => first.distance - second.distance)[0];
    const maxRange = { x: this.player.x + Math.cos(this.facing) * range, y: this.player.y + Math.sin(this.facing) * range };
    const wall = target ? undefined : traceTerrain(this.dungeon, TILE_SIZE, this.player, maxRange);
    const end = target?.mob.sprite ?? wall ?? maxRange;
    const muzzle = visualMuzzle && this.hasLineOfSight(visualMuzzle.x, visualMuzzle.y)
      && !traceTerrain(this.dungeon, TILE_SIZE, visualMuzzle, end) ? visualMuzzle : undefined;
    if (look === "arc-projector") {
      showArcBolt(this, muzzle ?? this.player, end);
      this.game.events.emit("audio:event", "weapon.arc.discharge");
      if (target) this.chainArcAttack(target.mob, visibleMobs, stats);
    } else {
      showShot(this, this.player, end, Phaser.Math.Angle.Between(this.player.x, this.player.y, end.x, end.y), look, muzzle);
      this.game.events.emit("audio:event", look === "rifle" ? "player.ranged.rifle" : "player.ranged.shot");
    }
    if (target) {
      if (look !== "arc-projector") {
        const critical = this.hitWithWeapon(target.mob, this.player, stats, "hit");
        this.game.events.emit("audio:event", critical ? "combat.critical" : "combat.ranged.hit");
      }
    } else if (wall) {
      showImpact(this, wall, this.facing + Math.PI, "stone");
      this.game.events.emit("audio:event", "combat.shot.wall");
    }
    this.emitHudState();
  }

  private updateFlyingCrystals(time: number, delta: number): void {
    for (let index = this.flyingCrystals.length - 1; index >= 0; index -= 1) {
      const { artwork, direction, remaining, stats } = this.flyingCrystals[index];
      const step = Math.min(remaining, CRYSTAL_SPEED * delta / 1000);
      const end = { x: artwork.x + direction.x * step, y: artwork.y + direction.y * step };
      const wall = traceTerrain(this.dungeon, TILE_SIZE, artwork, end);
      let limit = wall ? Phaser.Math.Distance.BetweenPoints(artwork, wall) : step;
      let target: MobState | undefined;
      for (const mob of this.mobs) {
        if (!this.canDamageMob(mob)) continue;
        const distance = crystalContactDistance(artwork, direction, mob.sprite, (mob.sprite.body?.radius ?? 18) + 5);
        if (distance > limit || (distance === limit && (wall || target))
          || traceTerrain(this.dungeon, TILE_SIZE, artwork, mob.sprite)) continue;
        target = mob;
        limit = distance;
      }
      if (target) {
        this.hitWithWeapon(target, artwork, stats, "frost-hit");
        if (!target.dead) this.chillMob(target, time);
        this.game.events.emit("audio:event", "weapon.frost.impact");
      } else if (wall) {
        showImpact(this, wall, artwork.rotation + Math.PI, "frost-hit");
        this.game.events.emit("audio:event", "weapon.frost.impact");
      } else if (step < remaining) {
        artwork.setPosition(end.x, end.y);
        this.flyingCrystals[index].remaining -= step;
        continue;
      }
      artwork.destroy();
      this.flyingCrystals.splice(index, 1);
    }
  }

  private chillMob(mob: MobState, time: number): void {
    const previousEnd = mob.chill?.frozenUntil ?? 0;
    const resistance = mob.isBoss ? "boss" : mob.kind === "brute" ? "elite" : "ordinary";
    const chill = applyCrystalChill(mob.chill, resistance, time);
    mob.chill = chill;
    if (chill.frozenUntil <= previousEnd) return;
    this.cancelMobWindup(mob);
    mob.stumble = undefined;
    mob.sprite.setVelocity(0, 0);
    mob.nextAttackAt = Math.max(mob.nextAttackAt, chill.frozenUntil + 110);
    showFreezeBurst(this, mob.sprite, chill.frozenUntil - time);
    this.showFloatingText(mob.sprite.x, mob.sprite.y - 52, "冻结", "#b8edff");
  }

  private hitWithWeapon(mob: MobState, origin: WorldPoint, stats: WeaponStats, burst: BurstKind, multiplier = 1): boolean {
    const critical = Math.random() < stats.critChance;
    const direction = Phaser.Math.Angle.Between(origin.x, origin.y, mob.sprite.x, mob.sprite.y);
    showImpact(this, mob.sprite, direction, critical ? "critical" : burst);
    this.damageMob(mob, Math.round(stats.damage * multiplier * (critical ? 1.5 : 1)), critical, { direction });
    return critical;
  }

  private chainArcAttack(first: MobState, candidates: MobState[], stats: WeaponStats): void {
    const struck = new Set<MobState>([first]);
    this.hitWithWeapon(first, this.player, stats, "arc-hit");
    let origin = first.sprite;
    for (let jump = 1; jump <= ARC_CHAIN_LIMIT; jump += 1) {
      const next = candidates
        .filter((mob) => !struck.has(mob))
        .map((mob) => ({ mob, distance: Phaser.Math.Distance.BetweenPoints(origin, mob.sprite) }))
        .filter(({ mob, distance }) => distance <= ARC_CHAIN_RANGE && !traceTerrain(this.dungeon, TILE_SIZE, origin, mob.sprite))
        .sort((left, right) => left.distance - right.distance)[0];
      if (!next) break;
      struck.add(next.mob);
      showArcBolt(this, origin, next.mob.sprite, true);
      this.hitWithWeapon(next.mob, origin, stats, "arc-hit", ARC_CHAIN_DAMAGE_MULTIPLIER ** jump);
      origin = next.mob.sprite;
    }
  }

  private hasLineOfSight(targetX: number, targetY: number): boolean {
    return !traceTerrain(this.dungeon, TILE_SIZE, this.player, { x: targetX, y: targetY });
  }

  private startReload(time: number): void {
    if (this.reloadAction || this.medicalAction || this.repairAction
      || time < this.rollingUntil || time < this.controlLockedUntil) return;
    if (this.selectedWeaponSlot !== 2) return;
    const weapon = this.loadout.rangedWeapon;
    const stats = weapon?.weaponStats;
    if (!weapon || stats?.kind !== "ranged" || !stats.ammoType || !stats.magazineSize || !stats.reloadMs) return;
    if ((stats.loadedAmmo ?? 0) >= stats.magazineSize || loadoutAmmoCount(this.loadout, stats.ammoType) <= 0) return;
    this.reloadAction = { weaponId: weapon.id, startedAt: time, completesAt: time + stats.reloadMs };
    this.game.events.emit("audio:event", "weapon.reload.start");
    this.emitHudState();
  }

  private updateCombatAction(time: number): void {
    const repair = this.repairAction;
    if (repair && time >= repair.completesAt) {
      this.repairAction = undefined;
      const armor = this.loadout.armor;
      const kit = repair.kit.repairStats;
      if (armor?.id === repair.armorId && armor.armorStats && kit) {
        const repaired = repairArmor(armor.armorStats, kit.restoreAmount, kit.maxDurabilityLoss);
        const consumed = repaired && discardStoredItem(this.loadout, repair.kit.id, repair.source);
        if (repaired && consumed && consumed.ok) {
          this.loadout = { ...consumed.value.loadout, armor: { ...armor, armorStats: repaired } };
          this.showLoadoutMessage(`护甲已修复 · ${repaired.currentDurability}/${repaired.maxDurability}`);
        }
      }
      this.emitHudState();
    }
    if (this.reloadAction && time >= this.reloadAction.completesAt) {
      const weapon = this.loadout.rangedWeapon;
      const stats = weapon?.weaponStats;
      if (weapon?.id === this.reloadAction.weaponId && stats?.kind === "ranged" && stats.ammoType && stats.magazineSize) {
        const needed = stats.magazineSize - (stats.loadedAmmo ?? 0);
        const result = consumeAmmo(this.loadout, stats.ammoType, needed);
        this.loadout = {
          ...result.loadout,
          rangedWeapon: { ...weapon, weaponStats: { ...stats, loadedAmmo: (stats.loadedAmmo ?? 0) + result.consumed } },
        };
        this.game.events.emit("audio:event", "weapon.reload.complete");
      }
      this.reloadAction = undefined;
      this.emitHudState();
    }
    if (this.medicalAction && time >= this.medicalAction.completesAt) {
      const action = this.medicalAction;
      const nextLoadout = consumeMedicine(this.loadout, action.selection);
      if (nextLoadout && action.selection.item.medicalStats) {
        const before = this.hp;
        this.loadout = nextLoadout;
        this.hp = Math.min(PLAYER_MAX_HP, this.hp + action.selection.item.medicalStats.healAmount);
        const restored = Math.ceil(this.hp - before);
        this.showFloatingText(this.player.x, this.player.y - 48, `+${restored}`, "#62d48c");
        this.game.events.emit("audio:event", "player.heal");
        this.game.events.emit("hud:banner", `${action.selection.item.name} · 恢复 ${restored} 生命`);
      }
      this.medicalAction = undefined;
      this.emitHudState();
    }
  }

  private cancelCombatAction(message?: string): void {
    if (!this.reloadAction && !this.medicalAction && !this.repairAction) return;
    if (this.medicalAction || this.repairAction) {
      this.controlLockedUntil = Math.min(this.controlLockedUntil, this.time.now);
    }
    this.reloadAction = undefined;
    this.medicalAction = undefined;
    this.repairAction = undefined;
    if (message) this.game.events.emit("hud:banner", message);
    this.emitHudState();
  }

  private currentWeaponStats(): WeaponStats {
    return this.selectedWeaponSlot === 2
      ? this.loadout.rangedWeapon?.weaponStats ?? STARTER_WEAPON_STATS
      : this.loadout.weapon?.weaponStats ?? STARTER_WEAPON_STATS;
  }

  private damageMob(mob: MobState, amount: number, critical = false, hit?: { direction: number; axe?: boolean }): void {
    if (mob.dead) return;
    if (!mob.isBoss) this.applyMobCorruption(mob);
    mob.hp = Math.max(0, mob.hp - amount);
    mob.sprite.setTint(critical ? 0xfff2a8 : 0xffe1b0);
    this.time.delayedCall(85, () => {
      if (mob.sprite.active) mob.sprite.clearTint();
    });
    this.showFloatingText(mob.sprite.x, mob.sprite.y - 34, critical ? `${amount}!` : String(amount), critical ? "#fff0a2" : "#f1c37b");

    if (mob.hp <= 0) this.killMob(mob);
    else if (hit) this.reactToMobHit(mob, hit.direction, Boolean(hit.axe));
  }

  private reactToMobHit(mob: MobState, direction: number, axe: boolean): void {
    if (mob.stumble) return;
    const time = this.time.now;
    const ordinary = !mob.isBoss && mob.kind !== "brute";
    const staggered = axe && ordinary && time >= mob.canStumbleAt;
    const kind = staggered ? "stumble" : mob.isBoss ? "boss" : ordinary ? "flinch" : "brace";
    mob.hitReaction = { kind, startedAt: time, direction };
    if (!staggered) return;
    mob.stumble = { elapsed: 0, direction };
    this.cancelMobWindup(mob);
    const speed = stumbleSpeed(0);
    mob.sprite.setVelocity(Math.cos(direction) * speed, Math.sin(direction) * speed);
  }

  private updateMobStumble(mob: MobState, time: number): boolean {
    const stumble = mob.stumble;
    if (!stumble) return false;
    // Match the physics clock even when a slow frame advances scene time faster than the body.
    if (time !== mob.hitReaction?.startedAt) {
      const world = this.physics.world;
      stumble.elapsed += world.stepsLastFrame * 1000 / world.fps;
    }
    if (stumble.elapsed >= AXE_STUMBLE_MS) {
      mob.stumble = undefined;
      mob.canStumbleAt = time + AXE_STUMBLE_RECOVERY_MS;
      mob.nextAttackAt = Math.max(mob.nextAttackAt, time + 110);
      mob.sprite.setVelocity(0, 0);
      return false;
    }
    // Push through the existing Arcade body so the enemy can't recoil through solid terrain.
    const speed = stumbleSpeed(stumble.elapsed);
    mob.sprite.setVelocity(Math.cos(stumble.direction) * speed, Math.sin(stumble.direction) * speed);
    return true;
  }

  private killMob(mob: MobState): void {
    if (mob.dead) return;
    mob.dead = true;
    mob.stumble = undefined;
    this.cancelMobWindup(mob);
    mob.sprite.setVelocity(0, 0);
    mob.sprite.disableBody(true, false);
    this.game.events.emit("audio:event", mob.isBoss ? "boss.defeated" : "combat.enemy.kill");

    if (mob.isBoss) {
      this.handleBossDefeated();
      return;
    }

    const carriedCorruption = loadoutCorruption(this.loadout);
    const rewardCorruption = Math.min(mob.patrol.corruption ?? carriedCorruption, carriedCorruption);
    const chestType = rollEnemyChest(mob.kind === "brute", Math.random(), rewardCorruption);
    if (chestType) {
      const { x, y } = mob.sprite;
      const roomId = this.roomAt(x, y)?.id ?? mob.patrol.roomId;
      const chest = this.createChest(mob.patrol.chestId, chestType, roomId, x, y, true);
      this.rollChestContents(chest, rewardCorruption);
      this.registerNewChest(chest, this.exploredRooms.has(roomId));
      this.spawnChestSparkles(chest);
    }

    this.tweens.add({
      targets: mob.sprite,
      alpha: 0,
      scale: 0.7,
      duration: 320,
      onComplete: () => this.destroyMobSprite(mob),
    });
  }

  private updateEnemies(time: number): void {
    const playerRoomId = this.roomAt(this.player.x, this.player.y)?.id;
    for (const mob of this.mobs) {
      if (mob.dead || !mob.sprite.active) continue;
      mob.sprite.setDepth(mob.sprite.y);
      if (mob.chill && time < mob.chill.frozenUntil) {
        mob.sprite.setVelocity(0, 0);
        continue;
      }
      if (this.updateMobStumble(mob, time)) continue;

      if (mob.isBoss) {
        if (this.bossEncounterActive) this.updateBoss(mob, time);
        else mob.sprite.setVelocity(0, 0);
        continue;
      }

      this.updatePatrolMob(mob, time, playerRoomId);
    }
  }

  private updatePatrolMob(mob: MobState & { isBoss: false }, time: number, playerRoomId: number | undefined): void {
    const { sprite, patrol } = mob;
    const { x, y } = this.player;
    const inHomeRoom = playerRoomId === patrol.roomId;
    const withinLeash = (inHomeRoom || playerRoomId === undefined)
      && Phaser.Math.Distance.Between(patrol.home.x, patrol.home.y, x, y) <= MOB_LEASH_RANGE
      && Phaser.Math.Distance.Between(patrol.home.x, patrol.home.y, sprite.x, sprite.y) <= MOB_LEASH_RANGE;
    const distance = Phaser.Math.Distance.Between(sprite.x, sprite.y, x, y);
    const canSeePlayer = !patrol.returning && withinLeash
      && (patrol.lastSeen ? distance <= MOB_LEASH_RANGE : inHomeRoom && distance <= MOB_ALERT_RANGE)
      && this.hasLineOfSight(sprite.x, sprite.y);

    if (canSeePlayer) {
      this.applyMobCorruption(mob);
      if (!patrol.lastSeen) this.showFloatingText(sprite.x, sprite.y - 40, mob.kind === "brute" ? "精英 ！" : "！", "#f4bd6c");
      patrol.lastSeen = { x, y, until: time + MOB_SIGHT_MEMORY_MS };
    }
    const target = patrol.lastSeen;
    if (patrol.returning || (target && (!withinLeash || time >= target.until))) {
      patrol.lastSeen = undefined;
      this.cancelMobWindup(mob);
      this.returnPatrolMob(mob);
      return;
    }
    if (!target) {
      sprite.setVelocity(0, 0);
      return;
    }

    // Keep waypoints the body actually reached so it can retrace turns around walls.
    const lastStep = patrol.trail.at(-1) ?? patrol.home;
    if (Phaser.Math.Distance.Between(sprite.x, sprite.y, lastStep.x, lastStep.y) >= TILE_SIZE / 2) {
      const previousStep = patrol.trail.findIndex((step) => Phaser.Math.Distance.Between(sprite.x, sprite.y, step.x, step.y) < TILE_SIZE / 4);
      if (previousStep >= 0) patrol.trail.length = previousStep + 1;
      else patrol.trail.push({ x: sprite.x, y: sprite.y });
    }

    const angle = Phaser.Math.Angle.Between(sprite.x, sprite.y, target.x, target.y);
    sprite.setRotation(angle);
    if (mob.windupEndsAt > 0) {
      sprite.setVelocity(0, 0);
      if (time >= mob.windupEndsAt) {
        this.cancelMobWindup(mob);
        if (canSeePlayer && distance <= mob.attackRange + 24) this.damagePlayer(mob.damage, sprite.x, sprite.y);
      }
      return;
    }

    const stopDistance = canSeePlayer ? mob.attackRange : 8;
    if (Phaser.Math.Distance.Between(sprite.x, sprite.y, target.x, target.y) > stopDistance) {
      const movementAngle = this.mobMovementAngle(mob, angle);
      const speed = mob.speed * chilledMovement(mob.chill, time);
      sprite.setVelocity(Math.cos(movementAngle) * speed, Math.sin(movementAngle) * speed);
      return;
    }
    sprite.setVelocity(0, 0);
    if (canSeePlayer && time >= mob.nextAttackAt) {
      mob.nextAttackAt = time + mob.attackInterval;
      mob.windupEndsAt = time + mob.windup;
      this.showEnemyTelegraph(mob);
    }
  }

  private applyMobCorruption(mob: MobState & { isBoss: false }): void {
    if (mob.patrol.corruption !== undefined) return;
    const points = loadoutCorruption(this.loadout);
    mob.patrol.corruption = points;
    const effect = corruptionEffects(points);
    const maxHp = Math.round(mob.maxHp * effect.healthMultiplier);
    mob.hp += maxHp - mob.maxHp;
    mob.maxHp = maxHp;
    mob.damage = Math.round(mob.damage * effect.damageMultiplier);
    mob.speed *= effect.speedMultiplier;
  }

  private returnPatrolMob(mob: MobState & { isBoss: false }): void {
    const { sprite, patrol } = mob;
    patrol.returning = true;
    while (patrol.trail.length > 0) {
      const step = patrol.trail[patrol.trail.length - 1];
      if (Phaser.Math.Distance.Between(sprite.x, sprite.y, step.x, step.y) > 8) break;
      patrol.trail.pop();
    }
    const step = patrol.trail.at(-1) ?? patrol.home;
    const distance = Phaser.Math.Distance.Between(sprite.x, sprite.y, step.x, step.y);
    if (distance <= 8) {
      sprite.setVelocity(0, 0);
      patrol.returning = false;
      return;
    }
    const angle = Phaser.Math.Angle.Between(sprite.x, sprite.y, step.x, step.y);
    const movementAngle = sprite.body?.blocked.none ? angle : this.mobMovementAngle(mob, angle);
    sprite.setRotation(movementAngle);
    const speed = mob.speed * chilledMovement(mob.chill, this.time.now);
    sprite.setVelocity(Math.cos(movementAngle) * speed, Math.sin(movementAngle) * speed);
  }

  private cancelMobWindup(mob: MobState): void {
    mob.windupEndsAt = 0;
    if (!mob.telegraph) return;
    this.tweens.killTweensOf(mob.telegraph);
    mob.telegraph.destroy();
    mob.telegraph = undefined;
  }

  private mobMovementAngle(mob: MobState, targetAngle: number): number {
    const radius = mob.kind === "brute" ? 25 : 18;
    const lookAhead = radius + 42;
    const canMove = (angle: number): boolean => {
      const centerX = mob.sprite.x + Math.cos(angle) * lookAhead;
      const centerY = mob.sprite.y + Math.sin(angle) * lookAhead;
      return [
        [0, 0],
        [radius, 0],
        [-radius, 0],
        [0, radius],
        [0, -radius],
      ].every(([offsetX, offsetY]) => {
        const tileX = Math.floor((centerX + offsetX) / TILE_SIZE);
        const tileY = Math.floor((centerY + offsetY) / TILE_SIZE);
        return tileX >= 0
          && tileY >= 0
          && tileX < this.dungeon.width
          && tileY < this.dungeon.height
          && this.dungeon.tiles[tileY * this.dungeon.width + tileX] === 1;
      });
    };
    const direction = mob.avoidanceDirection;
    const candidates = [
      targetAngle,
      targetAngle + direction * Math.PI / 3,
      targetAngle - direction * Math.PI / 3,
      targetAngle + direction * Math.PI / 2,
      targetAngle - direction * Math.PI / 2,
    ];
    return candidates.find(canMove) ?? targetAngle;
  }

  private stopActiveMobs(reason: "extraction-panel" | "pause-menu"): void {
    this.mobs.forEach((mob, index) => {
      const sprite = mob?.sprite;
      if (!sprite) {
        throw new Error(`[MOB_SPRITE_MISSING] reason=${reason}, index=${index}, kind=${mob?.kind ?? "unknown"}`);
      }
      if (mob.dead || !sprite.active) return;
      if (!sprite.body) {
        throw new Error(`[MOB_PHYSICS_BODY_MISSING] reason=${reason}, index=${index}, kind=${mob.kind}, dead=${mob.dead}, active=${sprite.active}`);
      }
      sprite.setVelocity(0, 0);
    });
  }

  private destroyMobSprite(mob: MobState): void {
    this.mobs = this.mobs.filter((candidate) => candidate !== mob);
    mob.sprite.destroy();
  }

  private showEnemyTelegraph(mob: MobState): void {
    const warning = this.add
      .circle(mob.sprite.x, mob.sprite.y, mob.attackRange, 0xd94a45, 0.12)
      .setStrokeStyle(3, 0xd94a45, 0.85)
      .setDepth(mob.sprite.y - 1)
      .setScale(0.55);
    mob.telegraph = warning;
    this.tweens.add({
      targets: warning,
      scale: 1,
      alpha: 0.5,
      duration: mob.windup,
      onComplete: () => {
        warning.destroy();
        mob.telegraph = undefined;
      },
    });
  }

  private damagePlayer(amount: number, sourceX: number, sourceY: number): void {
    if (this.runState !== "playing" || this.time.now < this.invulnerableUntil) return;
    if (!this.hasLineOfSight(sourceX, sourceY)) return;
    const interruptedSearch = Boolean(this.searchChest);
    this.cancelChestSearch();
    this.cancelCombatAction("受击，动作已中断");
    if (this.lootPanelOpen) {
      this.searchRequiresRelease = true;
      this.closeLootPanel();
      this.game.events.emit("hud:banner", "受到攻击 · 已关闭行囊");
    }
    if (interruptedSearch) this.searchRequiresRelease = true;
    const equipped = this.loadout.armor;
    let armorAbsorbed = false;
    if (equipped?.armorStats) {
      const hit = absorbArmorDamage(equipped.armorStats, amount);
      amount = hit.healthDamage;
      armorAbsorbed = hit.absorbed > 0;
      if (armorAbsorbed) showImpact(this, this.player,
        Phaser.Math.Angle.Between(sourceX, sourceY, this.player.x, this.player.y), "armor");
      this.loadout = { ...this.loadout, armor: { ...equipped, armorStats: hit.armor } };
      if (hit.absorbed > 0 && hit.armor.currentDurability === 0) this.showLoadoutMessage("护甲损坏 · 可使用甲修");
    }
    this.hp = Math.max(0, this.hp - amount);
    this.invulnerableUntil = this.time.now + 350;
    const knockback = new Phaser.Math.Vector2(this.player.x - sourceX, this.player.y - sourceY).normalize().scale(110);
    this.player.setVelocity(knockback.x, knockback.y);
    this.player.setTint(0xffc0ad);
    this.time.delayedCall(120, () => this.player.clearTint());
    this.cameras.main.shake(130, 0.008);
    this.showFloatingText(this.player.x, this.player.y - 42, `-${amount}`, "#e57266");
    this.game.events.emit("audio:event", armorAbsorbed ? "combat.armor.hit" : "player.hurt");

    if (this.hp <= 0) this.handleDefeat();
  }

  private updateBoss(mob: MobState, time: number): void {
    const distance = Phaser.Math.Distance.Between(mob.sprite.x, mob.sprite.y, this.player.x, this.player.y);
    const angle = Phaser.Math.Angle.Between(mob.sprite.x, mob.sprite.y, this.player.x, this.player.y);
    mob.sprite.setRotation(angle);

    if (this.bossChargingUntil > time) {
      const chargeAngle = Phaser.Math.Angle.Between(
        mob.sprite.x,
        mob.sprite.y,
        this.bossChargeTarget.x,
        this.bossChargeTarget.y,
      );
      mob.sprite.setVelocity(Math.cos(chargeAngle) * 520, Math.sin(chargeAngle) * 520);
      if (!this.bossChargeHit && distance < 100 && this.hasLineOfSight(mob.sprite.x, mob.sprite.y)) {
        this.bossChargeHit = true;
        this.damagePlayer(24, mob.sprite.x, mob.sprite.y);
      }
      return;
    }

    if (this.bossChargingUntil !== 0 && time >= this.bossChargingUntil) {
      this.bossChargingUntil = 0;
      mob.sprite.setVelocity(0, 0);
      mob.nextAttackAt = time + 1100;
    }

    if (time < this.bossBusyUntil) {
      mob.sprite.setVelocity(0, 0);
      return;
    }

    if (time >= mob.nextAttackAt) {
      this.startBossAttack(mob, distance);
      return;
    }

    if (distance > 155) {
      const speed = mob.speed * chilledMovement(mob.chill, time);
      mob.sprite.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    } else {
      mob.sprite.setVelocity(0, 0);
    }
  }

  private startBossAttack(mob: MobState, distance: number): void {
    this.bossAttackCounter += 1;
    if (this.bossAttackCounter % 4 === 0) {
      this.startBossPulse(mob);
    } else if (distance > 230 || this.bossAttackCounter % 3 === 0) {
      this.startBossCharge(mob);
    } else {
      this.startBossSweep(mob);
    }
  }

  private startBossSweep(mob: MobState): void {
    const windup = 650;
    const facing = Phaser.Math.Angle.Between(mob.sprite.x, mob.sprite.y, this.player.x, this.player.y);
    this.bossBusyUntil = this.time.now + windup;
    mob.nextAttackAt = this.bossBusyUntil + 1500;
    const warning = this.add.graphics().setDepth(mob.sprite.y - 1);
    warning.fillStyle(0xd94a45, 0.2);
    warning.slice(mob.sprite.x, mob.sprite.y, 190, facing - 1.35, facing + 1.35, false).fillPath();
    warning.lineStyle(3, 0xd94a45, 0.8).strokePath();
    this.game.events.emit("audio:event", "boss.attack.telegraph");
    this.tweens.add({ targets: warning, alpha: 0.8, duration: windup, onComplete: () => warning.destroy() });
    this.time.delayedCall(windup, () => {
      if (!this.bossEncounterActive || mob.dead) return;
      showSweep(this, mob.sprite, { radius: 190, facing, spread: 1.35 }, "boss");
      const distance = Phaser.Math.Distance.Between(mob.sprite.x, mob.sprite.y, this.player.x, this.player.y);
      const playerAngle = Phaser.Math.Angle.Between(mob.sprite.x, mob.sprite.y, this.player.x, this.player.y);
      if (distance <= 195 && Math.abs(Phaser.Math.Angle.Wrap(playerAngle - facing)) <= 1.35) {
        this.damagePlayer(18, mob.sprite.x, mob.sprite.y);
      }
    });
  }

  private startBossCharge(mob: MobState): void {
    const windup = 850;
    this.bossBusyUntil = this.time.now + windup;
    mob.nextAttackAt = this.bossBusyUntil + 1700;
    this.bossChargeTarget.set(this.player.x, this.player.y);
    const angle = Phaser.Math.Angle.Between(mob.sprite.x, mob.sprite.y, this.bossChargeTarget.x, this.bossChargeTarget.y);
    const distance = Math.min(620, Phaser.Math.Distance.Between(mob.sprite.x, mob.sprite.y, this.bossChargeTarget.x, this.bossChargeTarget.y));
    const warning = this.add
      .rectangle(mob.sprite.x, mob.sprite.y, distance, 110, 0xd94a45, 0.18)
      .setOrigin(0, 0.5)
      .setRotation(angle)
      .setStrokeStyle(3, 0xd94a45, 0.85)
      .setDepth(mob.sprite.y - 1);
    this.game.events.emit("audio:event", "boss.attack.telegraph");
    this.time.delayedCall(windup, () => {
      warning.destroy();
      if (!this.bossEncounterActive || mob.dead) return;
      this.bossBusyUntil = 0;
      this.bossChargeHit = false;
      this.bossChargingUntil = this.time.now + 680;
      showImpact(this, mob.sprite, angle, "boss");
    });
  }

  private startBossPulse(mob: MobState): void {
    const windup = 900;
    this.bossBusyUntil = this.time.now + windup;
    mob.nextAttackAt = this.bossBusyUntil + 1900;
    const warning = this.add
      .circle(mob.sprite.x, mob.sprite.y, 360, 0xd94a45, 0.09)
      .setStrokeStyle(5, 0xd94a45, 0.8)
      .setScale(0.2)
      .setDepth(mob.sprite.y - 1);
    this.game.events.emit("audio:event", "boss.attack.telegraph");
    this.tweens.add({
      targets: warning,
      scale: 1,
      alpha: 0.42,
      duration: windup,
      ease: "Sine.easeIn",
      onComplete: () => warning.destroy(),
    });
    this.time.delayedCall(windup, () => {
      if (!this.bossEncounterActive || mob.dead) return;
      showBossShockwave(this, mob.sprite, 365);
      const distance = Phaser.Math.Distance.Between(mob.sprite.x, mob.sprite.y, this.player.x, this.player.y);
      if (distance <= 365) this.damagePlayer(14, mob.sprite.x, mob.sprite.y);
    });
  }

  private checkRoomDiscovery(): void {
    const tileX = Math.floor(this.player.x / TILE_SIZE);
    const tileY = Math.floor(this.player.y / TILE_SIZE);
    if (this.mapState.playerTileX !== tileX || this.mapState.playerTileY !== tileY) {
      this.mapState.playerTileX = tileX;
      this.mapState.playerTileY = tileY;
      this.markMapDirty();
    }
    const room = this.roomAt(this.player.x, this.player.y);
    if (room && !this.exploredRooms.has(room.id)) this.discoverRoom(room);
  }

  private roomAt(x: number, y: number): DungeonRoom | undefined {
    const tileX = Math.floor(x / TILE_SIZE);
    const tileY = Math.floor(y / TILE_SIZE);
    return this.dungeon.rooms.find(
      (candidate) =>
        tileX >= candidate.x &&
        tileX < candidate.x + candidate.width &&
        tileY >= candidate.y &&
        tileY < candidate.y + candidate.height,
    );
  }

  private discoverRoom(room: DungeonRoom): void {
    this.exploredRooms.add(room.id);
    if (room.isBoss && this.mapState) {
      this.mapState.bossDiscovered = true;
      this.game.events.emit("hud:banner", "发现：守门人竞技场");
      this.game.events.emit("audio:event", "map.poi.discovered");
    }
    if (this.mapState) {
      for (const marker of this.mapState.chests) {
        const chest = this.chests.find((entry) => entry.id === marker.id);
        if (chest?.roomId === room.id) marker.discovered = true;
      }
      this.markMapDirty();
    }
  }

  private markMapDirty(): void {
    if (this.mapState) this.mapState.revision += 1;
  }

  private checkBossTrigger(): void {
    if (this.bossEncounterActive || this.bossDefeated || this.boss.dead) return;
    const room = this.dungeon.bossRoom;
    const tileX = Math.floor(this.player.x / TILE_SIZE);
    const tileY = Math.floor(this.player.y / TILE_SIZE);
    const inside =
      tileX >= room.x + 1 &&
      tileX < room.x + room.width - 1 &&
      tileY >= room.y + 1 &&
      tileY < room.y + room.height - 1;
    if (!inside) return;

    this.bossEncounterActive = true;
    this.boss.sprite.setAlpha(1);
    this.boss.nextAttackAt = this.time.now + 1400;
    this.controlLockedUntil = this.time.now + 350;
    this.currentObjective = "击败遗迹守门人";
    this.mapState.bossActive = true;
    this.markMapDirty();
    this.cameras.main.stopFollow();
    this.tweens.add({ targets: this.cameras.main, zoom: 0.74, duration: 900, ease: "Sine.easeInOut" });
    this.tweens.add({ targets: this, visionRadius: BOSS_VISION_RADIUS, duration: 900, ease: "Sine.easeInOut" });
    this.game.events.emit("hud:banner", "遗迹守门人苏醒\n视野范围已扩大");
    this.game.events.emit("audio:event", "boss.encounter.start");
  }

  private updateBossCamera(): void {
    if (!this.bossEncounterActive || this.bossDefeated || !this.boss.sprite.active) return;
    const camera = this.cameras.main;
    const offset = new Phaser.Math.Vector2(this.boss.sprite.x - this.player.x, this.boss.sprite.y - this.player.y).scale(0.5);
    if (offset.length() > 260) offset.setLength(260);
    const centerX = this.player.x + offset.x;
    const centerY = this.player.y + offset.y;
    const viewWidth = camera.width / camera.zoom;
    const viewHeight = camera.height / camera.zoom;
    const targetX = Phaser.Math.Clamp(centerX - viewWidth / 2, 0, Math.max(0, this.worldWidth - viewWidth));
    const targetY = Phaser.Math.Clamp(centerY - viewHeight / 2, 0, Math.max(0, this.worldHeight - viewHeight));
    camera.scrollX = Phaser.Math.Linear(camera.scrollX, targetX, 0.075);
    camera.scrollY = Phaser.Math.Linear(camera.scrollY, targetY, 0.075);
  }

  private handleBossDefeated(): void {
    this.bossDefeated = true;
    this.bossEncounterActive = false;
    this.mapState.bossActive = false;
    this.currentObjective = "进入传送门并按 E 撤离";
    this.game.events.emit("hud:banner", "守门人已倒下\n撤离传送门已开启");
    this.cameras.main.flash(300, 233, 166, 70, false);

    this.tweens.add({
      targets: this.boss.sprite,
      alpha: 0,
      scale: 1.25,
      duration: 800,
      onComplete: () => this.destroyMobSprite(this.boss),
    });

    const exitX = (this.dungeon.bossRoom.centerX + 0.5) * TILE_SIZE;
    const exitY = (this.dungeon.bossRoom.centerY + 0.5) * TILE_SIZE;
    this.fullExitPortal = this.add.circle(exitX, exitY, 58, 0x36b7a2, 0.28).setDepth(exitY - 2);
    this.fullExitRing = this.add.circle(exitX, exitY, 76, 0x36b7a2, 0.05).setStrokeStyle(6, 0x62d48c, 0.9).setDepth(exitY - 3);
    this.decorateExitPortal(exitX, exitY, 0x62d48c);
    this.tweens.add({
      targets: this.fullExitRing,
      scale: 1.18,
      alpha: 0.32,
      yoyo: true,
      repeat: -1,
      duration: 900,
      ease: "Sine.easeInOut",
    });
    this.mapState.exitTileX = this.dungeon.bossRoom.centerX;
    this.mapState.exitTileY = this.dungeon.bossRoom.centerY;

    const bossChest = this.createChest(
      "chest_boss_vault",
      "boss",
      this.dungeon.bossRoom.id,
      exitX + 185,
      exitY + 35,
    );
    bossChest.container.setDepth(exitY + 35);
    this.registerNewChest(bossChest, true);

    this.time.delayedCall(1500, () => {
      this.tweens.add({ targets: this.cameras.main, zoom: 1, duration: 1000, ease: "Sine.easeInOut" });
      this.tweens.add({ targets: this, visionRadius: DEFAULT_VISION_RADIUS, duration: 1000 });
      this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    });
  }

  private tryExit(): boolean {
    if (this.dropPackExitPortal?.active) {
      const dropDistance = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.dropPackExitPortal.x, this.dropPackExitPortal.y);
      if (dropDistance <= 110) {
        this.openExtractionPanel("drop_pack");
        return true;
      }
    }
    if (this.fullExitPortal?.active) {
      const fullDistance = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.fullExitPortal.x, this.fullExitPortal.y);
      if (fullDistance <= 110) {
        this.openExtractionPanel("normal");
        return true;
      }
    }
    return false;
  }

  private previewExtraction(extraction: ExtractionResult): ExtractionPreview {
    const retainedItems = [
      ...(extraction.retained.weapon ? [extraction.retained.weapon] : []),
      ...(extraction.retained.rangedWeapon ? [extraction.retained.rangedWeapon] : []),
      ...(extraction.retained.armor ? [extraction.retained.armor] : []),
      ...listContainerItems(extraction.retained.rig),
      ...(extraction.retained.backpack ? listContainerItems(extraction.retained.backpack) : []),
    ].filter((item) => item.value > 0);
    const droppedItems = extraction.droppedBackpack
      ? listContainerItems(extraction.droppedBackpack).filter((item) => item.value > 0)
      : [];
    return {
      mode: extraction.mode,
      dropsBackpack: Boolean(extraction.droppedBackpack),
      retainedItemCount: retainedItems.length,
      droppedItemCount: droppedItems.length,
      retainedValue: retainedItems.reduce((total, item) => total + itemCurrentValue(item), 0),
      droppedValue: droppedItems.reduce((total, item) => total + itemCurrentValue(item), 0),
      corruptionBefore: extraction.corruptionBefore,
      corruptionAfter: extraction.corruptionAfter,
    };
  }

  private openExtractionPanel(mode: ExtractionMode): void {
    if (this.runState !== "playing" || this.extractionPanelOpen) return;
    this.cancelCombatAction("准备撤离，动作已取消");
    this.closeLootPanel();
    this.extractionPanelOpen = true;
    this.availableExtractionMode = mode;
    const state: ExtractionUiState = {
      open: true,
      normal: mode === "normal" ? this.previewExtraction(settleExtraction(this.loadout, "normal")) : undefined,
      dropPack: mode === "drop_pack" ? this.previewExtraction(settleExtraction(this.loadout, "drop_pack")) : undefined,
    };
    this.game.events.emit("extraction:state", state);
  }

  private closeExtractionPanel(): void {
    if (!this.extractionPanelOpen) return;
    this.extractionPanelOpen = false;
    this.availableExtractionMode = undefined;
    this.game.events.emit("extraction:state", { open: false } satisfies ExtractionUiState);
  }

  private returnToHub(): void {
    this.cancelChestSearch();
    this.cancelLootItemSearch();
    if (this.lootPanelOpen) this.closeLootPanel();
    if (this.extractionPanelOpen) this.closeExtractionPanel();
    this.registry.set("lootPanelOpen", false);
    this.registry.set("itemDetailOpen", false);
    this.registry.set("appMode", "hub");
    this.registry.remove("mapState");
    if (this.scene.isActive("HudScene")) this.scene.stop("HudScene");
    this.scene.start("HubScene");
  }

  private handleExtractionChoice(mode: ExtractionMode): void {
    if (!this.extractionPanelOpen || mode !== this.availableExtractionMode) return;
    const extraction = settleExtraction(this.loadout, mode);
    const preview = this.previewExtraction(extraction);
    let persisted = false;
    let totalExtractedValue: number | undefined;
    try {
      const write = commitExtraction(
        window.localStorage,
        extraction,
        Date.now(),
        this.runId,
      );
      if (write.ok) {
        persisted = true;
        totalExtractedValue = write.profile.totalExtractedValue;
        this.publishProfileSummary(write.profile, write.loadStatus);
      } else {
        this.publishProfileFailure(write.error === "unsupported_version" ? "unsupported" : "unavailable");
      }
    } catch {
      persisted = false;
      this.publishProfileFailure("unavailable");
    }

    this.loadout = extraction.retained;
    this.closeExtractionPanel();
    this.runState = "won";
    this.player.setVelocity(0, 0);
    this.currentObjective = mode === "drop_pack" ? (preview.dropsBackpack ? "丢包撤离成功" : "提前撤离成功") : "完整撤离成功";
    this.cameras.main.flash(700, 98, 212, 140, false);
    this.game.events.emit("audio:event", "run.victory");
    this.game.events.emit("extraction:result", {
      ...preview,
      persisted,
      totalExtractedValue,
    } satisfies ExtractionOutcomeUi);
    this.emitHudState();
  }

  private refreshProfileSummary(): void {
    try {
      const loaded = loadProfile(window.localStorage);
      this.publishProfileSummary(loaded.profile, loaded.status);
    } catch {
      this.publishProfileSummary(createDefaultProfile(), "unavailable");
    }
  }

  private publishProfileSummary(profile: PlayerProfile, status: ProfileLoadStatus): void {
    const summary: ProfileSummaryUi = {
      warehouseItemCount: profile.warehouse.length,
      successfulExtractions: profile.successfulExtractions,
      totalExtractedValue: profile.totalExtractedValue,
      status,
    };
    this.registry.set("profileSummary", summary);
    this.game.events.emit("profile:state", summary);
  }

  private publishProfileFailure(status: "unavailable" | "unsupported"): void {
    const existing = this.registry.get("profileSummary") as ProfileSummaryUi | undefined;
    const summary: ProfileSummaryUi = {
      warehouseItemCount: existing?.warehouseItemCount ?? 0,
      successfulExtractions: existing?.successfulExtractions ?? 0,
      totalExtractedValue: existing?.totalExtractedValue ?? 0,
      status,
    };
    this.registry.set("profileSummary", summary);
    this.game.events.emit("profile:state", summary);
  }

  private handleDefeat(): void {
    try {
      const loss = commitRunLoss(window.localStorage, this.runId);
      if (loss.ok) this.publishProfileSummary(loss.profile, loss.loadStatus);
    } catch {
      this.publishProfileFailure("unavailable");
    }
    this.runState = "lost";
    this.player.setVelocity(0, 0);
    this.player.setTint(0x6f5151).setAlpha(0.7);
    this.currentObjective = "探索失败";
    this.game.events.emit("audio:event", "run.failure");
    this.emitHudState();
  }

  private updateFog(force: boolean): void {
    if (!this.mapState) return;
    const playerTileX = Math.floor(this.player.x / TILE_SIZE);
    const playerTileY = Math.floor(this.player.y / TILE_SIZE);
    const playerCenterX = this.player.x / TILE_SIZE;
    const playerCenterY = this.player.y / TILE_SIZE;
    const radius = this.visionRadius;
    const radiusStep = Math.round(radius * 4) / 4;
    if (
      !force &&
      playerTileX === this.lastFogTileX &&
      playerTileY === this.lastFogTileY &&
      radiusStep === this.lastFogRadiusStep
    ) {
      return;
    }
    this.lastFogTileX = playerTileX;
    this.lastFogTileY = playerTileY;
    this.lastFogRadiusStep = radiusStep;
    const radiusSquared = radius * radius;
    let exploredChanged = false;

    for (let y = Math.max(0, Math.floor(playerTileY - radius - 1)); y <= Math.min(this.dungeon.height - 1, Math.ceil(playerTileY + radius + 1)); y += 1) {
      for (let x = Math.max(0, Math.floor(playerTileX - radius - 1)); x <= Math.min(this.dungeon.width - 1, Math.ceil(playerTileX + radius + 1)); x += 1) {
        const dx = x + 0.5 - playerCenterX;
        const dy = y + 0.5 - playerCenterY;
        const index = y * this.dungeon.width + x;
        if (dx * dx + dy * dy <= radiusSquared && !this.mapState.explored[index]) {
          this.mapState.explored[index] = true;
          exploredChanged = true;
        }
      }
    }
    if (exploredChanged) this.markMapDirty();

    this.fogGraphics.clear();
    for (let y = 0; y < this.dungeon.height; y += 1) {
      let runStart = 0;
      let runAlpha = this.fogAlphaForTile(0, y, playerCenterX, playerCenterY, radiusSquared);
      for (let x = 1; x <= this.dungeon.width; x += 1) {
        const alpha = x < this.dungeon.width ? this.fogAlphaForTile(x, y, playerCenterX, playerCenterY, radiusSquared) : -1;
        if (alpha !== runAlpha) {
          if (runAlpha > 0) {
            this.fogGraphics.fillStyle(0x030506, runAlpha);
            this.fogGraphics.fillRect(runStart * TILE_SIZE, y * TILE_SIZE, (x - runStart) * TILE_SIZE + 1, TILE_SIZE + 1);
          }
          runStart = x;
          runAlpha = alpha;
        }
      }
    }

    if (force) this.emitHudState();
  }

  private fogAlphaForTile(x: number, y: number, playerTileX: number, playerTileY: number, radiusSquared: number): number {
    const dx = x + 0.5 - playerTileX;
    const dy = y + 0.5 - playerTileY;
    if (dx * dx + dy * dy <= radiusSquared) return 0;
    return this.mapState.explored[y * this.dungeon.width + x] ? 0.62 : 0.97;
  }

  private emitHudState(): void {
    if (!this.boss) return;
    const corruption = loadoutCorruption(this.loadout);
    this.corruptionIntensity = corruptionEffects(corruption).intensity;
    const weaponStats = this.currentWeaponStats();
    const activeWeapon = this.selectedWeaponSlot === 2 ? this.loadout.rangedWeapon : this.loadout.weapon;
    const ranged = this.selectedWeaponSlot === 2 && isRangedWeapon(activeWeapon);
    const activeWeaponName = activeWeapon?.name ?? (this.selectedWeaponSlot === 1 ? "应急短刃" : "远程槽为空");
    const medicineSlots = listMedicineSelections(this.loadout);
    const selectedMedicine = findQuickMedicine(this.loadout, this.selectedMedicineId);
    const nearDropExit = Boolean(this.dropPackExitPortal?.active)
      && Phaser.Math.Distance.Between(this.player.x, this.player.y, this.dropPackExitPortal!.x, this.dropPackExitPortal!.y) <= 125;
    const nearFullExit = Boolean(this.fullExitPortal?.active)
      && Phaser.Math.Distance.Between(this.player.x, this.player.y, this.fullExitPortal!.x, this.fullExitPortal!.y) <= 125;
    const armor = this.loadout.armor?.armorStats;
    const timedAction = this.repairAction
      ? {
          kind: "repair" as const,
          label: `正在使用 · ${this.repairAction.kit.name}`,
          progress: Phaser.Math.Clamp((this.time.now - this.repairAction.startedAt) / (this.repairAction.completesAt - this.repairAction.startedAt), 0, 1),
        }
      : this.reloadAction
      ? {
          kind: "reload" as const,
          label: `正在${weaponStats.ammoType ? AMMO_INFO[weaponStats.ammoType].load : "换弹"} · ${activeWeaponName}`,
          progress: Phaser.Math.Clamp((this.time.now - this.reloadAction.startedAt) / (this.reloadAction.completesAt - this.reloadAction.startedAt), 0, 1),
        }
      : this.medicalAction
        ? {
            kind: "heal" as const,
            label: `正在使用 · ${this.medicalAction.selection.item.name}`,
            progress: Phaser.Math.Clamp((this.time.now - this.medicalAction.startedAt) / (this.medicalAction.completesAt - this.medicalAction.startedAt), 0, 1),
          }
        : undefined;
    const state: HudState = {
      hp: this.hp,
      maxHp: PLAYER_MAX_HP,
      objective: this.currentObjective,
      roomsExplored: this.exploredRooms.size,
      totalRooms: this.dungeon.rooms.length,
      bossHp: this.boss.hp,
      bossMaxHp: this.boss.maxHp,
      bossActive: this.bossEncounterActive && !this.bossDefeated,
      potions: loadoutMedicineCount(this.loadout),
      corruption,
      weaponName: activeWeaponName,
      weaponKind: ranged ? "ranged" : "melee",
      ammoType: ranged ? weaponStats.ammoType : undefined,
      loadedAmmo: ranged ? weaponStats.loadedAmmo ?? 0 : 0,
      magazineSize: ranged ? weaponStats.magazineSize ?? 0 : 0,
      reserveAmmo: ranged && weaponStats.ammoType ? loadoutAmmoCount(this.loadout, weaponStats.ammoType) : 0,
      quickSlots: [
        { key: "1", label: this.loadout.weapon?.name ?? "近战槽为空", kind: "weapon", selected: this.selectedWeaponSlot === 1 },
        { key: "2", label: this.loadout.rangedWeapon?.name ?? "远程槽为空", kind: "weapon", selected: this.selectedWeaponSlot === 2 },
        { key: "3", label: medicineSlots[0]?.item.name ?? "空", kind: "medicine", selected: selectedMedicine?.item.id === medicineSlots[0]?.item.id, quantity: medicineSlots[0] ? medicineSlots[0].item.quantity ?? 1 : undefined },
        { key: "4", label: "特殊药剂 · 未开放", kind: "medicine", selected: false },
      ],
      timedAction,
      armor: armor && { current: armor.currentDurability, max: armor.maxDurability },
      rollReady: this.time.now >= this.rollReadyAt,
      chestPreview: this.runState === "playing" && !this.lootPanelOpen && !this.extractionPanelOpen
        && !timedAction && this.nearbyChest && !this.nearbyChest.opened
        ? {
            type: this.nearbyChest.type,
            lockedCorruption: this.nearbyChest.lootCorruption,
          }
        : undefined,
      interactionPrompt: timedAction
        ? `${timedAction.label} ${Math.round(timedAction.progress * 100)}%`
        : this.lootPanelOpen
        ? "Tab / Esc 关闭行囊"
        : this.searchChest
          ? `搜索中 ${Math.round(Phaser.Math.Clamp((this.time.now - this.searchStartedAt) / this.searchChest.searchDuration, 0, 1) * 100)}%`
          : this.nearbyChest
            ? this.nearbyChest.opened
              ? "按 E 查看宝箱"
              : "按住 E 搜索宝箱"
            : nearDropExit
              ? this.loadout.backpack ? "按 E 使用丢包撤离点 · 背包将被放弃" : "按 E 使用提前撤离点"
              : nearFullExit
                ? "按 E 使用守门人传送门 · 完整撤离"
            : "",
      inventoryUsed: containerUsedCells(this.loadout.backpack ?? this.loadout.rig),
      inventoryCapacity: containerCapacity(this.loadout.backpack ?? this.loadout.rig),
      state: this.runState,
    };
    this.game.events.emit("hud:update", state);
  }

  private showFloatingText(x: number, y: number, message: string, color: string): void {
    const text = this.add
      .text(x, y, message, {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "18px",
        fontStyle: "bold",
        color,
        stroke: "#080b0f",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(6000);
    this.tweens.add({
      targets: text,
      y: y - 34,
      alpha: 0,
      duration: 650,
      ease: "Quad.easeOut",
      onComplete: () => text.destroy(),
    });
  }
}

