import {
  ASSAULT_RIG,
  BASIC_RIG,
  EXPEDITION_BACKPACK,
  autoPlaceItem,
  containerDefinition,
  createEmptyContainer,
  isAmmoType,
  itemCurrentValue,
  listContainerItems,
  mergeAmmoStacks,
  weaponSlotFor,
  type ContainerChoice,
  type ExtractionResult,
  type ItemInstance,
  type StoredContainerSlot,
} from "../domain/loadout";
import { quoteWorkshopRepair } from "../domain/armor";
import { RELIC_STOCK } from "../domain/relicWeapons";

export const PROFILE_SCHEMA_VERSION = 4 as const;
export const MARKET_SELL_RATES = {
  redCargo: 0.35,
  equipment: 0.35,
  supplies: 0.45,
  valuable: 0.55,
} as const;
export const PROFILE_STORAGE_KEY = "ashen-vault.profile";
export const PROFILE_TEMP_KEY = "ashen-vault.profile.pending";
export const PROFILE_CORRUPT_BACKUP_KEY = "ashen-vault.profile.corrupt";

export interface ExtractionRecord {
  id: string;
  extractedAt: number;
  mode: ExtractionResult["mode"];
  retainedItemIds: readonly string[];
  droppedItemIds: readonly string[];
  retainedContainerIds: readonly string[];
  droppedContainerIds: readonly string[];
  retainedValue: number;
  droppedValue: number;
  corruptionBefore: number;
  corruptionAfter: number;
}

export interface PlayerProfile {
  schemaVersion: typeof PROFILE_SCHEMA_VERSION;
  revision: number;
  successfulExtractions: number;
  totalExtractedValue: number;
  credits: number;
  processedExtractionIds: readonly string[];
  processedTransactionIds: readonly string[];
  preparedItemIds: readonly string[];
  warehouse: readonly ItemInstance[];
  containerChoice?: ContainerChoice;
  ownedRigIds: readonly string[];
  ownedBackpackIds: readonly string[];
  activeRun?: ActiveRunRecord;
  lastExtraction?: ExtractionRecord;
}

export interface ActiveRunRecord {
  id: string;
  startedAt: number;
  deployedItems: readonly ItemInstance[];
  containerChoice?: ContainerChoice;
  paidRigId?: string;
  paidBackpackId?: string;
}

export interface MarketCatalogItem {
  sku: string;
  price: number;
  item: Omit<ItemInstance, "id">;
}

export const MARKET_CATALOG: readonly MarketCatalogItem[] = [
  { sku: "service_pistol", price: 95, item: { definitionId: "service_pistol", name: "制式手枪", width: 1, height: 2, tags: ["weapon", "valuable"], value: 95, corruption: 0, rarity: "common", icon: "pistol", weaponStats: { kind: "ranged", damage: 20, attackIntervalMs: 320, critChance: 0, range: 720, magazineSize: 12, loadedAmmo: 0, reloadMs: 1200, ammoType: "light" } } },
  { sku: "semi_rifle", price: 220, item: { definitionId: "semi_rifle", name: "半自动步枪", width: 1, height: 3, tags: ["weapon", "valuable"], value: 220, corruption: 0, rarity: "common", icon: "rifle", weaponStats: { kind: "ranged", damage: 28, attackIntervalMs: 220, critChance: 0, range: 900, magazineSize: 15, loadedAmmo: 0, reloadMs: 1800, ammoType: "rifle" } } },
  { sku: "light_ammo", price: 24, item: { definitionId: "light_ammo", name: "轻型弹药", width: 1, height: 1, tags: ["ammo"], value: 36, corruption: 0, rarity: "common", icon: "ammo", quantity: 60, maxQuantity: 60, ammoType: "light" } },
  { sku: "rifle_ammo", price: 36, item: { definitionId: "rifle_ammo", name: "步枪弹药", width: 1, height: 2, tags: ["ammo"], value: 54, corruption: 0, rarity: "common", icon: "ammo", quantity: 60, maxQuantity: 60, ammoType: "rifle" } },
  { sku: "field_bandage", price: 14, item: { definitionId: "field_bandage", name: "战地绷带", width: 1, height: 1, tags: ["medicine"], value: 16, corruption: 0, rarity: "common", icon: "pouch", medicalStats: { healAmount: 25, useTimeMs: 900 } } },
  { sku: "field_medkit", price: 32, item: { definitionId: "field_medkit", name: "野战医疗包", width: 1, height: 2, tags: ["medicine"], value: 38, corruption: 0, rarity: "common", icon: "medkit", medicalStats: { healAmount: 50, useTimeMs: 1800 } } },
  { sku: "scout_armor", price: 58, item: { definitionId: "scout_armor", name: "巡行软甲", width: 2, height: 2, tags: ["armor"], value: 58, corruption: 0, icon: "armor", armorStats: { tier: 1, currentDurability: 50, maxDurability: 50, damageReduction: 0.30 } } },
  { sku: "forge_armor", price: 125, item: { definitionId: "forge_armor", name: "余烬板甲", width: 2, height: 2, tags: ["armor"], value: 125, corruption: 0, rarity: "magic", icon: "armor", armorStats: { tier: 2, currentDurability: 70, maxDurability: 70, damageReduction: 0.42 } } },
  { sku: "warden_armor", price: 210, item: { definitionId: "warden_armor", name: "守门重甲", width: 2, height: 3, tags: ["armor"], value: 210, corruption: 0, rarity: "rare", icon: "armor", armorStats: { tier: 3, currentDurability: 90, maxDurability: 90, damageReduction: 0.55 } } },
  { sku: "patch_kit", price: 12, item: { definitionId: "patch_kit", name: "简易甲修", width: 1, height: 1, tags: ["tool", "tactical"], value: 12, corruption: 0, icon: "repair", repairStats: { restoreAmount: 15, maxDurabilityLoss: 5, useTimeMs: 1400 } } },
  { sku: "forge_kit", price: 42, item: { definitionId: "forge_kit", name: "高级甲修", width: 1, height: 2, tags: ["tool", "tactical"], value: 42, corruption: 0, rarity: "magic", icon: "repair", repairStats: { restoreAmount: 75, maxDurabilityLoss: 15, useTimeMs: 2600 } } },
  ...RELIC_STOCK,
];

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type ProfileLoadStatus = "new" | "loaded" | "recovered" | "unavailable" | "unsupported";

