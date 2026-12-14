import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

export function launchWebGL() {
  const executablePath =
    process.env.BROWSER_PATH ??
    process.env.EDGE_PATH ??
    [
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/usr/bin/google-chrome",
      "/usr/bin/chromium",
    ].find(existsSync);
  return chromium.launch({
    executablePath,
    headless: true,
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
}
