import assert from "node:assert/strict";
import { join } from "node:path";
import { createServer } from "vite";
import { launchWebGL } from "./webgl.mjs";

const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await launchWebGL();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("404")) errors.push(msg.text());
  });
  const capture = async (name) => {
    if (process.env.ASHEN_ART_PREVIEW_DIR) {
      await page.screenshot({ path: join(process.env.ASHEN_ART_PREVIEW_DIR, name + ".png") });
    }
  };
  await page.addInitScript(() => {
    localStorage.setItem("ashen-vault.view", "2d");
    window.combatSamples = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.sampleRate === 24000) window.combatSamples++;
      return start.apply(this, args);
    };
  });
  await page.goto(base + "?view=2d&qa=chest");
  await page.waitForSelector(".vault3d");
  assert(
    await page.evaluate(() => {
      const game = window.__ASHEN_GAME__;
      const world = document.querySelector(".vault3d").getBoundingClientRect();
      const controls = game.canvas.getBoundingClientRect();
      return (
        Math.abs(controls.left - world.left) < 1 &&
        Math.abs(controls.width - world.width) < 1 &&
        Math.abs(controls.top - world.top) < 1 &&
        Math.abs(controls.height - world.height) < 1 &&
        game.scene.getScene("GameScene").cameras.main.transparent
      );
    }),
    "3D world and input canvases diverged",
  );
  await page.mouse.move(490, 551);
  await capture("vault-chest");
  await page.keyboard.down("e");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen);
  await page.keyboard.up("e");
  await page.waitForFunction(
    () => window.__ASHEN_GAME__.scene.getScene("GameScene").activeLootChest.revealedItemIds.size > 0,
  );
  await page.keyboard.press("1");
  await page.waitForFunction(() =>
    window.__ASHEN_GAME__.scene
      .getScene("GameScene")
      .loadout.backpack.pockets.some((p) => p.placements.length > 0),
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__ASHEN_GAME__.scene.getScene("GameScene").lootPanelOpen);
  await page.evaluate(() => {
    const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
    s.player.body.reset(s.dropPackExitPortal.x, s.dropPackExitPortal.y);
  });
  await page.keyboard.down("e");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").extractionPanelOpen);
  await page.keyboard.up("e");
  await page.keyboard.press("1");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").runState === "won");
  await page.keyboard.down("r");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.isActive("HubScene"));
  await page.keyboard.up("r");
  assert.equal(await page.locator(".vault3d").count(), 0);
  console.log("Chest search, pickup, extraction and 3D cleanup passed");
  assert(
    await page.evaluate(
      () => !window.__ASHEN_GAME__.scene.getScene("HubScene").children.getByName("vault-view-switch"),
    ),
  );
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("HubScene").view === "preparation");
  assert(
    await page.evaluate(() => {
      const before = localStorage.getItem("ashen-vault.profile");
      const hub = window.__ASHEN_GAME__.scene.getScene("HubScene");
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === "webgl2" ? null : get.call(this, type, ...args);
      };
      try {
        hub.startExploration();
        return hub.notice.includes("WebGL 2") && localStorage.getItem("ashen-vault.profile") === before;
      } finally {
        HTMLCanvasElement.prototype.getContext = get;
      }
    }),
    "Unavailable WebGL 2 should not consume gear",
  );
  await page.keyboard.press("Enter");
  await page.waitForSelector(".vault3d");
  await page.mouse.move(915, 545);
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").facing > 0);
  await capture("vault-spawn");
  await page.keyboard.down("d");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").player.body.velocity.x > 0);
  await page.keyboard.up("d");
  await page.keyboard.down("Space");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").attackReadyAt > 0);
  await page.keyboard.up("Space");
  await page.waitForFunction(() => window.combatSamples > 0);
  const looks = await page.evaluate(async () => {
    const { MARKET_CATALOG } = await import("/src/profile/profileStore.ts");
    const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const seen = [];
    const swing = s.vaultView.swing;
    s.vaultView.swing = (time, look, interval) => {
      seen.push(look);
      swing(time, look, interval);
    };
    const equipped = s.loadout;
    const axe = { ...equipped.weapon, definitionId: "breach_axe", icon: "axe" };
    const stock = MARKET_CATALOG.map(({ item }) => item).filter((item) => item.weaponStats);
    for (const item of [axe, ...stock]) {
      const ranged = item.weaponStats.kind === "ranged";
      s.loadout = ranged
        ? {
            ...equipped,
            rangedWeapon: { ...item, id: item.definitionId, weaponStats: { ...item.weaponStats, loadedAmmo: 1 } },
          }
        : { ...equipped, weapon: item };
      s.selectWeaponSlot(ranged ? 2 : 1);
      s.attackReadyAt = 0;
      s.performAttack(s.time.now);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!s.vaultView) throw new Error("3D renderer failed on " + item.definitionId);
    }
    s.vaultView.swing = swing;
    s.loadout = equipped;
    s.selectWeaponSlot(1);
    return seen;
  });
  for (const look of ["axe", "pistol", "rifle", "ember-projector", "arc-projector", "crystal-staff"]) {
    assert(looks.includes(look), "Missing 3D attack for " + look);
  }
  assert(!looks.includes("crystal-saw"), "The saw must not trigger a swing");
  await page.evaluate(async () => {
    const { MARKET_CATALOG } = await import("/src/profile/profileStore.ts");
    const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
    window.beforeSaw = s.loadout;
    const weapon = MARKET_CATALOG.find(({ sku }) => sku === "crystal_saw").item;
    s.loadout = { ...s.loadout, weapon };
    window.sawTrace = { starts: 0, stops: 0, swings: 0 };
    s.game.events.on("audio:saw", (active, contact) => {
      if (!active) window.sawTrace.stops++;
      else if (!contact) window.sawTrace.starts++;
    });
    window.originalSwing = s.vaultView.swing;
    s.vaultView.swing = () => window.sawTrace.swings++;
  });
  await page.mouse.down();
  await page.waitForFunction(() => {
    const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
    return s.time.now - s.sawStartedAt > 520;
  });
  await capture("vault-saw");
  await page.mouse.up();
  await page.waitForFunction(() => window.sawTrace.stops === 1);
  assert.deepEqual(
    await page.evaluate(() => {
      const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
      s.loadout = window.beforeSaw;
      s.vaultView.swing = window.originalSwing;
      return window.sawTrace;
    }),
    { starts: 1, stops: 1, swings: 0 },
  );
  console.log("Alternate 3D equipment and attack effects passed");
  await page.keyboard.down("Shift");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.getScene("GameScene").rollReadyAt > 0);
  await page.keyboard.up("Shift");
  await page.evaluate(() => {
    const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
    const canvas = document.querySelector(".vault3d");
    canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
    window.__savedLoadout = s.loadout;
  });
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.isPaused("GameScene"));
  await page.locator(".vault-retry").click();
  await page.waitForSelector(".vault3d");
  await page.waitForFunction(() => window.__ASHEN_GAME__.scene.isActive("GameScene"));
  assert(
    await page.evaluate(() => {
      const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
      return (
        s.cameras.main.transparent &&
        s.vaultView &&
        s.loadout === window.__savedLoadout &&
        s.runState === "playing"
      );
    }),
    "3D retry should preserve the current run",
  );
  console.log("3D-only hub, second deployment, movement, attack, roll and context loss passed");
  await page.goto(base + "?qa=boss");
  await page.waitForSelector(".vault3d");
  await page.waitForFunction(() => {
    const cam = window.__ASHEN_GAME__.scene.getScene("GameScene").cameras.main;
    return cam.zoom < (0.76 * cam.width) / 1280;
  });
  await capture("vault-guardian");
  await page.evaluate(() => {
    const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
    s.boss.nextAttackAt = Infinity;
    const fx = s.vaultView.guardian;
    const update = fx.update;
    window.__bossFX = [];
    fx.update = (...args) => {
      const cast = update(...args);
      if (cast) window.__bossFX.push(cast.kind + (cast.released ? "-hit" : "-ready"));
      return cast;
    };
  });
  for (const attack of ["Sweep", "Charge", "Pulse"]) {
    await page.evaluate((name) => {
      const s = window.__ASHEN_GAME__.scene.getScene("GameScene");
      window.__bossFX = [];
      s["startBoss" + name](s.boss);
    }, attack);
    await page.waitForFunction((name) => window.__bossFX.includes(name + "-hit"), attack.toLowerCase());
    assert(await page.evaluate((name) => window.__bossFX.includes(name + "-ready"), attack.toLowerCase()));
  }
  assert.equal(await page.locator(".vault3d").count(), 1);
  assert.deepEqual(errors, []);
  console.log("3D boss camera passed");
} finally {
  await browser?.close();
  await server.close();
}