export interface ProfileLoadResult {
  profile: PlayerProfile;
  status: ProfileLoadStatus;
}

export type ProfileWriteResult =
  | { ok: true; profile: PlayerProfile; loadStatus: ProfileLoadStatus }
  | { ok: false; error: "storage_unavailable" | "unsupported_version" | "run_mismatch" };

export type WarehouseSaleResult =
  | { ok: true; profile: PlayerProfile; payout: number; item: ItemInstance; loadStatus?: ProfileLoadStatus }
  | { ok: false; error: "item_not_found" | "storage_unavailable" | "unsupported_version" };

export type ProfileTransactionResult =
  | { ok: true; profile: PlayerProfile; item?: ItemInstance; loadStatus: ProfileLoadStatus }
  | { ok: false; error: "item_not_found" | "insufficient_credits" | "active_run_exists" | "invalid_selection" | "container_locked" | "storage_unavailable" | "unsupported_version" };

type ParseResult =
  | { ok: true; profile: PlayerProfile }
  | { ok: false; error: "invalid" | "unsupported" };

const ITEM_TAGS = new Set([
  "weapon",
  "ammo",
  "medicine",
  "tactical",
  "tool",
  "armor",
  "valuable",
  "red_cargo",
]);
const ITEM_RARITIES = new Set(["common", "magic", "rare", "red"]);
const ITEM_ICONS = new Set(["gem", "pouch", "ring", "blade", "scroll", "helm", "axe", "armor", "repair", "relic", "pistol", "rifle", "ammo", "medkit", "ember-projector", "arc-projector", "fuel", "arc-cell", "crystal-staff", "crystal-shot", "crystal-saw"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isWeaponStats(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.damage === "number"
    && Number.isFinite(value.damage)
    && value.damage > 0
    && typeof value.attackIntervalMs === "number"
    && Number.isFinite(value.attackIntervalMs)
    && value.attackIntervalMs > 0
    && typeof value.critChance === "number"
    && Number.isFinite(value.critChance)
    && value.critChance >= 0
    && value.critChance <= 1
    && (value.kind === undefined || value.kind === "melee" || value.kind === "ranged")
    && (value.range === undefined || isFiniteNonNegative(value.range))
    && (value.magazineSize === undefined || (Number.isInteger(value.magazineSize) && Number(value.magazineSize) > 0))
    && (value.loadedAmmo === undefined || (Number.isInteger(value.loadedAmmo) && Number(value.loadedAmmo) >= 0 && Number(value.loadedAmmo) <= Number(value.magazineSize)))
    && (value.reloadMs === undefined || (isFiniteNonNegative(value.reloadMs) && Number(value.reloadMs) > 0))
    && (value.ammoType === undefined || isAmmoType(value.ammoType))
  );
}

function isMedicalStats(value: unknown): boolean {
  return isRecord(value)
    && isFiniteNonNegative(value.healAmount) && Number(value.healAmount) > 0
    && isFiniteNonNegative(value.useTimeMs) && Number(value.useTimeMs) > 0;
}

function isArmorStats(value: unknown): boolean {
  return isRecord(value)
    && (value.tier === 1 || value.tier === 2 || value.tier === 3)
    && Number.isSafeInteger(value.maxDurability) && Number(value.maxDurability) > 0
    && Number.isSafeInteger(value.currentDurability) && Number(value.currentDurability) >= 0
    && Number(value.currentDurability) <= Number(value.maxDurability)
    && isFiniteNonNegative(value.damageReduction) && Number(value.damageReduction) <= 1;
}

function isRepairStats(value: unknown): boolean {
  return isRecord(value)
    && Number.isSafeInteger(value.restoreAmount) && Number(value.restoreAmount) > 0
    && Number.isSafeInteger(value.maxDurabilityLoss) && Number(value.maxDurabilityLoss) >= 0
    && isFiniteNonNegative(value.useTimeMs) && Number(value.useTimeMs) > 0;
}

function isItem(value: unknown): value is ItemInstance {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.definitionId === "string" &&
    typeof value.name === "string" &&
    Number.isInteger(value.width) &&
    Number(value.width) > 0 &&
    Number.isInteger(value.height) &&
    Number(value.height) > 0 &&
    Array.isArray(value.tags) &&
    value.tags.every((tag) => typeof tag === "string" && ITEM_TAGS.has(tag)) &&
    isFiniteNonNegative(value.value) &&
    isFiniteNonNegative(value.corruption) &&
    (value.rarity === undefined || (typeof value.rarity === "string" && ITEM_RARITIES.has(value.rarity))) &&
    (value.icon === undefined || (typeof value.icon === "string" && ITEM_ICONS.has(value.icon))) &&
    (value.weaponStats === undefined || isWeaponStats(value.weaponStats)) &&
    (value.quantity === undefined || (Number.isInteger(value.quantity) && Number(value.quantity) >= 1 && Number(value.quantity) <= 60)) &&
    (value.maxQuantity === undefined || value.maxQuantity === 60) &&
    (value.ammoType === undefined || isAmmoType(value.ammoType)) &&
    (value.medicalStats === undefined || isMedicalStats(value.medicalStats)) &&
    (value.armorStats === undefined || (value.tags.includes("armor") && isArmorStats(value.armorStats))) &&
    (value.repairStats === undefined || isRepairStats(value.repairStats))
  );
}

