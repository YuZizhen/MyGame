import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";

const PORT = await findAvailablePort();
const BASE_URL = `http://127.0.0.1:${PORT}`;
const artworkPreviewDirectory = process.env.ASHEN_ART_PREVIEW_DIR;
const configuredBrowserPath = process.env.BROWSER_PATH ?? process.env.EDGE_PATH;
if (configuredBrowserPath && !existsSync(configuredBrowserPath)) {
  throw new Error(`Configured browser does not exist: ${configuredBrowserPath}`);
}
const LOCAL_BROWSER_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/microsoft-edge",
  "/usr/bin/microsoft-edge-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];
const executablePath = configuredBrowserPath
  ?? (process.env.CI ? undefined : LOCAL_BROWSER_CANDIDATES.find((candidate) => existsSync(candidate)));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function clickHudLabel(page, label) {
  await page.waitForFunction(
    (expected) => window.__ASHEN_GAME__.scene.getScene("HudScene").lootObjects
      .some((object) => typeof object.text === "string" && object.text === expected),
    label,
  );
  const point = await page.evaluate((expected) => {
    const game = window.__ASHEN_GAME__;
    const hud = game.scene.getScene("HudScene");
    const text = hud.lootObjects.find((object) => typeof object.text === "string" && object.text === expected);
    const bounds = text.getBounds();
    const canvasBounds = game.canvas.getBoundingClientRect();
    return {
      x: canvasBounds.left + (bounds.centerX / 1280) * canvasBounds.width,
      y: canvasBounds.top + (bounds.centerY / 720) * canvasBounds.height,
    };
  }, label);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.waitForTimeout(30);
  await page.mouse.up();
}

async function findAvailablePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const address = probe.address();
  const port = typeof address === "object" && address ? address.port : undefined;
  await new Promise((resolve) => probe.close(resolve));
  if (!port) throw new Error("Could not reserve a local port for browser regression tests");
  return port;
}

async function stopServer(server) {
  if (server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2_000))]);
  if (server.exitCode === null) {
    server.kill("SIGKILL");
    await exited;
  }
}

