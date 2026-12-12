# 灰烬地穴 · 遗迹入口风格

行囊、装备与补给图集见 [INVENTORY-ART.md](INVENTORY-ART.md)。

这批素材通过内置 ImageGen 生成，以游戏前厅的遗迹入口图（`src/assets/vault-art/entrance.jpg`）为统一风格参考。透明角色与建筑 PNG 保留 alpha，地表材质用 JPEG。上一版素材仍留在版本库中。

- `src/assets/vault-art/actors-v2.png` — 铁誓猎人与三类普通敌人。
- `src/assets/vault-art/gatekeeper-v2.png` — 青黑岩甲、雕花铜边和胸口熔火的遗迹守门人。
- `src/assets/vault-art/materials-v2.jpg` — 冷青石板、较暗的深熔岩、墙面和暖灰竞技场四种材质。
- `src/assets/vault-art/scenery-v2.png` — 石柱、灯台、既有阻挡格上的断石和 Boss 房铜纹祭台。
- `src/assets/vault-art/specialty-chests.webp` — 武器箱和医疗箱，内置 ImageGen 生成的透明图集。提示词要求青黑铁制长箱与带白色交叉绷带的暗红帆布箱并排，保持俯视三分之四机位、旧铜扣件和清晰的箱盖接缝。游戏按接缝裁分箱盖与底座，并在场景和小地图上用蓝色与红色区分。

`VaultArtwork` 将角色的显示纹理做成原显示尺寸两倍的图像，跟随原物理精灵的位置、角度、深度、透明度和受击着色。材质每 8 个逻辑格拼接一次，按相邻区域镜像接边。`VaultScenery` 将柱子和灯台摆在原有墙沿，地图布局、碰撞与路线沿用既有数据。

游戏目前使用 2.5D 精灵与分层场景。角色使用现有的朝向旋转与战斗反馈。

## 最终生成提示词

### 武器箱与医疗箱

```text
Use case: stylized-concept. A single production game sprite atlas on true alpha for Ashen Vault, a dark fantasy dungeon. Show EXACTLY TWO closed supply containers front-facing with the same game top-down three-quarter camera, side by side in equally sized cells on a square sheet, substantial padding around each. Left: a low wide iron armory chest, gunmetal blue-black, old brass corner reinforcement, leather carry handle and paired iron latches. Right: boxy medieval field medic chest with a RIGID flat hinged lid, aged dark red canvas and brown leather, white crossed linen strips on the lid clearly visible at 60 pixels, bronze closure. Both closed crates have an easy-to-see straight horizontal seam where lids meet base on the front face. Front side along the bottom, no yaw, no handles protruding from sides, complete forms, distinct silhouettes. The left is longer and lower and right more square. Realistic tactile craftsmanship, damaged metal and red fabric, muted colors and soft warm upper left key against cool ambient suitable for basalt ruins. Isolated on fully transparent alpha, no ground, no shadows outside silhouettes, no connecting elements, no text, no grid or graphics.
```

### actors

```text
Use case: style-transfer. Asset: a replacement transparent 2 by 2 sprite atlas for a 2.5D overhead dungeon game. Image 1 is the edit target for identities, exact quadrant positions, facing and poses. Image 2 is a style reference only for realistic cinematic surface materials, lighting and painterly realism. Keep the four silhouettes clearly separated with generous transparent gutters around the center lines and outer edges. All face right from a very steep orthographic top-down camera. Top left: human Iron Oath Hunter, steel armor with visibly chased trim, blue-green battered fabric and warm brass shoulder lamp. Top right: wiry ash scavenger with soot-streaked weathered dark bronze horn plates and small amber accents. Bottom left: angular purple crystal stalker, realistic sharp translucent mineral shards and charcoal struts. Bottom right: massive rough fractured basalt brute, aged iron straps, sparse smoldering cracks. Match the gate illustration with cool green-blue fill and warm amber edge lighting, tactile material layering, subtle chipped metal, cloth weave, stronger medium-value highlights so the silhouettes read when scaled down. Use the reference's color and realism; preserve the atlas structure. Fully transparent everywhere outside each complete figure. No ground, backing, cast shadows, effects outside the silhouettes, text, logos, or gore.
```

### boss

```text
Use case: style-transfer. Asset: one transparent boss sprite. Image 1 is the edit target, keep its silhouette, overhead camera, LEFT facing, pose, asymmetric gauntlets, crown and single chest ember. Image 2 is the exact visual style guide only. Re-render the Gatekeeper as a realistic animated-film volcanic guardian made of deeply textured black teal basalt and engraved antique bronze, with the iron gate illustration's photoreal detailing, layered warm amber and cool teal lighting, heat only in a few narrow seams. The crown and broad pauldrons are clearly readable at 140px height. Keep frontal left orientation. Fully transparent background with clear padding, no ground or external glow, no text, no logos, no gore.
```

### terrain

```text
Use case: style-transfer. Asset: square opaque 2 by 2 dungeon material atlas. Image 1 is the edit target for the exact 2x2 atlas arrangement, preserve perfectly equal quadrants with boundaries at exactly 50 percent x and y, no separators, no blending between quadrants. Image 2 is style reference for realistic weathered dark volcanic architecture. Top left terrain is an overhead flat swatch of irregular small and medium rectangular basalt pavers, moss-free and dust settling in grout, cold slate and soft teal tones like the gateway steps, slightly varied random masonry without a focal point. Top right natural dark deep lava with sparsely distributed bright amber currents, deep charcoal islands, about 20 percent hot orange pixels. Bottom left real dark teal basalt carved block stone texture for walls, detailed realistic edges, no props. Bottom right warm ash stone floor of tightly set subtle chipped pavers with dim bronze inlay fragments, no center medallion, no circles. Each quadrant reads flat and orthographic as a repeatable material. Ambient diffuse lighting, consistent brightness within quadrant, neutral for in-game lighting, subdued contrast for walkable floors, detailed photographic realism throughout. No objects, banners, borders, typography, or watermarks.
```

### props

```text
Use case: compositing. Asset: a production 2 by 2 atlas of transparent dungeon architecture game props. Image 1 is a material reference only for the basalt. Image 2 is the style and design reference for hand-carved teal-shadowed basalt blocks, small bronze accents and photographic detail. Make exactly four separate isolated cutouts placed in equal quadrants with generous padding. Top left: one tall square medieval basalt pier with modest carved bronze collar and visible cap. Top right: one lantern on a short weighty carved stone pedestal, realistic tiny amber flame within an iron and brass cage. Bottom left: one broken squat basalt block and plinth in one coherent silhouette. Bottom right: one low and flat round basalt ritual seal with narrow bronze inlay and rings, very flat so it can be placed on the dungeon floor. Orthographic 2.5D game camera viewing down from above at steep angle around 65–75 degrees, consistent lighting, photoreal materials, crisp silhouettes, no floating particles. Transparent outside each isolated prop, no ground, no shadows outside objects, no text, no logos. The result must be easy to crop exactly at half of each image axis.
```