function isExtractionRecord(value: unknown): value is ExtractionRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    isFiniteNonNegative(value.extractedAt) &&
    (value.mode === "normal" || value.mode === "drop_pack") &&
    isStringArray(value.retainedItemIds) &&
    isStringArray(value.droppedItemIds) &&
    isStringArray(value.retainedContainerIds) &&
    isStringArray(value.droppedContainerIds) &&
    isFiniteNonNegative(value.retainedValue) &&
    isFiniteNonNegative(value.droppedValue) &&
    isFiniteNonNegative(value.corruptionBefore) &&
    isFiniteNonNegative(value.corruptionAfter)
  );
}

function isContainerChoice(value: unknown): value is ContainerChoice {
  return isRecord(value) && typeof value.rig === "string" && (value.backpack === null || typeof value.backpack === "string");
}

function isActiveRun(value: unknown): value is ActiveRunRecord {
  return isRecord(value)
    && typeof value.id === "string"
    && isFiniteNonNegative(value.startedAt)
    && Array.isArray(value.deployedItems)
    && value.deployedItems.every(isItem)
    && (value.containerChoice === undefined || isContainerChoice(value.containerChoice))
    && (value.paidRigId === undefined || (typeof value.paidRigId === "string"
      && isContainerChoice(value.containerChoice) && value.paidRigId === value.containerChoice.rig))
    && (value.paidBackpackId === undefined || (typeof value.paidBackpackId === "string"
      && isContainerChoice(value.containerChoice) && value.paidBackpackId === value.containerChoice.backpack));
}

export function createDefaultProfile(): PlayerProfile {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    revision: 0,
    successfulExtractions: 0,
    totalExtractedValue: 0,
    credits: 2_000,
    processedExtractionIds: [],
    processedTransactionIds: [],
    preparedItemIds: [],
    warehouse: [],
    ownedRigIds: [],
    ownedBackpackIds: [],
  };
}

function migrateContainerOwnership(profile: PlayerProfile, unlockedContainerIds?: readonly string[]) {
  const previousDefaults = { rig: ASSAULT_RIG.id, backpack: EXPEDITION_BACKPACK.id };
  const containerChoice = profile.containerChoice ?? previousDefaults;
  const rig = containerDefinition("rig", containerChoice.rig);
  const backpack = containerDefinition("backpack", containerChoice.backpack);
  const ownedRigIds = new Set(rig.purchasePrice ? [rig.id] : []);
  const ownedBackpackIds = new Set(profile.ownedBackpackIds ?? unlockedContainerIds);
  const formerlyFreeBackpacks = ["backpack_trail", "backpack_light", "backpack_transport", EXPEDITION_BACKPACK.id];
  if (backpack && (formerlyFreeBackpacks.includes(backpack.id) || (!profile.ownedBackpackIds && backpack.id === "backpack_mountain"))) {
    ownedBackpackIds.add(backpack.id);
  }
  let activeRun = profile.activeRun;
  if (activeRun) {
    const runChoice = activeRun.containerChoice ?? previousDefaults;
    const runRig = containerDefinition("rig", runChoice.rig);
    const runBackpack = containerDefinition("backpack", runChoice.backpack);
    const paidRigId = runRig.purchasePrice ? runRig.id : undefined;
    const paidBackpackId = activeRun.paidBackpackId ?? (runBackpack &&
      (formerlyFreeBackpacks.includes(runBackpack.id) || ownedBackpackIds.has(runBackpack.id)) ? runBackpack.id : undefined);
    if (paidRigId) ownedRigIds.delete(paidRigId);
    if (paidBackpackId) ownedBackpackIds.delete(paidBackpackId);
    activeRun = { ...activeRun, containerChoice: runChoice, paidRigId, paidBackpackId };
  }
  const selectedBackpackId = backpack && (ownedBackpackIds.has(backpack.id) || activeRun?.paidBackpackId === backpack.id)
    ? backpack.id : null;
  return { containerChoice: { rig: rig.id, backpack: selectedBackpackId }, activeRun,
    ownedRigIds: [...ownedRigIds], ownedBackpackIds: [...ownedBackpackIds] };
}

