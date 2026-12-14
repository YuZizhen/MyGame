import Phaser from "phaser";
import { configureInterface, RENDER_SCALE, VIEW_HEIGHT, VIEW_WIDTH } from "./Display";
import { AMMO_INFO, formatAmmo } from "../domain/relicWeapons";
import { corruptionBoostLabel, corruptionEffects, formatCorruption, itemCorruption, MAX_EFFECTIVE_CORRUPTION } from "./Corruption";
import { createCorruptionVignette } from "./CorruptionArtwork";
import { CHEST_GRID_SIZE } from "./ChestGrid";
import { chestArtworkKey } from "./ChestArtwork";
import { CHEST_DETAILS } from "./ChestCatalog";
import { addInventoryIcon, inventoryIcon, weaponArtworkKey } from "./InventoryArtwork";
import { repairArmor } from "../domain/armor";
import {
  containerCapacity,
  containerUsedCells,
  itemCurrentValue,
  listContainerItems,
  loadoutCorruption,
  moveStoredItemToPosition,
  pocketLayoutBounds,
  rotatedSize,
  weaponSlotFor,
  weaponDamagePerSecond,
  type ContainerState,
  type ItemInstance,
  type StoredContainerSlot,
} from "../domain/loadout";
import { compareWeaponStats, describeItem, type WeaponComparisonDirection } from "./itemPresentation";
import { TERRAIN_TILES } from "./types";
import type {
  ExtractionOutcomeUi,
  ExtractionPreview,
  ExtractionUiState,
  HudState,
  LootItem,
  LootRarity,
  LootUiState,
  PauseMenuState,
  PauseMenuSection,
  RuntimeMapState,
} from "./types";

const DEFAULT_HUD: HudState = {
  hp: 100,
  maxHp: 100,
  objective: "探索灰烬地穴，寻找遗迹守门人",
  roomsExplored: 1,
  totalRooms: 20,
  bossHp: 0,
  bossMaxHp: 0,
  bossActive: false,
  potions: 2,
  corruption: 0,
  weaponName: "应急短刃",
  weaponKind: "melee",
  loadedAmmo: 0,
  magazineSize: 0,
  reserveAmmo: 0,
  quickSlots: [
    { key: "1", label: "应急短刃", kind: "weapon", selected: true },
    { key: "2", label: "远程槽为空", kind: "weapon", selected: false },
    { key: "3", label: "空", kind: "medicine", selected: false },
    { key: "4", label: "特殊药剂 · 未开放", kind: "medicine", selected: false },
  ],
  rollReady: true,
  interactionPrompt: "",
  inventoryUsed: 0,
  inventoryCapacity: 42,
  state: "playing",
};

const LOOT_HINT = "自动逐件搜索 · 单击查看 · 双击或数字键拾取 · E / Tab / Esc 关闭";
const CHEST_CELL = 39;
const LOADOUT_HINT = "整理时战斗继续 · 单击查看 · 拖拽整理 · Shift 点击旋转 · E / Tab / Esc 关闭";

interface LoadoutDropZone {
  container: StoredContainerSlot;
  pocketId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cell: number;
}

interface ItemDetailAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ItemDetailSelection = (
  | { source: "chest"; itemId: string; chestId: string; confirmingDiscard?: false }
  | { source: "weapon" | "rangedWeapon" | "armor"; itemId: string; confirmingDiscard?: false }
  | { source: StoredContainerSlot; itemId: string; confirmingDiscard: boolean }
) & { anchor: ItemDetailAnchor };

export class HudScene extends Phaser.Scene {
  private hudState: HudState = { ...DEFAULT_HUD };
  private statusGraphics!: Phaser.GameObjects.Graphics;
  private quickbarGraphics!: Phaser.GameObjects.Graphics;
  private quickIcons: (Phaser.GameObjects.Image | undefined)[] = [];
  private minimapGraphics!: Phaser.GameObjects.Graphics;
  private objectiveText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private corruptionText!: Phaser.GameObjects.Text;
  private corruptionBenefitText!: Phaser.GameObjects.Text;
  private chestOddsText!: Phaser.GameObjects.Text;
  private corruptionVignette!: Phaser.GameObjects.Image;
  private profileText!: Phaser.GameObjects.Text;
  private quickSlotTexts: Phaser.GameObjects.Text[] = [];
  private bossNameText!: Phaser.GameObjects.Text;
  private bannerText!: Phaser.GameObjects.Text;
  private resultBackdrop!: Phaser.GameObjects.Rectangle;
  private resultText!: Phaser.GameObjects.Text;
  private interactionText!: Phaser.GameObjects.Text;
  private lootGraphics!: Phaser.GameObjects.Graphics;
  private lootTitle!: Phaser.GameObjects.Text;
  private lootHint!: Phaser.GameObjects.Text;
  private lootObjects: Phaser.GameObjects.GameObject[] = [];
  private loadoutDropZones: LoadoutDropZone[] = [];
  private lootSearchProgressItemId?: string;
  private lootSearchProgressFill?: Phaser.GameObjects.Rectangle;
  private lootSearchProgressText?: Phaser.GameObjects.Text;
  private lootMessageVersion = 0;
  private lootState?: LootUiState;
  private itemDetailSelection?: ItemDetailSelection;
  private lastChestItemClick?: { itemId: string; at: number };
  private chestItemSingleClickTimer?: Phaser.Time.TimerEvent;
  private extractionGraphics!: Phaser.GameObjects.Graphics;
  private extractionObjects: Phaser.GameObjects.GameObject[] = [];
  private pauseGraphics!: Phaser.GameObjects.Graphics;
  private pauseObjects: Phaser.GameObjects.GameObject[] = [];
  private pauseState: PauseMenuState = { open: false, section: "main" };
  private lastExtractionOutcome?: ExtractionOutcomeUi;
  private lastMapDraw = 0;
  private lastMapRevision = -1;

  constructor() {
    super("HudScene");
  }

