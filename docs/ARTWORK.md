# 灰烬地穴 · 美术素材

当前游戏使用 [遗迹入口风格 v2](ARTWORK-V2.md)。下文保留首版素材与提示词，供对照。

四张图均通过内置 ImageGen 生成。项目文件经过尺寸缩减和压缩，角色图保留透明通道。

- `src/assets/vault-art/actors.png` — 猎人与三类普通敌人的透明图集。
- `src/assets/vault-art/gatekeeper.png` — 遗迹守门人透明立绘，运行时校正朝向。
- `src/assets/vault-art/materials.jpg` — 普通石板、岩浆、墙面及 Boss 场地四种材质。
- `src/assets/vault-art/entrance.jpg` — 前厅遗迹入口。

`BootScene` 使用 Vite 资产 URL 加载图像。`VaultArtwork` 保留现有角色纹理键与尺寸，生成碰撞仍按原有网格工作的地表图层。角色是 3D 渲染风格的 2D 精灵，暂无独立骨骼或逐帧动画。

浏览器截图可通过为 `npm run test:e2e` 设置 `ASHEN_ART_PREVIEW_DIR` 输出。测试会保存前厅、出生房间和 Boss 房间。生产构建中的素材约 1.6 MB，随 Vite 输出带内容哈希的文件名。

## 最终生成提示词

### character

```text
Use case: stylized-concept. Asset type: one production sprite atlas for Ashen Vault, a top-down 2.5D dark fantasy dungeon extraction game. On a genuinely fully transparent square background, draw precisely four isolated independently framed game character cutouts, arranged in an even 2 columns by 2 rows atlas, no overlap or marks. Top left: the playable Ash Hunter, an adult explorer in layered weathered steel and dark blue leather, short teal cloak, tiny amber shoulder lantern, open hands in combat-ready position. Top right: small hunched ash scavenger, brown horn plates and amber highlights. Bottom left: wiry agile violet-glowing crystalline stalker, long limbs and angular silhouette. Bottom right: the ash brute, broad boulder-like charcoal basalt armor, iron bands and isolated rusty orange seams. Camera directly overhead for all four, very steep perfect top-down orthographic view, all face right, facing east so sprites will look correct rotated at runtime. Full-body sprites with head, limbs and shoulders readable; emphasize distinctive silhouettes and crisp rim lighting. Each sprite centered in its own quadrant, occupies roughly 75 percent of quadrant with generous clear padding on all four sides, equally readable at small scale. Hand-painted 3D-rendered stylized realism, sharp texture, strong clean friendly-for-gameplay silhouettes, charcoal and amber world with subtle cool lights. No ground, no cast shadow, no base or pedestal, no crosshair, no text, no borders, no checkerboard, no watermark, no blood or gore.
```

### boss

```text
Use case: stylized-concept. Asset type: a single boss cutout sprite for Ashen Vault, a top-down 2.5D dark fantasy dungeon game. Genuinely transparent background. Create the Gatekeeper, a massive original volcanic sentinel with a broken angular crown, massive basalt shoulder pauldrons, staggered obsidian plates and pinpoints of molten amber glow along joints, deep red bronze edging, one glowing ember in its torso. Directly overhead steep top-down orthographic camera with full physical silhouette visible, body facing right/east, ready stance with asymmetrical heavy gauntlets. Strong legible silhouette with a bright warm rim light at small gameplay scale. Stylized realism, premium handcrafted 3D video game look with detailed stone grain and metal edges, striking but restrained glow confined to character. Center the full boss within a square with generous transparent margin. No background, floor, ground shadow, checkerboard, stage, typography, logo, or gore.
```

### terrain

```text
Use case: stylized-concept. Asset type: one opaque production material atlas for Ashen Vault, a 2.5D dark-fantasy dungeon game. A perfectly square image with four equal quadrants touching at exactly the middle, set out like a precise 2 x 2 grid with no dividing lines, no framing and no margins. Each quadrant is a separate evenly lit square, edge-to-edge material swatch, viewed perfectly from above with flat orthographic perspective. Top left: weathered blue charcoal basalt flagstones with broad panels, uneven bevels, subtle patina and thin cracks. Top right: dark red and amber molten lava with branching glowing channels between deep black obsidian scab plates, broad natural patterns. Bottom left: cold carved volcanic slate ashlar stonework with subdued metallic highlights, broad charcoal stacked stone texture, for dungeon wall caps. Bottom right: slightly warmer worn ash-grey carved runic flagstone, subtle bronze veins and almost faded geometry, for boss chamber floor; no conspicuous focal point. Premium painted texture realism, readable at small size, floor medium-dark with clear details, lava much warmer and brighter than the floors. Neutral flat lighting, ideally tileable natural edges independently in each quadrant, absolutely no text, symbols resembling letters, objects, decoration around samples, or watermarks.
```