function parseProfile(raw: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, error: "invalid" };
  }
  if (!isRecord(value)) return { ok: false, error: "invalid" };
  if (
    Number.isInteger(value.schemaVersion) &&
    Number(value.schemaVersion) > PROFILE_SCHEMA_VERSION
  ) {
    return { ok: false, error: "unsupported" };
  }
  if (value.schemaVersion !== 1 && value.schemaVersion !== 2 && value.schemaVersion !== 3 && value.schemaVersion !== PROFILE_SCHEMA_VERSION) {
    return { ok: false, error: "invalid" };
  }
  const processedExtractionIds = value.processedExtractionIds ?? [];
  const processedTransactionIds = value.schemaVersion >= 3 ? value.processedTransactionIds ?? [] : [];
  const preparedItemIds = value.schemaVersion >= 3 ? value.preparedItemIds ?? [] : [];
  const credits = value.schemaVersion === 1 ? 100 : value.credits;
  if (
    !Number.isInteger(value.revision) ||
    Number(value.revision) < 0 ||
    !Number.isInteger(value.successfulExtractions) ||
    Number(value.successfulExtractions) < 0 ||
    !isFiniteNonNegative(value.totalExtractedValue) ||
    !isFiniteNonNegative(credits) ||
    !isStringArray(processedExtractionIds) ||
    !isStringArray(processedTransactionIds) ||
    !isStringArray(preparedItemIds) ||
    !Array.isArray(value.warehouse) ||
    !value.warehouse.every(isItem) ||
    (value.containerChoice !== undefined && !isContainerChoice(value.containerChoice)) ||
    ((value.ownedRigIds !== undefined || value.schemaVersion === PROFILE_SCHEMA_VERSION) && !isStringArray(value.ownedRigIds)) ||
    ((value.ownedBackpackIds !== undefined || value.schemaVersion === PROFILE_SCHEMA_VERSION) && !isStringArray(value.ownedBackpackIds)) ||
    (value.unlockedContainerIds !== undefined && !isStringArray(value.unlockedContainerIds)) ||
    (value.activeRun !== undefined && !isActiveRun(value.activeRun)) ||
    (value.lastExtraction !== undefined && !isExtractionRecord(value.lastExtraction))
  ) {
    return { ok: false, error: "invalid" };
  }
  const { unlockedContainerIds, ...profile } = value as unknown as PlayerProfile & { unlockedContainerIds?: string[] };
  return {
    ok: true,
    profile: {
      ...profile,
      ...(value.schemaVersion < PROFILE_SCHEMA_VERSION ? migrateContainerOwnership(profile, unlockedContainerIds) : {}),
      schemaVersion: PROFILE_SCHEMA_VERSION,
      credits,
      processedExtractionIds,
      processedTransactionIds,
      preparedItemIds,
    },
  };
}

export function loadProfile(storage: StorageAdapter): ProfileLoadResult {
  let currentRaw: string | null;
  let pendingRaw: string | null;
  try {
    currentRaw = storage.getItem(PROFILE_STORAGE_KEY);
    pendingRaw = storage.getItem(PROFILE_TEMP_KEY);
  } catch {
    return { profile: createDefaultProfile(), status: "unavailable" };
  }

  if (currentRaw === null && pendingRaw === null) {
    return { profile: createDefaultProfile(), status: "new" };
  }

  const current = currentRaw === null ? undefined : parseProfile(currentRaw);
  const pending = pendingRaw === null ? undefined : parseProfile(pendingRaw);
  if (current && !current.ok && current.error === "unsupported") {
    return { profile: createDefaultProfile(), status: "unsupported" };
  }
  if (pending && !pending.ok && pending.error === "unsupported") {
    return { profile: createDefaultProfile(), status: "unsupported" };
  }
  if (current?.ok) {
    if (pending?.ok && pending.profile.revision > current.profile.revision) {
      try {
        storage.setItem(PROFILE_STORAGE_KEY, pendingRaw!);
        storage.removeItem(PROFILE_TEMP_KEY);
      } catch {
        // A valid in-memory recovery is still useful when storage is read-only.
      }
      return { profile: pending.profile, status: "recovered" };
    }
    if (pendingRaw !== null) {
      try {
        storage.removeItem(PROFILE_TEMP_KEY);
      } catch {
        // A stale pending write is harmless if it cannot be removed.
      }
    }
    return { profile: current.profile, status: "loaded" };
  }

  if (pending?.ok) {
    try {
      storage.setItem(PROFILE_STORAGE_KEY, pendingRaw!);
      storage.removeItem(PROFILE_TEMP_KEY);
    } catch {
      // A valid in-memory recovery is still useful when storage is read-only.
    }
    return { profile: pending.profile, status: "recovered" };
  }
  if (currentRaw !== null) {
    try {
      storage.setItem(PROFILE_CORRUPT_BACKUP_KEY, currentRaw);
    } catch {
      // Preserve gameplay even when backup storage is unavailable.
    }
  }
  return { profile: createDefaultProfile(), status: "recovered" };
}

