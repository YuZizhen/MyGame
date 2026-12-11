# 行囊与物品美术

这批素材由内置 ImageGen 制作，以前厅遗迹入口为风格参考。两张透明图集各有 9 个格位，缩放为 600×600 像素后保留透明通道。游戏启动时裁切每格，仓库、交易行和局内行囊共用裁切结果。

- `src/assets/vault-art/inventory-gear.png`：剑、斧、胸甲、头盔、两类远程武器、弹药、背包和胸挂。
- `src/assets/vault-art/inventory-supplies.png`：宝石、钱袋、指环、卷轴、遗物、医疗包、甲修、绷带和药瓶。
- `src/assets/vault-art/crystal-armory.webp`：双燃油背罐、火蜥蜴喷口、结晶法杖、晶齿锯和霜晶碎片。以现有遗器图集的青黑钢材、暗铜和皮革为参考，经 ImageGen 生成并编码为带透明通道的 WebP。交易行图标合成背罐与喷口，局内用两个独立持握锚点并绘制软管。

## 完整提示词

### gear

```text
Use case: stylized-concept. Image 1 is only an art-direction reference (aged teal steel, amber edge light and tactile fabric). Create a square production inventory sprite atlas for the original fantasy game Ashen Vault, on transparent background. Exactly 9 isolated objects in equally sized cells, a strict three-column three-row uniform grid. Each centered in its own cell, generous transparent margin, never touch neighboring cells or sheet edges. Row 1 from left to right: a complete bronze-and-steel fantasy sword diagonally aligned lower-left to upper-right; a full broad-headed dark steel fantasy axe diagonally aligned; a curved weathered teal-steel wearable breastplate. Row 2: a dark metal medieval helmet with bronze edge; a compact fictional brass-and-steel rune sidearm game pickup in profile; a long fictional teal iron rune carbine game pickup diagonally. Row 3: a compact cluster of three abstract brass cartridge game tokens; a vintage green waxed canvas expedition backpack with leather straps; a leather-and-olive cloth field chest rig with visible separate pouches. Realistic materials with clear interfaces and silhouettes for tiny 40px icons, medium-bright cool ambient and warm bronze rim lights, original handcrafted world. Full object in every cell. True alpha, no floor, no frames, no background, no text, no grid lines, no logos, no watermark.
```

### supplies

```text
Use case: stylized-concept. Image 1 is only a style reference for material and light. Create a square transparent inventory icon sprite sheet for an original dark-fantasy exploration game. Exactly 9 separate objects in strict 3 columns × 3 rows. Equal-sized cells with object centered, plentiful alpha padding on all sides. Top row left-to-right: faceted emerald-blue crystal cluster; tan cloth supply pouch tied with leather cord; aged bronze engraved signet ring. Middle row: rolled parchment with dark red wax seal; battered small black basalt reliquary with glowing ember inlay (no human anatomy); compact medical pouch made of weathered wine-red canvas with a simple off-white cross stitch. Bottom row: open brown leather armor-repair kit with a small hammer and rivets; white rolled cloth bandage with subtle olive wrapper; a small purple glass alchemy flask with brass stopper. Highly detailed physically plausible materials, rich warm copper highlights and cool ambient shading. Clean isolated silhouettes recognizable at tiny sizes. No ground, background, decorative cell frames, typography, labels, grid lines, watermarks, or logos, true transparent alpha.
```
