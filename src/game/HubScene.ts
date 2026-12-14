import Phaser from "phaser";
import { configureInterface } from "./Display";
import { uses3D, set3D } from "./VaultView";
import { addInventoryIcon, inventoryIcon } from "./InventoryArtwork";
import { VAULT_ART } from "./VaultArtwork";
import { quoteWorkshopRepair } from "../domain/armor";
import { formatAmmo } from "../domain/relicWeapons";
import { CONTAINER_OPTIONS, containerCapacity, containerDefinition, containerUsedCells, createEmptyContainer,
  itemCurrentValue, pocketLayoutBounds, weaponDamagePerSecond, weaponSlotFor, type ItemInstance, type ItemRarity, type StoredContainerSlot } from "../domain/loadout";
import {
  MARKET_CATALOG,
  commitContainerChoice,
  commitMarketPurchase,
  commitPreparedToggle,
  commitRunLoss,
  commitRunStart,
  commitWarehouseArmorRepair,
  commitWarehouseAmmoMerge,
  commitWarehouseSale,
  createDefaultProfile,
  loadProfile,
  preparedItems,
  previewDeployment,
  warehouseSaleValue,
  type PlayerProfile,
  type MarketCatalogItem,
  type ProfileLoadStatus,
} from "../profile/profileStore";
import { describeItem } from "./itemPresentation";
import { formatCorruption } from "./Corruption";
import { preparationCatalog, preparationQuantity, type PreparationGroup } from "./PreparationCatalog";
import { drawPreparationHunter } from "./PreparationHunter";

type HubView = "home" | "warehouse" | "market" | "preparation";
const VIEW_LABELS = { home: "灰烬前厅", warehouse: "仓库", market: "灰市交易行", preparation: "战前配装" };
const MARKET_CATEGORIES = [
  { label: "武器", matches: (item: MarketCatalogItem["item"]) => item.tags.includes("weapon") },
  { label: "弹药", matches: (item: MarketCatalogItem["item"]) => item.tags.includes("ammo") },
  { label: "护具", matches: (item: MarketCatalogItem["item"]) => Boolean(item.armorStats) },
  { label: "医疗", matches: (item: MarketCatalogItem["item"]) => item.tags.includes("medicine") },
  { label: "甲修", matches: (item: MarketCatalogItem["item"]) => Boolean(item.repairStats) },
] as const;
const PREPARATION_FILTERS = ["全部", "武器", "弹药", "护具", "医疗", "甲修", "其他", "已选"] as const;
type PreparationFilter = typeof PREPARATION_FILTERS[number];
type PreparationWeaponSlot = ReturnType<typeof weaponSlotFor>;
const BASIC_SWORD = { definitionId: "starter_sword", name: "铁誓长剑", icon: "blade" } as const;

const FONT = "Microsoft YaHei, PingFang SC, sans-serif";
const MONO = "Consolas, Microsoft YaHei, monospace";

export class HubScene extends Phaser.Scene {
  private graphics!: Phaser.GameObjects.Graphics;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private profile: PlayerProfile = createDefaultProfile();
  private profileStatus: ProfileLoadStatus = "new";
  private view: HubView = "home";
  private selectedItemId?: string;
  private selectedSku: MarketCatalogItem["sku"] = MARKET_CATALOG[0].sku;
  private marketCategory = 0;
  private warehousePage = 0;
  private preparationFilter: PreparationFilter = "全部";
  private preparationPage = 0;
  private preparationSelection?: string;
  private preparationWeaponSlot?: PreparationWeaponSlot;
  private preparationContainer?: StoredContainerSlot;
  private confirmingSaleId?: string;
  private notice = "";

  constructor() {
    super("HubScene");
  }