export function saveProfile(storage: StorageAdapter, profile: PlayerProfile): boolean {
  const serialized = JSON.stringify(profile);
  try {
    storage.setItem(PROFILE_TEMP_KEY, serialized);
    storage.setItem(PROFILE_STORAGE_KEY, serialized);
    storage.removeItem(PROFILE_TEMP_KEY);
    return true;
  } catch {
    return false;
  }
}

function cloneItem(item: ItemInstance): ItemInstance {
  return {
    ...item,
    deployedAmmoValue: undefined,
    tags: [...item.tags],
    weaponStats: item.weaponStats ? { ...item.weaponStats } : undefined,
    medicalStats: item.medicalStats ? { ...item.medicalStats } : undefined,
    armorStats: item.armorStats ? { ...item.armorStats } : undefined,
    repairStats: item.repairStats ? { ...item.repairStats } : undefined,
  };
}

function insertWarehouseItem(warehouse: ItemInstance[], item: ItemInstance, prepared: readonly string[]): void {
  const existing = warehouse.findIndex((candidate) => candidate.id === item.id);
  if (existing >= 0) {
    warehouse[existing] = cloneItem(item);
    return;
  }
  let remainder: ItemInstance | undefined = cloneItem(item);
  for (let index = 0; index < warehouse.length && remainder; index += 1) {
    if (prepared.includes(warehouse[index].id)) continue;
    const merged = mergeAmmoStacks(warehouse[index], remainder);
    if (!merged) continue;
    warehouse[index] = merged.stack;
    remainder = merged.remainder;
  }
  if (remainder) warehouse.push(remainder);
}

export function applyExtraction(
  profile: PlayerProfile,
  extraction: ExtractionResult,
  extractedAt: number,
  recordId: string,
): PlayerProfile {
  if (profile.processedExtractionIds.includes(recordId)) return profile;
  const retainedItems = [
    ...(extraction.retained.weapon ? [extraction.retained.weapon] : []),
    ...(extraction.retained.rangedWeapon ? [extraction.retained.rangedWeapon] : []),
    ...(extraction.retained.armor ? [extraction.retained.armor] : []),
    ...listContainerItems(extraction.retained.rig),
    ...(extraction.retained.backpack ? listContainerItems(extraction.retained.backpack) : []),
  ];
  const droppedItems = extraction.droppedBackpack
    ? listContainerItems(extraction.droppedBackpack)
    : [];
  const storableRetainedItems = retainedItems.filter((item) => item.value > 0);
  const meaningfulDroppedItems = droppedItems.filter((item) => item.value > 0);
  const deployedIds = new Set(profile.activeRun?.deployedItems.map((item) => item.id) ?? []);
  const warehouse = profile.warehouse.map(cloneItem);
  storableRetainedItems.forEach((item) => insertWarehouseItem(warehouse, item, profile.preparedItemIds));
  const retainedValue = storableRetainedItems.reduce((total, item) => {
    if (item.deployedAmmoValue !== undefined && item.quantity !== undefined && item.maxQuantity) {
      return total + Math.max(0, Math.round(item.value * item.quantity / item.maxQuantity - item.deployedAmmoValue));
    }
    return total + (deployedIds.has(item.id) ? 0 : itemCurrentValue(item));
  }, 0);
  const droppedValue = meaningfulDroppedItems.reduce((total, item) => total + itemCurrentValue(item), 0);
  const retainedContainerIds = [
    extraction.retained.rig.id,
    ...(extraction.retained.backpack ? [extraction.retained.backpack.id] : []),
  ];
  const droppedContainerIds = extraction.droppedBackpack ? [extraction.droppedBackpack.id] : [];
  const activeRun = profile.activeRun?.id === recordId ? profile.activeRun : undefined;
  const deployedRig = activeRun?.paidRigId;
  const deployedBackpack = activeRun?.paidBackpackId;
  const returnRig = deployedRig !== undefined && extraction.retained.rig.definitionId === deployedRig;
  const returnBackpack = deployedBackpack !== undefined && extraction.mode === "normal"
    && extraction.retained.backpack?.definitionId === deployedBackpack;

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    revision: profile.revision + 1,
    successfulExtractions: profile.successfulExtractions + 1,
    totalExtractedValue: profile.totalExtractedValue + retainedValue,
    credits: profile.credits,
    processedExtractionIds: [...profile.processedExtractionIds, recordId],
    processedTransactionIds: profile.processedTransactionIds,
    preparedItemIds: profile.preparedItemIds.filter((id) => !deployedIds.has(id)),
    warehouse,
    containerChoice: choiceAfterContainerLoss(profile.containerChoice, returnRig ? undefined : deployedRig, returnBackpack ? undefined : deployedBackpack),
    ownedRigIds: returnRig ? [...new Set([...profile.ownedRigIds, deployedRig])] : profile.ownedRigIds,
    ownedBackpackIds: returnBackpack ? [...new Set([...profile.ownedBackpackIds, deployedBackpack])] : profile.ownedBackpackIds,
    activeRun: undefined,
    lastExtraction: {
      id: recordId,
      extractedAt,
      mode: extraction.mode,
      retainedItemIds: storableRetainedItems.map((item) => item.id),
      droppedItemIds: meaningfulDroppedItems.map((item) => item.id),
      retainedContainerIds,
      droppedContainerIds,
      retainedValue,
      droppedValue,
      corruptionBefore: extraction.corruptionBefore,
      corruptionAfter: extraction.corruptionAfter,
    },
  };
}