async function waitForServer(server, readServerOutput) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite exited early with code ${server.exitCode}`);
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch {
      // Server startup is still in progress.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const output = readServerOutput().trim();
  throw new Error(`Timed out waiting for the Vite development server${output ? `\n${output}` : " (no child-process output)"}`);
}

const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
  { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
);
let serverOutput = "";
server.stdout?.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr?.on("data", (chunk) => { serverOutput += chunk.toString(); });
let browser;

try {
  await waitForServer(server, () => serverOutput);
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: ["--disable-gpu"],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true });
  // Keep the original renderer covered independently of the host GPU. See test:3d for WebGL.
  await context.addInitScript(() => localStorage.setItem("ashen-vault.view", "2d"));
  const page = await context.newPage();
  page.setDefaultTimeout(45_000);
  const saveArtworkPreview = async (name) => {
    if (artworkPreviewDirectory) {
      await page.screenshot({ path: join(artworkPreviewDirectory, name) });
    }
  };
  const clickGamePoint = async (x, y) => {
    const point = await page.evaluate(({ gameX, gameY }) => {
      const bounds = document.querySelector("canvas").getBoundingClientRect();
      return { x: bounds.left + (gameX / 1280) * bounds.width, y: bounds.top + (gameY / 720) * bounds.height };
    }, { gameX: x, gameY: y });
    await page.mouse.click(point.x, point.y);
  };
  const clickFirstChestItem = async () => {
    const point = await page.evaluate(() => {
      const game = window.__ASHEN_GAME__;
      const item = game.scene.getScene("GameScene").activeLootChest.loot[0];
      const cell = game.scene.getScene("HudScene").children.getByName(`chest-item:${item.id}`);
      return { x: cell.x + cell.width / 2, y: cell.y + cell.height / 2 };
    });
    await clickGamePoint(point.x, point.y);
  };
  const runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));

  await page.goto(`${BASE_URL}/?seed=20261119`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HubScene"));
  assert(await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.credits === 2_000),
    "A fresh profile did not start with 2,000 credits");
  await page.waitForFunction(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    const labels = hub.objects.filter((object) => typeof object.text === "string").map((object) => object.text);
    return labels.includes("战前配装   Enter") && labels.includes("灰烬前厅") && labels.includes("仓库") && labels.includes("交易行");
  });
  assert(await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("HubScene").children.list
    .some((object) => object.texture?.key === "vault-entrance-art")), "Generated entrance artwork is missing");
  await saveArtworkPreview("ashen-entrance.png");
  await page.keyboard.press("Digit3");
  await page.waitForFunction(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    const labels = hub.objects.filter((object) => typeof object.text === "string").map((object) => object.text);
    return hub.view === "market" && ["武器", "弹药", "护具", "医疗", "甲修", "制式手枪", "购买  -95", "结晶法杖", "晶齿锯"].every((text) => labels.includes(text))
      && !labels.includes("出售物资");
  });
  assert(await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("HubScene").children.getByName("vault-item-pistol")),
    "The store did not render the new equipment artwork");
  await clickGamePoint(1_060, 451);
  await page.waitForFunction(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    return hub.profile.credits === 1_905 && hub.profile.warehouse.some((item) => item.definitionId === "service_pistol");
  });
  await page.keyboard.press("Digit2");
  await page.waitForFunction(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    const labels = hub.objects.filter((object) => typeof object.text === "string").map((object) => object.text);
    return hub.view === "warehouse" && labels.includes("加入下次探索");
  });
  await clickGamePoint(1_085, 594);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.preparedItemIds.length === 1);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").view === "home");
  await page.evaluate(() => {
    const key = "ashen-vault.profile";
    const profile = JSON.parse(localStorage.getItem(key));
    profile.warehouse.push(...Array.from({ length: 100 }, (_, index) => ({
      id: `medical-stock:${index}`, definitionId: "field_medkit", name: "野战医疗包", width: 1, height: 2,
      value: 38, corruption: 0, tags: ["medicine"], medicalStats: { healAmount: 50, useTimeMs: 1800 },
    })));
    profile.warehouse.push({
      id: "preparation-plate", definitionId: "forge_armor", name: "余烬板甲", width: 2, height: 2,
      value: 125, corruption: 0, tags: ["armor"], icon: "armor",
      armorStats: { tier: 2, currentDurability: 70, maxDurability: 70, damageReduction: 0.42 },
    });
    localStorage.setItem(key, JSON.stringify(profile));
  });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").view === "preparation");
  await clickGamePoint(578, 188);
  await clickGamePoint(948, 201);
  await clickGamePoint(765, 629);
  await page.waitForFunction(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    return hub.children.getByName("preparation-hunter")?.frame.name === 2
      && hub.children.getByName("preparation-equipped:armor")?.texture.key === "vault-item-armor";
  });
  await saveArtworkPreview("ashen-preparation-armored.png");
  await clickGamePoint(933, 629);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene")
    .children.getByName("preparation-hunter")?.frame.name === 0);
  await clickGamePoint(578, 309);
  const medkit = await page.evaluate(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    const cards = hub.objects.filter((object) => object.name === "preparation-card:field_medkit");
    return { cardCount: cards.length, stock: hub.children.getByName("preparation-stock:field_medkit")?.text };
  });
  assert(medkit.cardCount === 1 && medkit.stock === "库存 100 件", "Preparation did not group one hundred medkits onto one card");
  await saveArtworkPreview("ashen-preparation.png");
  await clickGamePoint(950, 203);
  await clickGamePoint(765, 629);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene")
    .children.getByName("preparation-stock:field_medkit")?.text === "库存 99 件");
  await clickGamePoint(933, 629);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.preparedItemIds.length === 1);
  await clickGamePoint(761, 203);
  await clickGamePoint(1126, 629);
  await page.waitForFunction(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    return hub.profile.credits === 1_891 && hub.children.getByName("preparation-stock:field_bandage")?.text === "库存 1 件";
  });
  await clickGamePoint(765, 629);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.preparedItemIds.length === 2);
  await clickGamePoint(933, 629);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.preparedItemIds.length === 1);
  for (const [kind, id, expectedCapacity, x] of [
    ["rig", "rig_patrol", 14, 338],
    ["backpack", "backpack_cargo", 42, 532],
  ]) {
    await clickGamePoint(x, 584);
    await page.waitForFunction((kind) => {
      const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
      return hub.preparationContainer === kind
        && hub.objects.filter((object) => object.name?.startsWith("container-option:")).length === (kind === "rig" ? 6 : 8);
    }, kind);
    if (kind === "backpack") await saveArtworkPreview("ashen-backpack-tier-prices.png");
    const card = await page.evaluate((id) => {
      const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
      const option = hub.children.getByName(`container-buy:${id}`) ?? hub.children.getByName(`container-option:${id}`);
      return { x: option.x + option.width / 2, y: option.y + option.height / 2 };
    }, id);
    await clickGamePoint(card.x, card.y);
    await page.waitForFunction(({ kind, id, expectedCapacity }) => {
      const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
      const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
      return profile.containerChoice?.[kind] === id && hub.objects.some((object) => object.text?.endsWith(`0/${expectedCapacity}  ›`));
    }, { kind, id, expectedCapacity });
    await saveArtworkPreview(`ashen-container-${kind}.png`);
  }
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__ASHEN_GAME__.scene.getScene("HubScene").preparationContainer);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("GameScene"));
  assert(await page.evaluate(() => {
    const { rig, backpack, rangedWeapon } = window.__ASHEN_GAME__.scene.getScene("GameScene").loadout;
    const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
    const capacity = (container) => container.pockets.reduce((count, { definition }) =>
      count + (definition.mask?.flat().filter(Boolean).length ?? definition.width * definition.height), 0);
    return rig.definitionId === "rig_patrol" && capacity(rig) === 14
      && backpack.definitionId === "backpack_cargo" && capacity(backpack) === 42
      && rig.pockets.length === 3 && backpack.pockets.length === 1
      && profile.credits === 1021 && !profile.ownedBackpackIds.includes("backpack_cargo") && profile.activeRun.paidBackpackId === "backpack_cargo"
      && !profile.ownedRigIds.includes("rig_patrol") && profile.activeRun.paidRigId === "rig_patrol"
      && profile.activeRun.containerChoice?.rig === rig.definitionId && profile.activeRun.containerChoice?.backpack === backpack.definitionId
      && rangedWeapon?.definitionId === "service_pistol";
  }), "The container choices and prepared weapon did not carry from the hub into the raid");
  assert(await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    const layer = scene.children.list.find((object) => object.type === "TilemapLayer");
    const heroVisual = scene.children.getByName("player-artwork");
    return game.textures.exists("vault-actor-art") && game.textures.exists("vault-gatekeeper-art")
      && layer?.tileset[0]?.name === "vault-art-tiles" && scene.player.width === 82
      && scene.player.height === 72 && scene.player.body.radius === 18
      && heroVisual?.width === 164 && heroVisual.displayWidth === scene.player.displayWidth
      && scene.children.getByName("vault-corridor-floor")?.commandBuffer.length > 0
      && scene.children.getByName("vault-passage-torch")?.texture.key === "vault-torch-base"
      && scene.children.getByName("vault-torch-fire")?.texture.key === "vault-torch-flame"
      && scene.children.getByName("vault-cavern-column")?.displayHeight > 320
      && scene.children.getByName("vault-fallen-rocks")?.texture.key === "vault-fallen-boulders"
      && [2, 3, 4].every((tile) => scene.children.getByName(`vault-terrain:${tile}`))
      && scene.children.getByName("vault-arena-seal");
  }), "Generated gameplay artwork failed to load or altered the hunter's collision frame");
  await saveArtworkPreview("ashen-dungeon.png");
  const watchHunterSteps = await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    const artwork = scene.children.getByName("player-artwork");
    let steps = 0;
    const countSteps = (event) => {
      if (event === "player.footstep" && scene.children.getByName("player-footstep")) steps += 1;
    };
    game.events.on("audio:event", countSteps);
    window.__hunterStepCount = () => steps;
    scene.events.once("shutdown", () => game.events.off("audio:event", countSteps));
    return { x: scene.player.x, idleImage: artwork.texture.key };
  });
  assert(watchHunterSteps.idleImage === "player-ready-body", "A stationary hunter should render its idle pose");
  await page.keyboard.down("d");
  await page.waitForFunction((startX) => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const artwork = scene.children.getByName("player-artwork");
    const rear = scene.children.getByName("player-walk-rear-leg");
    const front = scene.children.getByName("player-walk-front-leg");
    return scene.player.x > startX + 12 && artwork.texture.key === "player-walk-torso"
      && rear.visible && front.visible && Math.abs(rear.rotation - front.rotation) > 0.001
      && artwork.y < scene.player.y - 0.5;
  }, watchHunterSteps.x, { timeout: 8_000 });
  await page.waitForFunction(() => window.__hunterStepCount() > 0, undefined, { timeout: 8_000 });
  await saveArtworkPreview("ashen-hunter-stride.png");
  await page.keyboard.up("d");
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return scene.children.getByName("player-artwork").texture.key === "player-ready-body"
      && !scene.children.getByName("player-walk-rear-leg").visible
      && !scene.children.getByName("player-walk-front-leg").visible;
  });
  const heldWeaponTexture = async (key) => page.waitForFunction((textureKey) => {
    const held = window.__ASHEN_GAME__.scene.getScene("GameScene").children.getByName("player-held-weapon");
    return held?.visible && held.texture.key === textureKey;
  }, key, { timeout: 3_000 });
  const supportHandPose = async () => page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const arm = scene.children.getByName("player-support-arm");
    const body = scene.children.getByName("player-artwork");
    const { hand } = arm.frame.customData;
    const x = arm.x - body.x + hand.x * arm.displayWidth * Math.cos(arm.rotation) - hand.y * arm.displayHeight * Math.sin(arm.rotation);
    const y = arm.y - body.y + hand.x * arm.displayWidth * Math.sin(arm.rotation) + hand.y * arm.displayHeight * Math.cos(arm.rotation);
    return { forward: x * Math.cos(body.rotation) + y * Math.sin(body.rotation), reach: Math.hypot(x, y) };
  });
  await heldWeaponTexture("vault-item-blade");
  await page.mouse.move(914, 355);
  const starterSword = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const sword = scene.loadout.weapon;
    scene.loadout.weapon = { ...sword, definitionId: "breach_axe", icon: "axe" };
    return sword;
  });
  await heldWeaponTexture("vault-item-axe");
  const axeHand = await supportHandPose();
  assert(axeHand.forward < -10 && axeHand.reach < 25, "The free hand should rest next to the body when holding an axe");
  await saveArtworkPreview("ashen-hunter-axe.png");
  await page.evaluate((sword) => {
    window.__ASHEN_GAME__.scene.getScene("GameScene").loadout.weapon = sword;
  }, starterSword);
  await heldWeaponTexture("vault-item-blade");
  assert(
    await page.evaluate(() => {
      const game = window.__ASHEN_GAME__;
      const scene = game.scene.getScene("GameScene");
      const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
      return scene.loadout.weapon?.definitionId === "starter_sword"
        && scene.loadout.rangedWeapon?.definitionId === "service_pistol"
        && profile.warehouse.length === 102
        && profile.activeRun?.deployedItems?.length === 1;
    }),
    "Purchased and prepared weapon was not atomically deployed",
  );
  assert(
    await page.evaluate(() => {
      const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
      return hud.quickSlotTexts.length === 4
        && hud.quickSlotTexts.every((text) => text.y >= 650)
        && hud.quickSlotTexts[0].text.includes("[1]")
        && hud.quickSlotTexts[1].text.includes("[2]")
        && hud.quickSlotTexts[2].text.includes("[3]")
        && hud.quickSlotTexts[3].text.includes("[4]")
        && hud.quickSlotTexts[3].text.includes("特殊药剂");
    }),
    "The fixed four-slot item bar is not rendered at the bottom of the combat view",
  );
  assert(
    await page.evaluate(() => !window.__ASHEN_GAME__.scene.getScene("HudScene").children.list
      .some((object) => typeof object.text === "string" && object.text.startsWith("WASD 移动"))),
    "The persistent bottom control guide still blocks the combat view",
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__ASHEN_GAME__?.registry?.get("pauseMenuOpen") === true);
  const pausedState = await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    const hud = game.scene.getScene("HudScene");
    return {
      physicsPaused: scene.physics.world.isPaused,
      clockPaused: scene.time.paused,
      section: hud.pauseState.section,
      labels: hud.pauseObjects.filter((object) => typeof object.text === "string").map((object) => object.text),
    };
  });
  assert(pausedState.physicsPaused && pausedState.clockPaused, "Esc menu did not pause physics and scene time");
  assert(pausedState.labels.includes("[2] 设置") && pausedState.labels.includes("[3] 游戏介绍"), "Pause menu is missing required sections");
  const volumeBefore = await page.evaluate(() => window.__ASHEN_GAME__.registry.get("audioVolume"));
  await page.keyboard.press("Digit2");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HudScene").pauseState.section === "settings");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((before) => window.__ASHEN_GAME__.registry.get("audioVolume") > before, volumeBefore);
  await page.keyboard.press("Digit3");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HudScene").pauseState.section === "guide");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HudScene").pauseState.section === "main");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__ASHEN_GAME__.registry.get("pauseMenuOpen") === false);
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    scene.hp = 50;
    scene.loadout.rangedWeapon.corruption = 12;
    const medicinePocket = scene.loadout.rig.pockets[0];
    medicinePocket.placements = [{
      x: 0, y: 0, rotated: false,
      item: { id: "qa-bandage", definitionId: "field_bandage", name: "战地绷带", width: 1, height: 1, tags: ["medicine"], value: 16, corruption: 0, medicalStats: { healAmount: 25, useTimeMs: 900 } },
    }];
    scene.emitHudState();
  });
  await page.keyboard.press("Digit3");
  assert(
    await page.evaluate(() => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      return scene.hp === 50 && scene.selectedMedicineId === "qa-bandage" && scene.medicalAction === undefined;
    }),
    "Medicine quick slot consumed or healed instead of only selecting the item",
  );
  await page.keyboard.press("Digit4");
  assert(
    await page.evaluate(() => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      return scene.hp === 50 && scene.selectedMedicineId === "qa-bandage" && scene.medicalAction === undefined;
    }),
    "The unopened special-potion slot changed or consumed the selected medkit",
  );
  await page.keyboard.press("q");
  assert(
    await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("GameScene").hp === 50),
    "Timed medicine healed immediately instead of waiting for its use duration",
  );
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    return scene.hp === 75 && hud.hudState.potions === 0 && hud.hudState.corruption === 12
      && hud.corruptionText.text === "腐化  12 / 100" && hud.corruptionBenefitText.text.includes("小幅提升");
  });
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    scene.hp = 1_000;
    scene.loadout.rangedWeapon = {
      id: "qa-pistol", definitionId: "service_pistol", name: "制式手枪", width: 1, height: 2, tags: ["weapon"], value: 95, corruption: 12,
      weaponStats: { kind: "ranged", damage: 20, attackIntervalMs: 320, critChance: 0, range: 720, magazineSize: 12, loadedAmmo: 0, reloadMs: 1200, ammoType: "light" },
    };
    const ammoPocket = scene.loadout.rig.pockets[0];
    ammoPocket.placements = [{
      x: 0, y: 0, rotated: false,
      item: { id: "qa-ammo", definitionId: "light_ammo", name: "轻型弹药", width: 1, height: 1, tags: ["ammo"], value: 36, corruption: 0, quantity: 60, maxQuantity: 60, ammoType: "light" },
    }];
    scene.emitHudState();
  });
  await page.keyboard.press("Digit2");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").selectedWeaponSlot === 2);
  await heldWeaponTexture("vault-item-pistol");
  await saveArtworkPreview("ashen-hunter-pistol.png");
  const pistol = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const sidearm = scene.loadout.rangedWeapon;
    scene.loadout.rangedWeapon = {
      ...sidearm, definitionId: "semi_rifle", icon: "rifle",
      weaponStats: { ...sidearm.weaponStats, ammoType: "rifle" },
    };
    return sidearm;
  });
  await heldWeaponTexture("vault-item-rifle");
  assert((await supportHandPose()).forward > 15, "The support hand should still reach forward when holding a rifle");
  await saveArtworkPreview("ashen-hunter-rifle.png");
  await page.evaluate((sidearm) => {
    window.__ASHEN_GAME__.scene.getScene("GameScene").loadout.rangedWeapon = sidearm;
  }, pistol);
  await heldWeaponTexture("vault-item-pistol");
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const { centerX, centerY } = scene.dungeon.startRoom;
    scene.player.body.reset((centerX - 0.5) * 64, (centerY + 0.5) * 64);
    const held = scene.children.getByName("player-held-weapon");
    const weaponAngle = () => held.rotation - scene.player.rotation;
    const idleAngle = weaponAngle();
    const trace = window.__qaReload = {
      startX: null, distanceAtReloadSpeed: 0, angleChangeWhileEmpty: 0,
    };
    // Capture short-lived states on game frames, even if Playwright polls after reload ends.
    const observeReload = () => {
      if (!scene.reloadAction) {
        if (trace.startX !== null) scene.events.off("postupdate", observeReload);
        return;
      }
      trace.startX ??= scene.player.x;
      if (scene.loadout.rangedWeapon.weaponStats.loadedAmmo !== 0) return;
      if (Math.abs(scene.player.body.velocity.x - 108) < 1) {
        trace.distanceAtReloadSpeed = Math.max(trace.distanceAtReloadSpeed, scene.player.x - trace.startX);
      }
      const angle = weaponAngle() - idleAngle;
      const angleChange = Math.atan2(Math.sin(angle), Math.cos(angle));
      trace.angleChangeWhileEmpty = Math.max(trace.angleChangeWhileEmpty, angleChange);
    };
    scene.events.on("postupdate", observeReload);
  });
  await page.keyboard.down("d");
  try {
    await page.keyboard.down("r");
    try {
      // A press and release between two game frames clears Phaser's JustDown flag.
      await page.waitForFunction(() => window.__qaReload.startX !== null, undefined, { timeout: 8_000 });
    } finally {
      await page.keyboard.up("r");
    }
    await page.waitForFunction(() => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      const reserve = scene.loadout.rig.pockets.flatMap((pocket) => pocket.placements).find((placement) => placement.item.id === "qa-ammo")?.item.quantity;
      return !scene.reloadAction && scene.loadout.rangedWeapon.weaponStats.loadedAmmo === 12 && reserve === 48
        && Math.abs(scene.player.body.velocity.x - 180) < 1;
    }, undefined, { timeout: 8_000 });
    const trace = await page.evaluate(() => window.__qaReload);
    // At 108 px/s one 60 Hz physics step moves 1.8 px. Slow frames can advance reload time ahead of physics.
    assert(trace.distanceAtReloadSpeed >= 1.5, `The hunter did not move at reload speed with an empty magazine: ${JSON.stringify(trace)}`);
    assert(trace.angleChangeWhileEmpty > 0.2, `The pistol did not animate while reloading: ${JSON.stringify(trace)}`);
  } catch (error) {
    const state = await page.evaluate(() => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      return {
        trace: window.__qaReload, reload: scene.reloadAction,
        loadedAmmo: scene.loadout.rangedWeapon?.weaponStats?.loadedAmmo,
        velocityX: scene.player.body.velocity.x, blockedRight: scene.player.body.blocked.right,
        runState: scene.runState, hp: scene.hp, diagnostic: window.__ASHEN_LAST_ERROR__,
      };
    });
    throw new Error(`Reload movement regression: ${JSON.stringify(state)}`, { cause: error });
  } finally {
    await page.keyboard.up("d");
  }
  await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const recordShot = (event) => {
      if (event !== "player.ranged.shot") return;
      window.__qaShotEffect = Boolean(game.scene.getScene("GameScene").children.getByName("combat-fx:shot"));
      game.events.off("audio:event", recordShot);
    };
    game.events.on("audio:event", recordShot);
  });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").loadout.rangedWeapon.weaponStats.loadedAmmo === 11);
  assert(await page.evaluate(() => window.__qaShotEffect), "Firing did not create a tracer and muzzle effect");
  await page.keyboard.press("Digit1");
  await heldWeaponTexture("vault-item-blade");
  assert(
    await page.evaluate(() => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      return scene.selectedWeaponSlot === 1 && scene.loadout.weapon.weaponStats.kind === "melee" && scene.loadout.rangedWeapon.weaponStats.loadedAmmo === 11;
    }),
    "Slot 1 did not select the fixed melee weapon while preserving ranged ammo",
  );
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return scene.time.now >= scene.attackReadyAt;
  });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => Boolean(window.__ASHEN_GAME__.scene.getScene("GameScene").children.getByName("combat-fx:sweep")));
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return scene.selectedWeaponSlot === 1 && scene.loadout.rangedWeapon.weaponStats.loadedAmmo === 11;
  });
  const touchAllowed = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) return false;
    return canvas.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true }));
  });
  assert(touchAllowed, "Phaser prevented the browser touch gesture needed for pinch zoom");

  await page.keyboard.press("Tab");
  assert(
    await page.evaluate(() => document.activeElement?.id === "game-shell"),
    "The first Tab press did not focus the game shell",
  );
  const inventoryState = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    if (!scene.lootPanelOpen) scene.handleInventoryShortcut();
    return {
      lootPanelOpen: scene.lootPanelOpen,
      runState: scene.runState,
      extractionPanelOpen: scene.extractionPanelOpen,
      pauseMenuOpen: scene.pauseMenuOpen,
      bossEncounterActive: scene.bossEncounterActive,
      player: { x: scene.player.x, y: scene.player.y },
      bossRoom: scene.dungeon.bossRoom,
    };
  });
  assert(inventoryState.lootPanelOpen, `Inventory shortcut was blocked: ${JSON.stringify(inventoryState)}`);
  assert(await page.evaluate(() => {
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    return hud.lootObjects.some((object) => object.name === "vault-item-backpack" && object.displayWidth > 100)
      && hud.lootObjects.some((object) => object.name === "vault-item-rig");
  }), "The loadout did not show the backpack preview and rig icon");
  await page.keyboard.press("Shift+Tab");
  assert(
    await page.evaluate(() => document.activeElement?.id !== "game-shell"),
    "Shift+Tab could not leave the focused game shell",
  );
  await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    run.closeLootPanel();
    run.player.body.reset(run.dropPackExitPortal.x, run.dropPackExitPortal.y);
  });
  await page.locator("#game-shell").focus();
  await page.keyboard.down("e");
  await page.waitForFunction(() => {
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    return hud.extractionObjects.some((object) => object.text?.includes("丢弃背包及背包内全部物品"));
  });
  await page.keyboard.up("e");
  assert(await page.evaluate(() => !window.__ASHEN_GAME__.scene.getScene("HudScene").extractionObjects
    .some((object) => object.text?.includes("650 币"))), "The extraction screen displayed the backpack price");
  await saveArtworkPreview("ashen-paid-backpack-loss.png");
  await page.keyboard.press("1");
  await page.waitForFunction(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
    return run.runState === "won" && !run.loadout.backpack && !profile.activeRun
      && profile.containerChoice.backpack === null && !profile.ownedBackpackIds.includes("backpack_cargo")
      && profile.containerChoice.rig === "rig_patrol" && profile.ownedRigIds.includes("rig_patrol") && profile.credits === 1021;
  });

  await page.keyboard.press("r");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.isActive("HubScene"));
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").view === "preparation");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return run.scene.isActive() && run.loadout?.rig.definitionId === "rig_patrol" && !run.loadout.backpack;
  });
  await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    run.invulnerableUntil = 0;
    run.damagePlayer(1000, run.player.x, run.player.y);
  });
  await page.waitForFunction(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
    return run.runState === "lost" && !profile.activeRun && !profile.ownedRigIds.includes("rig_patrol")
      && profile.containerChoice.rig === "rig_basic" && profile.containerChoice.backpack === null;
  });
  await page.evaluate(() => {
    const key = "ashen-vault.profile";
    const profile = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...profile, credits: 0 }));
  });
  await page.keyboard.press("r");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.isActive("HubScene"));
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").view === "preparation");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => {
    const game = window.__ASHEN_GAME__;
    const run = game.scene.getScene("GameScene");
    return game.scene.isActive("HudScene") && run.loadout?.rig.definitionId === "rig_basic" && !run.loadout.backpack;
  });
  const salvageId = await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const chest = run.chests[0];
    run.rollChestContents(chest);
    const salvage = chest.loot[0];
    Object.assign(salvage, { instanceId: "qa-free-rig-loot", width: 1, height: 1, value: 10 });
    chest.loot = [salvage];
    chest.revealedItemIds.add(salvage.id);
    run.openChestPanel(chest);
    return salvage.instanceId;
  });
  await page.keyboard.press("1");
  await page.waitForFunction((id) => window.__ASHEN_GAME__.scene.getScene("GameScene").loadout.rig.pockets
    .some((pocket) => pocket.placements.some(({ item }) => item.id === id)), salvageId);
  await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    run.closeLootPanel();
    run.player.body.reset(run.dropPackExitPortal.x, run.dropPackExitPortal.y);
  });
  await page.keyboard.down("e");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HudScene").extractionObjects
    .some((object) => object.text === "[1] 提前撤离"));
  await page.keyboard.up("e");
  await page.keyboard.press("1");
  await page.waitForFunction((id) => {
    const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
    return profile.warehouse.some((item) => item.id === id) && profile.credits === 0
      && profile.lastExtraction.droppedContainerIds.length === 0;
  }, salvageId);

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("GameScene"));
  await page.waitForFunction(() => {
    const chest = window.__ASHEN_GAME__.scene.getScene("GameScene").chests[0];
    return !chest.opened && chest.glow.alpha > 0.5 && chest.seamGlow.alpha > 0.2 && chest.marker.visible;
  });
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    Object.assign(scene.chests[0].loot[2], { templateId: "warden_idol", name: "守门人赤红雕像", icon: "relic",
      width: 2, height: 3, rarity: "red", tags: ["red_cargo", "valuable"] });
  });
  await saveArtworkPreview("ashen-chest-prop.png");
  await page.keyboard.down("e");
  try {
    await page.waitForFunction(
      () => window.__ASHEN_GAME__.scene.getScene("GameScene").chests[0]?.opened === true,
      undefined,
      { timeout: 4_000 },
    );
  } catch (error) {
    const chestState = await page.evaluate(() => {
      const game = window.__ASHEN_GAME__;
      const scene = game.scene.getScene("GameScene");
      const chest = scene.chests[0];
      const tileX = Math.floor(scene.player.x / 64);
      const tileY = Math.floor(scene.player.y / 64);
      return {
        frame: game.loop.frame,
        running: game.loop.running,
        player: { x: scene.player.x, y: scene.player.y, tileX, tileY },
        playerTile: scene.dungeon.tiles[tileY * scene.dungeon.width + tileX],
        chest: { x: chest.container.x, y: chest.container.y, opened: chest.opened },
        distance: Math.hypot(scene.player.x - chest.container.x, scene.player.y - chest.container.y),
        nearbyChestId: scene.nearbyChest?.id,
        searchChestId: scene.searchChest?.id,
        searchRequiresRelease: scene.searchRequiresRelease,
        hp: scene.hp,
        nearbyMobs: scene.mobs.filter((mob) => !mob.dead).map((mob) => ({
          kind: mob.kind,
          distance: Math.hypot(scene.player.x - mob.sprite.x, scene.player.y - mob.sprite.y),
        })).filter((mob) => mob.distance < 300),
        interactDown: scene.controls.interact.isDown,
        diagnostic: window.__ASHEN_LAST_ERROR__,
      };
    });
    throw new Error(`Hold-to-open chest failed: ${JSON.stringify(chestState)}\n${String(error)}`);
  }
  await page.keyboard.up("e");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen === true);
  await page.waitForFunction(() => {
    const chest = window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest;
    return chest?.opened && chest.loot.length > 0 && chest.glow.alpha > 0 && chest.glow.alpha < 0.5;
  });
  const initialProgressMetrics = await page.evaluate(() => {
    const fill = window.__ASHEN_GAME__.scene.getScene("HudScene").lootSearchProgressFill;
    return fill ? { width: fill.width, scaleX: fill.scaleX, displayWidth: fill.displayWidth } : null;
  });
  assert(initialProgressMetrics?.width > 0, "Loot progress fill must keep a non-zero native width");
  assert(
    Number.isFinite(initialProgressMetrics.scaleX) && Number.isFinite(initialProgressMetrics.displayWidth),
    "Loot progress fill produced a non-finite transform",
  );
  const searchedChestLootBefore = await page.evaluate(
    () => {
      const chest = window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest;
      const largeId = chest.loot[2].id;
      const cell = window.__ASHEN_GAME__.scene.getScene("HudScene").children.getByName(`chest-item:${largeId}`);
      return { count: chest.loot.length, itemId: chest.loot[0].id, largeId, largeX: cell.x, largeY: cell.y,
        footprint: [cell.width, cell.height], largeRevealed: chest.revealedItemIds.has(largeId) };
    },
  );
  assert(searchedChestLootBefore.footprint.join("x") === "76x115" && !searchedChestLootBefore.largeRevealed,
    "An unidentified 2x3 item must already occupy six grid cells");
  assert(await page.evaluate(() => !window.__ASHEN_GAME__.scene.getScene("HudScene").lootObjects
    .some((object) => object.text === "+30")), "Unidentified loot revealed its corruption early");
  await saveArtworkPreview("ashen-chest-search.png");
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const chest = scene.activeLootChest;
    return chest && !scene.lootItemSearch && chest.revealedItemIds.size === chest.loot.length;
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await clickFirstChestItem();
  await clickHudLabel(page, "拾取到背包");
  await page.waitForFunction(
    (expected) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.loot.length === expected,
    searchedChestLootBefore.count - 1,
  );
  await page.waitForFunction(({ largeId, largeX, largeY }) => {
    const game = window.__ASHEN_GAME__;
    const chest = game.scene.getScene("GameScene").activeLootChest;
    const cell = game.scene.getScene("HudScene").children.getByName(`chest-item:${largeId}`);
    return chest.revealedItemIds.has(largeId) && cell?.x === largeX && cell.y === largeY;
  }, searchedChestLootBefore);
  assert(await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("HudScene").lootObjects
    .some((object) => object.text === "+30")), "Revealed red cargo did not show its corruption badge");
  await page.evaluate(({ largeId }) => {
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    hud.children.getByName(`chest-item:${largeId}`).emit("pointerdown");
  }, searchedChestLootBefore);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HudScene").lootObjects
    .some((object) => object.text?.startsWith("腐化 +30 · 拾取后")));
  await page.keyboard.press("Escape");
  await saveArtworkPreview("ashen-chest-revealed.png");
  const returnedItemId = await page.evaluate((lootId) => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    return `${scene.runId}:${lootId}`;
  }, searchedChestLootBefore.itemId);
  const returnPoint = async () => page.evaluate((itemId) => {
    const game = window.__ASHEN_GAME__;
    const item = game.scene.getScene("HudScene").children.getByName(`loadout-item:${itemId}`);
    const bounds = game.canvas.getBoundingClientRect();
    return {
      x: bounds.left + ((item.x + item.width / 2) / 1280) * bounds.width,
      y: bounds.top + ((item.y + item.height / 2) / 720) * bounds.height,
    };
  }, returnedItemId);
  const detailReturn = await returnPoint();
  await page.mouse.click(detailReturn.x, detailReturn.y);
  await clickHudLabel(page, "退回当前宝箱");
  await page.waitForFunction((itemId) => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const chest = scene.activeLootChest;
    return chest.loot.some((item) => item.instanceId === itemId && chest.revealedItemIds.has(item.id));
  }, returnedItemId);
  await page.evaluate((itemId) => {
    const game = window.__ASHEN_GAME__;
    const chest = game.scene.getScene("GameScene").activeLootChest;
    const item = chest.loot.find((item) => item.instanceId === itemId);
    game.events.emit("loot:take", { chestId: chest.id, itemId: item.id });
  }, returnedItemId);
  const rightClickReturn = await returnPoint();
  await page.mouse.click(rightClickReturn.x, rightClickReturn.y, { button: "right" });
  await page.waitForFunction((itemId) => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return !scene.pendingDiscard && scene.activeLootChest.loot.some((item) => item.instanceId === itemId);
  }, returnedItemId);
  await page.evaluate(({ largeId }) => {
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    hud.children.getByName(`chest-item:${largeId}`).emit("pointerdown");
  }, searchedChestLootBefore);
  await clickHudLabel(page, "拾取到胸挂");
  await page.waitForFunction(({ largeId }) => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    const hud = game.scene.getScene("HudScene");
    const [grid] = scene.loadout.rig.pockets;
    const cargo = grid.placements.find(({ item }) => item.id === `${scene.runId}:${largeId}`)?.item;
    const [main, side] = hud.loadoutDropZones.filter((zone) => zone.container === "rig");
    return scene.loadout.rig.pockets.length === 2 && grid.definition.width === 2 && grid.definition.height === 3
      && main.x + main.width * main.cell < side.x
      && cargo?.width === 2 && cargo.height === 3 && cargo.tags.includes("red_cargo")
      && !scene.activeLootChest.loot.some((item) => item.id === largeId)
      && hud.lootObjects.some((object) => object.text === "6/9");
  }, searchedChestLootBefore);
  await saveArtworkPreview("ashen-rig-grid.png");
  await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const chest = game.scene.getScene("GameScene").activeLootChest;
    for (const item of chest.loot) game.events.emit("loot:take", { chestId: chest.id, itemId: item.id });
  });
  await page.waitForFunction(() => {
    const chest = window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest;
    return chest?.loot.length === 0 && chest.glow.alpha === 0 && chest.seamGlow.alpha === 0 && !chest.marker.visible;
  });
  await page.keyboard.press("e");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen === false);

  await page.goto(`${BASE_URL}/?qa=loot`);
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__?.scene?.getScene("GameScene");
    const firstItem = scene?.activeLootChest?.loot[0];
    return scene?.lootPanelOpen === true
      && firstItem
      && scene.activeLootChest.revealedItemIds.has(firstItem.id);
  });
  const doubleClickLootBefore = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return { count: scene.activeLootChest.loot.length, itemId: scene.activeLootChest.loot[0].id };
  });
  await clickFirstChestItem();
  await page.waitForTimeout(500);
  if (!await page.evaluate(() => window.__ASHEN_GAME__.registry.get("itemDetailOpen") === true)) {
    await page.evaluate(() => {
      const game = window.__ASHEN_GAME__;
      const hud = game.scene.getScene("HudScene");
      const item = game.scene.getScene("GameScene").activeLootChest.loot[0];
      const card = hud.children.getByName(`chest-item:${item.id}`);
      card?.emit("pointerdown");
    });
  }
  await page.waitForFunction(() => window.__ASHEN_GAME__.registry.get("itemDetailOpen") === true);
  const detailLayout = await page.evaluate(() => {
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    const selection = hud.itemDetailSelection;
    const blocker = hud.lootObjects.find((object) => object.type === "Zone" && object.depth === 151);
    return {
      anchorRight: selection.anchor.x + selection.anchor.width,
      panelLeft: blocker.x - blocker.width / 2,
      panelRight: blocker.x + blocker.width / 2,
      width: blocker.width,
    };
  });
  assert(detailLayout.width <= 288, `Item detail panel is still too wide: ${detailLayout.width}px`);
  assert(
    detailLayout.panelLeft >= detailLayout.anchorRight || detailLayout.panelRight <= detailLayout.anchorRight - 276,
    "Item detail panel is not positioned beside the selected item",
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const game = window.__ASHEN_GAME__;
    return game.registry.get("itemDetailOpen") === false
      && game.scene.getScene("GameScene").lootPanelOpen === true;
  });
  await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const hud = game.scene.getScene("HudScene");
    const item = game.scene.getScene("GameScene").activeLootChest.loot[0];
    const card = hud.children.getByName(`chest-item:${item.id}`);
    card?.emit("pointerdown");
    card?.emit("pointerdown");
  });
  await page.waitForFunction(
    (expected) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.loot.length === expected,
    doubleClickLootBefore.count - 1,
  );
  assert(
    await page.evaluate(() => window.__ASHEN_GAME__.registry.get("itemDetailOpen") === false),
    "Double-click pickup left the item detail panel open",
  );

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("GameScene"));
  await page.evaluate(() => {
    window.__ASHEN_GAME__.scene.getScene("GameScene").chests[0].loot[0].rarity = "red";
  });
  await page.keyboard.down("e");
  try {
    await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen === true,
      undefined, { timeout: 8_000 });
  } catch (error) {
    const chestState = await page.evaluate(() => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      return { opened: scene.chests[0]?.opened, runState: scene.runState, bossActive: scene.bossEncounterActive,
        loadoutOpen: scene.lootPanelOpen, diagnostics: document.querySelector("#runtime-diagnostics pre")?.textContent };
    });
    throw new Error(`Chest did not open: ${JSON.stringify(chestState)}. ${runtimeErrors.join(" | ")}`, { cause: error });
  } finally {
    await page.keyboard.up("e");
  }
  const clickLootBefore = await page.evaluate(
    () => {
      const chest = window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest;
      return { count: chest.loot.length, itemId: chest.loot[0].id };
    },
  );
  await page.waitForFunction(
    (itemId) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.revealedItemIds.has(itemId),
    clickLootBefore.itemId,
  );
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const hud = game.scene.getScene("HudScene");
    const item = game.scene.getScene("GameScene").activeLootChest.loot[0];
    const card = hud.children.getByName(`chest-item:${item.id}`);
    card?.emit("pointerdown");
  });
  await clickHudLabel(page, "拾取到背包");
  await page.waitForFunction(
    (expected) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.loot.length === expected,
    clickLootBefore.count - 1,
  );
  const closePoint = await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const hud = game.scene.getScene("HudScene");
    const button = hud.lootObjects.find((object) => typeof object.text === "string" && object.text.startsWith("关闭"));
    const bounds = button.getBounds();
    const canvasBounds = game.canvas.getBoundingClientRect();
    return {
      x: canvasBounds.left + (bounds.centerX / 1280) * canvasBounds.width,
      y: canvasBounds.top + (bounds.centerY / 720) * canvasBounds.height,
    };
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    await page.mouse.click(closePoint.x, closePoint.y);
    await page.waitForFunction(
      () => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen === false,
      undefined,
      { timeout: 3_000 },
    );
  } catch (error) {
    const closeState = await page.evaluate(() => {
      const game = window.__ASHEN_GAME__;
      const hud = game.scene.getScene("HudScene");
      const closeObjects = hud.lootObjects
        .filter((object) => (typeof object.text === "string" && object.text.startsWith("关闭")) || object.depth === 106)
        .map((object) => ({ type: object.type, depth: object.depth, bounds: object.getBounds() }));
      return {
        lootPanelOpen: game.scene.getScene("GameScene").lootPanelOpen,
        itemDetailOpen: game.registry.get("itemDetailOpen"),
        pointer: { x: game.input.activePointer.x, y: game.input.activePointer.y, isDown: game.input.activePointer.isDown },
        closeObjects,
      };
    });
    throw new Error(`Close-button pointer interaction failed: ${JSON.stringify(closeState)}\n${String(error)}`);
  }

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("GameScene"));
  await page.evaluate(() => {
    window.__ASHEN_GAME__.scene.getScene("GameScene").chests[0].loot[0].rarity = "red";
  });
  await page.keyboard.down("e");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").chests[0]?.opened === true);
  await page.keyboard.up("e");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen === true);
  const cancelledSearchItemId = await page.evaluate(
    () => window.__ASHEN_GAME__.scene.getScene("GameScene").lootItemSearch?.itemId,
  );
  assert(cancelledSearchItemId, "Opening a chest did not automatically start searching its first unknown item");
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen === false);
  await new Promise((resolve) => setTimeout(resolve, 1_800));
  assert(
    await page.evaluate(
      (itemId) => !window.__ASHEN_GAME__.scene.getScene("GameScene").chests[0].revealedItemIds.has(itemId),
      cancelledSearchItemId,
    ),
    "Closing the loot panel did not cancel the active item search",
  );

  await page.goto(`${BASE_URL}/?qa=loot`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.lootPanelOpen === true);
  await page.evaluate(() => document.querySelector("#game-shell")?.blur());
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen === false);

  await page.goto(`${BASE_URL}/?qa=loot`);
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__?.scene?.getScene("GameScene");
    return scene?.lootPanelOpen === true && Boolean(scene.lootItemSearch);
  });
  const sleepingSearchItemId = await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const itemId = game.scene.getScene("GameScene").lootItemSearch.itemId;
    game.loop.sleep();
    return itemId;
  });
  await page.waitForFunction(() => window.__ASHEN_GAME__.loop.running === false);
  await page.keyboard.press("x");
  await page.waitForFunction(() => window.__ASHEN_GAME__.loop.running === true);
  await page.waitForFunction(
    (itemId) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.revealedItemIds.has(itemId),
    sleepingSearchItemId,
  );
  assert(
    await page.evaluate(() => document.querySelector("#runtime-diagnostics")?.hidden === true),
    "A recoverable sleeping game loop incorrectly raised the diagnostic overlay",
  );

  await page.goto(`${BASE_URL}/?qa=loot`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.lootPanelOpen === true);
  const frameBeforeDeadMobCleanup = await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    const mob = scene.mobs.find((candidate) => !candidate.isBoss && !candidate.dead);
    scene.killMob(mob);
    return game.loop.frame;
  });
  await page.waitForTimeout(700);
  assert(
    await page.evaluate(
      (frame) => window.__ASHEN_GAME__.loop.frame > frame
        && document.querySelector("#runtime-diagnostics")?.hidden === true,
      frameBeforeDeadMobCleanup,
    ),
    "A destroyed dead-mob body stopped the loot-panel game loop",
  );

  await page.goto(`${BASE_URL}/?qa=exit`);
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__?.scene?.getScene("GameScene");
    return scene?.bossDefeated === true;
  });
  await page.waitForTimeout(1_000);
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const vault = scene.chests.find((chest) => chest.type === "boss");
    scene.rollChestContents(vault, 0, 42);
    scene.player.body.reset(vault.container.x - 75, vault.container.y + 16);
  });
  await page.waitForFunction(() => {
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    return hud.chestOddsText.visible && hud.chestOddsText.text.includes("有机会获得赤红雕像");
  });
  await page.keyboard.down("e");
  try {
    await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest?.type === "boss");
  } finally {
    await page.keyboard.up("e");
  }
  assert(await page.evaluate(() => {
    const { loot } = window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest;
    return loot.length >= 5 && loot.every((item) => item.rarity !== "red");
  }), "The Warden vault could not offer a valid reward without red cargo");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen);
  await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("GameScene").openExtractionPanel());
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").extractionPanelOpen === true);
  assert(
    await page.evaluate(() => document.querySelector("#runtime-diagnostics")?.hidden === true),
    "A destroyed boss body stopped the extraction-panel game loop",
  );

  await page.goto(`${BASE_URL}/?qa=loot&renderer=canvas`);
  await page.waitForFunction(() => {
    const game = window.__ASHEN_GAME__;
    const scene = game?.scene?.getScene("GameScene");
    return game?.renderer?.type === 1 && scene?.lootPanelOpen === true && Boolean(scene.lootItemSearch);
  });
  const canvasProgressMetrics = await page.evaluate(() => {
    const fill = window.__ASHEN_GAME__.scene.getScene("HudScene").lootSearchProgressFill;
    return { width: fill.width, scaleX: fill.scaleX, displayWidth: fill.displayWidth };
  });
  assert(canvasProgressMetrics.width > 0, "Canvas loot progress fill has a zero native width");
  assert(
    Number.isFinite(canvasProgressMetrics.scaleX) && Number.isFinite(canvasProgressMetrics.displayWidth),
    "Canvas loot progress fill produced a non-finite transform",
  );
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return scene.activeLootChest.revealedItemIds.size > 0;
  });

  await page.goto(`${BASE_URL}/?qa=loot`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.lootPanelOpen === true);
  await page.evaluate(() => {
    const status = document.querySelector("#game-status");
    window.__LIVE_MUTATIONS__ = 0;
    new MutationObserver(() => {
      window.__LIVE_MUTATIONS__ += 1;
    }).observe(status, { childList: true, characterData: true, subtree: true });
  });
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const firstItem = scene.activeLootChest.loot[0];
    return firstItem && scene.activeLootChest.revealedItemIds.has(firstItem.id);
  });
  await page.evaluate(() => {
    document.querySelector("#game-status").textContent = "";
    window.__LIVE_MUTATIONS__ = 0;
  });
  const lootBefore = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return { count: scene.activeLootChest.loot.length, itemId: scene.activeLootChest.loot[0].id };
  });
  await page.keyboard.press("1");
  await page.waitForFunction(
    (expected) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.loot.length === expected,
    lootBefore.count - 1,
  );
  const keyboardLoot = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const placements = scene.loadout.backpack.pockets.flatMap((pocket) => pocket.placements);
    return {
      storedItems: placements.length,
      mutations: window.__LIVE_MUTATIONS__,
    };
  });
  assert(keyboardLoot.storedItems === 1, "Number key 1 did not take the first chest item");

  // Exercise real pointer input at a different backing resolution from the logical HUD.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${BASE_URL}/?qa=pickup`);
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__?.scene?.getScene("GameScene");
    return scene?.lootPanelOpen === true && scene.loadout.backpack?.pockets[0]?.placements.length === 1;
  });
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    scene.cancelLootItemSearch();
    scene.openInventoryPanel();
  });
  const dragSetup = await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    const camera = scene.cameras.main;
    if (game.canvas.width !== 1920 || game.canvas.height !== 1080
      || camera.width / camera.zoom !== 1280 || camera.height / camera.zoom !== 720) {
      throw new Error("Full HD should retain the same gameplay view");
    }
    const placement = scene.loadout.backpack.pockets[0].placements[0];
    const originalSize = { width: placement.item.width, height: placement.item.height };
    Object.assign(placement.item, { width: 2, height: 2 });
    scene.emitLootState();
    const zones = game.scene.getScene("HudScene").loadoutDropZones;
    const { x: originX, y: originY, cell, height } = zones.find((zone) => zone.container === "backpack" && zone.pocketId === "main");
    const front = zones.find((zone) => zone.container === "backpack" && zone.pocketId === "strip_left");
    const bounds = document.querySelector("canvas").getBoundingClientRect();
    const screenPoint = (x, y) => ({
      x: bounds.left + (x / 1280) * bounds.width,
      y: bounds.top + (y / 720) * bounds.height,
    });
    const start = screenPoint(originX + (placement.x + 1.4) * cell, originY + (placement.y + 1.4) * cell);
    const end = screenPoint(originX + 3.65 * cell, originY + 3.6 * cell);
    const gap = screenPoint(originX + 1.4 * cell, (originY + height * cell + front.y) / 2);
    return {
      itemId: placement.item.id,
      startX: start.x,
      startY: start.y,
      endX: end.x,
      endY: end.y,
      gap,
      cell,
      snapX: originX + 2 * cell,
      snapY: originY + 2 * cell,
      originalSize,
    };
  });
  await page.mouse.move(dragSetup.startX, dragSetup.startY);
  await page.mouse.down();
  await page.mouse.move(dragSetup.gap.x, dragSetup.gap.y, { steps: 8 });
  await page.waitForFunction((itemId) => {
    const item = window.__ASHEN_GAME__.scene.getScene("HudScene").children.getByName(`loadout-item:${itemId}`);
    return item.depth === 130 && item.strokeColor === 0xd7675f;
  }, dragSetup.itemId);
  await page.mouse.move(dragSetup.endX, dragSetup.endY, { steps: 8 });
  await page.waitForFunction(({ itemId, cell, snapX, snapY }) => {
    const item = window.__ASHEN_GAME__.scene.getScene("HudScene").children.getByName(`loadout-item:${itemId}`);
    return item.depth === 130 && item.x === snapX && item.y === snapY
      && item.displayWidth === cell * 2 - 4 && item.displayHeight === cell * 2 - 4 && item.strokeColor === 0x62d48c;
  }, dragSetup, { timeout: 3_000 });
  await page.mouse.up();
  try {
    await page.waitForFunction(
      (itemId) => {
        const placements = window.__ASHEN_GAME__.scene.getScene("GameScene").loadout.backpack.pockets[0].placements;
        const placement = placements.find((entry) => entry.item.id === itemId);
        return placement?.x === 2 && placement?.y === 2;
      },
      dragSetup.itemId,
      { timeout: 3_000 },
    );
  } catch (error) {
    const dragState = await page.evaluate((itemId) => {
      const game = window.__ASHEN_GAME__;
      const scene = game.scene.getScene("GameScene");
      const placement = scene.loadout.backpack.pockets[0].placements.find((entry) => entry.item.id === itemId);
      return {
        placement,
        loadoutDragActive: scene.loadoutDragActive,
        activePointerDown: scene.input.activePointer.isDown,
        search: scene.lootItemSearch,
        diagnostic: window.__ASHEN_LAST_ERROR__,
      };
    }, dragSetup.itemId);
    throw new Error(`Drag placement failed: ${JSON.stringify(dragState)}\n${String(error)}`);
  }
  await page.evaluate(({ itemId, originalSize }) => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const placement = scene.loadout.backpack.pockets[0].placements.find((entry) => entry.item.id === itemId);
    Object.assign(placement.item, originalSize);
    scene.emitLootState();
  }, dragSetup);
  await clickGamePoint(dragSetup.snapX + dragSetup.cell / 2, dragSetup.snapY + dragSetup.cell / 2);
  await clickHudLabel(page, "移入胸挂");
  await page.waitForFunction(
    (itemId) => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      const backpackItems = scene.loadout.backpack.pockets.flatMap((pocket) => pocket.placements);
      const rigItems = scene.loadout.rig.pockets.flatMap((pocket) => pocket.placements);
      return !backpackItems.some((entry) => entry.item.id === itemId)
        && (rigItems.some((entry) => entry.item.id === itemId) || scene.loadout.weapon?.id === itemId || scene.loadout.rangedWeapon?.id === itemId);
    },
    dragSetup.itemId,
  );

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${BASE_URL}/?qa=pickup`);
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__?.scene?.getScene("GameScene");
    return scene?.lootPanelOpen === true && scene.loadout.backpack?.pockets[0]?.placements.length === 1;
  });
  const discardPoint = await page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const scene = game.scene.getScene("GameScene");
    scene.cancelLootItemSearch();
    scene.openInventoryPanel();
    const placement = scene.loadout.backpack.pockets[0].placements[0];
    const visual = game.scene.getScene("HudScene").children.getByName(`loadout-item:${placement.item.id}`);
    const canvasBounds = game.canvas.getBoundingClientRect();
    return {
      x: canvasBounds.left + ((visual.x + visual.width / 2) / 1280) * canvasBounds.width,
      y: canvasBounds.top + ((visual.y + visual.height / 2) / 720) * canvasBounds.height,
      itemId: placement.item.id,
    };
  });
  await page.mouse.click(discardPoint.x, discardPoint.y);
  await page.waitForFunction(() => {
    const texts = window.__ASHEN_GAME__.scene.getScene("HudScene").lootObjects
      .filter((object) => typeof object.text === "string")
      .map((object) => object.text);
    return texts.includes("用途") && texts.some((text) => text.includes("价值"));
  });
  await clickHudLabel(page, "丢弃物品");
  assert(await page.evaluate((itemId) => window.__ASHEN_GAME__.scene.getScene("GameScene").loadout.backpack.pockets
    .some((pocket) => pocket.placements.some((placement) => placement.item.id === itemId)), discardPoint.itemId),
  "Permanent discard removed the item before confirmation");
  await clickHudLabel(page, "确认永久丢弃");
  await page.waitForFunction(
    (itemId) => !window.__ASHEN_GAME__.scene.getScene("GameScene").loadout.backpack.pockets
      .flatMap((pocket) => pocket.placements)
      .some((placement) => placement.item.id === itemId),
    discardPoint.itemId,
  );

  await page.goto(`${BASE_URL}/?qa=loot`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.lootPanelOpen === true);
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const item = scene.activeLootChest.loot[0];
    Object.assign(item, {
      name: "试作锋刃",
      tags: ["weapon", "valuable"],
      weaponStats: { damage: 40, attackIntervalMs: 600, critChance: 0.08 },
    });
    scene.activeLootChest.revealedItemIds.add(item.id);
    scene.emitLootState();
    const hud = window.__ASHEN_GAME__.scene.getScene("HudScene");
    hud.children.getByName(`chest-item:${item.id}`).emit("pointerdown");
  });
  await page.waitForFunction(() => {
    const game = window.__ASHEN_GAME__;
    const texts = game.scene.getScene("HudScene").lootObjects
      .filter((object) => typeof object.text === "string")
      .map((object) => object.text);
    return game.registry.get("itemDetailOpen") === true
      && ["伤害", "攻速", "暴击", "DPS"].every((label) => texts.includes(label))
      && texts.some((text) => text.startsWith("↑"))
      && texts.some((text) => text.startsWith("↓"));
  });
  const weaponComparisonColors = await page.evaluate(() => window.__ASHEN_GAME__.scene
    .getScene("HudScene").lootObjects
    .filter((object) => typeof object.text === "string" && (object.text.startsWith("↑") || object.text.startsWith("↓")))
    .map((object) => ({ text: object.text, color: object.style.color })));
  assert(
    weaponComparisonColors.some((entry) => entry.text.startsWith("↑") && entry.color === "#69c58f"),
    "Weapon improvements are not shown with a green up arrow",
  );
  assert(
    weaponComparisonColors.some((entry) => entry.text.startsWith("↓") && entry.color === "#d87972"),
    "Weapon regressions are not shown with a red down arrow",
  );

  await page.goto(`${BASE_URL}/?qa=extract`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.extractionPanelOpen === true);
  await page.keyboard.press("1");
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.runState === "won");
  const fullExtractionResult = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
    return { backpackRetained: scene.loadout.backpack !== undefined, extractionMode: profile.lastExtraction.mode };
  });
  assert(fullExtractionResult.backpackRetained, "Boss portal did not retain the backpack");
  assert(fullExtractionResult.extractionMode === "normal", "Boss portal persisted the wrong extraction mode");

  await page.goto(`${BASE_URL}/?qa=extract-drop`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.runState === "won");
  const dropPackResult = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
    return {
      backpackDropped: scene.loadout.backpack === undefined,
      extractionMode: profile.lastExtraction.mode,
      bossAlive: !scene.boss.dead,
    };
  });
  assert(dropPackResult.backpackDropped, "Early extraction point did not drop the backpack");
  assert(dropPackResult.extractionMode === "drop_pack", "Early extraction point persisted the wrong mode");
  assert(dropPackResult.bossAlive, "Early drop-pack extraction incorrectly required defeating the Boss");
  await page.keyboard.press("r");
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HubScene"));
  assert(
    await page.evaluate(() => !window.__ASHEN_GAME__.scene.isActive("HudScene")),
    "Returning to the hub left the run HUD active",
  );
  await page.evaluate(() => {
    const profile = JSON.parse(localStorage.getItem("ashen-vault.profile"));
    profile.credits = 500;
    profile.warehouse = [{
      id: "qa-armor", definitionId: "warden_armor", name: "守门重甲", width: 2, height: 3,
      tags: ["armor"], value: 210, corruption: 0, icon: "armor",
      armorStats: { tier: 3, currentDurability: 0, maxDurability: 90, damageReduction: 0.55 },
    }];
    localStorage.setItem("ashen-vault.profile", JSON.stringify(profile));
  });
  await page.keyboard.press("Digit2");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.warehouse[0]?.id === "qa-armor");
  await clickGamePoint(1088, 504);
  await page.waitForFunction(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    return hub.profile.credits === 365 && hub.profile.warehouse[0]?.armorStats?.currentDurability === 75;
  });
  await clickGamePoint(1088, 645);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").confirmingSaleId === "qa-armor");
  await clickGamePoint(1088, 645);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.warehouse.length === 0);
  await page.keyboard.press("Digit3");
  await clickGamePoint(560, 135);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").selectedSku === "scout_armor");
  await clickGamePoint(823, 135);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").selectedSku === "patch_kit");
  assert(await page.evaluate(() => {
    const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
    const first = hub.children.getByName("market-card:patch_kit");
    const second = hub.children.getByName("market-card:forge_kit");
    const price = hub.children.getByName("market-price:patch_kit");
    return first?.height >= 240 && second?.x > first.x + first.width && second?.y === first.y
      && price?.originX === 1 && price?.originY === 1
      && price.x === first.x + first.width - 15 && price.y === first.y + first.height - 15
      && hub.children.list.some((object) => object.name === "vault-item-repair" && object.displayHeight >= 120);
  }), "The market should show large illustrated cards with a bottom-right price");
  await clickGamePoint(724, 278);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").selectedSku === "forge_kit");
  await clickGamePoint(400, 278);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").selectedSku === "patch_kit");
  await saveArtworkPreview("ashen-market-cards.png");
  await clickGamePoint(1088, 450);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").profile.warehouse.some((item) => item.repairStats));

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    scene.loadout.armor = {
      id: "vest", definitionId: "warden_armor", name: "守门重甲", width: 2, height: 3,
      tags: ["armor"], value: 210, corruption: 0,
      armorStats: { tier: 3, currentDurability: 0, maxDurability: 90, damageReduction: 0.55 },
    };
    scene.loadout.rig.pockets[0].placements = [{
      x: 0, y: 0, rotated: false,
      item: {
        id: "patch", definitionId: "patch_kit", name: "简易甲修", width: 1, height: 1,
        tags: ["tool", "tactical"], value: 12, corruption: 0,
        repairStats: { restoreAmount: 15, maxDurabilityLoss: 5, useTimeMs: 1400 },
      },
    }];
  });
  await page.keyboard.press("KeyH");
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return scene.repairAction && scene.loadout.armor.armorStats.currentDurability === 0;
  });
  await page.waitForFunction(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const armor = scene.loadout.armor.armorStats;
    return !scene.repairAction && armor.currentDurability === 15 && armor.maxDurability === 85
      && !scene.loadout.rig.pockets.some((pocket) => pocket.placements.some((entry) => entry.item.id === "patch"));
  });
  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
  const patrolSetup = await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const ordinary = scene.mobs.filter((mob) => !mob.dead && !mob.isBoss && mob.kind !== "brute");
    const elite = scene.mobs.find((mob) => !mob.dead && mob.kind === "brute");
    const tilePoint = (x, y) => ({ x: x * 64 + 32, y: y * 64 + 32 });
    const floorAt = ({ x, y }) => scene.dungeon.tiles[Math.floor(y / 64) * scene.dungeon.width + Math.floor(x / 64)] === 1;
    for (const mob of ordinary) {
      const { x, y } = mob.patrol.home;
      const room = scene.dungeon.rooms[mob.patrol.roomId];
      const roomId = (point) => scene.roomAt(point.x, point.y)?.id;
      const points = [];
      for (let tileY = room.y - 1; tileY <= room.y + room.height; tileY += 1) {
        for (let tileX = room.x - 1; tileX <= room.x + room.width; tileX += 1) {
          const point = tilePoint(tileX, tileY);
          const distance = Math.hypot(point.x - x, point.y - y);
          if (distance > 128 && distance <= 256 && floorAt(point)) points.push(point);
        }
      }
      const visibleFrom = (point) => {
        scene.player.body.reset(point.x, point.y);
        return scene.hasLineOfSight(x, y);
      };
      const outside = points.find((point) => roomId(point) === undefined && visibleFrom(point));
      const blocked = points.find((point) => roomId(point) === room.id && !visibleFrom(point));
      const inside = points.find((point) => roomId(point) === room.id && visibleFrom(point)
        && scene.chests.every((chest) => Math.hypot(chest.container.x - point.x, chest.container.y - point.y) > 118));
      if (outside && blocked && inside) {
        for (const other of scene.mobs) {
          if (other !== mob && other !== elite && !other.isBoss) other.sprite.disableBody(true, false);
        }
        scene.player.body.reset(outside.x, outside.y);
        scene.updateEnemies(scene.time.now);
        const ignoredCorridor = !mob.patrol.lastSeen;
        scene.player.body.reset(blocked.x, blocked.y);
        scene.updateEnemies(scene.time.now);
        const ignoredWall = !mob.patrol.lastSeen;
        scene.player.body.reset(inside.x, inside.y);
        return { ignoredCorridor, ignoredWall, chestId: mob.patrol.chestId, eliteChestId: elite.patrol.chestId };
      }
    }
    throw new Error("No patrol regression setup with a corridor, a wall, and a clear approach");
  });
  assert(patrolSetup.ignoredCorridor && patrolSetup.ignoredWall, "A small enemy acquired a target across a doorway or wall");
  await page.waitForFunction((chestId) => {
    const mob = window.__ASHEN_GAME__.scene.getScene("GameScene").mobs.find((candidate) => candidate.patrol?.chestId === chestId);
    return mob.patrol.lastSeen && mob.patrol.trail.length > 0;
  }, patrolSetup.chestId);
  await page.evaluate(() => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const room = scene.dungeon.startRoom;
    scene.player.body.reset((room.centerX + 0.5) * 64, (room.centerY + 0.5) * 64);
  });
  await page.waitForFunction((chestId) => {
    const mob = window.__ASHEN_GAME__.scene.getScene("GameScene").mobs.find((candidate) => candidate.patrol?.chestId === chestId);
    return !mob.patrol.lastSeen && !mob.patrol.returning
      && Math.hypot(mob.sprite.x - mob.patrol.home.x, mob.sprite.y - mob.patrol.home.y) <= 8;
  }, patrolSetup.chestId, { timeout: 5_000 });
  const drop = await page.evaluate(({ chestId, eliteChestId }) => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const mob = scene.mobs.find((candidate) => candidate.patrol?.chestId === chestId);
    const elite = scene.mobs.find((candidate) => candidate.patrol?.chestId === eliteChestId);
    scene.player.body.reset(mob.sprite.x, mob.sprite.y);
    scene.checkRoomDiscovery();
    const blockers = scene.chestBlockerGroup.getLength();
    const random = Math.random;
    try {
      Math.random = () => 0;
      scene.killMob(mob);
      scene.killMob(mob);
      scene.killMob(elite);
    } finally {
      Math.random = random;
    }
    const boxes = scene.chests.filter((chest) => chest.id === chestId);
    return {
      common: boxes.length === 1 && boxes[0].type === "common",
      commonCount: boxes[0]?.loot.length,
      reliquary: scene.chests.some((chest) => chest.id === eliteChestId && chest.type === "reliquary"),
      marker: scene.mapState.chests.some((marker) => marker.id === chestId && marker.discovered && !marker.opened),
      blocksPath: scene.chestBlockerGroup.getLength() !== blockers,
    };
  }, patrolSetup);
  assert(drop.common && drop.reliquary && drop.marker && !drop.blocksPath,
    `Enemy chest failed: ${JSON.stringify(drop)}`);
  await page.keyboard.down("e");
  await page.waitForFunction((chestId) => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return scene.lootPanelOpen && scene.activeLootChest?.id === chestId;
  }, patrolSetup.chestId, { timeout: 8_000 });
  await page.keyboard.up("e");
  await page.waitForFunction((chestId) => {
    const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return scene.mapState.chests.some((marker) => marker.id === chestId && marker.opened)
      && scene.activeLootChest?.revealedItemIds.size > 0;
  }, patrolSetup.chestId, { timeout: 5_000 });
  await page.keyboard.press("Digit1");
  await page.waitForFunction((count) =>
    window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest?.loot.length === count - 1, drop.commonCount);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen);

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
  const setCorruption = (points) => page.evaluate((corruption) => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    run.loadout.weapon = { ...run.loadout.weapon, corruption };
    run.emitHudState();
  }, points);
  const visualCorruption = () => page.evaluate(() => {
    const game = window.__ASHEN_GAME__;
    const hud = game.scene.getScene("HudScene");
    return {
      vignette: hud.corruptionVignette.alpha,
      aura: game.scene.getScene("GameScene").corruptionAura.alpha,
    };
  });
  await setCorruption(30);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").corruptionAura.alpha > 0.24);
  const lowCorruption = await visualCorruption();
  await saveArtworkPreview("ashen-corruption-30.png");
  await setCorruption(100);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").corruptionAura.alpha > 0.9);
  const highCorruption = await visualCorruption();
  assert(highCorruption.aura > lowCorruption.aura && highCorruption.vignette > lowCorruption.vignette,
    "Higher corruption should strengthen both purple effects");
  await saveArtworkPreview("ashen-corruption-100.png");
  const scaledCombat = await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const [first, second] = run.mobs.filter((mob) => !mob.dead && mob.kind === "scavenger" && mob.patrol.corruption === undefined);
    run.damageMob(first, 1);
    run.damageMob(second, 1);
    const stats = [first.hp, first.maxHp, first.damage, first.speed];
    const killWithFixedRoll = (mob) => {
      const originalRandom = Math.random;
      try {
        Math.random = () => 0.02;
        run.killMob(mob);
      } finally {
        Math.random = originalRandom;
      }
    };
    killWithFixedRoll(first);
    run.loadout.weapon = { ...run.loadout.weapon, corruption: 0 };
    run.emitHudState();
    run.damageMob(second, 1);
    const stillScaled = second.hp === 70 && second.maxHp === 72;
    killWithFixedRoll(second);
    return {
      stats, stillScaled, bossHp: run.boss.hp,
      highDrop: run.chests.find((chest) => chest.id === first.patrol.chestId)?.lootCorruption === 100,
      lowDrop: run.chests.some((chest) => chest.id === second.patrol.chestId),
    };
  });
  assert(scaledCombat.stats[0] === 71 && scaledCombat.stats[1] === 72 && scaledCombat.stats[2] === 13
    && Math.abs(scaledCombat.stats[3] - 134.4) < 0.001 && scaledCombat.bossHp === 900,
    `Corruption changed the wrong combat stats: ${JSON.stringify(scaledCombat)}`);
  assert(scaledCombat.highDrop && !scaledCombat.lowDrop && scaledCombat.stillScaled,
    "Corruption should boost the drop only while carried and preserve the engaged enemy's strength");
  await page.waitForFunction(() => {
    const game = window.__ASHEN_GAME__;
    return !game.scene.getScene("GameScene").corruptionAura.visible
      && !game.scene.getScene("HudScene").corruptionVignette.visible;
  });

  const hiddenChestId = await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const chest = run.chests.find((candidate) => candidate.type === "hidden" && candidate.lootCorruption === undefined);
    for (const mob of run.mobs) {
      if (mob.dead || mob.isBoss) continue;
      if (Math.hypot(mob.sprite.x - chest.container.x, mob.sprite.y - chest.container.y) > 450) continue;
      mob.dead = true;
      mob.sprite.disableBody(true, true);
    }
    run.player.body.reset(chest.container.x - 75, chest.container.y + 16);
    run.cameras.main.centerOn(run.player.x, run.player.y);
    run.updateFog(true);
    return chest.id;
  });
  await setCorruption(100);
  await page.waitForFunction((id) => {
    const game = window.__ASHEN_GAME__;
    const hud = game.scene.getScene("HudScene");
    return game.scene.getScene("GameScene").nearbyChest?.id === id
      && hud.chestOddsText.visible && hud.chestOddsText.text.includes("稀有物品掉落概率大幅提升")
      && hud.corruptionBenefitText.text.includes("大幅提升");
  }, hiddenChestId);
  await saveArtworkPreview("ashen-corruption-chest-preview.png");
  await page.keyboard.down("e");
  try {
    await page.waitForFunction((id) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest?.id === id,
      hiddenChestId, { timeout: 8_000 });
  } finally {
    await page.keyboard.up("e");
  }
  const hiddenRoll = await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return { points: run.activeLootChest.lootCorruption, items: run.activeLootChest.loot };
  });
  assert(hiddenRoll.points === 100 && hiddenRoll.items.length >= 3 && hiddenRoll.items.length <= 6,
    "The hidden chest did not roll in its range with current corruption");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.revealedItemIds.size > 0);
  await page.keyboard.press("1");
  await page.waitForFunction((count) =>
    window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest?.loot.length === count - 1, hiddenRoll.items.length);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return !run.lootPanelOpen && !run.searchRequiresRelease;
  });
  await setCorruption(0);
  await page.keyboard.down("e");
  try {
    await page.waitForFunction((id) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest?.id === id, hiddenChestId);
  } finally {
    await page.keyboard.up("e");
  }
  assert(await page.evaluate((items) => {
    const chest = window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest;
    return chest.lootCorruption === 100 && JSON.stringify(chest.loot) === JSON.stringify(items);
  }, hiddenRoll.items.slice(1)), "Reopening a chest rerolled or restored its loot");

  for (const [type, title, hint] of [
    ["armory", "武器箱", "保底弹药"],
    ["medical", "医疗箱", "保底治疗物资"],
  ]) {
    await page.goto(`${BASE_URL}/?qa=chest`);
    await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
    const placement = await page.evaluate((type) => {
      const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
      const chest = run.chests.find((candidate) => candidate.type === type);
      const copies = run.chests.filter((candidate) => candidate.type === type).length;
      for (const mob of run.mobs) {
        if (mob.dead || mob.isBoss) continue;
        mob.dead = true;
        mob.sprite.disableBody(true, true);
      }
      run.player.body.reset(chest.container.x - 75, chest.container.y + 16);
      run.cameras.main.centerOn(run.player.x, run.player.y);
      run.updateFog(true);
      return { id: chest.id, copies, unrolled: chest.lootCorruption === undefined,
        artwork: chest.lid.list[0].texture.key === `vault-chest-${type}-lid` };
    }, type);
    assert(placement.copies === 3 && placement.artwork && placement.unrolled, `Missing ${title} or its artwork`);
    await page.waitForFunction(({ id, title, hint }) => {
      const game = window.__ASHEN_GAME__;
      const run = game.scene.getScene("GameScene");
      const hud = game.scene.getScene("HudScene");
      return !run.searchRequiresRelease && !run.controls.interact.isDown
        && run.mapState.chests.some((marker) => marker.id === id && marker.discovered && !marker.opened)
        && hud.interactionText.visible && hud.interactionText.text.includes(title)
        && hud.chestOddsText.visible && hud.chestOddsText.text.includes(hint);
    }, { id: placement.id, title, hint });
    await saveArtworkPreview(`ashen-chest-${type}.png`);
    await page.keyboard.down("e");
    try {
      await page.waitForFunction((id) => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest?.id === id,
        placement.id, { timeout: 8_000 });
    } catch (error) {
      const state = await page.evaluate((id) => {
        const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
        return { nearby: run.nearbyChest?.id, searching: run.searchChest?.id, keyDown: run.controls.interact.isDown,
          requiresRelease: run.searchRequiresRelease, opened: run.chests.find((chest) => chest.id === id)?.opened,
          diagnostic: window.__ASHEN_LAST_ERROR__ };
      }, placement.id);
      throw new Error(`Could not open ${title}: ${JSON.stringify(state)}`, { cause: error });
    } finally {
      await page.keyboard.up("e");
    }
    assert(await page.evaluate((type) => {
      const game = window.__ASHEN_GAME__;
      const { activeLootChest: { loot } } = game.scene.getScene("GameScene");
      const hud = game.scene.getScene("HudScene");
      if (loot.length < 1 || loot.length > 2 || !hud.lootObjects.some((object) => object.texture?.key === `vault-chest-${type}`)) return false;
      if (type === "medical") return loot.every((item) => item.medicalStats?.healAmount > 0);
      const [ammo, weapon] = loot;
      return ammo.ammoType && (!weapon || (weapon.weaponStats && (!weapon.weaponStats.ammoType || weapon.weaponStats.ammoType === ammo.ammoType)));
    }, type), `Wrong starting contents or inventory art for ${title}`);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen);
  }

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
  const wallCombat = await page.evaluate(() => {
    const sounds = [];
    const recordSound = (event) => sounds.push(event);
    window.__ASHEN_GAME__.events.on("audio:event", recordSound);
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const start = run.dungeon.startRoom;
    const wallIndex = start.centerY * run.dungeon.width + start.centerX + 1;
    const wallX = (start.centerX + 1) * 64;
    const y = (start.centerY + 0.5) * 64;
    const enemy = run.mobs.find((mob) => !mob.dead && mob.kind === "scavenger");
    const targetX = wallX + 82;
    const originalTile = run.dungeon.tiles[wallIndex];
    for (const mob of run.mobs) {
      if (mob !== enemy && !mob.isBoss && !mob.dead) mob.sprite.disableBody(true, true);
    }
    run.player.body.reset(wallX - 18, y);
    enemy.sprite.body.reset(targetX, y);
    run.facing = 0;
    const { hp } = enemy;
    run.loadout.rangedWeapon = {
      id: "qa-wall-pistol", definitionId: "service_pistol", name: "制式手枪", width: 1, height: 2,
      tags: ["weapon"], value: 95, corruption: 0,
      weaponStats: { kind: "ranged", damage: 10, attackIntervalMs: 320, critChance: 0,
        range: 720, magazineSize: 12, loadedAmmo: 2, reloadMs: 1200, ammoType: "light" },
    };
    const fire = (slot) => {
      run.selectedWeaponSlot = slot;
      run.attackReadyAt = 0;
      run.performAttack(run.time.now);
    };
    run.dungeon.tiles[wallIndex] = 2;
    fire(1);
    fire(2);
    run.damagePlayer(10, targetX, y);
    const blocked = enemy.hp === hp && run.hp === 100 && run.loadout.rangedWeapon.weaponStats.loadedAmmo === 1;
    const stoneImpact = run.children.getByName("combat-fx:stone");
    const tracerStopped = stoneImpact?.x === wallX && sounds.includes("combat.shot.wall")
      && !sounds.includes("combat.melee.hit") && !sounds.includes("combat.ranged.hit");
    run.dungeon.tiles[wallIndex] = originalTile;
    fire(1);
    const meleeHit = enemy.hp < hp && sounds.includes("combat.melee.hit")
      && run.children.getByName("combat-fx:sweep") && run.children.getByName("combat-fx:hit");
    const afterMelee = enemy.hp;
    const pistol = run.loadout.rangedWeapon;
    run.loadout.rangedWeapon = { ...pistol, icon: "rifle", weaponStats: { ...pistol.weaponStats, ammoType: "rifle", critChance: 1 } };
    fire(2);
    const rangedHit = enemy.hp === afterMelee - 15 && sounds.includes("combat.critical")
      && sounds.includes("player.ranged.rifle") && Boolean(run.children.getByName("combat-fx:rifle-shot"))
      && Boolean(run.children.getByName("combat-fx:rifle-smoke"))
      && Boolean(run.children.getByName("combat-fx:critical"));
    const sword = run.loadout.weapon;
    run.loadout.weapon = { ...sword, definitionId: "breach_axe", weaponStats: { ...sword.weaponStats, damage: 1 } };
    const beforeAxe = enemy.hp;
    fire(1);
    const axeHit = enemy.hp === beforeAxe - 1 && sounds.includes("player.melee.axe") && sounds.includes("combat.melee.axe-hit")
      && Boolean(run.children.getByName("combat-fx:axe-sweep")) && Boolean(run.children.getByName("combat-fx:axe-hit"));
    run.loadout.weapon = sword;
    window.__ASHEN_GAME__.events.off("audio:event", recordSound);
    // Keep the following patrol and backpack checks independent of the axe's knockback.
    enemy.stumble = undefined;
    enemy.hitReaction = undefined;
    enemy.sprite.body.reset(targetX, y);
    enemy.patrol.roomId = start.id;
    enemy.patrol.home = { x: targetX, y };
    enemy.attackInterval = 3_000;
    enemy.windup = 750;
    document.querySelector("#game-shell").focus();
    return { blocked, tracerStopped, meleeHit: Boolean(meleeHit), rangedHit, axeHit, targetX, homeY: y };
  });
  assert(wallCombat.blocked && wallCombat.tracerStopped && wallCombat.meleeHit && wallCombat.rangedHit && wallCombat.axeHit,
    `Wall and doorway combat regression: ${JSON.stringify(wallCombat)}`);
  await page.keyboard.press("Tab");
  await page.waitForFunction(({ targetX, homeY }) => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const mob = run.mobs.find((candidate) => candidate.patrol?.home.x === targetX && candidate.patrol?.home.y === homeY);
    return run.lootPanelOpen && !run.time.paused && mob?.sprite.x < targetX - 5;
  }, wallCombat, { timeout: 4_000 });
  // Isolate the attack check from pathfinding and the retained terrain around the fixture.
  await page.evaluate(({ targetX, homeY }) => {
    const game = window.__ASHEN_GAME__;
    const run = game.scene.getScene("GameScene");
    const mob = run.mobs.find((candidate) => candidate.patrol?.home.x === targetX && candidate.patrol?.home.y === homeY);
    run.loadout.armor = {
      id: "qa-impact-armor", definitionId: "scout_armor", name: "巡行软甲", width: 2, height: 2,
      tags: ["armor"], value: 58, corruption: 0,
      armorStats: { tier: 1, currentDurability: 50, maxDurability: 50, damageReduction: 0.3 },
    };
    const recordArmorHit = (event) => {
      if (event !== "combat.armor.hit") return;
      window.__qaArmorImpact = Boolean(run.children.getByName("combat-fx:armor"));
      game.events.off("audio:event", recordArmorHit);
    };
    game.events.on("audio:event", recordArmorHit);
    mob.sprite.body.reset(run.player.x + 52, run.player.y);
    mob.nextAttackAt = 0;
  }, wallCombat);
  await page.waitForFunction(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return run.hp < 100 && !run.lootPanelOpen && window.__qaArmorImpact;
  }, undefined, { timeout: 8_000 });

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
  const stagger = await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const { id: roomId, centerX, centerY } = run.dungeon.startRoom;
    const x = (centerX + 0.5) * 64;
    const y = (centerY + 0.5) * 64;
    for (const mob of run.mobs) {
      if (mob.isBoss || mob.dead) continue;
      mob.dead = true;
      mob.sprite.disableBody(true, true);
    }
    run.player.body.reset(x, y);
    const dummy = run.spawnMob("scavenger", x + 65, y, {
      roomId, home: { x: x + 65, y }, chestId: "qa-stagger", trail: [], returning: false,
    });
    const stats = { kind: "melee", damage: 2, attackIntervalMs: 520, critChance: 0 };
    const sword = run.loadout.weapon;
    const attack = (weapon) => {
      run.facing = 0;
      run.attackReadyAt = 0;
      run.loadout.weapon = { ...weapon, weaponStats: stats };
      run.performMeleeAttack(run.time.now, stats);
    };
    const axe = { ...sword, definitionId: "breach_axe", icon: "axe" };
    dummy.windupEndsAt = run.time.now + 600;
    run.showEnemyTelegraph(dummy);
    attack(sword);
    const swordKeepsWindup = dummy.windupEndsAt > 0 && dummy.telegraph && !dummy.stumble;
    attack(axe);
    const axeCancelsWindup = dummy.windupEndsAt === 0 && !dummy.telegraph && dummy.hitReaction?.kind === "stumble";
    const firstStumble = dummy.stumble;
    attack(axe);
    const noRestart = firstStumble === dummy.stumble;
    const startX = dummy.sprite.x;
    const trace = window.__qaStagger = { maxPush: 0, recovered: false, done: false };
    const trackPush = () => {
      trace.maxPush = Math.max(trace.maxPush, dummy.sprite.x - startX);
      if (dummy.stumble) return;
      const hp = dummy.hp;
      attack(axe);
      trace.recovered = dummy.hp === hp - stats.damage && !dummy.stumble;
      trace.done = true;
      run.events.off("postupdate", trackPush);
    };
    run.events.on("postupdate", trackPush);
    return { swordKeepsWindup: Boolean(swordKeepsWindup), axeCancelsWindup, noRestart };
  });
  assert(stagger.swordKeepsWindup && stagger.axeCancelsWindup && stagger.noRestart,
    `Ordinary enemy hit reaction: ${JSON.stringify(stagger)}`);
  await page.waitForFunction(() => window.__qaStagger.done);
  const staggerTrace = await page.evaluate(() => window.__qaStagger);
  assert(staggerTrace.maxPush > 9 && staggerTrace.maxPush < 38 && staggerTrace.recovered,
    `Axe push distance or stagger recovery was incorrect: ${JSON.stringify(staggerTrace)}`);

  const heavyResistance = await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const { x, y } = run.player;
    const ordinary = run.mobs.find((mob) => mob.patrol?.chestId === "qa-stagger");
    ordinary.dead = true;
    ordinary.sprite.disableBody(true, true);
    const brute = run.spawnMob("brute", x + 87, y, {
      roomId: run.dungeon.startRoom.id, home: { x: x + 87, y }, chestId: "qa-brace", trail: [], returning: false,
    });
    brute.windupEndsAt = run.time.now + 590;
    brute.nextAttackAt = run.time.now + 2_000;
    run.showEnemyTelegraph(brute);
    const bruteWindup = brute.windupEndsAt;
    const boss = run.boss;
    boss.sprite.body.reset(x + 137, y - 73);
    run.bossEncounterActive = true;
    run.startBossCharge(boss);
    const bossWindup = run.bossBusyUntil;
    const bossHp = boss.hp;
    const bruteHp = brute.hp;
    run.facing = 0;
    run.attackReadyAt = 0;
    run.performMeleeAttack(run.time.now, run.loadout.weapon.weaponStats);
    const trace = window.__qaHeavyAttacks = { bossCharged: false, bruteFinished: false };
    const trackAttack = () => {
      trace.bossCharged ||= run.bossChargingUntil > run.time.now;
      trace.bruteFinished ||= brute.windupEndsAt === 0;
      if (trace.bossCharged && trace.bruteFinished) run.events.off("postupdate", trackAttack);
    };
    run.events.on("postupdate", trackAttack);
    return {
      elite: brute.hp < bruteHp && brute.hitReaction?.kind === "brace" && brute.windupEndsAt === bruteWindup && !brute.stumble,
      boss: boss.hp < bossHp && boss.hitReaction?.kind === "boss" && run.bossBusyUntil === bossWindup && !boss.stumble,
    };
  });
  assert(heavyResistance.elite && heavyResistance.boss, `Heavy enemies lost their attack on hit: ${JSON.stringify(heavyResistance)}`);
  await page.waitForFunction(() => window.__qaHeavyAttacks.bossCharged && window.__qaHeavyAttacks.bruteFinished);

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
  await page.evaluate(async () => {
    const { RELIC_STOCK } = await import("/src/domain/relicWeapons.ts");
    const { autoPlaceItem } = await import("/src/domain/loadout.ts");
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const { startRoom, tiles, width } = run.dungeon;
    const { centerX, centerY } = startRoom;
    const x = (centerX + 0.5) * 64;
    const y = (centerY + 0.5) * 64;
    for (const mob of run.mobs) {
      if (mob.isBoss || mob.dead) continue;
      mob.dead = true;
      mob.sprite.disableBody(true, true);
    }
    run.player.body.reset(x, y);
    run.cameras.main.centerOn(x, y);
    run.updateFog(true);
    const dummies = [[82, 0], [106, 48], [110, 115], [18, 135], [185, -95]].map(([dx, dy], index) => {
      const home = { x: x + dx, y: y + dy };
      const mob = run.spawnMob("brute", home.x, home.y, {
        roomId: startRoom.id, home, chestId: `qa-relic:${index}`, trail: [], returning: false,
      });
      mob.speed = 0;
      mob.nextAttackAt = Infinity;
      return mob;
    });
    const flameWall = (centerY - 1) * width + centerX + 1;
    const previousTile = tiles[flameWall];
    tiles[flameWall] = 2;
    const item = (sku) => ({ ...RELIC_STOCK.find((product) => product.sku === sku).item, id: `qa:${sku}` });
    const equip = (sku, loadedAmmo) => {
      const weapon = item(sku);
      run.loadout.rangedWeapon = { ...weapon, weaponStats: { ...weapon.weaponStats, critChance: 0, loadedAmmo } };
      run.attackReadyAt = 0;
      run.selectedWeaponSlot = 2;
    };
    const fire = () => { run.facing = 0; run.performRangedAttack(run.time.now); };
    const trace = window.__qaRelic = { sprays: 0, verifyArc: undefined };
    run.game.events.on("audio:event", (event) => { if (event === "weapon.ember.spray") trace.sprays++; });
    run.input.activePointer.position.set(980, 365);
    equip("ember_projector", 24);
    for (const sku of ["ember_fuel", "arc_cell"]) {
      run.loadout.backpack = autoPlaceItem(run.loadout.backpack, item(sku)).value;
    }
    fire();
    trace.flameHit = dummies[0].hp === 98 && dummies[1].hp === 98 && dummies.slice(2).every((mob) => mob.hp === 110)
      && Boolean(run.children.getByName("combat-fx:ember-cone"));
    trace.verifyArc = () => {
      tiles[flameWall] = previousTile;
      dummies[4].dead = true;
      dummies[4].sprite.disableBody(true, true);
      equip("arc_projector", 8);
      const before = dummies.map((mob) => mob.hp);
      fire();
      const damage = dummies.map((mob, index) => before[index] - mob.hp);
      const bolts = run.children.list.filter((object) => object.name === "combat-fx:arc-bolt").length;
      const block = (centerY + 2) * width + centerX + 2;
      const floor = tiles[block];
      const thirdHp = dummies[2].hp;
      tiles[block] = 2;
      run.attackReadyAt = 0;
      fire();
      tiles[block] = floor;
      return { damage, bolts, chainBlocked: dummies[2].hp === thirdHp, fuel: run.loadout.backpack.pockets
        .flatMap((pocket) => pocket.placements).find(({ item }) => item.ammoType === "fuel").item.quantity };
    };
  });
  assert(await page.evaluate(() => window.__qaRelic.flameHit), "Fuel cone missed valid targets or damaged a target behind a wall");
  await page.keyboard.down("Space");
  try {
    await page.waitForFunction(() => window.__qaRelic.sprays >= 3, undefined, { timeout: 8_000 });
  } finally {
    await page.keyboard.up("Space");
  }
  const relic = await page.evaluate(() => window.__qaRelic.verifyArc());
  assert(JSON.stringify(relic.damage) === "[27,18,11,0,0]" && relic.bolts === 3 && relic.chainBlocked && relic.fuel === 60,
    `Relic chain, terrain, or reserve regression: ${JSON.stringify(relic)}`);
  await page.keyboard.down("r");
  try {
    await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").reloadAction, undefined, { timeout: 8_000 });
  } finally {
    await page.keyboard.up("r");
  }
  await page.waitForFunction(() => {
    const game = window.__ASHEN_GAME__;
    const run = game.scene.getScene("GameScene");
    const hud = game.scene.getScene("HudScene");
    return run.loadout.rangedWeapon.weaponStats.loadedAmmo === 8 && hud.hudState.reserveAmmo === 10
      && hud.hudState.ammoType === "arc" && run.loadout.backpack.pockets.flatMap((pocket) => pocket.placements)
        .find(({ item }) => item.ammoType === "fuel").item.quantity === 60;
  });

  await page.goto(`${BASE_URL}/?qa=chest`);
  await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
  const crystals = await page.evaluate(async () => {
    const { RELIC_STOCK } = await import("/src/domain/relicWeapons.ts");
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const { startRoom, tiles, width } = run.dungeon;
    const { centerX, centerY } = startRoom;
    const x = (centerX + 0.5) * 64;
    const y = (centerY + 0.5) * 64;
    const item = (sku) => ({ ...RELIC_STOCK.find((product) => product.sku === sku).item, id: `qa:${sku}` });
    const equip = (sku) => {
      const weapon = item(sku);
      run.loadout.rangedWeapon = { ...weapon, weaponStats: { ...weapon.weaponStats, loadedAmmo: 10 } };
      run.selectedWeaponSlot = 2;
    };
    for (const mob of run.mobs) {
      if (mob.isBoss || mob.dead) continue;
      mob.dead = true;
      mob.sprite.disableBody(true, true);
    }
    run.player.body.reset(x, y);
    run.cameras.main.centerOn(x, y);
    run.updateFog(true);
    run.input.activePointer.position.set(980, 360);
    run.facing = 0;
    run.aimDistance = 150;
    const target = (kind, dx, dy) => {
      const home = { x: x + dx, y: y + dy };
      const mob = run.spawnMob(kind, home.x, home.y, {
        roomId: startRoom.id, home, chestId: `qa-crystal:${kind}:${dx}:${dy}`, trail: [], returning: false,
      });
      mob.speed = 0;
      mob.nextAttackAt = Infinity;
      return mob;
    };
    const ordinary = target("scavenger", 150, 0);
    const elite = target("brute", 150, 64);
    const time = run.time.now;
    equip("crystal_staff");
    run.performRangedAttack(time);
    const travels = ordinary.hp === 45 && run.flyingCrystals.length === 1;
    run.updateFlyingCrystals(time + 200, 200);
    const firstHit = ordinary.hp === 27 && ordinary.chill?.multiplier === 0.55 && !ordinary.chill.frozenUntil;
    run.performRangedAttack(time + 550);
    run.updateFlyingCrystals(time + 750, 200);
    const frozen = ordinary.hp === 9 && Math.abs(ordinary.chill?.frozenUntil - time - 1400) < 0.01
      && Boolean(run.children.getByName("combat-fx:freeze-burst"));

    const block = centerY * width + centerX + 1;
    const floor = tiles[block];
    tiles[block] = 2;
    run.performRangedAttack(time + 1100);
    run.updateFlyingCrystals(time + 1300, 200);
    const blocked = ordinary.hp === 9 && run.flyingCrystals.length === 0;
    tiles[block] = floor;

    run.facing = Math.atan2(64, 150);
    elite.windupEndsAt = time + 2500;
    for (const offset of [1300, 1850]) {
      run.performRangedAttack(time + offset);
      run.updateFlyingCrystals(time + offset + 200, 200);
    }
    const resistant = elite.hp === 74 && elite.chill?.multiplier === 0.72 && !elite.chill.frozenUntil
      && elite.windupEndsAt === time + 2500;
    const ammo = run.loadout.rangedWeapon.weaponStats.loadedAmmo;
    for (const mob of [ordinary, elite]) {
      mob.dead = true;
      mob.sprite.disableBody(true, true);
    }
    run.attackReadyAt = 0;
    equip("ember_projector");
    window.__qaCrystalSaw = () => {
      run.loadout.weapon = item("crystal_saw");
      run.selectedWeaponSlot = 1;
      run.attackReadyAt = 0;
      const front = target("scavenger", 55, 0);
      const back = target("scavenger", 78, 16);
      const trace = window.__qaSawCuts = { front, back, cuts: 0 };
      run.game.events.on("audio:event", (event) => { if (event === "weapon.saw.cut") trace.cuts++; });
    };
    return { travels, firstHit, frozen, blocked, resistant, ammo };
  });
  assert(crystals.travels && crystals.firstHit && crystals.frozen && crystals.blocked && crystals.resistant && crystals.ammo === 5,
    `Crystal projectile, protection, or freeze regression: ${JSON.stringify(crystals)}`);
  await page.waitForFunction(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return run.children.getByName("player-ember-pack")?.visible === true
      && run.children.getByName("player-ember-hose")?.visible === true
      && run.children.getByName("player-held-weapon")?.texture.key === "vault-item-ember-nozzle";
  });
  assert(await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const player = run.player;
    const pack = run.children.getByName("player-ember-pack");
    const nozzle = run.children.getByName("player-held-weapon");
    const facing = (part) => (part.x - player.x) * Math.cos(player.rotation) + (part.y - player.y) * Math.sin(player.rotation);
    return facing(pack) < -12 && facing(nozzle) > 5 && Math.hypot(nozzle.x - pack.x, nozzle.y - pack.y) < 90;
  }), "The ember pack and nozzle must stay behind and in front of the hunter respectively");
  await saveArtworkPreview("ashen-hunter-ember-pack.png");
  await page.evaluate(() => window.__qaCrystalSaw());
  await page.keyboard.down("Space");
  try {
    await page.waitForFunction(() => window.__qaSawCuts.cuts >= 3, undefined, { timeout: 8_000 });
  } finally {
    await page.keyboard.up("Space");
  }
  assert(await page.evaluate(() => {
    const run = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const { front, back } = window.__qaSawCuts;
    return front.hp <= 18 && back.hp === 45 && !front.stumble && !run.children.getByName("player-ember-pack").visible
      && run.children.getByName("player-held-weapon").texture.key === "vault-item-crystal-saw";
  }), "Crystal saw failed to hit only the nearest enemy or to replace the ember rig artwork");
  await saveArtworkPreview("ashen-hunter-crystal-saw.png");

  if (artworkPreviewDirectory) {
    await page.goto(`${BASE_URL}/?qa=chest`);
    await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.isActive("HudScene"));
    await page.evaluate(async () => {
      const { MARKET_CATALOG } = await import("/src/profile/profileStore.ts");
      const { autoPlaceItem } = await import("/src/domain/loadout.ts");
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      for (const product of MARKET_CATALOG) {
        const item = { ...product.item, id: `preview:${product.sku}` };
        const placed = autoPlaceItem(scene.loadout.backpack, item);
        if (placed.ok) scene.loadout.backpack = placed.value;
      }
      scene.openInventoryPanel();
    });
    await saveArtworkPreview("ashen-inventory.png");

    await page.goto(`${BASE_URL}/?qa=boss`);
    await page.waitForFunction(() => window.__ASHEN_GAME__?.scene?.getScene("GameScene")?.bossEncounterActive === true);
    await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").cameras.main.zoom < 0.76);
    await page.evaluate(() => {
      const scene = window.__ASHEN_GAME__.scene.getScene("GameScene");
      scene.tweens.timeScale = 0.3;
      scene.startBossPulse(scene.boss);
    });
    await page.waitForFunction(() => Boolean(window.__ASHEN_GAME__.scene.getScene("GameScene").children.getByName("combat-fx:boss-wave")));
    await page.waitForTimeout(235);
    await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("GameScene").tweens.pauseAll());
    assert(await page.evaluate(() => window.__ASHEN_GAME__.scene.getScene("GameScene").children.getByName("combat-fx:boss-wave")),
      "Boss shockwave ended before it could be captured");
    await saveArtworkPreview("ashen-shockwave.png");
  }
  assert(runtimeErrors.length === 0, `Browser runtime errors: ${runtimeErrors.join(" | ")}`);

  await context.close();
  process.stdout.write("Browser regression: passed (including enemy patrols, chest drops, market, and armor repair)\n");
} finally {
  try {
    if (browser) await browser.close();
  } finally {
    await stopServer(server);
  }
}
