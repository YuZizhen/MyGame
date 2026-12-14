import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const executablePath = process.env.BROWSER_PATH ?? process.env.EDGE_PATH ?? [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium",
].find(existsSync);

const source = pathToFileURL(resolve(process.argv[2] ?? "hunter-preview.html")).href;
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 860, height: 540 }, offline: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  const action = name => page.waitForSelector(`canvas[data-action="${name}"]`);
  await page.goto(source);
  await action("idle");
  await page.keyboard.press("2");
  await page.keyboard.press("c");
  assert.equal(await page.getAttribute("#staff", "aria-pressed"), "true");
  assert.equal(await page.getAttribute("#battle", "aria-pressed"), "true");
  await page.keyboard.down("d");
  await action("run");
  await page.keyboard.press("Shift");
  await action("roll");
  await page.keyboard.up("d");
  await action("idle");
  await page.keyboard.press("Space");
  await action("attack");
  await action("idle");
  await page.click("#sword");
  await page.click("#portrait");
  assert.equal(await page.getAttribute("#sword", "aria-pressed"), "true");
  assert.equal(await page.getAttribute("#portrait", "aria-pressed"), "true");
  await page.mouse.move(450, 295);
  await page.mouse.down();
  await page.mouse.move(620, 350, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, 100);
  await page.mouse.click(490, 235);
  await action("attack");
  await action("idle");
  assert.deepEqual(errors, []);
  console.log("Offline hunter preview passed: equipment, camera, movement, roll, staff and sword animations.");
} finally {
  await browser.close();
}