export function commitExtraction(
  storage: StorageAdapter,
  extraction: ExtractionResult,
  extractedAt: number,
  recordId: string,
): ProfileWriteResult {
  const loaded = loadProfile(storage);
  if (loaded.status === "unsupported") return { ok: false, error: "unsupported_version" };
  if (loaded.status === "unavailable") return { ok: false, error: "storage_unavailable" };
  if (loaded.profile.processedExtractionIds.includes(recordId)) {
    return { ok: true, profile: loaded.profile, loadStatus: loaded.status };
  }
  if (loaded.profile.activeRun && loaded.profile.activeRun.id !== recordId) {
    return { ok: false, error: "run_mismatch" };
  }
  const profile = applyExtraction(loaded.profile, extraction, extractedAt, recordId);
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, loadStatus: loaded.status };
}

export function warehouseSaleValue(item: Pick<ItemInstance, "value" | "tags" | "quantity" | "maxQuantity" | "armorStats">): number {
  const rate = item.tags.includes("red_cargo")
    ? MARKET_SELL_RATES.redCargo
    : item.tags.includes("weapon") || item.tags.includes("armor")
      ? MARKET_SELL_RATES.equipment
      : item.tags.some((tag) => tag === "medicine" || tag === "ammo" || tag === "tactical" || tag === "tool")
        ? MARKET_SELL_RATES.supplies
        : MARKET_SELL_RATES.valuable;
  const armor = item.armorStats;
  const originalMax = armor ? ({ 1: 50, 2: 70, 3: 90 })[armor.tier] : 1;
  const condition = armor ? 0.15 + 0.85 * Math.min(1, armor.currentDurability / originalMax) : 1;
  const currentValue = itemCurrentValue(item) * condition;
  return currentValue <= 0 ? 0 : Math.max(1, Math.floor(currentValue * rate));
}

export function sellWarehouseItem(profile: PlayerProfile, itemId: string): WarehouseSaleResult {
  const item = profile.warehouse.find((candidate) => candidate.id === itemId);
  if (!item) return { ok: false, error: "item_not_found" };
  const payout = warehouseSaleValue(item);
  if (payout <= 0) return { ok: false, error: "item_not_found" };
  return {
    ok: true,
    payout,
    item: cloneItem(item),
    profile: {
      ...profile,
      revision: profile.revision + 1,
      credits: Math.min(999_999_999, profile.credits + payout),
      preparedItemIds: profile.preparedItemIds.filter((id) => id !== itemId),
      warehouse: profile.warehouse.filter((candidate) => candidate.id !== itemId).map(cloneItem),
    },
  };
}

export function commitWarehouseSale(storage: StorageAdapter, itemId: string): WarehouseSaleResult {
  const loaded = loadProfile(storage);
  if (loaded.status === "unsupported") return { ok: false, error: "unsupported_version" };
  if (loaded.status === "unavailable") return { ok: false, error: "storage_unavailable" };
  const sale = sellWarehouseItem(loaded.profile, itemId);
  if (!sale.ok) return sale;
  if (!saveProfile(storage, sale.profile)) return { ok: false, error: "storage_unavailable" };
  return { ...sale, loadStatus: loaded.status };
}

function loadWritableProfile(storage: StorageAdapter): ProfileLoadResult | ProfileTransactionResult {
  const loaded = loadProfile(storage);
  if (loaded.status === "unsupported") return { ok: false, error: "unsupported_version" };
  if (loaded.status === "unavailable") return { ok: false, error: "storage_unavailable" };
  return loaded;
}

export function preparedItems(profile: PlayerProfile): ItemInstance[] {
  const ids = new Set(profile.preparedItemIds);
  return profile.warehouse.filter((item) => ids.has(item.id));
}

