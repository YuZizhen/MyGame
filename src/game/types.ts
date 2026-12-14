import type { AmmoType, ExtractionMode, ItemIcon, ItemInstance, ItemRarity, ItemTag, LoadoutState, MedicalStats, WeaponStats } from "../domain/loadout";
import type { ChestGridCell } from "./ChestGrid";

export const TERRAIN_TILES = { rock: 2, pit: 3, lava: 4 } as const;
export type TerrainTile = typeof TERRAIN_TILES[keyof typeof TERRAIN_TILES];
export type TileValue = 0 | 1 | TerrainTile;
export type DungeonRoomShape = "rectangular" | "chamfered" | "cross" | "cavern" | "arena";

export interface TerrainFeature {
  tile: TerrainTile;
  cells: { x: number; y: number }[];
}

export interface DungeonRoom {
  id: number;
  gridX: number;
  gridY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  shape: DungeonRoomShape;
  isStart: boolean;
  isBoss: boolean;
}

export interface DungeonData {
  width: number;
  height: number;
  tiles: TileValue[];
  terrain: TerrainFeature[];
  rooms: DungeonRoom[];
  startRoom: DungeonRoom;
  bossRoom: DungeonRoom;
  dropPackExitRoom: DungeonRoom;
  connections: Array<[number, number]>;
}

export interface RuntimeMapState {
  revision: number;
  width: number;
  height: number;
  tiles: TileValue[];
  explored: boolean[];
  playerTileX: number;
  playerTileY: number;
  bossTileX: number;
  bossTileY: number;
  bossDiscovered: boolean;
  bossActive: boolean;
  chests: MapChestMarker[];
  dropPackExitTileX: number;
  dropPackExitTileY: number;
  exitTileX?: number;
  exitTileY?: number;
}

export type ChestType = "common" | "armory" | "medical" | "reliquary" | "hidden" | "boss";
export type LootRarity = ItemRarity;

export interface LootItem {
  id: string;
  instanceId?: string;
  templateId: string;
  name: string;
  width: number;
  height: number;
  rarity: LootRarity;
  corruption?: number;
  value: number;
  icon: ItemIcon;
  tags: readonly ItemTag[];
  weaponStats?: WeaponStats;
  quantity?: number;
  maxQuantity?: number;
  ammoType?: AmmoType;
  medicalStats?: MedicalStats;
  armorStats?: ItemInstance["armorStats"];
  repairStats?: ItemInstance["repairStats"];
  deployedAmmoValue?: number;
}

export interface MapChestMarker {
  id: string;
  tileX: number;
  tileY: number;
  discovered: boolean;
  opened: boolean;
  type: ChestType;
}

export interface LootUiState {
  open: boolean;
  chestId?: string;
  chestName?: string;
  chestType?: ChestType;
  chestCorruption?: number;
  chestItems: LootItem[];
  chestCells?: ReadonlyMap<string, ChestGridCell>;
  chestPage?: number;
  chestPages?: number;
  revealedItemIds?: readonly string[];
  searchingItemId?: string;
  searchProgress?: number;
  loadout?: LoadoutState;
}

export interface ExtractionPreview {
  mode: ExtractionMode;
  dropsBackpack: boolean;
  retainedItemCount: number;
  droppedItemCount: number;
  retainedValue: number;
  droppedValue: number;
  corruptionBefore: number;
  corruptionAfter: number;
}

export interface ExtractionUiState {
  open: boolean;
  normal?: ExtractionPreview;
  dropPack?: ExtractionPreview;
}

export interface ExtractionOutcomeUi extends ExtractionPreview {
  persisted: boolean;
  totalExtractedValue?: number;
}

export interface ProfileSummaryUi {
  warehouseItemCount: number;
  successfulExtractions: number;
  totalExtractedValue: number;
  status: "new" | "loaded" | "recovered" | "unavailable" | "unsupported";
}

export interface HudState {
  hp: number;
  maxHp: number;
  objective: string;
  roomsExplored: number;
  totalRooms: number;
  bossHp: number;
  bossMaxHp: number;
  bossActive: boolean;
  potions: number;
  corruption: number;
  weaponName: string;
  weaponKind: "melee" | "ranged";
  ammoType?: AmmoType;
  loadedAmmo: number;
  magazineSize: number;
  reserveAmmo: number;
  quickSlots: readonly {
    key: "1" | "2" | "3" | "4";
    label: string;
    kind: "weapon" | "medicine";
    icon?: ItemIcon;
    selected: boolean;
    quantity?: number;
  }[];
  armor?: { current: number; max: number };
  timedAction?: { kind: "reload" | "heal" | "repair"; label: string; progress: number };
  rollReady: boolean;
  interactionPrompt: string;
  chestPreview?: { type: ChestType; lockedCorruption?: number };
  inventoryUsed: number;
  inventoryCapacity: number;
  state: "playing" | "won" | "lost";
}

export type PauseMenuSection = "main" | "settings" | "guide";

export interface PauseMenuState {
  open: boolean;
  section: PauseMenuSection;
}