  create(): void {
    configureInterface(this);
    this.view = "home";
    this.registry.set("appMode", "hub");
    this.registry.set("lootPanelOpen", false);
    this.registry.set("itemDetailOpen", false);
    this.registry.remove("mapState");
    this.graphics = this.add.graphics();
    this.reloadProfile();
    if (this.profile.activeRun) {
      const abandoned = commitRunLoss(window.localStorage, this.profile.activeRun.id);
      if (abandoned.ok) {
        this.profile = abandoned.profile;
        this.profileStatus = abandoned.loadStatus;
        this.notice = "上次行动未完成，已部署装备与补给已经遗失。";
      }
    }
    this.input.keyboard?.on("keydown", this.handleKeyDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off("keydown", this.handleKeyDown, this);
      this.clearObjects();
    });
    this.render();
    this.game.events.emit("hud:banner", "灰烬前厅。按 Enter 打开战前配装，数字 1 到 4 切换区域。");
  }

  private reloadProfile(): void {
    try {
      const loaded = loadProfile(window.localStorage);
      this.profile = loaded.profile;
      this.profileStatus = loaded.status;
    } catch {
      this.profile = createDefaultProfile();
      this.profileStatus = "unavailable";
    }
    if (this.selectedItemId && !this.profile.warehouse.some((item) => item.id === this.selectedItemId)) {
      this.selectedItemId = undefined;
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.repeat) return;
    if (event.code === "Digit1" || event.code === "Numpad1") this.openView("home");
    else if (event.code === "Digit2" || event.code === "Numpad2") this.openView("warehouse");
    else if (event.code === "Digit3" || event.code === "Numpad3") this.openView("market");
    else if (event.code === "Digit4" || event.code === "Numpad4") this.openView("preparation");
    else if (event.code === "Escape" && this.view === "preparation" && this.preparationContainer) this.chooseContainer();
    else if (event.code === "Escape" && this.view !== "home") this.openView("home");
    else if (event.code === "Enter" && this.view === "home") this.openView("preparation");
    else if (event.code === "Enter" && this.view === "preparation") this.startExploration();
  }

  private openView(view: HubView): void {
    this.view = view;
    this.preparationContainer = undefined;
    this.confirmingSaleId = undefined;
    this.notice = "";
    this.reloadProfile();
    if (!this.selectedItemId) this.selectedItemId = this.profile.warehouse[0]?.id;
    this.render();
    this.game.events.emit("hud:banner", VIEW_LABELS[view]);
  }

  private startExploration(): void {
    const runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const result = commitRunStart(window.localStorage, runId, Date.now());
    if (!result.ok) {
      this.notice = result.error === "invalid_selection"
        ? "整备物资无法全部放入胸挂和背包，请减少携带物品。"
        : result.error === "container_locked"
          ? "当前选定的胸挂或背包未持有，请调整整备装备。"
        : result.error === "active_run_exists"
          ? "已有一场未结算的行动，请重新进入前厅。"
          : "存档不可用，无法安全开始行动。";
      this.render();
      return;
    }
    this.profile = result.profile;
    this.registry.set("appMode", "run");
    this.scene.start("GameScene", { runId });
  }

  private render(): void {
    this.clearObjects();
    this.graphics.clear();
    this.drawBackground();
    this.drawNavigation();
    if (this.view === "home") this.drawHome();
    else if (this.view === "warehouse") this.drawWarehouse();
    else if (this.view === "preparation") this.drawPreparation();
    else this.drawMarket();
  }

  private drawBackground(): void {
    this.cameras.main.setBackgroundColor("#05070a");
    this.graphics.fillStyle(0x05070a, 1).fillRect(0, 0, 1280, 720);
    this.graphics.fillStyle(0x32130d, 0.34).fillEllipse(650, 720, 920, 310);
    this.graphics.fillStyle(0x10171b, 0.95).fillRoundedRect(24, 24, 184, 672, 8);
    this.graphics.lineStyle(1, 0x374249, 0.9).strokeRoundedRect(24, 24, 184, 672, 8);
    for (let index = 0; index < 9; index += 1) {
      const x = 238 + ((index * 137) % 970);
      const y = 55 + ((index * 83) % 590);
      const radius = 2 + (index % 3);
      this.graphics.fillStyle(index % 2 === 0 ? 0xe8662c : 0xd3923c, 0.2 + (index % 3) * 0.08);
      this.graphics.fillCircle(x, y, radius);
    }
  }

  private drawNavigation(): void {
    this.addText(44, 48, "灰烬地穴", { fontSize: "24px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(45, 81, "A S H E N   V A U L T", { fontFamily: MONO, fontSize: "10px", color: "#6f7c81" });
    this.graphics.lineStyle(2, 0x8e3820, 0.7)
      .beginPath().moveTo(44, 111).lineTo(70, 117).lineTo(96, 108).lineTo(130, 116).strokePath();

    const entries: Array<{ view: HubView; label: string; key: string }> = [
      { view: "home", label: "灰烬前厅", key: "1" },
      { view: "warehouse", label: "仓库", key: "2" },
      { view: "market", label: "交易行", key: "3" },
      { view: "preparation", label: "战前配装", key: "4" },
    ];
    entries.forEach((entry, index) => this.createNavButton(40, 152 + index * 54, 152, 42, entry, this.view === entry.view));
    this.createButton(40, 402, 152, 39, uses3D(this) ? "地牢画面 · 3D" : "地牢画面 · 2.5D", "secondary", () => {
      set3D(this, !uses3D(this));
      this.render();
    }).setName("vault-view-switch");

    this.graphics.lineStyle(1, 0x273138, 0.9).lineBetween(40, 557, 192, 557);
    this.addText(44, 576, "灰烬币", { fontSize: "12px", color: "#7f8c91" });
    this.addText(44, 598, this.profile.credits.toLocaleString("zh-CN"), {
      fontFamily: MONO,
      fontSize: "22px",
      fontStyle: "bold",
      color: "#e4b45e",
    });
    this.addText(44, 640, "M  静音", { fontSize: "12px", color: "#6f7c81" });
    this.addText(44, 663, this.profileStatusText(), {
      fontSize: "11px",
      color: this.profileStatus === "unavailable" || this.profileStatus === "unsupported" ? "#c7746d" : "#647176",
    });
  }

  private drawHome(): void {
    this.drawPanel(224, 24, 680, 672);
    this.drawPanel(920, 24, 336, 318);
    this.drawPanel(920, 358, 336, 338);

    this.addText(252, 48, "灰烬前厅", { fontSize: "24px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(252, 81, "下一次行动从这里开始", { fontSize: "13px", color: "#849196" });
    this.drawAshenGate();

    this.graphics.fillStyle(0x0e1519, 0.96).fillRoundedRect(244, 530, 640, 142, 6);
    this.graphics.lineStyle(1, 0x374249, 0.85).strokeRoundedRect(244, 530, 640, 142, 6);
    this.addText(268, 552, "灰烬地穴", { fontSize: "20px", fontStyle: "bold", color: "#e2d4b5" });
    this.addText(268, 584, "目标：击败遗迹守门人，搜寻物资并安全撤离", { fontSize: "13px", color: "#96a3a7" });
    const prepared = preparedItems(this.profile);
    this.addText(268, 611, prepared.length > 0
      ? `已整备 ${prepared.length} 件 · 行动失败会全部遗失`
      : "基础配置 · 备用短刃 · 突击胸挂 · 远征背包", { fontSize: "12px", color: prepared.length > 0 ? "#d6a35c" : "#6f7c81" });
    this.createButton(620, 602, 238, 48, "战前配装   Enter", "primary", () => this.openView("preparation"));
    if (this.notice) this.addText(268, 648, this.notice, { fontSize: "11px", color: "#d6a35c", wordWrap: { width: 330 } });

    const warehouseValue = this.profile.warehouse.reduce((total, item) => total + itemCurrentValue(item), 0);
    this.addText(946, 50, "铁誓猎人", { fontSize: "20px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(946, 80, "近战探索者 · 基础配置", { fontSize: "12px", color: "#7f8c91" });
    this.drawHunterEmblem(1183, 73);
    this.drawStatRow(946, 126, "仓库物品", `${this.profile.warehouse.length} 件`);
    this.drawStatRow(946, 158, "仓库估值", warehouseValue.toLocaleString("zh-CN"));
    this.drawStatRow(946, 190, "成功撤离", `${this.profile.successfulExtractions} 次`);
    this.drawStatRow(946, 222, "累计带出价值", this.profile.totalExtractedValue.toLocaleString("zh-CN"));
    this.drawStatRow(946, 254, "可用灰烬币", this.profile.credits.toLocaleString("zh-CN"), "#e4b45e");

    this.addText(946, 384, "最近撤离", { fontSize: "18px", fontStyle: "bold", color: "#e3e8e9" });
    const record = this.profile.lastExtraction;
    if (!record) {
      this.addText(946, 432, "尚无撤离记录", { fontSize: "16px", color: "#96a3a7" });
      this.addText(946, 465, "第一次带回物资后，\n这里会留下行动摘要。", {
        fontSize: "13px", color: "#6f7c81", lineSpacing: 8,
      });
      return;
    }
    const date = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .format(new Date(record.extractedAt));
    this.addText(946, 421, record.mode === "normal" ? "完整撤离" : "丢包撤离", {
      fontSize: "16px",
      fontStyle: "bold",
      color: record.mode === "normal" ? "#62d48c" : "#d6a35c",
    });
    this.addText(1228, 424, date, { fontSize: "11px", color: "#6f7c81" }).setOrigin(1, 0);
    this.drawStatRow(946, 468, "带出物品", `${record.retainedItemIds.length} 件`);
    this.drawStatRow(946, 500, "带出价值", record.retainedValue.toLocaleString("zh-CN"));
    this.drawStatRow(946, 532, "丢失价值", record.droppedValue.toLocaleString("zh-CN"), record.droppedValue > 0 ? "#c7746d" : "#c7d0d2");
    this.drawStatRow(946, 564, "腐化变化", `${formatCorruption(record.corruptionBefore)} → ${formatCorruption(record.corruptionAfter)}`);
    this.createButton(946, 616, 138, 36, "查看仓库", "secondary", () => this.openView("warehouse"));
  }

  private drawAshenGate(): void {
    if (this.textures.exists(VAULT_ART.entrance)) {
      const x = 244;
      const y = 111;
      const width = 640;
      const height = 401;
      const art = this.add.image(x + width / 2, y + height / 2, VAULT_ART.entrance).setDepth(1);
      const cropWidth = Math.min(art.width, art.height * width / height);
      const cropHeight = cropWidth * height / width;
      art.setCrop((art.width - cropWidth) / 2, (art.height - cropHeight) / 2, cropWidth, cropHeight)
        .setScale(width / cropWidth);
      const frame = this.add.graphics().setDepth(2);
      for (let step = 0; step < 12; step += 1) {
        frame.fillStyle(0x0e1519, (step / 12) ** 2 * 0.72).fillRect(x, y + height - 48 + step * 4, width, 4);
      }
      frame.lineStyle(1, 0x735b48, 0.85).strokeRect(x, y, width, height);
      this.objects.push(art, frame);
      return;
    }
    const centerX = 564;
    this.graphics.fillStyle(0x1b2023, 1).fillCircle(centerX, 273, 154);
    this.graphics.fillRect(centerX - 154, 273, 308, 210);
    this.graphics.fillStyle(0x3b4143, 0.8).fillCircle(centerX, 273, 133);
    this.graphics.fillRect(centerX - 133, 273, 266, 210);
    this.graphics.fillStyle(0x090b0d, 1).fillCircle(centerX, 273, 112);
    this.graphics.fillRect(centerX - 112, 273, 224, 210);
    this.graphics.fillStyle(0x491b12, 0.32).fillEllipse(centerX, 415, 206, 92);
    this.graphics.lineStyle(4, 0xb34b24, 0.55)
      .beginPath().moveTo(470, 455).lineTo(521, 432).lineTo(551, 449).lineTo(600, 420).lineTo(653, 448).strokePath();
    this.graphics.fillStyle(0x13191c, 1).fillEllipse(355, 476, 122, 38);
    this.graphics.fillStyle(0x292e31, 1).fillCircle(355, 418, 34);
    this.graphics.fillStyle(0x171c1f, 1).fillTriangle(315, 491, 355, 404, 399, 491);
    this.graphics.fillStyle(0xe8662c, 0.72).fillCircle(407, 388, 7);
    this.graphics.fillStyle(0xd3923c, 0.55).fillCircle(711, 402, 8);
    this.addText(533, 306, "遗迹之门", { fontSize: "13px", color: "#5f686c" });
  }

  private drawWarehouse(): void {
    this.drawPanel(224, 24, 680, 672);
    this.drawPanel(920, 24, 336, 672);
    const totalValue = this.profile.warehouse.reduce((total, item) => total + itemCurrentValue(item), 0);
    this.addText(248, 48, "仓库", { fontSize: "24px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(248, 83, `${this.profile.warehouse.length} 件物品 · 已整备 ${this.profile.preparedItemIds.length} 件 · 总估值 ${totalValue.toLocaleString("zh-CN")}`, {
      fontSize: "13px", color: "#849196",
    });
    this.addText(870, 55, "按 3 前往交易行", { fontSize: "11px", color: "#6f7c81" }).setOrigin(1, 0);

    if (this.profile.warehouse.length === 0) {
      this.addText(564, 300, "仓库空空如也", { fontSize: "22px", color: "#96a3a7" }).setOrigin(0.5);
      this.addText(564, 340, "从地穴成功撤离后，带出的物品会存放在这里。", { fontSize: "13px", color: "#6f7c81" }).setOrigin(0.5);
      this.drawEmptyDetail("尚未选择物品");
      return;
    }

    const pageSize = 21;
    const lastPage = Math.ceil(this.profile.warehouse.length / pageSize) - 1;
    this.warehousePage = Math.min(this.warehousePage, lastPage);
    const start = this.warehousePage * pageSize;
    const items = [...this.profile.warehouse].sort((first, second) => itemCurrentValue(second) - itemCurrentValue(first)).slice(start, start + pageSize);
    if (!this.selectedItemId || !items.some((item) => item.id === this.selectedItemId)) this.selectedItemId = items[0].id;
    items.forEach((item, index) => {
      const column = index % 3;
      const row = Math.floor(index / 3);
      this.drawWarehouseCard(item, 246 + column * 216, 122 + row * 72, 204, 62, item.id === this.selectedItemId);
    });
    if (lastPage > 0) {
      this.createButton(246, 645, 100, 30, "上一页", "secondary", () => { this.warehousePage--; this.render(); }, this.warehousePage > 0);
      this.createButton(784, 645, 100, 30, "下一页", "secondary", () => { this.warehousePage++; this.render(); }, this.warehousePage < lastPage);
      this.addText(565, 660, `${this.warehousePage + 1} / ${lastPage + 1}`, { fontFamily: MONO, fontSize: "13px", color: "#9facb0" }).setOrigin(0.5);
    }
    this.drawItemDetail(this.profile.warehouse.find((item) => item.id === this.selectedItemId));
  }

  private drawPreparation(): void {
    this.drawPanel(224, 24, 422, 672);
    this.drawPanel(662, 24, 594, 672);
    this.addText(248, 48, "战前配装", { fontSize: "24px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(248, 83, "铁誓猎人", { fontSize: "13px", color: "#9aa6aa" });
    const equipped = preparedItems(this.profile);
    this.drawPreparationCharacter(equipped);
    if (this.preparationContainer) {
      this.drawContainerChoices(this.preparationContainer);
      return;
    }
    this.addText(684, 50, "可选装备与补给", { fontSize: "20px", fontStyle: "bold", color: "#e3e8e9" });
    PREPARATION_FILTERS.forEach((filter, index) => {
      this.createButton(684 + index * 69, 90, 64, 32, filter,
        filter === this.preparationFilter && !this.preparationWeaponSlot ? "primary" : "secondary",
        () => this.filterPreparation(filter));
    });
    const groups = preparationCatalog(this.profile).filter((group) => {
      if (this.preparationFilter === "已选") return group.selected.length > 0;
      if (this.preparationFilter === "武器") return group.item.tags.includes("weapon")
        && (!this.preparationWeaponSlot || weaponSlotFor(group.item) === this.preparationWeaponSlot);
      if (this.preparationFilter === "其他") return !group.item.tags.includes("weapon")
        && !MARKET_CATEGORIES.some((category) => category.matches(group.item));
      const category = MARKET_CATEGORIES.find(({ label }) => label === this.preparationFilter);
      return !category || category.matches(group.item);
    });
    const pageSize = 6;
    const lastPage = Math.max(0, Math.ceil(groups.length / pageSize) - 1);
    this.preparationPage = Math.min(lastPage, this.preparationPage);
    const start = this.preparationPage * pageSize;
    const visible = groups.slice(start, start + pageSize);
    const selected = visible.find(({ item }) => item.definitionId === this.preparationSelection) ?? visible[0];
    this.preparationSelection = selected?.item.definitionId;
    visible.forEach((group, index) => this.drawPreparationCard(group, 684 + index % 3 * 185, 144 + Math.floor(index / 3) * 133, group === selected));
    if (visible.length === 0) this.addText(959, 265, "这个分类里没有物品", { fontSize: "15px", color: "#849196" }).setOrigin(0.5);
    if (lastPage > 0) {
      this.createButton(684, 413, 92, 28, "上一页", "secondary", () => { this.preparationPage -= 1; this.render(); }, this.preparationPage > 0);
      this.createButton(1140, 413, 92, 28, "下一页", "secondary", () => { this.preparationPage += 1; this.render(); }, this.preparationPage < lastPage);
      this.addText(959, 427, `${this.preparationPage + 1} / ${lastPage + 1}`, { fontFamily: MONO, fontSize: "13px", color: "#9facb0" }).setOrigin(0.5);
    }
    this.drawPreparationDetail(selected, equipped);
  }

  private filterPreparation(filter: PreparationFilter, slot?: PreparationWeaponSlot): void {
    this.preparationContainer = undefined;
    this.preparationFilter = filter;
    this.preparationWeaponSlot = slot;
    this.preparationPage = 0;
    this.preparationSelection = undefined;
    this.notice = "";
    this.render();
  }

  private chooseContainer(kind?: StoredContainerSlot): void {
    this.preparationContainer = kind;
    this.notice = "";
    this.render();
  }

  private drawContainerChoices(kind: StoredContainerSlot): void {
    const role = kind === "rig" ? "胸挂" : "背包";
    const equipped = containerDefinition(kind, this.profile.containerChoice?.[kind]);
    this.addText(684, 50, `选择${role}`, { fontSize: "20px", fontStyle: "bold", color: "#e3e8e9" });
    this.createButton(1120, 48, 112, 32, "返回物资", "secondary", () => this.chooseContainer());
    const columns = kind === "rig" ? 3 : 4;
    const cardWidth = kind === "rig" ? 178 : 132;
    const ownership = kind === "rig" ? this.profile.ownedRigIds : this.profile.ownedBackpackIds;
    const options = kind === "rig" ? CONTAINER_OPTIONS.rig : [undefined, ...CONTAINER_OPTIONS.backpack];
    options.forEach((definition, index) => {
      const x = 684 + index % columns * (cardWidth + 7);
      const y = 106 + Math.floor(index / columns) * 212;
      const id = definition?.id ?? null;
      const active = id === (equipped?.id ?? null);
      const price = id && !ownership.includes(id) ? definition?.purchasePrice ?? 0 : 0;
      const card = this.add.rectangle(x, y, cardWidth, 198, active ? 0x202624 : 0x121c21)
        .setName(`container-option:${id ?? "none"}`).setOrigin(0).setDepth(4)
        .setStrokeStyle(active ? 2 : 1, active ? 0xd4a067 : 0x38464c);
      if (!active && !price) {
        card.setInteractive({ useHandCursor: true });
        card.on(Phaser.Input.Events.POINTER_OVER, () => card.setFillStyle(0x233237));
        card.on(Phaser.Input.Events.POINTER_OUT, () => card.setFillStyle(0x121c21));
        card.on(Phaser.Input.Events.POINTER_DOWN, () => this.equipContainer(kind, id));
      }
      this.objects.push(card);
      if (!definition) {
        this.addText(x + 13, y + 13, "不带背包", { fontSize: "15px", fontStyle: "bold", color: "#e3e8e9" });
        this.addText(x + cardWidth / 2, y + 177, active ? "当前选择" : "卸下背包", {
          fontSize: "12px", color: active ? "#edc591" : "#b5c4c7",
        }).setOrigin(0.5);
        return;
      }
      const capacity = containerCapacity(createEmptyContainer(definition, definition.id));
      this.addText(x + 13, y + 13, definition.name, { fontSize: "15px", fontStyle: "bold", color: "#e3e8e9" });
      this.addText(x + 13, y + 39, `${capacity} 格 · ${definition.pockets.length} 个隔舱`, { fontSize: "12px", color: "#9aa6aa" });
      const sizes = new Map<string, number>();
      for (const { width, height, mask } of definition.pockets) {
        const size = `${width}×${height}${mask ? "折角" : ""}`;
        sizes.set(size, (sizes.get(size) ?? 0) + 1);
      }
      const layout = [...sizes].map(([size, count]) => count > 1 ? `${count}个${size}` : size).join(" / ");
      this.addText(x + 11, y + 57, layout, { fontSize: "11px", color: "#7d9098", wordWrap: { width: cardWidth - 22 } });
      const bounds = pocketLayoutBounds(definition.pockets);
      const previewHeight = 78;
      const cell = Math.min(kind === "rig" ? 17 : 9.5, previewHeight / bounds.height);
      const left = x + (cardWidth - bounds.width * cell) / 2;
      const top = y + 82 + (previewHeight - bounds.height * cell) / 2;
      const artwork = this.add.graphics().setDepth(5);
      artwork.fillStyle(kind === "rig" ? 0x685039 : 0x284751, 0.88);
      artwork.lineStyle(1, kind === "rig" ? 0xc59b65 : 0x6da8b4, 0.8);
      for (const pocket of definition.pockets) {
        for (let row = 0; row < pocket.height; row++) {
          for (let column = 0; column < pocket.width; column++) {
            if (pocket.mask && !pocket.mask[row]?.[column]) continue;
            const cellX = left + (pocket.offsetX + column) * cell;
            const cellY = top + (pocket.offsetY + row) * cell;
            artwork.fillRoundedRect(cellX, cellY, cell - 2, cell - 2, 2);
            artwork.strokeRoundedRect(cellX, cellY, cell - 2, cell - 2, 2);
          }
        }
      }
      this.objects.push(artwork);
      if (price) {
        const canBuy = this.profile.credits >= price && this.profileStatus !== "unavailable" && this.profileStatus !== "unsupported";
        this.createButton(x + 10, y + 165, cardWidth - 20, 26, `${canBuy ? "购买" : "需"} ${price} 币`, "secondary",
          () => this.equipContainer(kind, definition.id, true), canBuy).setName(`container-buy:${definition.id}`);
      } else {
        const status = definition.purchasePrice ? "已持有 · 装备" : "免费装备";
        this.addText(x + cardWidth / 2, y + 177, active ? "当前装备" : status, {
          fontSize: "12px", color: active ? "#edc591" : "#b5c4c7",
        }).setOrigin(0.5);
      }
    });
    const rule = kind === "rig" ? "丢包撤离可保留胸挂及其物资，阵亡会失去它们。" : "完整撤离可保留背包，丢包撤离会放弃背包及其物资。";
    this.addText(684, 554, `物品须完整放入同一隔舱，可旋转摆放。\n${rule}`, { fontSize: "13px", color: "#aeb8bb", lineSpacing: 5 });
    if (this.notice) this.addText(684, 604, this.notice, { fontSize: "13px", color: "#e4b45e", wordWrap: { width: 548 } });
  }

  private equipContainer(kind: StoredContainerSlot, id: string | null, purchase = false): void {
    const result = commitContainerChoice(window.localStorage, kind, id, purchase);
    if (result.ok) {
      this.profile = result.profile;
      this.profileStatus = result.loadStatus;
      this.notice = purchase ? `已购买并装备${kind === "rig" ? "胸挂" : "背包"}。` : "";
    } else {
      this.reloadProfile();
      this.notice = result.error === "invalid_selection" ? "现有物资放不下，请先移回仓库再更换。"
        : result.error === "insufficient_credits" ? "灰烬币不足，无法购买。"
        : "当前无法更换容器，请检查行动或存档状态。";
    }
    this.render();
  }

  private drawPreparationCard(group: PreparationGroup, x: number, y: number, selected: boolean): void {
    const { item, available, product } = group;
    const fill = selected ? 0x1b292f : 0x121c21;
    const card = this.add.rectangle(x, y, 178, 124, fill)
      .setName(`preparation-card:${item.definitionId}`).setOrigin(0).setDepth(4)
      .setStrokeStyle(selected ? 2 : 1, selected ? 0xd4a067 : 0x38464c, 0.95).setInteractive({ useHandCursor: true });
    card.on(Phaser.Input.Events.POINTER_OVER, () => card.setFillStyle(0x233237));
    card.on(Phaser.Input.Events.POINTER_OUT, () => card.setFillStyle(fill));
    card.on(Phaser.Input.Events.POINTER_DOWN, () => {
      this.preparationSelection = item.definitionId;
      this.notice = "";
      this.render();
    });
    this.objects.push(card);
    this.drawItemIcon(item, x + 89, y + 46, 0.8);
    this.addText(x + 12, y + 9, `库存 ${preparationQuantity(group, available)}`, {
      fontSize: "12px", fontStyle: "bold", color: available.length ? "#dce4e5" : "#849196",
    }).setName(`preparation-stock:${item.definitionId}`);
    this.addText(x + 12, y + 75, item.name, { fontSize: "14px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(x + 12, y + 101, group.selected.length ? `已选 ${preparationQuantity(group, group.selected)}` : `${item.width}×${item.height} 格`, {
      fontSize: "12px", color: group.selected.length ? "#8bdbad" : "#9aa6aa",
    });
    if (product) this.addText(x + 166, y + 101, `${product.price} 币`, { fontSize: "12px", color: "#e4b45e" }).setOrigin(1, 0);
  }

  private drawPreparationCharacter(items: ItemInstance[]): void {
    const choice = this.profile.containerChoice;
    const deployment = previewDeployment(items, choice);
    const melee = items.find((item) => item.tags.includes("weapon") && weaponSlotFor(item) === "melee");
    const ranged = items.find((item) => item.tags.includes("weapon") && weaponSlotFor(item) === "ranged");
    const armor = items.find((item) => item.armorStats);
    const medicine = items.filter((item) => item.tags.includes("medicine"));
    const ammo = items.filter((item) => item.tags.includes("ammo"));
    const ammoType = ranged?.weaponStats?.ammoType;
    const compatible = ammo.filter((item) => item.ammoType === ammoType);
    const rounds = compatible.reduce((total, item) => total + (item.quantity ?? 0), 0);
    for (let ring = 5; ring > 0; ring -= 1) {
      this.graphics.fillStyle(0x477575, 0.063).fillEllipse(435, 306, ring * 45, ring * 79);
    }
    this.graphics.fillStyle(0x070c0f, 0.93).fillEllipse(435, 526, 210, 40);
    this.graphics.lineStyle(1, 0xa0805b, 0.38).strokeEllipse(435, 523, 213, 39);
    this.objects.push(drawPreparationHunter(this, 435, 534, armor?.armorStats?.tier ?? 0));

    this.drawPreparationSlot(244, 137, "melee", "近战", melee ?? BASIC_SWORD, (melee ?? BASIC_SWORD).name, "武器", "melee");
    this.drawPreparationSlot(530, 137, "armor", "护甲", armor, armor?.name ?? "空槽", "护具");
    this.drawPreparationSlot(244, 263, "ranged", "远程", ranged, ranged?.name ?? "空槽", "武器", "ranged");
    this.drawPreparationSlot(530, 263, "medicine", "医疗", medicine[0], `${medicine.length} 件`, "医疗");
    this.drawPreparationSlot(244, 389, "ammo", "弹药", compatible[0] ?? ammo[0],
      ammoType ? formatAmmo(rounds, ammoType) : `${ammo.length} 组`, "弹药");

    this.graphics.lineStyle(1, 0x374249, 0.85).lineBetween(246, 553, 624, 553);
    (["rig", "backpack"] as const).forEach((kind, index) => {
      const definition = containerDefinition(kind, choice?.[kind]);
      const container = deployment?.[kind] ?? (definition && createEmptyContainer(definition, definition.id));
      const label = container ? `${container.name}  ${deployment ? containerUsedCells(container) : "—"}/${containerCapacity(container)}` : "背包 · 未装备";
      this.createButton(246 + index * 194, 566, 184, 39, `${label}  ›`,
        this.preparationContainer === kind ? "primary" : "secondary", () => this.chooseContainer(kind))
        .setName(`preparation-container:${kind}`);
    });
    if (!deployment) this.addText(246, 608, "所选物资放不下，请调整容器或携带物品。", { fontSize: "11px", color: "#e08b84" });
    this.createButton(246, 622, 378, 46, `进入探索   Enter   ·   已选 ${items.length} 件`, "primary", () => this.startExploration(), Boolean(deployment));
  }

  private drawPreparationSlot(
    x: number, y: number, id: string, label: string, item: Parameters<typeof inventoryIcon>[0] | undefined,
    text: string, filter: PreparationFilter, slot?: PreparationWeaponSlot,
  ): void {
    const active = this.preparationFilter === filter && this.preparationWeaponSlot === slot;
    const fill = active ? 0x26312c : 0x151e23;
    const tile = this.add.rectangle(x, y, 96, 104, fill, 0.92).setName(`preparation-slot:${id}`)
      .setOrigin(0).setDepth(5).setStrokeStyle(1, active ? 0xd4a067 : 0x526269, 0.89).setInteractive({ useHandCursor: true });
    tile.on(Phaser.Input.Events.POINTER_OVER, () => tile.setFillStyle(0x2b3b3d, 1));
    tile.on(Phaser.Input.Events.POINTER_OUT, () => tile.setFillStyle(fill, 0.92));
    tile.on(Phaser.Input.Events.POINTER_DOWN, () => this.filterPreparation(filter, slot));
    this.objects.push(tile);
    if (item) {
      const icon = addInventoryIcon(this, inventoryIcon(item), x + 48, y + 45, 60, 48, 6);
      if (icon) this.objects.push(icon.setName(`preparation-equipped:${id}`));
    } else {
      this.addText(x + 48, y + 46, "+", { fontSize: "20px", color: "#7a8c91" }).setOrigin(0.5);
    }
    this.addText(x + 9, y + 7, label, { fontSize: "12px", color: "#c59b65", fontStyle: "bold" });
    this.addText(x + 48, y + 74, text, { fontSize: "11px", color: item ? "#e3e8e9" : "#a5b2b6", align: "center", wordWrap: { width: 84, useAdvancedWrap: true } }).setOrigin(0.5, 0);
  }

  private drawPreparationDetail(group: PreparationGroup | undefined, items: ItemInstance[]): void {
    this.graphics.lineStyle(1, 0x374249, 0.85).lineBetween(684, 463, 1232, 463);

    if (group) {
      const next = group.available[0];
      const item = next ?? group.selected[0] ?? group.item;
      const weapons = items.filter((entry) => entry.tags.includes("weapon"));
      const occupied = item.armorStats ? items.some((entry) => entry.armorStats)
        : item.tags.includes("weapon") && weapons.some((entry) => weaponSlotFor(entry) === weaponSlotFor(item));
      const addLabel = item.quantity !== undefined ? `加入 ${formatAmmo(item.quantity, item.ammoType)}` : occupied ? "更换装备" : "加入出战负载";
      this.drawItemIcon(item, 712, 510, 0.68);
      this.addText(750, 486, item.name, { fontSize: "17px", fontStyle: "bold", color: "#e3e8e9" });
      const condition = item.armorStats ? ` · 耐久 ${item.armorStats.currentDurability}/${item.armorStats.maxDurability}` : "";
      this.addText(750, 515, `${item.width}×${item.height} 格${condition}`, { fontSize: "12px", color: "#a1b4b8" });
      this.addText(684, 551, describeItem(item).purpose, { fontSize: "12px", lineSpacing: 5, color: "#aeb8bb", wordWrap: { width: 548, useAdvancedWrap: true } });
      this.createButton(684, 609, 168, 40, next ? addLabel : "库存不足", "primary", () => { if (next) this.handlePreparedToggle(next); }, Boolean(next));
      const remove = group.selected.at(-1);
      this.createButton(865, 609, 146, 40, remove?.quantity !== undefined ? `移回 ${formatAmmo(remove.quantity, remove.ammoType)}` : "移回仓库", "secondary", () => { if (remove) this.handlePreparedToggle(remove); }, Boolean(remove));
      if (group.product) {
        const product = group.product;
        const canBuy = this.profile.credits >= product.price && this.profileStatus !== "unavailable" && this.profileStatus !== "unsupported";
        const amount = product.item.quantity !== undefined ? ` ${formatAmmo(product.item.quantity, product.item.ammoType)}` : " 1 件";
        this.createButton(1024, 609, 208, 40, canBuy ? `购买${amount} · ${product.price} 币` : `余额不足 · 需要 ${product.price} 币`, "secondary", () => this.handlePurchase(product), canBuy);
      }
    }
    if (this.notice) this.addText(684, 661, this.notice, { fontSize: "12px", color: "#e4b45e", wordWrap: { width: 548 } });
  }

  private drawMarket(): void {
    this.drawPanel(224, 24, 680, 672);
    this.drawPanel(920, 24, 336, 672);
    this.addText(248, 48, "灰市交易行", { fontSize: "24px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(878, 54, `余额 ${this.profile.credits.toLocaleString("zh-CN")}`, {
      fontFamily: MONO, fontSize: "16px", fontStyle: "bold", color: "#e4b45e",
    }).setOrigin(1, 0);
    MARKET_CATEGORIES.forEach((category, index) => {
      this.createButton(246 + index * 129, 116, 122, 38, category.label, index === this.marketCategory ? "primary" : "secondary", () => {
        this.marketCategory = index;
        this.notice = "";
        this.render();
      });
    });
    const products = MARKET_CATALOG.filter((product) => MARKET_CATEGORIES[this.marketCategory].matches(product.item));
    const selected = products.find((product) => product.sku === this.selectedSku) ?? products[0];
    if (selected) this.selectedSku = selected.sku;
    const columns = Phaser.Math.Clamp(products.length, 1, 3);
    const gap = 14;
    const cardWidth = (638 - (columns - 1) * gap) / columns;
    const cardHeight = products.length > columns ? 238 : 326;
    products.forEach((product, index) => {
      const x = 246 + (index % columns) * (cardWidth + gap);
      const y = 176 + Math.floor(index / columns) * (cardHeight + gap);
      this.drawCatalogCard(product, x, y, cardWidth, cardHeight, product === selected);
    });
    this.drawPurchaseDetail(selected);
  }

  private drawWarehouseCard(item: ItemInstance, x: number, y: number, width: number, height: number, selected: boolean): void {
    const prepared = this.profile.preparedItemIds.includes(item.id);
    const card = this.add.rectangle(x, y, width, height, selected ? 0x1b292f : 0x11191d, 1)
      .setOrigin(0).setStrokeStyle(selected ? 2 : 1, selected ? this.rarityColor(item.rarity) : 0x2f3a40, selected ? 0.9 : 0.7)
      .setDepth(4).setInteractive({ useHandCursor: true });
    card.on(Phaser.Input.Events.POINTER_OVER, () => card.setFillStyle(0x1b252a, 1));
    card.on(Phaser.Input.Events.POINTER_OUT, () => card.setFillStyle(selected ? 0x1b292f : 0x11191d, 1));
    card.on(Phaser.Input.Events.POINTER_DOWN, () => {
      this.selectedItemId = item.id;
      this.confirmingSaleId = undefined;
      this.render();
    });
    this.objects.push(card);
    this.drawItemIcon(item, x + 28, y + 31, 0.48);
    this.addText(x + 54, y + 10, item.name, { fontSize: "13px", fontStyle: "bold", color: "#e0e6e7" });
    if (prepared) this.addText(x + width - 8, y + 8, "整备", { fontSize: "10px", fontStyle: "bold", color: "#e4b45e" }).setOrigin(1, 0);
    this.addText(x + 54, y + 34, `${item.width}×${item.height}${item.quantity !== undefined ? ` · ×${item.quantity}` : ""} · 价值 ${itemCurrentValue(item)}`, {
      fontSize: "11px", color: this.rarityTextColor(item.rarity),
    });
    if (Math.round(item.corruption) > 0) this.addText(x + width - 8, y + height - 7, `+${formatCorruption(item.corruption)}`, {
      fontSize: "11px", fontStyle: "bold", color: "#dfacff",
    }).setOrigin(1, 1);
  }

  private drawCatalogCard(product: MarketCatalogItem, x: number, y: number, width: number, height: number, selected: boolean): void {
    const item = product.item;
    const accent = this.rarityColor(item.rarity);
    const restingFill = selected ? 0x1b282c : 0x131d22;
    const card = this.add.rectangle(x, y, width, height, restingFill)
      .setName(`market-card:${product.sku}`).setOrigin(0)
      .setStrokeStyle(selected ? 2 : 1, selected ? 0xd4a067 : 0x38464c, 0.95)
      .setDepth(4).setInteractive({ useHandCursor: true });
    card.on(Phaser.Input.Events.POINTER_OVER, () => card.setFillStyle(0x233237));
    card.on(Phaser.Input.Events.POINTER_OUT, () => card.setFillStyle(restingFill));
    card.on(Phaser.Input.Events.POINTER_DOWN, () => {
      this.selectedSku = product.sku;
      this.notice = "";
      this.render();
    });
    this.objects.push(card);

    const footerY = y + height - 79;
    const artX = x + width / 2;
    const artY = (y + footerY) / 2;
    const frame = this.add.graphics().setDepth(5);
    frame.fillStyle(0x080f13, 0.42).fillRoundedRect(x + 11, y + 11, width - 22, footerY - y - 20, 7);
    const glowRadius = Math.min(width, footerY - y) * 0.43;
    for (let band = 4; band > 0; band -= 1) {
      frame.fillStyle(accent, 0.035).fillCircle(artX, artY, glowRadius * band / 4);
    }
    frame.fillStyle(0x0c1418, 0.75).fillRect(x + 2, footerY, width - 4, height - (footerY - y) - 2);
    frame.lineStyle(1, accent, 0.43).lineBetween(x + 12, footerY, x + width - 12, footerY);
    frame.fillStyle(accent, 0.92).fillRect(x + 13, y + 13, 25, 2);
    this.objects.push(frame);

    const artwork = addInventoryIcon(this, inventoryIcon(item), artX, artY, width - 56, footerY - y - 58, 6);
    if (artwork) this.objects.push(artwork);
    else this.drawItemIcon({ ...item, id: `catalog:${product.sku}` }, artX, artY, 1.4);

    this.addText(x + 15, footerY + 10, item.name, { fontSize: "16px", fontStyle: "bold", color: "#e0e6e7" });
    const size = `${item.width}×${item.height}`;
    const spec = item.quantity === undefined ? size : `${size} · ${formatAmmo(item.quantity, item.ammoType)}`;
    this.addText(x + 15, y + height - 16, spec, { fontSize: "12px", color: "#9facb0" }).setOrigin(0, 1);
    this.addText(x + width - 15, y + height - 15, `${product.price} 币`, {
      fontFamily: MONO, fontSize: "18px", fontStyle: "bold", color: "#f0c37a",
    }).setOrigin(1, 1).setName(`market-price:${product.sku}`);
  }

  private drawItemDetail(item: ItemInstance | undefined): void {
    this.addText(946, 50, "物品详情", { fontSize: "18px", fontStyle: "bold", color: "#e3e8e9" });
    if (!item) {
      this.drawEmptyDetail("尚未选择物品");
      return;
    }
    const presentation = describeItem(item);
    this.drawItemIcon(item, 990, 125, 0.9);
    this.addText(1042, 94, item.name, { fontSize: "18px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(1042, 124, `${presentation.rarityLabel} · ${presentation.category}`, {
      fontSize: "12px", color: this.rarityTextColor(item.rarity),
    });
    this.addText(946, 184, `尺寸  ${item.width}×${item.height}\n价值  ${itemCurrentValue(item)}${item.quantity !== undefined ? `\n数量  ${item.quantity}/${item.maxQuantity ?? 60}` : ""}\n腐化  ${formatCorruption(item.corruption)}`, {
      fontFamily: MONO, fontSize: "14px", lineSpacing: 10, color: "#c7d0d2",
    });
    this.graphics.lineStyle(1, 0x273138, 0.9).lineBetween(946, 282, 1230, 282);
    this.addText(946, 303, "用途", { fontSize: "12px", fontStyle: "bold", color: "#d6a35c" });
    this.addText(946, 330, presentation.purpose, {
      fontSize: "13px", color: "#aeb8bb", wordWrap: { width: 282, useAdvancedWrap: true }, lineSpacing: 6,
    });
    if (item.weaponStats) {
      const dps = weaponDamagePerSecond(item) ?? 0;
      this.addText(946, 426, `伤害 ${item.weaponStats.damage}\n攻速 ${(1000 / item.weaponStats.attackIntervalMs).toFixed(2)}/秒\n暴击 ${Math.round(item.weaponStats.critChance * 100)}%\nDPS ${dps.toFixed(1)}`, {
        fontFamily: MONO, fontSize: "14px", lineSpacing: 8, color: "#dce3e4",
      });
    } else {
      this.addText(946, 426, presentation.flavor, {
        fontSize: "12px", fontStyle: "italic", color: "#748288", wordWrap: { width: 282, useAdvancedWrap: true },
      });
    }
    const prepared = this.profile.preparedItemIds.includes(item.id);
    this.createButton(946, 574, 284, 40, prepared ? "取消整备" : "加入下次探索", prepared ? "danger" : "primary", () => this.handlePreparedToggle(item));
    const saleValue = warehouseSaleValue(item);
    const confirming = this.confirmingSaleId === item.id;
    this.createButton(946, 626, 284, 36, `${confirming ? "确认出售" : "出售"}  +${saleValue}`,
      confirming ? "danger" : "secondary", () => this.handleSale(item), saleValue > 0);
    if (item.armorStats) {
      const quote = quoteWorkshopRepair(item.armorStats);
      const label = quote ? `维修至 ${quote.armor.currentDurability}/${quote.armor.maxDurability} · -${quote.price} 币` : "护甲耐久已满";
      this.createButton(946, 485, 284, 38, label, "secondary", () => this.handleArmorRepair(item),
        Boolean(quote && this.profile.credits >= quote.price));
    } else if (item.ammoType && item.quantity !== undefined && item.quantity < 60) {
      this.createButton(946, 485, 284, 38, "合并同类弹药", "secondary", () => {
        this.confirmingSaleId = undefined;
        const result = commitWarehouseAmmoMerge(window.localStorage, item.id);
        if (result.ok) {
          this.profile = result.profile;
          this.profileStatus = result.loadStatus;
          this.notice = `已合并至 ${result.item?.quantity ?? 0}/${formatAmmo(60, item.ammoType)}。`;
        } else {
          this.notice = result.error === "invalid_selection" ? "没有整备状态相同的可合并弹药。" : "弹药合并未完成。";
        }
        this.render();
      });
    }
    if (this.notice) this.addText(946, 540, this.notice, { fontSize: "11px", color: "#d6a35c", wordWrap: { width: 284 } });
  }

  private handlePreparedToggle(item: ItemInstance): void {
    const inPreparation = this.view === "preparation";
    const result = commitPreparedToggle(window.localStorage, item.id, inPreparation ? { fitForDeployment: true } : undefined);
    if (!result.ok) {
      this.notice = result.error === "invalid_selection"
        ? inPreparation ? "出战负载放不下，请先移回一些物品。" : "近战、远程和护甲各只能整备一件。"
        : "整备失败，仓库或存档状态已经改变。";
      this.reloadProfile();
      this.render();
      return;
    }
    this.profile = result.profile;
    this.profileStatus = result.loadStatus;
    this.notice = this.profile.preparedItemIds.includes(item.id) ? `已整备 ${item.name}。` : `已取消整备 ${item.name}。`;
    this.render();
  }

  private drawPurchaseDetail(product: MarketCatalogItem | undefined): void {
    this.addText(946, 50, "购买详情", { fontSize: "18px", fontStyle: "bold", color: "#e3e8e9" });
    if (!product) return;
    const item = { ...product.item, id: `catalog:${product.sku}` } as ItemInstance;
    const presentation = describeItem(item);
    this.drawItemIcon(item, 990, 126, 0.88);
    this.addText(1040, 94, item.name, { fontSize: "17px", fontStyle: "bold", color: "#e3e8e9" });
    this.addText(1040, 124, `${presentation.rarityLabel} · ${presentation.category}`, { fontSize: "12px", color: this.rarityTextColor(item.rarity) });
    this.drawStatRow(946, 192, "售价", `${product.price} 灰烬币`, "#e4b45e");
    this.drawStatRow(946, 228, "尺寸", `${item.width}×${item.height}`);
    if (item.quantity !== undefined) this.drawStatRow(946, 264, "弹药数量", `${item.quantity}/${item.maxQuantity ?? 60}`);
    if (item.medicalStats) this.drawStatRow(946, 264, "使用时间", `${item.medicalStats.useTimeMs / 1000} 秒`);
    this.addText(946, 316, presentation.purpose, { fontSize: "12px", color: "#aeb8bb", wordWrap: { width: 282, useAdvancedWrap: true }, lineSpacing: 6 });
    const canBuy = this.profile.credits >= product.price && this.profileStatus !== "unavailable" && this.profileStatus !== "unsupported";
    this.createButton(946, 430, 284, 42, canBuy ? `购买  -${product.price}` : `余额不足 · 需要 ${product.price}`, "primary", () => this.handlePurchase(product), canBuy);
    if (this.notice) this.addText(946, 490, this.notice, { fontSize: "12px", color: "#d6a35c", wordWrap: { width: 284 } });
  }

  private handlePurchase(product: MarketCatalogItem): void {
    const transactionId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const result = commitMarketPurchase(window.localStorage, product.sku, transactionId);
    if (!result.ok) {
      this.notice = result.error === "insufficient_credits" ? "灰烬币不足。" : "购买失败，存档状态已改变。";
      this.reloadProfile();
      this.render();
      return;
    }
    this.profile = result.profile;
    this.profileStatus = result.loadStatus;
    this.notice = `已购买 ${product.item.name}，物品已送入仓库。`;
    this.game.events.emit("hud:banner", this.notice);
    this.render();
  }


  private handleArmorRepair(item: ItemInstance): void {
    this.confirmingSaleId = undefined;
    const result = commitWarehouseArmorRepair(window.localStorage, item.id);
    if (result.ok) {
      this.profile = result.profile;
      this.profileStatus = result.loadStatus;
      this.notice = `已维修 ${item.name}`;
    } else {
      this.reloadProfile();
      this.notice = result.error === "insufficient_credits" ? "灰烬币不足。" : "当前无法维修这件护甲。";
    }
    this.render();
  }

  private handleSale(item: ItemInstance): void {
    if (this.confirmingSaleId !== item.id) {
      this.confirmingSaleId = item.id;
      this.notice = "再次点击确认，出售后无法撤销。";
      this.render();
      return;
    }
    const result = commitWarehouseSale(window.localStorage, item.id);
    if (!result.ok) {
      this.notice = result.error === "item_not_found" ? "物品已不在仓库中。" : "存档不可用，出售未执行。";
      this.confirmingSaleId = undefined;
      this.reloadProfile();
      this.render();
      return;
    }
    this.profile = result.profile;
    this.profileStatus = result.loadStatus ?? this.profileStatus;
    this.selectedItemId = this.profile.warehouse[0]?.id;
    this.confirmingSaleId = undefined;
    this.notice = `已出售 ${result.item.name}，获得 ${result.payout} 灰烬币。`;
    this.game.events.emit("hud:banner", this.notice);
    this.render();
  }

  private drawEmptyDetail(message: string): void {
    this.addText(1088, 330, message, { fontSize: "15px", color: "#6f7c81" }).setOrigin(0.5);
  }

  private createNavButton(
    x: number,
    y: number,
    width: number,
    height: number,
    entry: { view: HubView; label: string; key: string },
    active: boolean,
  ): void {
    if (active) this.graphics.fillStyle(0xd3923c, 1).fillRect(x, y + 4, 3, height - 8);
    const button = this.add.rectangle(x + 6, y, width - 6, height, active ? 0x182126 : 0x10171b, 1)
      .setOrigin(0).setDepth(4).setInteractive({ useHandCursor: true });
    button.on(Phaser.Input.Events.POINTER_OVER, () => button.setFillStyle(0x1d282d, 1));
    button.on(Phaser.Input.Events.POINTER_OUT, () => button.setFillStyle(active ? 0x182126 : 0x10171b, 1));
    button.on(Phaser.Input.Events.POINTER_DOWN, () => this.openView(entry.view));
    this.objects.push(button);
    this.addText(x + 22, y + 11, entry.label, { fontSize: "14px", fontStyle: active ? "bold" : "normal", color: active ? "#e3e8e9" : "#9aa6aa" });
    this.addText(x + width - 14, y + 13, entry.key, { fontFamily: MONO, fontSize: "11px", color: "#59666b" }).setOrigin(1, 0);
  }

  private createButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    tone: "primary" | "secondary" | "danger",
    action: () => void,
    enabled = true,
  ): Phaser.GameObjects.Rectangle {
    const colors = tone === "primary"
      ? { base: 0xb8742d, hover: 0xd3923c, stroke: 0xe4b45e, text: "#fff0d2" }
      : tone === "danger"
        ? { base: 0x32191a, hover: 0x4b2221, stroke: 0x9b4b47, text: "#e08b84" }
        : { base: 0x121b20, hover: 0x1b292f, stroke: 0x536068, text: "#d7dfe1" };
    const button = this.add.rectangle(x, y, width, height, enabled ? colors.base : 0x111518, 1)
      .setOrigin(0).setStrokeStyle(1, enabled ? colors.stroke : 0x2a3033, 0.95).setDepth(5);
    if (enabled) {
      button.setInteractive({ useHandCursor: true });
      button.on(Phaser.Input.Events.POINTER_OVER, () => button.setFillStyle(colors.hover, 1));
      button.on(Phaser.Input.Events.POINTER_OUT, () => button.setFillStyle(colors.base, 1));
      button.on(Phaser.Input.Events.POINTER_DOWN, action);
    }
    this.objects.push(button);
    this.addText(x + width / 2, y + height / 2, label, {
      fontSize: tone === "primary" ? "15px" : "13px",
      fontStyle: "bold",
      color: enabled ? colors.text : "#586166",
    }).setOrigin(0.5);
    return button;
  }

  private drawPanel(x: number, y: number, width: number, height: number): void {
    this.graphics.fillStyle(0x0b1116, 0.97).fillRoundedRect(x, y, width, height, 8);
    this.graphics.lineStyle(1, 0x374249, 0.85).strokeRoundedRect(x, y, width, height, 8);
  }

  private drawStatRow(x: number, y: number, label: string, value: string, valueColor = "#c7d0d2"): void {
    this.addText(x, y, label, { fontSize: "12px", color: "#7f8c91" });
    this.addText(x + 282, y, value, { fontFamily: MONO, fontSize: "13px", fontStyle: "bold", color: valueColor }).setOrigin(1, 0);
  }

  private drawHunterEmblem(x: number, y: number): void {
    this.graphics.fillStyle(0x171f23, 1).fillCircle(x, y, 38);
    this.graphics.lineStyle(2, 0x536068, 0.8).strokeCircle(x, y, 38);
    this.graphics.fillStyle(0x40484b, 1).fillCircle(x, y - 5, 16);
    this.graphics.fillStyle(0x272e31, 1).fillTriangle(x - 25, y + 28, x, y - 2, x + 25, y + 28);
    this.graphics.lineStyle(3, 0xd3923c, 0.72).lineBetween(x - 11, y - 6, x + 10, y - 6);
  }

  private drawItemIcon(item: ItemInstance, centerX: number, centerY: number, scale: number): void {
    const graphics = this.add.graphics().setDepth(6);
    const color = this.rarityColor(item.rarity);
    graphics.fillStyle(0x080c0f, 1).fillCircle(centerX, centerY, 25 * scale);
    graphics.lineStyle(2 * scale, color, 0.9).strokeCircle(centerX, centerY, 25 * scale);
    const artwork = addInventoryIcon(this, inventoryIcon(item), centerX, centerY, 47 * scale, 47 * scale, 6);
    if (artwork) {
      this.objects.push(graphics, artwork);
      return;
    }
    graphics.fillStyle(color, 0.86);
    if (item.icon === "blade" || item.icon === "axe") {
      graphics.fillTriangle(centerX - 5 * scale, centerY + 17 * scale, centerX + 4 * scale, centerY - 18 * scale, centerX + 10 * scale, centerY - 11 * scale);
      graphics.fillStyle(0x8b5a35, 1).fillRect(centerX - 8 * scale, centerY + 10 * scale, 16 * scale, 5 * scale);
    } else if (item.icon === "gem" || item.icon === "relic") {
      graphics.fillPoints([
        new Phaser.Geom.Point(centerX, centerY - 18 * scale),
        new Phaser.Geom.Point(centerX + 16 * scale, centerY),
        new Phaser.Geom.Point(centerX, centerY + 18 * scale),
        new Phaser.Geom.Point(centerX - 16 * scale, centerY),
      ], true);
    } else if (item.icon === "armor" || item.icon === "helm") {
      graphics.fillRoundedRect(centerX - 15 * scale, centerY - 15 * scale, 30 * scale, 30 * scale, 8 * scale);
      graphics.fillStyle(0x11171a, 1).fillRect(centerX - 11 * scale, centerY - 2 * scale, 22 * scale, 5 * scale);
    } else {
      graphics.fillRoundedRect(centerX - 13 * scale, centerY - 17 * scale, 26 * scale, 34 * scale, 7 * scale);
    }
    this.objects.push(graphics);
  }

  private addText(x: number, y: number, text: string, style: Phaser.Types.GameObjects.Text.TextStyle): Phaser.GameObjects.Text {
    const object = this.add.text(x, y, text, { fontFamily: FONT, ...style }).setDepth(7);
    this.objects.push(object);
    return object;
  }

  private rarityColor(rarity: ItemRarity | undefined): number {
    return { common: 0x8f9a9e, magic: 0x4d9fdc, rare: 0xa56de2, red: 0xc64a3f }[rarity ?? "common"];
  }

  private rarityTextColor(rarity: ItemRarity | undefined): string {
    return { common: "#9facb0", magic: "#67b7ed", rare: "#bd8df0", red: "#e06458" }[rarity ?? "common"];
  }

  private profileStatusText(): string {
    return {
      new: "本地档案 · 新建",
      loaded: "本地档案 · 已载入",
      recovered: "本地档案 · 已恢复",
      unavailable: "存档不可用",
      unsupported: "存档版本过新",
    }[this.profileStatus];
  }

  private clearObjects(): void {
    for (const object of this.objects) object.destroy();
    this.objects = [];
  }
}