export function previewDeployment(items: readonly ItemInstance[], choice?: ContainerChoice) {
  const weapons = items.filter((item) => item.tags.includes("weapon"));
  if (weapons.filter((item) => weaponSlotFor(item) === "melee").length > 1
    || weapons.filter((item) => weaponSlotFor(item) === "ranged").length > 1
    || items.filter((item) => item.armorStats).length > 1) return undefined;
  const rigDefinition = containerDefinition("rig", choice?.rig);
  const backpackDefinition = containerDefinition("backpack", choice?.backpack);
  let rig = createEmptyContainer(rigDefinition, `equipped_${rigDefinition.id}`);
  let backpack = backpackDefinition && createEmptyContainer(backpackDefinition, `equipped_${backpackDefinition.id}`);
  for (const item of items) {
    if (item.tags.includes("weapon") || item.armorStats) continue;
    const rigPlacement = autoPlaceItem(rig, item);
    if (rigPlacement.ok) {
      rig = rigPlacement.value;
      continue;
    }
    if (!backpack) return undefined;
    const backpackPlacement = autoPlaceItem(backpack, item);
    if (!backpackPlacement.ok) return undefined;
    backpack = backpackPlacement.value;
  }
  return { rig, backpack };
}

export function commitContainerChoice(storage: StorageAdapter, kind: StoredContainerSlot, id: string | null, purchase = false): ProfileTransactionResult {
  const loaded = loadWritableProfile(storage);
  if ("ok" in loaded) return loaded;
  if (loaded.profile.activeRun) return { ok: false, error: "active_run_exists" };
  const definition = containerDefinition(kind, id);
  if (definition?.id !== (id ?? undefined)) return { ok: false, error: "invalid_selection" };
  const ownership = kind === "rig" ? "ownedRigIds" : "ownedBackpackIds";
  const owned = loaded.profile[ownership];
  const price = id && !owned.includes(id) ? definition?.purchasePrice ?? 0 : 0;
  if (price > 0 && !purchase) return { ok: false, error: "container_locked" };
  if (loaded.profile.credits < price) return { ok: false, error: "insufficient_credits" };
  const choice: ContainerChoice = {
    rig: BASIC_RIG.id,
    backpack: null,
    ...loaded.profile.containerChoice,
    [kind]: id,
  };
  if (!previewDeployment(preparedItems(loaded.profile), choice)) return { ok: false, error: "invalid_selection" };
  const profile = {
    ...loaded.profile,
    revision: loaded.profile.revision + 1,
    containerChoice: choice,
    credits: loaded.profile.credits - price,
    [ownership]: id && price > 0 ? [...owned, id] : owned,
  };
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, loadStatus: loaded.status };
}

export function commitPreparedToggle(storage: StorageAdapter, itemId: string, options?: { fitForDeployment: true }): ProfileTransactionResult {
  const loaded = loadWritableProfile(storage);
  if ("ok" in loaded) return loaded;
  const item = loaded.profile.warehouse.find((candidate) => candidate.id === itemId);
  if (!item) return { ok: false, error: "item_not_found" };
  const current = preparedItems(loaded.profile);
  const selected = loaded.profile.preparedItemIds.includes(itemId);
  const conflicts = selected ? [] : current.filter((candidate) =>
    (item.armorStats && candidate.armorStats) || (item.tags.includes("weapon")
      && candidate.tags.includes("weapon") && weaponSlotFor(candidate) === weaponSlotFor(item)));
  if (!options && conflicts.length > 0) return { ok: false, error: "invalid_selection" };
  const removed = new Set(selected ? [itemId] : conflicts.map((candidate) => candidate.id));
  const nextIds = loaded.profile.preparedItemIds.filter((id) => !removed.has(id));
  if (!selected) nextIds.push(itemId);
  const profile: PlayerProfile = {
    ...loaded.profile,
    revision: loaded.profile.revision + 1,
    preparedItemIds: nextIds,
  };
  if (options && !selected && !previewDeployment(preparedItems(profile), profile.containerChoice)) return { ok: false, error: "invalid_selection" };
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, item: cloneItem(item), loadStatus: loaded.status };
}

export function commitRunStart(storage: StorageAdapter, runId: string, startedAt: number): ProfileTransactionResult {
  const loaded = loadWritableProfile(storage);
  if ("ok" in loaded) return loaded;
  if (loaded.profile.activeRun) return { ok: false, error: "active_run_exists" };
  const selectedIds = new Set(loaded.profile.preparedItemIds);
  const deployedItems = preparedItems(loaded.profile).map(cloneItem);
  const choice = loaded.profile.containerChoice;
  const rig = containerDefinition("rig", choice?.rig);
  const backpack = containerDefinition("backpack", choice?.backpack);
  const paidRigId = rig.purchasePrice ? rig.id : undefined;
  const paidBackpackId = backpack?.purchasePrice ? backpack.id : undefined;
  if ((paidRigId && !loaded.profile.ownedRigIds.includes(paidRigId))
    || (paidBackpackId && !loaded.profile.ownedBackpackIds.includes(paidBackpackId))) return { ok: false, error: "container_locked" };
  if (deployedItems.length !== selectedIds.size || !previewDeployment(deployedItems, choice)) {
    return { ok: false, error: "invalid_selection" };
  }
  const profile: PlayerProfile = {
    ...loaded.profile,
    revision: loaded.profile.revision + 1,
    preparedItemIds: [],
    warehouse: loaded.profile.warehouse.filter((item) => !selectedIds.has(item.id)).map(cloneItem),
    ownedRigIds: loaded.profile.ownedRigIds.filter((id) => id !== paidRigId),
    ownedBackpackIds: loaded.profile.ownedBackpackIds.filter((id) => id !== paidBackpackId),
    activeRun: { id: runId, startedAt, deployedItems, containerChoice: choice, paidRigId, paidBackpackId },
  };
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, loadStatus: loaded.status };
}

