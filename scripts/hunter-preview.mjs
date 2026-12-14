// Create a portable, network-free preview without changing the Pages build.
import { build } from "vite";
import { readFile, writeFile } from "node:fs/promises";

const output = process.argv[2] ?? "hunter-preview.html";
const result = await build({
  configFile: false,
  build: {
    write: false,
    assetsInlineLimit: Infinity,
    rollupOptions: { input: "src/hunter/main.ts", output: { inlineDynamicImports: true } },
  },
});
const code = result.output.find((item) => item.type === "chunk" && item.isEntry).code;
const css = await readFile("src/hunter/stage.css", "utf8");
const template = await readFile("hunter.html", "utf8");
const html = template
  .replace(/<link rel="stylesheet" href="\.\/src\/hunter\/stage\.css"\s*\/?>/, () => "<style>" + css + "</style>")
  .replace(
    '<script type="module" src="./src/hunter/main.ts"></script>',
    () => '<script type="module">' + code.replaceAll("</script", "<\\/script") + "</script>",
  )
  .replace('<a href="./">返回前厅 ↗</a>', "");
if (!html.includes("<style>") || !html.includes("data:image/jpeg;base64,") || html.includes('src="./src/')) {
  throw new Error("Incomplete offline preview. Check the HTML entry and texture bundling.");
}
await writeFile(output, html);
console.log("Saved", output);