  create(): void {
    configureInterface(this);
    this.registry.set("itemDetailOpen", false);
    this.input.mouse?.disableContextMenu();
    this.input.dragDistanceThreshold = 9 * RENDER_SCALE;
    this.corruptionVignette = createCorruptionVignette(this).setDisplaySize(VIEW_WIDTH, VIEW_HEIGHT);
    this.statusGraphics = this.add.graphics();
    this.quickbarGraphics = this.add.graphics().setDepth(20);
    this.quickIcons = [];
    this.minimapGraphics = this.add.graphics();
    this.lootGraphics = this.add.graphics().setDepth(100);
    this.extractionGraphics = this.add.graphics().setDepth(120);
    this.pauseGraphics = this.add.graphics().setDepth(200);

    this.objectiveText = this.add.text(51, 27, "", {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "17px",
      color: "#f3d8ac",
      stroke: "#080b0f",
      strokeThickness: 5,
    });

    this.statusText = this.add.text(31, 71, "", {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "15px",
      lineSpacing: 3,
      color: "#c8d0d2",
      stroke: "#080b0f",
      strokeThickness: 4,
    });

    this.corruptionText = this.add.text(31, 144, "", {
      fontFamily: "Consolas, Microsoft YaHei, monospace",
      fontSize: "14px",
      fontStyle: "bold",
      color: "#78858a",
      stroke: "#080b0f",
      strokeThickness: 4,
      align: "center",
    });
    this.corruptionBenefitText = this.add.text(352, 146, "", {
      fontFamily: "Microsoft YaHei, sans-serif", fontSize: "13px", color: "#c4a7dc",
    }).setOrigin(1, 0);

    this.profileText = this.add.text(31, 119, "", {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "14px",
      color: "#9facb0",
      stroke: "#080b0f",
      strokeThickness: 4,
    });

    this.quickSlotTexts = Array.from({ length: 4 }, () => this.add.text(0, 0, "", {
      fontFamily: "Microsoft YaHei, sans-serif", fontSize: "13px", color: "#cbd2d4", align: "center",
    }).setOrigin(0.5).setDepth(21));

    this.bossNameText = this.add
      .text(640, 30, "遗迹守门人", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "18px",
        color: "#f3ddd4",
        stroke: "#080b0f",
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.bannerText = this.add
      .text(640, 138, "", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "28px",
        fontStyle: "bold",
        color: "#ffb347",
        stroke: "#080b0f",
        strokeThickness: 7,
        align: "center",
      })
      .setOrigin(0.5)
      .setAlpha(0);

    this.interactionText = this.add
      .text(640, 618, "", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "18px",
        fontStyle: "bold",
        color: "#f2d399",
        backgroundColor: "rgba(8, 11, 15, 0.82)",
        padding: { x: 16, y: 9 },
        stroke: "#080b0f",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setVisible(false);
    this.chestOddsText = this.add.text(640, 575, "", {
      fontFamily: "Microsoft YaHei, sans-serif", fontSize: "15px", color: "#e2c2ff",
      backgroundColor: "rgba(12, 8, 18, 0.9)", padding: { x: 14, y: 8 },
    }).setOrigin(0.5).setVisible(false);

    this.lootTitle = this.add
      .text(640, 88, "", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "25px",
        fontStyle: "bold",
        color: "#f0e4d2",
      })
      .setOrigin(0.5)
      .setDepth(102)
      .setVisible(false);

    this.lootHint = this.add
      .text(640, 628, LOOT_HINT, {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "16px",
        color: "#aeb9bc",
      })
      .setOrigin(0.5)
      .setDepth(102)
      .setVisible(false);

    this.resultBackdrop = this.add
      .rectangle(640, 360, 1280, 720, 0x030506, 0.82)
      .setVisible(false);
    this.resultText = this.add
      .text(640, 360, "", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "34px",
        fontStyle: "bold",
        color: "#f4d69b",
        stroke: "#080b0f",
        strokeThickness: 8,
        align: "center",
        lineSpacing: 14,
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.game.events.on("hud:update", this.handleHudUpdate, this);
    this.game.events.on("hud:banner", this.handleBanner, this);
    this.game.events.on("hud:reset", this.handleReset, this);
    this.game.events.on("loot:state", this.handleLootState, this);
    this.game.events.on("loot:message", this.handleLootMessage, this);
    this.game.events.on("loot:search-progress", this.handleLootSearchProgress, this);
    this.game.events.on("input:item-detail-close", this.closeItemDetail, this);
    this.game.events.on("extraction:state", this.handleExtractionState, this);
    this.game.events.on("extraction:result", this.handleExtractionResult, this);
    this.game.events.on("pause:state", this.handlePauseState, this);
    this.game.events.on("pause:escape", this.handlePauseEscape, this);
    this.game.events.on("audio:settings-changed", this.handleAudioSettingsChanged, this);
    this.input.keyboard?.on("keydown", this.handlePauseKeyDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.removeListeners, this);

    this.renderStatus();
  }

  update(time: number): void {
    if (this.pauseState.open) return;
    if (time - this.lastMapDraw > 140) {
      this.lastMapDraw = time;
      this.drawMinimap();
    }
  }

  private handleHudUpdate(state: HudState): void {
    const previousState = this.hudState.state;
    this.hudState = { ...state };
    this.renderStatus();

    if (previousState !== state.state && state.state !== "playing") {
      const won = state.state === "won";
      const outcome = this.lastExtractionOutcome;
      const successText = outcome
        ? outcome.mode === "drop_pack"
          ? `${outcome.dropsBackpack ? "丢包撤离成功" : "提前撤离成功"}\n保留 ${outcome.retainedItemCount} 件 · 丢弃 ${outcome.droppedItemCount} 件\n带出价值 ${outcome.retainedValue} · 腐化 ${formatCorruption(outcome.corruptionBefore)} → ${formatCorruption(outcome.corruptionAfter)}${outcome.persisted ? `\n仓库累计价值 ${outcome.totalExtractedValue ?? outcome.retainedValue}` : "\n本地存档不可用，本次结果未保存"}`
          : `完整撤离成功\n带出 ${outcome.retainedItemCount} 件 · 价值 ${outcome.retainedValue}\n腐化 ${formatCorruption(outcome.corruptionAfter)}${outcome.persisted ? `\n仓库累计价值 ${outcome.totalExtractedValue ?? outcome.retainedValue}` : "\n本地存档不可用，本次结果未保存"}`
        : "撤离成功\n战利品已安全带出";
      this.resultBackdrop.setVisible(true);
      this.resultText
        .setText(
          won
            ? `${successText}\n\n按 R 返回灰烬前厅`
            : "你倒在了灰烬地穴\n本次携带的装备与物资已遗失\n\n按 R 返回灰烬前厅",
        )
        .setColor(won ? "#f4d69b" : "#d88479")
        .setVisible(true);
    }
  }

  private handleBanner(message: string): void {
    this.bannerText.setText(message).setAlpha(1).setScale(0.96);
    this.tweens.killTweensOf(this.bannerText);
    this.tweens.add({
      targets: this.bannerText,
      alpha: 0,
      scale: 1.04,
      duration: 2200,
      ease: "Sine.easeOut",
      delay: 600,
    });
  }

  private handleReset(): void {
    this.hudState = { ...DEFAULT_HUD };
    this.resultBackdrop.setVisible(false);
    this.resultText.setVisible(false);
    this.bannerText.setAlpha(0);
    this.lastExtractionOutcome = undefined;
    this.lastMapRevision = -1;
    this.handleLootState({
      open: false,
      chestItems: [],
    });
    this.handleExtractionState({ open: false });
    this.handlePauseState({ open: false, section: "main" });
    this.renderStatus();
  }

  private handlePauseState(state: PauseMenuState): void {
    this.pauseState = { ...state };
    this.registry.set("pauseMenuOpen", state.open);
    this.renderPauseMenu();
  }

  private handlePauseEscape(): void {
    if (!this.pauseState.open) return;
    if (this.pauseState.section !== "main") this.setPauseSection("main");
    else this.game.events.emit("pause:resume");
  }

  private handlePauseKeyDown(event: KeyboardEvent): void {
    if (!this.pauseState.open || event.repeat) return;
    if (event.code === "Digit1" || event.code === "Numpad1" || (event.code === "Enter" && this.pauseState.section === "main")) {
      this.game.events.emit("pause:resume");
    } else if (event.code === "Digit2" || event.code === "Numpad2") {
      this.setPauseSection("settings");
    } else if (event.code === "Digit3" || event.code === "Numpad3") {
      this.setPauseSection("guide");
    } else if (this.pauseState.section === "settings" && event.code === "ArrowLeft") {
      this.adjustAudioVolume(-0.1);
    } else if (this.pauseState.section === "settings" && event.code === "ArrowRight") {
      this.adjustAudioVolume(0.1);
    }
  }

  private handleAudioSettingsChanged(): void {
    if (this.pauseState.open && this.pauseState.section === "settings") this.renderPauseMenu();
  }

  private setPauseSection(section: PauseMenuSection): void {
    if (!this.pauseState.open) return;
    this.pauseState = { open: true, section };
    this.renderPauseMenu();
  }

  private renderPauseMenu(): void {
    this.clearPauseObjects();
    this.pauseGraphics.clear();
    if (!this.pauseState.open) return;

    this.pauseGraphics.fillStyle(0x020405, 0.74).fillRect(0, 0, 1280, 720);
    this.pauseGraphics.fillStyle(0x0b1116, 0.99).fillRoundedRect(365, 120, 550, 480, 7);
    this.pauseGraphics.lineStyle(1, 0x3a464d, 1).strokeRoundedRect(365, 120, 550, 480, 7);
    this.pauseGraphics.lineStyle(1, 0x273138, 1).lineBetween(365, 178, 915, 178);
    this.pauseGraphics.lineStyle(1, 0x273138, 1).lineBetween(519, 178, 519, 600);
    this.addPauseText(389, 139, "游戏已暂停", { fontSize: "22px", fontStyle: "bold", color: "#e3e8e9" });
    this.addPauseText(891, 146, "Esc 返回", { fontSize: "12px", color: "#7f8c91" }).setOrigin(1, 0);

    this.createPauseNavButton(383, 202, "[1] 继续游戏", this.pauseState.section === "main", () => this.game.events.emit("pause:resume"));
    this.createPauseNavButton(383, 250, "[2] 设置", this.pauseState.section === "settings", () => this.setPauseSection("settings"));
    this.createPauseNavButton(383, 298, "[3] 游戏介绍", this.pauseState.section === "guide", () => this.setPauseSection("guide"));

    if (this.pauseState.section === "settings") this.drawPauseSettings();
    else if (this.pauseState.section === "guide") this.drawPauseGuide();
    else this.drawPauseOverview();
  }

  private drawPauseOverview(): void {
    this.addPauseText(545, 205, "灰烬地穴", { fontSize: "20px", fontStyle: "bold", color: "#e2d4b5" });
    this.addPauseText(545, 244, `探索进度  ${this.hudState.roomsExplored} / ${this.hudState.totalRooms}`, { fontSize: "14px", color: "#c7d0d2" });
    this.addPauseText(545, 276, `生命 ${Math.ceil(this.hudState.hp)}/${this.hudState.maxHp} · 医疗 ${this.hudState.potions} · 腐化 ${formatCorruption(this.hudState.corruption)}`, { fontSize: "14px", color: "#c7d0d2" });
    this.addPauseText(545, 318, "当前目标", { fontSize: "12px", fontStyle: "bold", color: "#d3923c" });
    this.addPauseText(545, 345, this.hudState.objective, {
      fontSize: "14px", color: "#aeb8bb", wordWrap: { width: 335, useAdvancedWrap: true }, lineSpacing: 5,
    });
    this.pauseGraphics.lineStyle(1, 0x273138, 1).lineBetween(545, 408, 885, 408);
    this.addPauseText(545, 433, "当前行动只保存在本次游戏中。\n请完成撤离后再关闭页面。", {
      fontSize: "13px", color: "#7f8c91", lineSpacing: 8,
    });
    this.addPauseText(545, 548, "Enter / Esc 继续游戏", { fontSize: "12px", color: "#6f7c81" });
  }

  private drawPauseSettings(): void {
    const volume = Number(this.registry.get("audioVolume") ?? 0.42);
    const muted = this.registry.get("audioMuted") === true;
    this.addPauseText(545, 205, "声音设置", { fontSize: "18px", fontStyle: "bold", color: "#e3e8e9" });
    this.addPauseText(545, 246, "主音量", { fontSize: "13px", color: "#96a3a7" });
    this.pauseGraphics.fillStyle(0x303a40, 1).fillRoundedRect(616, 253, 176, 4, 2);
    this.pauseGraphics.fillStyle(0xd3923c, muted ? 0.35 : 1).fillRoundedRect(616, 253, 176 * Phaser.Math.Clamp(volume, 0, 1), 4, 2);
    this.addPauseText(875, 242, `${Math.round(volume * 100)}%`, { fontFamily: "Consolas, monospace", fontSize: "13px", color: muted ? "#68757a" : "#e0e6e7" }).setOrigin(1, 0);
    this.createPauseActionButton(545, 277, 72, "− 10", () => this.adjustAudioVolume(-0.1));
    this.createPauseActionButton(625, 277, 72, "+ 10", () => this.adjustAudioVolume(0.1));
    this.createPauseActionButton(705, 277, 170, muted ? "开启声音  M" : "静音声音  M", () => this.game.events.emit("audio:set-muted", !muted));

    this.pauseGraphics.lineStyle(1, 0x273138, 1).lineBetween(545, 333, 885, 333);
    this.addPauseText(545, 352, "操作", { fontSize: "13px", fontStyle: "bold", color: "#d3923c" });
    const controls = [
      ["移动", "W A S D"], ["攻击", "鼠标左键 / 空格"], ["翻滚", "Shift"], ["搜索 / 互动", "按住 E"],
      ["医疗 / 甲修", "Q / H"], ["打开行囊", "Tab"], ["暂停 / 返回", "Esc"],
    ];
    controls.forEach(([label, key], index) => {
      const y = 383 + index * 25;
      this.addPauseText(545, y, label, { fontSize: "12px", color: "#879499" });
      this.addPauseText(875, y, key, { fontFamily: "Consolas, Microsoft YaHei, monospace", fontSize: "12px", color: "#e0e6e7" }).setOrigin(1, 0);
    });
  }

  private drawPauseGuide(): void {
    this.addPauseText(545, 205, "灰烬地穴", { fontSize: "20px", fontStyle: "bold", color: "#e2d4b5" });
    this.addPauseText(545, 240, "单机 PvE 暗黑搜打撤", { fontSize: "13px", color: "#d3923c" });
    this.addPauseText(545, 278, `腐化强化刚交战的小怪，也提高其掉箱率。\n地图宝箱按首次开启时的腐化提高品质。\n怪物掉箱及其品质按交战和击败时的较低值。\n增益在 ${MAX_EFFECTIVE_CORRUPTION} 点达到上限。\n\n丢包撤离保留武器、已穿戴护甲与胸挂。`, {
      fontSize: "14px", color: "#aeb8bb", lineSpacing: 6, wordWrap: { width: 335, useAdvancedWrap: true },
    });
    this.pauseGraphics.lineStyle(1, 0x273138, 1).lineBetween(545, 457, 885, 457);
    this.addPauseText(545, 474, `新交战小怪掉箱概率 · ${corruptionBoostLabel(this.hudState.corruption)}`, {
      fontSize: "13px", fontStyle: "bold", color: "#d0a2f1",
    });
    this.addPauseText(545, 548, "Esc 返回暂停首页", { fontSize: "12px", color: "#6f7c81" });
  }

  private adjustAudioVolume(delta: number): void {
    const current = Number(this.registry.get("audioVolume") ?? 0.42);
    this.game.events.emit("audio:set-volume", Phaser.Math.Clamp(Math.round((current + delta) * 100) / 100, 0, 1));
  }

  private createPauseNavButton(x: number, y: number, label: string, active: boolean, action: () => void): void {
    if (active) this.pauseGraphics.fillStyle(0xd3923c, 1).fillRect(x, y + 4, 3, 32);
    const button = this.add.rectangle(x + 7, y, 126, 40, active ? 0x182229 : 0x10181d, 1)
      .setOrigin(0).setDepth(202).setInteractive({ useHandCursor: true });
    button.on(Phaser.Input.Events.POINTER_OVER, () => button.setFillStyle(0x1d282d, 1));
    button.on(Phaser.Input.Events.POINTER_OUT, () => button.setFillStyle(active ? 0x182229 : 0x10181d, 1));
    button.on(Phaser.Input.Events.POINTER_DOWN, action);
    this.pauseObjects.push(button);
    this.addPauseText(x + 20, y + 11, label, { fontSize: "13px", fontStyle: active ? "bold" : "normal", color: active ? "#e3e8e9" : "#9aa6aa" });
  }

  private createPauseActionButton(x: number, y: number, width: number, label: string, action: () => void): void {
    const button = this.add.rectangle(x, y, width, 34, 0x111a1f, 1).setOrigin(0)
      .setStrokeStyle(1, 0x536068, 1).setDepth(202).setInteractive({ useHandCursor: true });
    button.on(Phaser.Input.Events.POINTER_OVER, () => button.setFillStyle(0x1b282e, 1));
    button.on(Phaser.Input.Events.POINTER_OUT, () => button.setFillStyle(0x111a1f, 1));
    button.on(Phaser.Input.Events.POINTER_DOWN, action);
    this.pauseObjects.push(button);
    this.addPauseText(x + width / 2, y + 17, label, { fontSize: "12px", fontStyle: "bold", color: "#d7dfe1" }).setOrigin(0.5);
  }

  private addPauseText(x: number, y: number, text: string, style: Phaser.Types.GameObjects.Text.TextStyle): Phaser.GameObjects.Text {
    const object = this.add.text(x, y, text, { fontFamily: "Microsoft YaHei, sans-serif", ...style }).setDepth(203);
    this.pauseObjects.push(object);
    return object;
  }

  private clearPauseObjects(): void {
    this.pauseObjects.forEach((object) => object.destroy());
    this.pauseObjects = [];
  }

  private handleExtractionResult(outcome: ExtractionOutcomeUi): void {
    this.lastExtractionOutcome = outcome;
  }

  private handleExtractionState(state: ExtractionUiState): void {
    this.clearExtractionObjects();
    this.extractionGraphics.clear();
    const preview = state.normal ?? state.dropPack;
    if (!state.open || !preview) return;

    const dropExit = preview.mode === "drop_pack";
    this.extractionGraphics.fillStyle(0x020405, 0.92).fillRect(0, 0, 1280, 720);
    this.extractionGraphics.fillStyle(0x0b1116, 1).fillRoundedRect(112, 72, 1056, 560, 22);
    this.extractionGraphics.lineStyle(2, 0x62d48c, 0.7).strokeRoundedRect(112, 72, 1056, 560, 22);
    const title = this.add
      .text(640, 112, dropExit ? (preview.dropsBackpack ? "丢包撤离点" : "提前撤离点") : "守门人传送门", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "30px",
        fontStyle: "bold",
        color: "#f0e4d2",
      })
      .setOrigin(0.5)
      .setDepth(123);
    const subtitle = this.add
      .text(640, 151, dropExit ? "无需击败首领" : "击败首领后开放，可完整带出本次负载", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "16px",
        color: "#9facb0",
      })
      .setOrigin(0.5)
      .setDepth(123);
    this.extractionObjects.push(title, subtitle);
    this.createExtractionCard(preview, 415, 190, 450, 340);
    const hint = this.add
      .text(640, 582, "按 1 或点击卡片确认撤离 · Esc 返回继续探索", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "16px",
        color: "#aeb9bc",
      })
      .setOrigin(0.5)
      .setDepth(123);
    this.extractionObjects.push(hint);
  }

  private createExtractionCard(
    preview: ExtractionPreview,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    const dropPack = preview.mode === "drop_pack";
    const actionLabel = dropPack ? (preview.dropsBackpack ? "丢包撤离" : "提前撤离") : "完整撤离";
    const accent = dropPack ? 0xd1844b : 0x62d48c;
    const card = this.add
      .rectangle(x, y, width, height, 0x121b20, 1)
      .setOrigin(0)
      .setStrokeStyle(2, accent, 0.88)
      .setDepth(122)
      .setInteractive({ useHandCursor: true });
    card.on(Phaser.Input.Events.POINTER_OVER, () => card.setFillStyle(0x1b292f, 1));
    card.on(Phaser.Input.Events.POINTER_OUT, () => card.setFillStyle(0x121b20, 1));
    card.on(Phaser.Input.Events.POINTER_DOWN, () => {
      this.game.events.emit("extraction:choose", preview.mode);
    });
    const heading = this.add
      .text(x + 28, y + 28, `[1] ${actionLabel}`, {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "27px",
        fontStyle: "bold",
        color: dropPack ? "#e9aa72" : "#82ddb0",
      })
      .setDepth(123);
    const rule = this.add
      .text(
        x + 28,
        y + 82,
        dropPack
          ? `保留武器、已穿戴护甲与胸挂${preview.dropsBackpack ? "\n丢弃背包及背包内全部物品" : ""}`
          : "保留全部负载\n带出所有容器内的物品",
        {
          fontFamily: "Microsoft YaHei, sans-serif",
          fontSize: "18px",
          color: "#d6ddde",
          lineSpacing: 9,
        },
      )
      .setDepth(123);
    const summary = this.add
      .text(
        x + 28,
        y + 180,
        `保留 ${preview.retainedItemCount} 件 · 价值 ${preview.retainedValue}\n丢弃 ${preview.droppedItemCount} 件 · 价值 ${preview.droppedValue}\n腐化 ${formatCorruption(preview.corruptionBefore)} → ${formatCorruption(preview.corruptionAfter)}`,
        {
          fontFamily: "Microsoft YaHei, sans-serif",
          fontSize: "17px",
          color: "#aeb9bc",
          lineSpacing: 10,
        },
      )
      .setDepth(123);
    const action = this.add
      .text(x + width - 28, y + height - 28, "确认撤离  ›", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "18px",
        fontStyle: "bold",
        color: dropPack ? "#e9aa72" : "#82ddb0",
      })
      .setOrigin(1, 1)
      .setDepth(123);
    this.extractionObjects.push(card, heading, rule, summary, action);
  }

  private clearExtractionObjects(): void {
    this.extractionObjects.forEach((object) => object.destroy());
    this.extractionObjects = [];
  }

  private handleLootState(state: LootUiState): void {
    this.lootState = state;
    this.lootMessageVersion += 1;
    this.clearLootObjects();
    this.lootGraphics.clear();
    this.lootTitle.setVisible(false);
    this.lootHint.setVisible(false);
    if (!state.open || !state.loadout) {
      this.chestItemSingleClickTimer?.remove(false);
      this.chestItemSingleClickTimer = undefined;
      this.lastChestItemClick = undefined;
      this.itemDetailSelection = undefined;
      this.registry.set("itemDetailOpen", false);
      return;
    }
    const loadout = state.loadout;

    this.lootGraphics.setVisible(true);
    this.lootGraphics.fillStyle(0x030506, 0.88).fillRect(0, 0, 1280, 720);
    this.lootGraphics.fillStyle(0x0b1216, 0.98).fillRoundedRect(86, 58, 1108, 600, 20);
    this.lootGraphics.lineStyle(2, 0x806849, 0.8).strokeRoundedRect(86, 58, 1108, 600, 20);
    this.lootGraphics.lineStyle(1, 0x3e3931, 0.9).lineBetween(113, 120, 1167, 120);
    this.lootGraphics.fillStyle(0x111a20, 1).fillRoundedRect(110, 130, 320, 458, 14);
    this.lootGraphics.fillStyle(0x111920, 1).fillRoundedRect(452, 130, 718, 458, 14);
    this.lootGraphics.lineStyle(1, 0x344148, 0.9).strokeRoundedRect(110, 130, 320, 458, 14);
    this.lootGraphics.strokeRoundedRect(452, 130, 718, 458, 14);
    for (const [x, y, dx, dy] of [[101, 73, 1, 1], [1179, 73, -1, 1], [101, 643, 1, -1], [1179, 643, -1, -1]]) {
      this.lootGraphics.lineStyle(2, 0xbf9461, 0.65)
        .beginPath().moveTo(x, y + dy * 14).lineTo(x, y).lineTo(x + dx * 14, y).strokePath();
    }

    this.lootTitle.setText(state.chestId ? `${state.chestName ?? "宝箱"} · 搜刮` : "行囊整理").setVisible(true);
    this.lootHint.setText(state.chestId ? LOOT_HINT : LOADOUT_HINT).setColor("#aeb9bc").setVisible(true);
    const closeButton = this.add
      .text(1150, 78, "关闭  E / Esc / Tab  ×", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "16px",
        fontStyle: "bold",
        color: "#d7dfe1",
        backgroundColor: "#202a30",
        padding: { x: 12, y: 14 },
      })
      .setOrigin(1, 0)
      .setDepth(105)
      .setInteractive({ useHandCursor: true });
    closeButton.on(Phaser.Input.Events.POINTER_OVER, () => closeButton.setBackgroundColor("#39474e"));
    closeButton.on(Phaser.Input.Events.POINTER_OUT, () => closeButton.setBackgroundColor("#202a30"));
    closeButton.on(Phaser.Input.Events.POINTER_DOWN, () => this.game.events.emit("input:loot-close"));
    const closeHitArea = this.add
      .zone(1030, 106, 250, 62)
      .setDepth(106)
      .setInteractive({ useHandCursor: true });
    closeHitArea.on(Phaser.Input.Events.POINTER_DOWN, () => this.game.events.emit("input:loot-close"));
    this.lootObjects.push(closeButton, closeHitArea);
    const revealedItemIds = new Set(state.revealedItemIds ?? []);
    const unknownItemCount = state.chestItems.filter((item) => !revealedItemIds.has(item.id)).length;

    const leftHeading = this.add
      .text(
        132,
        150,
        state.chestId
          ? `箱内物品 ${state.chestItems.length}${unknownItemCount > 0 ? ` · 未搜索 ${unknownItemCount}` : " · 已全部识别"}`
          : loadout.backpack ? "已装备背包" : "当前未装备背包",
        {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "18px",
        color: "#d8dedf",
        },
      )
      .setDepth(102);
    const rightHeading = this.add
      .text(474, 150, "出战负载", {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "18px",
        color: "#d8dedf",
      })
      .setDepth(102);
    this.lootObjects.push(leftHeading, rightHeading);
    this.lootObjects.push(this.add.text(1146, 152, `携带腐化 ${formatCorruption(loadoutCorruption(loadout))}`, {
      fontFamily: "Microsoft YaHei, sans-serif", fontSize: "15px", color: "#dfacff",
    }).setOrigin(1, 0).setDepth(103));

    if (!state.chestId && loadout.backpack) this.drawBackpackPreview(loadout.backpack);

    if (state.chestId) this.drawChestGrid(state, state.chestId, revealedItemIds);

    this.drawLoadout(loadout, true);
    this.drawItemDetail(state);
  }

  private drawBackpackPreview(backpack: ContainerState): void {
    const portrait = addInventoryIcon(this, "backpack", 270, 354, 222, 269, 103);
    if (!portrait) return;
    const panel = this.add.graphics().setDepth(102);
    panel.fillStyle(0x0b1216, 0.85).fillRoundedRect(132, 190, 276, 353, 10);
    panel.lineStyle(1, 0x7a6144, 0.75).strokeRoundedRect(132, 190, 276, 353, 10);
    panel.lineBetween(153, 478, 387, 478);
    const caption = this.add.text(270, 505, `${backpack.name} · ${containerUsedCells(backpack)}/${containerCapacity(backpack)} 格`, {
      fontFamily: "Microsoft YaHei, sans-serif", fontSize: "14px", color: "#d5c0a1",
    }).setOrigin(0.5).setDepth(103);
    this.lootObjects.push(panel, portrait, caption);
  }

  private handleLootMessage(message: string): void {
    if (!this.lootHint.visible) return;
    const version = ++this.lootMessageVersion;
    this.lootHint.setText(message).setColor("#f2d399");
    this.time.delayedCall(1800, () => {
      if (version !== this.lootMessageVersion || !this.lootHint.visible) return;
      this.lootHint.setText(this.lootState?.chestId ? LOOT_HINT : LOADOUT_HINT).setColor("#aeb9bc");
    });
  }

  private selectItem(selection: ItemDetailSelection): void {
    this.itemDetailSelection = selection;
    this.registry.set("itemDetailOpen", true);
    if (this.lootState) this.handleLootState(this.lootState);
  }

  private closeItemDetail(): void {
    if (!this.itemDetailSelection) return;
    this.chestItemSingleClickTimer?.remove(false);
    this.chestItemSingleClickTimer = undefined;
    this.itemDetailSelection = undefined;
    this.lastChestItemClick = undefined;
    this.registry.set("itemDetailOpen", false);
    if (this.lootState) this.handleLootState(this.lootState);
  }

  private drawItemDetail(state: LootUiState): void {
    const selection = this.itemDetailSelection;
    const loadout = state.loadout;
    if (!selection || !loadout) return;

    let item: LootItem | ItemInstance | undefined;
    if (selection.source === "chest") {
      const revealed = new Set(state.revealedItemIds ?? []);
      item = revealed.has(selection.itemId)
        ? state.chestItems.find((candidate) => candidate.id === selection.itemId)
        : undefined;
    } else if (selection.source === "weapon" || selection.source === "rangedWeapon" || selection.source === "armor") {
      item = loadout[selection.source]?.id === selection.itemId ? loadout[selection.source] : undefined;
    } else {
      const container = loadout[selection.source];
      item = container
        ? listContainerItems(container).find((candidate) => candidate.id === selection.itemId)
        : undefined;
    }
    if (!item) {
      this.itemDetailSelection = undefined;
      this.registry.set("itemDetailOpen", false);
      return;
    }

    const presentation = describeItem(item);
    const rarity = item.rarity ?? "common";
    const rarityColor = this.rarityColor(rarity);
    const panelWidth = item.weaponStats ? 288 : 276;
    const panelHeight = item.weaponStats ? 420 : 360;
    const preferredRight = selection.anchor.x + selection.anchor.width + 12;
    const panelX = Phaser.Math.Clamp(
      preferredRight + panelWidth <= 1182 ? preferredRight : selection.anchor.x - panelWidth - 12,
      98,
      1182 - panelWidth,
    );
    const panelY = Phaser.Math.Clamp(selection.anchor.y - 14, 72, 646 - panelHeight);
    const panel = this.add.graphics().setDepth(150);
    panel.fillStyle(0x000000, 0.58).fillRoundedRect(panelX + 7, panelY + 9, panelWidth, panelHeight, 7);
    panel.fillStyle(0x0b1116, 0.985).fillRoundedRect(panelX, panelY, panelWidth, panelHeight, 7);
    panel.lineStyle(2, 0x3a464d, 1).strokeRoundedRect(panelX, panelY, panelWidth, panelHeight, 7);
    panel.fillStyle(rarityColor, 0.95).fillRect(panelX + 1, panelY + 1, panelWidth - 2, 3);
    panel.lineStyle(1, 0x273138, 0.95);
    panel.lineBetween(panelX + 18, panelY + 92, panelX + panelWidth - 18, panelY + 92);
    panel.lineBetween(panelX + 18, panelY + 214, panelX + panelWidth - 18, panelY + 214);
    const blocker = this.add
      .zone(panelX + panelWidth / 2, panelY + panelHeight / 2, panelWidth, panelHeight)
      .setDepth(151)
      .setInteractive();
    const icon = this.add.graphics().setDepth(152);
    panel.fillStyle(0x05080a, 1).fillRoundedRect(panelX + 18, panelY + 20, 62, 62, 5);
    panel.lineStyle(2, rarityColor, 0.9).strokeRoundedRect(panelX + 18, panelY + 20, 62, 62, 5);
    this.drawLootIcon(icon, item, panelX + 49, panelY + 51, 0.7);

    const title = this.add.text(panelX + 92, panelY + 19, item.name, {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "18px",
      fontStyle: "bold",
      color: "#e3e8e9",
    }).setDepth(152);
    const meta = this.add.text(
      panelX + 92,
      panelY + 48,
      `◆ ${presentation.rarityLabel} · ${presentation.category}\n${item.width}×${item.height} 格 · 价值 ${itemCurrentValue(item)}`,
      {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "12px",
        lineSpacing: 5,
        color: this.rarityTextColor(rarity),
      },
    ).setDepth(152);
    const purposeLabel = this.add.text(panelX + 20, panelY + 110, "用途", {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "13px",
      fontStyle: "bold",
      color: "#d6a35c",
    }).setDepth(152);
    const purpose = this.add.text(panelX + 64, panelY + 108, presentation.purpose, {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "14px",
      color: "#cbd2d4",
      wordWrap: { width: panelWidth - 84, useAdvancedWrap: true },
      lineSpacing: 5,
    }).setDepth(152);
    const flavor = this.add.text(panelX + 20, panelY + 170, presentation.flavor, {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "12px",
      fontStyle: "italic",
      color: "#748288",
      wordWrap: { width: panelWidth - 40, useAdvancedWrap: true },
    }).setDepth(152);
    const detailObjects: Phaser.GameObjects.GameObject[] = [];
    const points = itemCorruption(item);
    const total = loadoutCorruption(loadout);
    const corruptionLabel = selection.source === "chest" && Math.round(points) > 0
      ? `腐化 +${formatCorruption(points)} · 拾取后 ${formatCorruption(total + points)}`
      : `腐化 ${formatCorruption(points)}`;
    detailObjects.push(this.add.text(panelX + 92, panelY + 85, corruptionLabel, {
      fontFamily: "Microsoft YaHei, sans-serif", fontSize: "12px", color: points > 0 ? "#dfacff" : "#98a5aa",
    }).setDepth(152));
    if (item.weaponStats) {
      const currentWeapon = weaponSlotFor(item) === "ranged" ? loadout.rangedWeapon : loadout.weapon;
      detailObjects.push(...this.drawWeaponComparison(panelX, panelY, item, currentWeapon));
    } else {
      let details = this.detailValueText(item);
      const equippedArmor = loadout.armor?.armorStats;
      if (item.repairStats && equippedArmor) {
        const { restoreAmount, maxDurabilityLoss } = item.repairStats;
        const repaired = repairArmor(equippedArmor, restoreAmount, maxDurabilityLoss);
        if (repaired) {
          details = `维修预览  ${equippedArmor.currentDurability}/${equippedArmor.maxDurability} → ${repaired.currentDurability}/${repaired.maxDurability}\n${details}`;
        }
      }
      detailObjects.push(this.add.text(panelX + 20, panelY + 230, details, {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "13px",
        lineSpacing: 7,
        color: "#9facb0",
        wordWrap: { width: panelWidth - 40, useAdvancedWrap: true },
      }).setDepth(152));
    }

    const close = this.add.text(panelX + panelWidth - 18, panelY + 14, "×", {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "24px",
      color: "#aeb9bc",
    }).setOrigin(1, 0).setDepth(154).setInteractive({ useHandCursor: true });
    close.on(Phaser.Input.Events.POINTER_DOWN, () => {
      this.closeItemDetail();
    });

    const buttonY = panelY + panelHeight - 50;
    if (selection.source === "chest") {
      const pickUp = (target: StoredContainerSlot) => {
        this.itemDetailSelection = undefined;
        this.registry.set("itemDetailOpen", false);
        this.game.events.emit("loot:take", { chestId: selection.chestId, itemId: selection.itemId, target });
      };
      if (loadout.backpack) this.createDetailButton(panelX + 14, buttonY, 112, "拾取到背包", "primary", () => pickUp("backpack"));
      this.createDetailButton(panelX + (loadout.backpack ? 134 : 14), buttonY, 112, "拾取到胸挂", "primary", () => pickUp("rig"));
    } else {
      const primaryLabel = selection.source === "weapon" || selection.source === "rangedWeapon" || selection.source === "armor"
        ? `卸下到${loadout.backpack ? "背包" : "胸挂"}`
        : item.armorStats
          ? "穿戴护甲"
        : item.repairStats
          ? "使用甲修"
        : item.tags.includes("weapon")
          ? "装备武器"
          : selection.source === "backpack" ? "移入胸挂" : loadout.backpack ? "移入背包" : undefined;
      if (primaryLabel) this.createDetailButton(panelX + 14, buttonY, 96, primaryLabel, "primary", () => {
        if (item.repairStats && (selection.source === "rig" || selection.source === "backpack")) {
          this.game.events.emit("loadout:item-repair", { source: selection.source, itemId: selection.itemId });
          return;
        }
        this.itemDetailSelection = undefined;
        this.registry.set("itemDetailOpen", false);
        this.game.events.emit("loadout:item-action", { source: selection.source, itemId: selection.itemId });
      });
      if (selection.source === "rig" || selection.source === "backpack") {
        const returning = Boolean(state.chestId);
        const discardLabel = returning ? "退回当前宝箱" : selection.confirmingDiscard ? "确认永久丢弃" : "丢弃物品";
        this.createDetailButton(panelX + 118, buttonY, panelWidth - 132, discardLabel, returning ? "primary" : "danger", () => {
          if (!returning && !selection.confirmingDiscard) {
            this.itemDetailSelection = { ...selection, confirmingDiscard: true };
            if (this.lootState) this.handleLootState(this.lootState);
            return;
          }
          this.itemDetailSelection = undefined;
          this.registry.set("itemDetailOpen", false);
          this.game.events.emit("loadout:item-discard", {
            source: selection.source,
            itemId: selection.itemId,
            confirmed: selection.confirmingDiscard,
          });
        });
      }
    }
    this.lootObjects.push(panel, blocker, icon, title, meta, purposeLabel, purpose, flavor, ...detailObjects, close);
  }

  private detailValueText(item: LootItem | ItemInstance): string {
    return `占用 ${item.width}×${item.height} 格 · 撤离结算价值 ${itemCurrentValue(item)}`;
  }

  private drawWeaponComparison(
    panelX: number,
    panelY: number,
    item: LootItem | ItemInstance,
    currentWeapon: ItemInstance | undefined,
  ): Phaser.GameObjects.GameObject[] {
    if (!item.weaponStats) return [];
    const sameWeapon = currentWeapon?.id === item.id;
    const rows = compareWeaponStats(item.weaponStats, currentWeapon?.weaponStats);
    const currentName = currentWeapon?.name ?? "未装备";
    const compactCurrentName = currentName.length > 10 ? `${currentName.slice(0, 9)}…` : currentName;
    const objects: Phaser.GameObjects.GameObject[] = [];
    const addText = (x: number, y: number, text: string, style: Phaser.Types.GameObjects.Text.TextStyle) => {
      const object = this.add.text(x, y, text, style).setDepth(152);
      objects.push(object);
      return object;
    };

    addText(panelX + 20, panelY + 222, `当前：${compactCurrentName}${sameWeapon ? " · 已装备" : ""}`, {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "12px",
      color: "#9facb0",
    });
    const headerStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "11px",
      color: "#6f7c81",
    };
    addText(panelX + 20, panelY + 244, "属性", headerStyle);
    addText(panelX + 126, panelY + 244, "所选", headerStyle).setOrigin(1, 0);
    addText(panelX + 194, panelY + 244, "当前", headerStyle).setOrigin(1, 0);
    addText(panelX + 270, panelY + 244, "差值", headerStyle).setOrigin(1, 0);

    rows.forEach((row, index) => {
      const y = panelY + 264 + index * 22;
      addText(panelX + 20, y, row.label, {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "12px",
        color: "#9ba7ab",
      });
      addText(panelX + 126, y, row.candidateValue, {
        fontFamily: "Consolas, Microsoft YaHei, monospace",
        fontSize: "12px",
        color: "#e0e6e7",
      }).setOrigin(1, 0);
      addText(panelX + 194, y, row.currentValue, {
        fontFamily: "Consolas, Microsoft YaHei, monospace",
        fontSize: "12px",
        color: "#93a0a5",
      }).setOrigin(1, 0);
      const deltaText = row.direction === "new" && index > 0 ? "—" : row.deltaText;
      addText(panelX + 270, y, deltaText, {
        fontFamily: "Consolas, Microsoft YaHei, monospace",
        fontSize: "12px",
        fontStyle: row.direction === "same" ? "normal" : "bold",
        color: this.weaponComparisonColor(row.direction),
      }).setOrigin(1, 0);
    });
    return objects;
  }

  private weaponComparisonColor(direction: WeaponComparisonDirection): string {
    if (direction === "up" || direction === "new") return "#69c58f";
    if (direction === "down") return "#d87972";
    return "#879397";
  }

  private createDetailButton(
    x: number,
    y: number,
    width: number,
    label: string,
    tone: "primary" | "danger",
    action: () => void,
  ): void {
    const button = this.add
      .rectangle(x, y, width, 32, 0x111920, 1)
      .setOrigin(0)
      .setStrokeStyle(1, tone === "danger" ? 0x8f4947 : 0x9e895f, 1)
      .setDepth(153)
      .setInteractive({ useHandCursor: true });
    const text = this.add.text(x + width / 2, y + 16, label, {
      fontFamily: "Microsoft YaHei, sans-serif",
      fontSize: "14px",
      fontStyle: "bold",
      color: tone === "danger" ? "#d87972" : "#e2d4b5",
    }).setOrigin(0.5).setDepth(154);
    button.on(Phaser.Input.Events.POINTER_OVER, () => button.setFillStyle(0x1a252c, 1));
    button.on(Phaser.Input.Events.POINTER_OUT, () => button.setFillStyle(0x111920, 1));
    button.on(Phaser.Input.Events.POINTER_DOWN, action);
    this.lootObjects.push(button, text);
  }

  private drawChestGrid(state: LootUiState, chestId: string, revealed: Set<string>): void {
    const x = 132;
    const y = 200;
    const size = CHEST_GRID_SIZE * CHEST_CELL;
    this.lootGraphics.fillStyle(0x0a0f13, 1).fillRect(x, y, size, size);
    this.lootGraphics.lineStyle(1, 0x344148, 0.85);
    for (let i = 0; i <= CHEST_GRID_SIZE; i += 1) {
      this.lootGraphics.lineBetween(x + i * CHEST_CELL, y, x + i * CHEST_CELL, y + size);
      this.lootGraphics.lineBetween(x, y + i * CHEST_CELL, x + size, y + i * CHEST_CELL);
    }
    const page = state.chestPage ?? 0;
    const pages = state.chestPages ?? 1;
    const emptyText = state.chestItems.length === 0 ? "宝箱已清空" : "";
    const caption = this.add.text(x, 493, emptyText, {
      fontFamily: "Microsoft YaHei, sans-serif", fontSize: "15px", color: "#aeb9bc",
      wordWrap: { width: size },
    }).setDepth(103);
    this.lootObjects.push(caption);
    if (state.chestCorruption !== undefined && state.chestCorruption > 0) {
      this.lootObjects.push(this.add.text(x, 529, `腐化加成已锁定 · ${formatCorruption(Math.min(state.chestCorruption, MAX_EFFECTIVE_CORRUPTION))} 点`, {
        fontFamily: "Microsoft YaHei, sans-serif", fontSize: "13px", color: "#bf90ec",
      }).setDepth(103));
    }
    if (state.chestType) {
      const key = chestArtworkKey(state.chestType);
      if (this.textures.exists(key)) {
        const portrait = this.add.image(x + size - 21, 165, key).setDepth(103);
        portrait.setScale(44 / Math.max(portrait.width, portrait.height));
        this.lootObjects.push(portrait);
      }
    }
    const items = state.chestItems.filter((item) => state.chestCells?.get(item.id)?.page === page);
    items.forEach((item, i) => {
      const cell = state.chestCells!.get(item.id)!;
      this.createChestItemCell(item, chestId, {
        x: x + cell.x * CHEST_CELL + 1,
        y: y + cell.y * CHEST_CELL + 1,
        width: Math.min(CHEST_GRID_SIZE, item.width) * CHEST_CELL - 2,
        height: Math.min(CHEST_GRID_SIZE, item.height) * CHEST_CELL - 2,
      }, i < 5 ? i + 1 : undefined, revealed.has(item.id), state.searchingItemId === item.id,
      state.searchProgress ?? 0, caption);
    });
    if (pages > 1) {
      const pageLabel = this.add.text(x + size / 2, 550, `${page + 1} / ${pages}`, {
        fontFamily: "Consolas, monospace", fontSize: "15px", color: "#bec8cb",
      }).setOrigin(0.5).setDepth(103);
      this.lootObjects.push(pageLabel);
      for (const [label, offset, position] of [["‹", -1, x + 18], ["›", 1, x + size - 18]] as const) {
        const nextPage = page + offset;
        const enabled = nextPage >= 0 && nextPage < pages;
        const button = this.add.text(position, 550, label, {
          fontSize: "23px", color: enabled ? "#ebc18b" : "#52636b",
          backgroundColor: "#0b1115", padding: { x: 12 },
        }).setOrigin(0.5).setDepth(103);
        if (enabled) button.setInteractive({ useHandCursor: true }).on(Phaser.Input.Events.POINTER_DOWN, () => {
          this.itemDetailSelection = undefined;
          this.registry.set("itemDetailOpen", false);
          this.game.events.emit("loot:page", nextPage);
        });
        this.lootObjects.push(button);
      }
    }
  }

  private createChestItemCell(
    item: LootItem,
    chestId: string,
    anchor: ItemDetailAnchor,
    slotNumber: number | undefined,
    revealed: boolean,
    searching: boolean,
    searchProgress: number,
    caption: Phaser.GameObjects.Text,
  ): void {
    const { x, y, width, height } = anchor;
    const color = revealed ? this.rarityColor(item.rarity) : searching ? 0xe0af65 : 0x4a555b;
    const background = revealed ? 0x19252d : searching ? 0x24201c : 0x05080b;
    const card = this.add
      .rectangle(x, y, width, height, background, 1)
      .setName(`chest-item:${item.id}`)
      .setOrigin(0)
      .setStrokeStyle(2, color, 0.9)
      .setDepth(102)
      .setInteractive({ useHandCursor: true });
    card.on(Phaser.Input.Events.POINTER_OVER, () => {
      card.setFillStyle(revealed ? 0x263843 : 0x172127, 1);
      caption.setText(revealed
        ? `${item.name}${item.quantity === undefined ? "" : `  ×${item.quantity}`}\n${item.width}×${item.height} · 价值 ${itemCurrentValue(item)} · 腐化 ${formatCorruption(itemCorruption(item))}`
        : `未识别物品  ${item.width}×${item.height}\n点击优先搜索`);
    });
    card.on(Phaser.Input.Events.POINTER_OUT, () => {
      card.setFillStyle(background, 1);
      caption.setText("");
    });
    card.on(Phaser.Input.Events.POINTER_DOWN, () => {
      if (!revealed) {
        this.game.events.emit("loot:take", { chestId, itemId: item.id });
        return;
      }
      const now = performance.now();
      const doubleClick = this.lastChestItemClick?.itemId === item.id && now - this.lastChestItemClick.at <= 320;
      if (doubleClick) {
        this.chestItemSingleClickTimer?.remove(false);
        this.chestItemSingleClickTimer = undefined;
        this.lastChestItemClick = undefined;
        this.itemDetailSelection = undefined;
        this.registry.set("itemDetailOpen", false);
        this.game.events.emit("loot:take", { chestId, itemId: item.id });
      } else {
        this.chestItemSingleClickTimer?.remove(false);
        this.lastChestItemClick = { itemId: item.id, at: now };
        this.chestItemSingleClickTimer = this.time.delayedCall(280, () => {
          this.chestItemSingleClickTimer = undefined;
          if (this.lastChestItemClick?.itemId !== item.id) return;
          this.lastChestItemClick = undefined;
          this.selectItem({
            source: "chest",
            chestId,
            itemId: item.id,
            anchor,
          });
        });
      }
    });
    this.lootObjects.push(card);
    if (revealed) {
      const centerX = x + width / 2;
      const centerY = y + height / 2;
      const artwork = addInventoryIcon(this, inventoryIcon(item), centerX, centerY, width - 8, height - 8, 103);
      if (artwork) this.lootObjects.push(artwork);
      else {
        const icon = this.add.graphics().setDepth(103);
        this.drawLootIcon(icon, item, centerX, centerY, (Math.min(width, height) - 8) / 66);
        this.lootObjects.push(icon);
      }
      if (item.quantity !== undefined) {
        this.lootObjects.push(this.add.text(x + width - 3, y + height - 2, String(item.quantity), {
          fontFamily: "Consolas, monospace", fontSize: "12px", color: "#e0e5e8", stroke: "#090d10", strokeThickness: 3,
        }).setOrigin(1, 1).setDepth(104));
      }
      this.drawCorruptionBadge(x + width - 2, y + 2, itemCorruption(item));
    }
    if (slotNumber !== undefined) {
      this.lootObjects.push(this.add.text(x + 4, y + 3, String(slotNumber), {
        fontFamily: "Consolas, monospace", fontSize: "11px", color: searching ? "#ebc18b" : "#99a7ad",
        stroke: "#090d10", strokeThickness: 3,
      }).setDepth(104));
    }
    if (searching) {
      const detail = this.add.text(x + width / 2, y + height / 2, `${Math.round(searchProgress * 100)}%`, {
        fontFamily: "Consolas, monospace", fontSize: "12px", color: "#ebc18b",
      }).setOrigin(0.5).setDepth(104);
      const progressBack = this.add.rectangle(x + 4, y + height - 6, width - 8, 3, 0x465057, 1).setOrigin(0).setDepth(103);
      const progressFill = this.add
        .rectangle(x + 4, y + height - 6, width - 8, 3, 0xd69a48, 1)
        .setOrigin(0)
        .setScale(Phaser.Math.Clamp(searchProgress, 0, 1), 1)
        .setDepth(104);
      this.lootSearchProgressItemId = item.id;
      this.lootSearchProgressFill = progressFill;
      this.lootSearchProgressText = detail;
      this.lootObjects.push(detail, progressBack, progressFill);
    }
  }

  private handleLootSearchProgress(payload: { itemId: string; progress: number }): void {
    if (
      payload.itemId !== this.lootSearchProgressItemId
      || !this.lootSearchProgressFill
      || !this.lootSearchProgressText
    ) return;
    const progress = Phaser.Math.Clamp(payload.progress, 0, 1);
    this.lootSearchProgressFill.setScale(progress, 1);
    this.lootSearchProgressText.setText(`${Math.round(progress * 100)}%`);
  }

  private drawCorruptionBadge(x: number, y: number, points: number): Phaser.GameObjects.Text | undefined {
    if (Math.round(points) <= 0) return;
    const badge = this.add.text(x, y, `+${formatCorruption(points)}`, {
      fontFamily: "Consolas, monospace", fontSize: "11px", fontStyle: "bold", color: "#f0c8ff",
      backgroundColor: "#342046", padding: { x: 3, y: 1 },
    }).setOrigin(1, 0).setDepth(105);
    this.lootObjects.push(badge);
    return badge;
  }

  private drawLoadout(loadout: NonNullable<LootUiState["loadout"]>, dragEnabled: boolean): void {
    this.lootGraphics.fillStyle(0x0b1115, 1).fillRoundedRect(474, 184, 672, 66, 10);
    this.lootGraphics.lineStyle(1, 0x344148, 0.9).strokeRoundedRect(474, 184, 672, 66, 10);
    this.lootGraphics.lineStyle(1, 0x344148, 0.8).lineBetween(698, 190, 698, 244).lineBetween(922, 190, 922, 244);
    const drawWeaponSlot = (
      item: ItemInstance | undefined,
      source: "weapon" | "rangedWeapon" | "armor",
      x: number,
      label: string,
    ): void => {
      const stats = item?.weaponStats;
      const slotLabel = this.add.text(x + 14, 192, label, {
        fontFamily: "Microsoft YaHei, sans-serif", fontSize: "12px", color: "#9facb0",
      }).setDepth(103);
      const name = this.add.text(x + 74, 191, item?.name ?? "未装备", {
        fontFamily: "Microsoft YaHei, sans-serif", fontSize: "15px", fontStyle: "bold", color: "#e7ecec",
      }).setDepth(103);
      const detail = this.add.text(x + 74, 219, stats
        ? `伤害 ${stats.damage} · DPS ${weaponDamagePerSecond(item!)?.toFixed(1)}${stats.kind === "ranged" ? ` · ${stats.loadedAmmo ?? 0}/${stats.magazineSize ?? 0}` : ""}`
        : item?.armorStats
          ? `耐久 ${item.armorStats.currentDurability}/${item.armorStats.maxDurability}`
          : "当前槽位为空", {
        fontFamily: "Microsoft YaHei, sans-serif", fontSize: "11px", color: "#96a3a7",
      }).setDepth(103);
      const button = this.add.rectangle(x, 184, 224, 66, 0xffffff, 0.001)
        .setOrigin(0).setDepth(104).setInteractive({ useHandCursor: true });
      button.on(Phaser.Input.Events.POINTER_DOWN, () => {
        if (item) this.selectItem({ source, itemId: item.id, anchor: { x, y: 184, width: 224, height: 66 } });
      });
      this.lootObjects.push(slotLabel, name, detail, button);
      if (item) {
        this.drawCorruptionBadge(x + 218, 231, item.corruption);
        const icon = this.add.graphics().setDepth(103);
        this.drawLootIcon(icon, item, x + 55, 218, 0.42);
        this.lootObjects.push(icon);
      }
    };
    drawWeaponSlot(loadout.weapon, "weapon", 474, "[1] 近战");
    drawWeaponSlot(loadout.rangedWeapon, "rangedWeapon", 698, "[2] 远程");
    drawWeaponSlot(loadout.armor, "armor", 922, "护甲");

    this.drawContainer(loadout, loadout.rig, 474, 282, 302, 280, "胸挂", dragEnabled);
    if (loadout.backpack) {
      this.drawContainer(loadout, loadout.backpack, 800, 282, 346, 280, "背包", dragEnabled);
    } else {
      this.lootObjects.push(this.add.text(800, 256, "背包 · 未装备", {
        fontFamily: "Microsoft YaHei, sans-serif", fontSize: "16px", color: "#96a3a7",
      }).setDepth(103));
    }
  }

  private drawContainer(
    loadout: NonNullable<LootUiState["loadout"]>,
    container: ContainerState,
    originX: number,
    originY: number,
    maxWidth: number,
    maxHeight: number,
    roleLabel: string,
    dragEnabled: boolean,
  ): void {
    if (container.kind !== "rig" && container.kind !== "backpack") return;
    const containerSlot = container.kind;
    const bounds = pocketLayoutBounds(container.pockets.map((pocket) => pocket.definition));
    const portrait = addInventoryIcon(this, containerSlot, originX + 13, originY - 13, 25, 24, 103);
    if (portrait) this.lootObjects.push(portrait);
    const heading = this.add
      .text(originX + (portrait ? 32 : 0), originY - 24, `${roleLabel} · ${container.name}`, {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "16px",
        color: "#d8dedf",
      })
      .setDepth(103);
    const usage = this.add
      .text(originX + maxWidth, originY - 24, `${containerUsedCells(container)}/${containerCapacity(container)}`, {
        fontFamily: "Microsoft YaHei, sans-serif",
        fontSize: "14px",
        color: "#9facb0",
      })
      .setOrigin(1, 0)
      .setDepth(103);
    this.lootObjects.push(heading, usage);

    const cell = Math.min(46, maxWidth / bounds.width, maxHeight / bounds.height);
    for (const pocket of container.pockets) {
      const pocketX = originX + pocket.definition.offsetX * cell;
      const pocketY = originY + pocket.definition.offsetY * cell;
      this.loadoutDropZones.push({
        container: containerSlot,
        pocketId: pocket.definition.id,
        x: pocketX,
        y: pocketY,
        width: pocket.definition.width,
        height: pocket.definition.height,
        cell,
      });
      for (let y = 0; y < pocket.definition.height; y += 1) {
        for (let x = 0; x < pocket.definition.width; x += 1) {
          if (pocket.definition.mask && pocket.definition.mask[y]?.[x] !== true) continue;
          const cellX = pocketX + x * cell;
          const cellY = pocketY + y * cell;
          const quick = pocket.definition.quickAccess;
          this.lootGraphics.fillStyle(quick ? 0x1b2021 : 0x0d151a, 1);
          this.lootGraphics.fillRoundedRect(cellX, cellY, cell - 4, cell - 4, 5);
          this.lootGraphics.lineStyle(1, quick ? 0x866443 : 0x303e46, 0.84);
          this.lootGraphics.strokeRoundedRect(cellX, cellY, cell - 4, cell - 4, 5);
          this.lootGraphics.lineStyle(1, quick ? 0xc49b68 : 0x526771, 0.35);
          this.lootGraphics.lineBetween(cellX + 5, cellY + 3, cellX + cell - 9, cellY + 3);
        }
      }
      for (const placement of pocket.placements) {
        const size = rotatedSize(placement.item, placement.rotated);
        const x = pocketX + placement.x * cell;
        const y = pocketY + placement.y * cell;
        const width = size.width * cell - 4;
        const height = size.height * cell - 4;
        const rarity = placement.item.rarity ?? "common";
        const accent = this.rarityColor(rarity);
        const itemPanel = this.add.graphics().setDepth(102);
        itemPanel.fillStyle(0x162128, 1).fillRoundedRect(x, y, width, height, 6);
        itemPanel.fillStyle(accent, 0.12).fillRoundedRect(x + 1, y + 1, width - 2, height - 2, 5);
        itemPanel.lineStyle(1.5, accent, 0.83).strokeRoundedRect(x, y, width, height, 6);
        itemPanel.fillStyle(accent, 0.8).fillRect(x + 5, y + 4, 12, 2);
        const artwork = addInventoryIcon(this, inventoryIcon(placement.item), x + width / 2, y + height / 2,
          width - 9, height - 9, 103, placement.rotated ? Math.PI / 2 : 0);
        const icon = artwork ?? this.add.graphics().setDepth(103);
        if (icon instanceof Phaser.GameObjects.Graphics) {
          this.drawLootIcon(icon, placement.item, x + width / 2, y + height / 2, Math.min(0.9, Math.min(width, height) / 56));
        }
        const quantity = placement.item.quantity;
        const quantityBadge = quantity !== undefined
          ? this.add.text(x + width - 6, y + height - 5, `×${quantity}`, {
            fontFamily: "Consolas, monospace", fontSize: "13px", fontStyle: "bold", color: "#f2f5f5",
            backgroundColor: "rgba(3, 6, 8, 0.88)", padding: { x: 3, y: 1 },
          }).setOrigin(1, 1).setDepth(105)
          : undefined;
        if (quantityBadge) this.lootObjects.push(quantityBadge);
        const corruptionBadge = this.drawCorruptionBadge(x + width - 2, y + 2, placement.item.corruption);
        const hitArea = this.add
          .rectangle(x, y, width, height, 0xffffff, 0.001)
          .setName(`loadout-item:${placement.item.id}`)
          .setOrigin(0)
          .setDepth(104)
          .setInteractive({ useHandCursor: true });
        this.input.setDraggable(hitArea, dragEnabled);
        let pressX = 0;
        let pressY = 0;
        let grabX = 0;
        let grabY = 0;
        let dragged = false;
        let modifiedAction = false;
        const iconScale = icon.scaleX;
        const positionItem = (left: number, top: number, targetCell: number, dragging: boolean) => {
          const targetWidth = size.width * targetCell - 4;
          const targetHeight = size.height * targetCell - 4;
          const scale = targetCell / cell;
          const centerX = left + targetWidth / 2;
          const centerY = top + targetHeight / 2;
          hitArea.setPosition(left, top).setDisplaySize(targetWidth, targetHeight).setDepth(dragging ? 130 : 104);
          icon.setDepth(dragging ? 131 : 103).setScale(iconScale * scale);
          if (artwork) artwork.setPosition(centerX, centerY);
          else icon.setPosition(centerX - (x + width / 2) * scale, centerY - (y + height / 2) * scale);
          quantityBadge?.setPosition(left + targetWidth - 6, top + targetHeight - 5).setDepth(dragging ? 132 : 105);
          corruptionBadge?.setPosition(left + targetWidth - 2, top + 2).setDepth(dragging ? 132 : 105);
          itemPanel.setVisible(!dragging);
          if (!dragging) hitArea.setFillStyle(0xffffff, 0.001).setStrokeStyle();
        };
        const destinationFor = (pointer: Phaser.Input.Pointer) =>
          this.resolveLoadoutDrop(pointer.x / RENDER_SCALE, pointer.y / RENDER_SCALE, grabX, grabY, size);
        hitArea.on(Phaser.Input.Events.POINTER_OVER, () => {
          if (!dragged) hitArea.setStrokeStyle(2, 0xf0e4d2, 0.55);
        });
        hitArea.on(Phaser.Input.Events.POINTER_OUT, () => {
          if (!dragged) hitArea.setStrokeStyle();
        });
        hitArea.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
          pressX = pointer.x / RENDER_SCALE;
          pressY = pointer.y / RENDER_SCALE;
          dragged = false;
          const shiftKey = Boolean((pointer.event as MouseEvent).shiftKey);
          modifiedAction = pointer.rightButtonDown() || shiftKey;
          const payload = { source: containerSlot, itemId: placement.item.id };
          if (pointer.rightButtonDown()) {
            this.game.events.emit("loadout:item-discard", payload);
          } else if (shiftKey) {
            this.game.events.emit("loadout:item-rotate", payload);
          }
        });
        hitArea.on(Phaser.Input.Events.POINTER_UP, (pointer: Phaser.Input.Pointer) => {
          const distance = Phaser.Math.Distance.Between(pressX, pressY, pointer.x / RENDER_SCALE, pointer.y / RENDER_SCALE);
          if (!modifiedAction && !dragged && distance < 9) {
            this.selectItem({
              source: containerSlot,
              itemId: placement.item.id,
              confirmingDiscard: false,
              anchor: { x, y, width, height },
            });
          }
        });
        hitArea.on(Phaser.Input.Events.DRAG_START, (_pointer: Phaser.Input.Pointer) => {
          if (modifiedAction || !dragEnabled) return;
          dragged = true;
          grabX = (pressX - x) / cell;
          grabY = (pressY - y) / cell;
          hitArea.setDepth(130).setFillStyle(this.rarityColor(rarity), 0.25);
          itemPanel.setVisible(false);
          this.game.events.emit("loadout:drag-state", true);
        });
        hitArea.on(
          Phaser.Input.Events.DRAG,
          (pointer: Phaser.Input.Pointer) => {
            if (!dragged) return;
            if (this.input.manager.pointers.filter((activePointer) => activePointer.isDown).length > 1) {
              positionItem(x, y, cell, false);
              dragged = false;
              this.game.events.emit("loadout:drag-state", false);
              return;
            }
            const destination = destinationFor(pointer);
            if (destination) {
              const { zone } = destination;
              positionItem(zone.x + destination.x * zone.cell, zone.y + destination.y * zone.cell, zone.cell, true);
            } else {
              positionItem(pointer.x / RENDER_SCALE - grabX * cell, pointer.y / RENDER_SCALE - grabY * cell, cell, true);
            }
            const preview = destination
              ? moveStoredItemToPosition(
                  loadout,
                  placement.item.id,
                  containerSlot,
                  destination.zone.container,
                  destination.zone.pocketId,
                  destination.x,
                  destination.y,
                )
              : undefined;
            hitArea.setStrokeStyle(3, preview?.ok ? 0x62d48c : 0xd7675f, 0.95);
          },
        );
        hitArea.on(Phaser.Input.Events.DRAG_END, (pointer: Phaser.Input.Pointer) => {
          if (!dragged) return;
          const destination = destinationFor(pointer);
          const cancelled = pointer.event?.type === "touchcancel" || pointer.event?.type === "pointercancel";
          positionItem(x, y, cell, false);
          dragged = false;
          if (!cancelled && destination) {
            this.game.events.emit("loadout:item-drop", {
              source: containerSlot,
              itemId: placement.item.id,
              target: destination.zone.container,
              pocketId: destination.zone.pocketId,
              x: destination.x,
              y: destination.y,
            });
          }
          this.game.events.emit("loadout:drag-state", false);
        });
        this.lootObjects.push(itemPanel, icon, hitArea);
      }
    }
  }

  private resolveLoadoutDrop(
    pointerX: number,
    pointerY: number,
    grabX: number,
    grabY: number,
    size: { width: number; height: number },
  ): { zone: LoadoutDropZone; x: number; y: number } | undefined {
    const zone = this.loadoutDropZones.find((candidate) =>
      pointerX >= candidate.x
      && pointerX < candidate.x + candidate.width * candidate.cell
      && pointerY >= candidate.y
      && pointerY < candidate.y + candidate.height * candidate.cell,
    );
    if (!zone) return undefined;
    const x = Math.round((pointerX - zone.x) / zone.cell - grabX);
    const y = Math.round((pointerY - zone.y) / zone.cell - grabY);
    return { zone,
      x: Phaser.Math.Clamp(x, 0, Math.max(0, zone.width - size.width)),
      y: Phaser.Math.Clamp(y, 0, Math.max(0, zone.height - size.height)),
    };
  }

  private drawLootIcon(
    graphics: Phaser.GameObjects.Graphics,
    item: LootItem | ItemInstance,
    centerX: number,
    centerY: number,
    scale: number,
  ): void {
    const artwork = addInventoryIcon(this, inventoryIcon(item), centerX, centerY, 66 * scale, 66 * scale, graphics.depth);
    if (artwork) {
      this.lootObjects.push(artwork);
      return;
    }
    const rarity = this.rarityColor(item.rarity ?? "common");
    graphics.fillStyle(0x05080a, 0.55).fillEllipse(centerX + 3, centerY + 8, 42 * scale, 15 * scale);
    graphics.lineStyle(3 * scale, rarity, 0.9);
    switch (item.icon ?? "pouch") {
      case "gem":
        graphics.fillStyle(0x49b8ad, 1).fillPoints([
          new Phaser.Geom.Point(centerX, centerY - 22 * scale),
          new Phaser.Geom.Point(centerX + 19 * scale, centerY),
          new Phaser.Geom.Point(centerX, centerY + 22 * scale),
          new Phaser.Geom.Point(centerX - 19 * scale, centerY),
        ], true);
        graphics.strokePoints([
          new Phaser.Geom.Point(centerX, centerY - 22 * scale),
          new Phaser.Geom.Point(centerX + 19 * scale, centerY),
          new Phaser.Geom.Point(centerX, centerY + 22 * scale),
          new Phaser.Geom.Point(centerX - 19 * scale, centerY),
        ], true);
        break;
      case "pouch":
        graphics.fillStyle(0x8b6548, 1).fillCircle(centerX, centerY + 3, 18 * scale);
        graphics.fillStyle(0xd49a3b, 1).fillRect(centerX - 12 * scale, centerY - 17 * scale, 24 * scale, 7 * scale);
        graphics.strokeCircle(centerX, centerY + 3, 18 * scale);
        break;
      case "ring":
        graphics.lineStyle(8 * scale, 0xbcc5c7, 1).strokeCircle(centerX, centerY, 17 * scale);
        graphics.fillStyle(0xa56de2, 1).fillCircle(centerX, centerY - 18 * scale, 7 * scale);
        break;
      case "blade":
        graphics.lineStyle(10 * scale, 0xc5d0d2, 1).beginPath().moveTo(centerX - 16 * scale, centerY + 22 * scale).lineTo(centerX + 16 * scale, centerY - 22 * scale).strokePath();
        graphics.lineStyle(5 * scale, 0x76513d, 1).beginPath().moveTo(centerX - 22 * scale, centerY + 13 * scale).lineTo(centerX - 8 * scale, centerY + 27 * scale).strokePath();
        break;
      case "pistol":
        graphics.fillStyle(0x9da8ab, 1).fillRoundedRect(centerX - 22 * scale, centerY - 10 * scale, 38 * scale, 15 * scale, 4 * scale);
        graphics.fillStyle(0x6d4935, 1).fillRect(centerX + 2 * scale, centerY + 2 * scale, 10 * scale, 23 * scale);
        graphics.fillStyle(0x525c60, 1).fillRect(centerX + 13 * scale, centerY - 6 * scale, 15 * scale, 7 * scale);
        break;
      case "rifle":
        graphics.lineStyle(11 * scale, 0x7b8589, 1).lineBetween(centerX - 27 * scale, centerY + 9 * scale, centerX + 27 * scale, centerY - 9 * scale);
        graphics.fillStyle(0x6d4935, 1).fillRect(centerX - 25 * scale, centerY + 6 * scale, 17 * scale, 12 * scale);
        graphics.fillStyle(0x4b5559, 1).fillRect(centerX - 1 * scale, centerY + 1 * scale, 9 * scale, 23 * scale);
        break;
      case "ammo":
        graphics.fillStyle(0xc5a24c, 1).fillRoundedRect(centerX - 14 * scale, centerY - 22 * scale, 10 * scale, 42 * scale, 3 * scale);
        graphics.fillStyle(0xd8b85e, 1).fillRoundedRect(centerX + 4 * scale, centerY - 22 * scale, 10 * scale, 42 * scale, 3 * scale);
        break;
      case "medkit":
        graphics.fillStyle(0x64736f, 1).fillRoundedRect(centerX - 23 * scale, centerY - 18 * scale, 46 * scale, 36 * scale, 6 * scale);
        graphics.fillStyle(0xd8dfdc, 1).fillRect(centerX - 4 * scale, centerY - 12 * scale, 8 * scale, 24 * scale);
        graphics.fillRect(centerX - 12 * scale, centerY - 4 * scale, 24 * scale, 8 * scale);
        break;
      case "scroll":
        graphics.fillStyle(0xb49b72, 1).fillRoundedRect(centerX - 13 * scale, centerY - 24 * scale, 26 * scale, 48 * scale, 8 * scale);
        graphics.lineStyle(4 * scale, 0x6d4334, 1).strokeRoundedRect(centerX - 13 * scale, centerY - 24 * scale, 26 * scale, 48 * scale, 8 * scale);
        break;
      case "helm":
        graphics.fillStyle(0x626d72, 1).fillRoundedRect(centerX - 24 * scale, centerY - 18 * scale, 48 * scale, 38 * scale, 15 * scale);
        graphics.fillStyle(0x20272b, 1).fillRect(centerX - 20 * scale, centerY - 1 * scale, 40 * scale, 7 * scale);
        graphics.strokeRoundedRect(centerX - 24 * scale, centerY - 18 * scale, 48 * scale, 38 * scale, 15 * scale);
        break;
      case "axe":
        graphics.lineStyle(8 * scale, 0x76513d, 1).beginPath().moveTo(centerX - 24 * scale, centerY + 20 * scale).lineTo(centerX + 20 * scale, centerY - 20 * scale).strokePath();
        graphics.fillStyle(0x9da8ab, 1).fillTriangle(centerX + 4 * scale, centerY - 18 * scale, centerX + 31 * scale, centerY - 28 * scale, centerX + 22 * scale, centerY + 2 * scale);
        break;
      case "repair":
      case "armor":
        graphics.fillStyle(0x626d72, 1).fillPoints([
          new Phaser.Geom.Point(centerX - 27 * scale, centerY - 23 * scale),
          new Phaser.Geom.Point(centerX, centerY - 13 * scale),
          new Phaser.Geom.Point(centerX + 27 * scale, centerY - 23 * scale),
          new Phaser.Geom.Point(centerX + 20 * scale, centerY + 24 * scale),
          new Phaser.Geom.Point(centerX, centerY + 32 * scale),
          new Phaser.Geom.Point(centerX - 20 * scale, centerY + 24 * scale),
        ], true);
        graphics.strokePoints([
          new Phaser.Geom.Point(centerX - 27 * scale, centerY - 23 * scale),
          new Phaser.Geom.Point(centerX, centerY - 13 * scale),
          new Phaser.Geom.Point(centerX + 27 * scale, centerY - 23 * scale),
          new Phaser.Geom.Point(centerX + 20 * scale, centerY + 24 * scale),
          new Phaser.Geom.Point(centerX, centerY + 32 * scale),
          new Phaser.Geom.Point(centerX - 20 * scale, centerY + 24 * scale),
        ], true);
        break;
      case "relic":
        graphics.fillStyle(0x596267, 1).fillPoints([
          new Phaser.Geom.Point(centerX - 25 * scale, centerY - 22 * scale),
          new Phaser.Geom.Point(centerX + 18 * scale, centerY - 27 * scale),
          new Phaser.Geom.Point(centerX + 29 * scale, centerY + 18 * scale),
          new Phaser.Geom.Point(centerX - 19 * scale, centerY + 29 * scale),
        ], true);
        graphics.strokePoints([
          new Phaser.Geom.Point(centerX - 25 * scale, centerY - 22 * scale),
          new Phaser.Geom.Point(centerX + 18 * scale, centerY - 27 * scale),
          new Phaser.Geom.Point(centerX + 29 * scale, centerY + 18 * scale),
          new Phaser.Geom.Point(centerX - 19 * scale, centerY + 29 * scale),
        ], true);
        graphics.fillStyle(0x36b7a2, 1).fillCircle(centerX, centerY, 9 * scale);
        break;
    }
  }

  private rarityColor(rarity: LootRarity): number {
    return rarity === "red"
      ? 0xd24f4b
      : rarity === "rare"
        ? 0xa56de2
        : rarity === "magic"
          ? 0x4d9fdc
          : 0xaab2b4;
  }

  private rarityTextColor(rarity: LootRarity): string {
    return rarity === "red"
      ? "#ef8b86"
      : rarity === "rare"
        ? "#c49aef"
        : rarity === "magic"
          ? "#72b9eb"
          : "#bfc6c8";
  }

  private clearLootObjects(): void {
    this.lootObjects.forEach((object) => object.destroy());
    this.lootObjects = [];
    this.loadoutDropZones = [];
    this.lootSearchProgressItemId = undefined;
    this.lootSearchProgressFill = undefined;
    this.lootSearchProgressText = undefined;
  }

  private renderStatus(): void {
    const state = this.hudState;
    const healthRatio = Phaser.Math.Clamp(state.hp / state.maxHp, 0, 1);
    const { intensity } = corruptionEffects(state.corruption);
    this.corruptionVignette.setAlpha(intensity * 0.63).setVisible(intensity > 0 && state.state === "playing");

    this.statusGraphics.clear();
    const panel = this.statusGraphics;
    panel.fillStyle(0x070d11, 0.79).fillRoundedRect(16, 16, 352, 169, 5);
    panel.lineStyle(1, 0x957f5e, 0.57).strokeRoundedRect(16, 16, 352, 169, 5);
    panel.fillStyle(0xdaae69).fillTriangle(38, 30, 32, 40, 44, 40).fillTriangle(38, 47, 32, 40, 44, 40);
    panel.fillStyle(0x412125).fillRect(32, 56, 320, 10);
    const barWidth = Math.round(320 * healthRatio);
    if (barWidth > 0) {
      panel.fillStyle(healthRatio > 0.3 ? 0xba4137 : 0xee692e).fillRect(32, 56, barWidth, 10);
      panel.fillStyle(0xffb58a, 0.56).fillRect(32, 56, barWidth, 2);
      panel.fillStyle(0x620e13, 0.42).fillRect(32, 63, barWidth, 3);
    }
    panel.lineStyle(1, 0xe5c68d, 0.46).strokeRect(31, 55, 322, 12);
    for (let tick = 1; tick < 10; tick++) {
      panel.fillStyle(0x0b090b, 0.62).fillRect(32 + 32 * tick, 56, 1, 10);
    }

    this.objectiveText.setText(state.objective);
    this.statusText.setText(
      `生命 ${Math.ceil(state.hp)} / ${state.maxHp}   ·   ${state.armor ? `护甲 ${state.armor.current}/${state.armor.max}` : `行囊 ${state.inventoryUsed}/${state.inventoryCapacity}`}\n探索 ${state.roomsExplored}/${state.totalRooms}   ·   医疗 ${state.potions}   ·   翻滚 ${state.rollReady ? "就绪" : "冷却"}`,
    );
    this.corruptionText
      .setText(state.corruption > MAX_EFFECTIVE_CORRUPTION
        ? `腐化  ${formatCorruption(state.corruption)}（加成已满）`
        : `腐化  ${formatCorruption(state.corruption)} / ${MAX_EFFECTIVE_CORRUPTION}`)
      .setColor(intensity > 0 ? "#e5b3ff" : "#aab0b8");
    this.corruptionBenefitText.setText(`小怪掉箱 · ${corruptionBoostLabel(state.corruption)}`);
    panel.fillStyle(0x281938).fillRect(32, 167, 320, 6);
    if (intensity > 0) {
      panel.fillStyle(0x9955c9).fillRect(32, 167, 320 * intensity, 6);
      panel.fillStyle(0xe4bbff).fillRect(32, 167, 320 * intensity, 1);
    }
    panel.lineStyle(1, 0xc69de5, 0.48).strokeRect(31, 166, 322, 8);
    this.profileText
      .setText(
        state.weaponKind === "ranged"
          ? `${state.weaponName}  ${state.loadedAmmo}/${state.magazineSize} · 备用 ${formatAmmo(state.reserveAmmo, state.ammoType)}${state.loadedAmmo < state.magazineSize && state.reserveAmmo > 0 ? ` · R ${state.ammoType ? AMMO_INFO[state.ammoType].load : "换弹"}` : ""}`
          : `${state.weaponName} · 近战${state.weaponName !== "应急短刃" ? " · V 应急短刃" : ""}`,
      )
      .setColor(
        state.weaponKind === "ranged" && state.loadedAmmo === 0 ? "#d88479" : "#9facb0",
      );
    const barY = 649;
    const slotWidth = 158;
    const slotHeight = 54;
    const bar = this.quickbarGraphics;
    bar.clear();
    state.quickSlots.forEach((slot, index) => {
      const x = 315 + index * (slotWidth + 6);
      const accent = slot.selected ? 0xe7b570 : 0x897d6c;
      bar.fillStyle(slot.selected ? 0x241f18 : 0x090e13, 0.92).fillRoundedRect(x, barY, slotWidth, slotHeight, 4);
      bar.lineStyle(1, accent, slot.selected ? 1 : 0.6).strokeRoundedRect(x, barY, slotWidth, slotHeight, 4);
      if (slot.selected) bar.fillStyle(accent).fillRect(x + 5, barY, slotWidth - 10, 2);

      const icon = slot.icon === "pouch" && slot.kind === "medicine" ? "bandage" : slot.icon;
      if (this.quickIcons[index]?.texture.key !== (icon && weaponArtworkKey(icon))) {
        this.quickIcons[index]?.destroy();
        this.quickIcons[index] = icon && addInventoryIcon(this, icon, x + 26, barY + 27, 39, 39, 21);
      }
      this.quickSlotTexts[index]
        .setPosition(x + slotWidth / 2 + (icon ? 21 : 0), barY + 27)
        .setText(`[${slot.key}] ${slot.label}${slot.quantity !== undefined ? `\n数量 ${slot.quantity}` : ""}`)
        .setColor(slot.selected ? "#ffdda2" : slot.icon ? "#dcd8cf" : "#9da8ad");
    });
    const preview = state.chestPreview;
    this.interactionText.setText(preview ? `${state.interactionPrompt} · ${CHEST_DETAILS[preview.type].name}` : state.interactionPrompt)
      .setVisible(state.interactionPrompt.length > 0);
    if (preview) {
      const points = preview.lockedCorruption ?? state.corruption;
      const hint = CHEST_DETAILS[preview.type].hint;
      const subject = preview.type === "armory" ? "高品质武器概率" : "稀有物品掉落概率";
      const lock = preview.lockedCorruption !== undefined ? "已锁定 · " : "";
      const bonus = points > 0 && preview.type !== "medical" ? ` · ${lock}${subject}${corruptionBoostLabel(points)}` : "";
      this.chestOddsText.setText(`${hint}${bonus}`).setVisible(true);
    } else this.chestOddsText.setVisible(false);

    if (state.bossActive) {
      const bossRatio = Phaser.Math.Clamp(state.bossHp / state.bossMaxHp, 0, 1);
      this.statusGraphics.fillStyle(0x07090c, 0.9).fillRoundedRect(395, 48, 490, 22, 6);
      this.statusGraphics.fillStyle(0x873d3a, 1).fillRoundedRect(399, 52, 482 * bossRatio, 14, 4);
      this.statusGraphics.lineStyle(1, 0xe6b6a7, 0.55).strokeRoundedRect(395, 48, 490, 22, 6);
      this.bossNameText.setVisible(true);
    } else {
      this.bossNameText.setVisible(false);
    }
  }

  private drawMinimap(): void {
    const mapState = this.registry.get("mapState") as RuntimeMapState | undefined;
    if (!mapState) return;
    if (mapState.revision === this.lastMapRevision) return;
    this.lastMapRevision = mapState.revision;

    const panelX = 1020;
    const panelY = 16;
    const panelWidth = 244;
    const panelHeight = 166;
    const scale = Math.min((panelWidth - 24) / mapState.width, (panelHeight - 24) / mapState.height);
    const mapX = panelX + (panelWidth - mapState.width * scale) / 2;
    const mapY = panelY + (panelHeight - mapState.height * scale) / 2;

    this.minimapGraphics.clear();
    this.minimapGraphics.fillStyle(0x070d11, 0.8).fillRoundedRect(panelX, panelY, panelWidth, panelHeight, 5);
    this.minimapGraphics.lineStyle(1, 0x957f5e, 0.62).strokeRoundedRect(panelX, panelY, panelWidth, panelHeight, 5);
    this.minimapGraphics.lineStyle(1, 0x7b938e, 0.1);
    for (let x = 0; x <= mapState.width; x += 12) {
      this.minimapGraphics.lineBetween(mapX + x * scale, mapY, mapX + x * scale, mapY + mapState.height * scale);
    }
    for (let y = 0; y <= mapState.height; y += 11) {
      this.minimapGraphics.lineBetween(mapX, mapY + y * scale, mapX + mapState.width * scale, mapY + y * scale);
    }

    for (let y = 0; y < mapState.height; y += 1) {
      for (let x = 0; x < mapState.width; x += 1) {
        const index = y * mapState.width + x;
        if (!mapState.explored[index]) continue;
        const tile = mapState.tiles[index];
        const color = tile === 1 ? 0x7c898e
          : tile === TERRAIN_TILES.rock ? 0x65534b
            : tile === TERRAIN_TILES.pit ? 0x202630
              : tile === TERRAIN_TILES.lava ? 0xb44720 : 0x4b1c14;
        const alpha = tile === 0 ? 0.45 : 0.78;
        this.minimapGraphics.fillStyle(color, alpha);
        this.minimapGraphics.fillRect(
          mapX + x * scale,
          mapY + y * scale,
          Math.max(1.2, scale + 0.15),
          Math.max(1.2, scale + 0.15),
        );
      }
    }

    if (mapState.bossDiscovered) {
      this.minimapGraphics.fillStyle(0xd94a45, mapState.bossActive ? 1 : 0.72);
      this.minimapGraphics.fillCircle(
        mapX + (mapState.bossTileX + 0.5) * scale,
        mapY + (mapState.bossTileY + 0.5) * scale,
        mapState.bossActive ? 4 : 3,
      );
    }

    this.minimapGraphics.lineStyle(2, 0xe3a154, 1);
    this.minimapGraphics.strokeCircle(
      mapX + (mapState.dropPackExitTileX + 0.5) * scale,
      mapY + (mapState.dropPackExitTileY + 0.5) * scale,
      4.5,
    );

    if (mapState.exitTileX !== undefined && mapState.exitTileY !== undefined) {
      this.minimapGraphics.lineStyle(2, 0x62d48c, 1);
      this.minimapGraphics.strokeCircle(
        mapX + (mapState.exitTileX + 0.5) * scale,
        mapY + (mapState.exitTileY + 0.5) * scale,
        5,
      );
    }

    for (const chest of mapState.chests) {
      if (!chest.discovered) continue;
      const chestX = mapX + (chest.tileX + 0.5) * scale;
      const chestY = mapY + (chest.tileY + 0.5) * scale;
      if (chest.opened) {
        this.minimapGraphics.lineStyle(1, 0x7c8587, 0.75).strokeRect(chestX - 2, chestY - 2, 4, 4);
      } else if (chest.type === "medical") {
        this.minimapGraphics.lineStyle(2, CHEST_DETAILS.medical.accent, 1)
          .lineBetween(chestX - 3, chestY, chestX + 3, chestY).lineBetween(chestX, chestY - 3, chestX, chestY + 3);
      } else {
        const width = chest.type === "armory" ? 8 : 5;
        this.minimapGraphics.fillStyle(CHEST_DETAILS[chest.type].accent, 0.95).fillRect(chestX - width / 2, chestY - 2.5, width, 5);
      }
    }

    const playerX = mapX + (mapState.playerTileX + 0.5) * scale;
    const playerY = mapY + (mapState.playerTileY + 0.5) * scale;
    this.minimapGraphics.fillStyle(0xffb347, 1);
    this.minimapGraphics.fillTriangle(playerX, playerY - 5, playerX - 4, playerY + 4, playerX + 4, playerY + 4);
  }

  private removeListeners(): void {
    this.chestItemSingleClickTimer?.remove(false);
    this.chestItemSingleClickTimer = undefined;
    this.game.events.off("hud:update", this.handleHudUpdate, this);
    this.game.events.off("hud:banner", this.handleBanner, this);
    this.game.events.off("hud:reset", this.handleReset, this);
    this.game.events.off("loot:state", this.handleLootState, this);
    this.game.events.off("loot:message", this.handleLootMessage, this);
    this.game.events.off("loot:search-progress", this.handleLootSearchProgress, this);
    this.game.events.off("input:item-detail-close", this.closeItemDetail, this);
    this.game.events.off("extraction:state", this.handleExtractionState, this);
    this.game.events.off("extraction:result", this.handleExtractionResult, this);
    this.game.events.off("pause:state", this.handlePauseState, this);
    this.game.events.off("pause:escape", this.handlePauseEscape, this);
    this.game.events.off("audio:settings-changed", this.handleAudioSettingsChanged, this);
    this.input.keyboard?.off("keydown", this.handlePauseKeyDown, this);
    this.clearPauseObjects();
    this.pauseGraphics.clear();
    this.registry.set("pauseMenuOpen", false);
  }
}