function choiceAfterContainerLoss(choice: ContainerChoice | undefined, lostRigId?: string, lostBackpackId?: string): ContainerChoice | undefined {
  return choice && {
    rig: lostRigId === choice.rig ? BASIC_RIG.id : choice.rig,
    backpack: lostBackpackId === choice.backpack ? null : choice.backpack,
  };
}

export function commitRunLoss(storage: StorageAdapter, runId: string): ProfileTransactionResult {
  const loaded = loadWritableProfile(storage);
  if ("ok" in loaded) return loaded;
  if (!loaded.profile.activeRun || loaded.profile.activeRun.id !== runId) {
    return { ok: false, error: "invalid_selection" };
  }
  const profile: PlayerProfile = {
    ...loaded.profile,
    revision: loaded.profile.revision + 1,
    containerChoice: choiceAfterContainerLoss(loaded.profile.containerChoice, loaded.profile.activeRun.paidRigId, loaded.profile.activeRun.paidBackpackId),
    activeRun: undefined,
  };
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, loadStatus: loaded.status };
}

export function commitMarketPurchase(
  storage: StorageAdapter,
  sku: MarketCatalogItem["sku"],
  transactionId: string,
): ProfileTransactionResult {
  const loaded = loadWritableProfile(storage);
  if ("ok" in loaded) return loaded;
  if (loaded.profile.processedTransactionIds.includes(transactionId)) {
    return { ok: true, profile: loaded.profile, loadStatus: loaded.status };
  }
  const product = MARKET_CATALOG.find((entry) => entry.sku === sku);
  if (!product) return { ok: false, error: "item_not_found" };
  if (loaded.profile.credits < product.price) return { ok: false, error: "insufficient_credits" };
  const item = cloneItem({ ...product.item, id: `purchase:${transactionId}:${sku}` });
  const warehouse = loaded.profile.warehouse.map(cloneItem);
  insertWarehouseItem(warehouse, item, loaded.profile.preparedItemIds);
  const profile: PlayerProfile = {
    ...loaded.profile,
    revision: loaded.profile.revision + 1,
    credits: loaded.profile.credits - product.price,
    processedTransactionIds: [...loaded.profile.processedTransactionIds, transactionId],
    warehouse,
  };
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, item, loadStatus: loaded.status };
}

export function commitWarehouseArmorRepair(storage: StorageAdapter, itemId: string): ProfileTransactionResult {
  const loaded = loadWritableProfile(storage);
  if ("ok" in loaded) return loaded;
  const item = loaded.profile.warehouse.find((entry) => entry.id === itemId);
  if (!item) return { ok: false, error: "item_not_found" };
  const quote = item.armorStats && quoteWorkshopRepair(item.armorStats);
  if (!quote) return { ok: false, error: "invalid_selection" };
  if (loaded.profile.credits < quote.price) return { ok: false, error: "insufficient_credits" };
  const repaired = { ...item, armorStats: quote.armor };
  const profile: PlayerProfile = {
    ...loaded.profile,
    revision: loaded.profile.revision + 1,
    credits: loaded.profile.credits - quote.price,
    warehouse: loaded.profile.warehouse.map((entry) => entry.id === itemId ? repaired : entry),
  };
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, item: repaired, loadStatus: loaded.status };
}

export function commitWarehouseAmmoMerge(storage: StorageAdapter, itemId: string): ProfileTransactionResult {
  const loaded = loadWritableProfile(storage);
  if ("ok" in loaded) return loaded;
  const item = loaded.profile.warehouse.find((entry) => entry.id === itemId);
  if (!item?.ammoType) return { ok: false, error: "item_not_found" };
  const prepared = new Set(loaded.profile.preparedItemIds);
  let stack = item;
  const warehouse = loaded.profile.warehouse.flatMap((entry) => {
    if (prepared.has(entry.id) !== prepared.has(itemId)) return [entry];
    const merged = mergeAmmoStacks(stack, entry);
    if (!merged) return [entry];
    stack = merged.stack;
    return merged.remainder ? [merged.remainder] : [];
  });
  if (stack === item) return { ok: false, error: "invalid_selection" };
  const remainingIds = new Set(warehouse.map((entry) => entry.id));
  const profile: PlayerProfile = {
    ...loaded.profile,
    revision: loaded.profile.revision + 1,
    warehouse: warehouse.map((entry) => entry.id === itemId ? stack : entry),
    preparedItemIds: loaded.profile.preparedItemIds.filter((id) => remainingIds.has(id)),
  };
  if (!saveProfile(storage, profile)) return { ok: false, error: "storage_unavailable" };
  return { ok: true, profile, item: stack, loadStatus: loaded.status };
}
