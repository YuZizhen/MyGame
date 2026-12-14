# 灰烬地穴 · Ashen Vault

一款俯视角单人 PvE 搜打撤网页游戏。带上装备进入灰烬地穴，搜索物资，决定是保住已有收获，还是冒着腐化加深的风险继续探索。

**[在线试玩](https://yuzizhen.github.io/MyGame/)** · [核心设计](docs/design/ashen-vault.md) · [开发交接](handoff.md)

![灰烬地穴的前厅与探索入口](docs/screenshots/current/entrance.webp)

## 一局怎么玩

1. **整备** · 在交易行购买弹药、医疗和护甲。在战前配装点击胸挂或背包栏购买按件计价的装备。没有灰烬币也可以带免费的 5 格简易胸挂、空着背包位进图。测试阶段的新档有 2,000 灰烬币。
2. **探索** · 地牢有 24 个房间，路线固定，宝箱内容每局重新生成。小地图逐步揭开走过的区域。近战与远程武器可以随时切换，换弹时可以慢走。
3. **搜刮** · 武器箱保底弹药，医疗箱保底治疗物资，普通和高级藏品箱提供撤离战利品。物品按实际尺寸占格并逐件鉴定。腐化会强化新交战的小怪，提高掉箱率以及武器和藏品的品质。
4. **撤离** · 右下出口可在击败首领前撤离，保留武器、已穿戴护甲和胸挂，放弃背包及其中物资。击败右上的遗迹守门人后，可以完整带出胸挂、背包和物资。阵亡会损失携带的付费胸挂和背包。

## 实机截图

| 地牢探索与腐化 | 宝箱搜索与负载 |
|---|---|
| ![高腐化时的脚下紫环与屏幕边缘](docs/screenshots/current/corruption.webp) | ![左侧宝箱正在鉴定一件占六格的物品，右侧为胸挂和背包](docs/screenshots/current/search.webp) |
| **遗迹守门人** | **灰市交易行** |
| ![遗迹守门人的震波攻击](docs/screenshots/current/guardian.webp) | ![灰市交易行按类别排列的商品卡片](docs/screenshots/current/market.webp) |

## 操作

| 按键 | 行为 |
|---|---|
| `WASD` · 鼠标 | 移动 · 瞄准 |
| 鼠标左键 / `Space` · `Shift` | 攻击 · 翻滚 |
| 长按 `E` · 短按 `E` | 开箱 · 查看已开启的箱子或与撤离点互动 |
| 搜箱中单击 / 双击 | 查看详情 / 拾取已鉴定的物品 |
| `1` / `2` · `V` | 切换近战 / 远程 · 快速使用近战武器 |
| `3` · `Q` · `H` · `R` | 选择医疗 · 使用医疗 · 使用甲修 · 换弹 |
| `Tab` · `Esc` · `M` | 行囊 · 关闭详情或打开暂停菜单 · 静音 |

## 本地运行

项目使用 TypeScript、Phaser 3、Three.js 与 Vite。存档保存在当前浏览器。

```bash
npm ci
npm run dev
```

`npm run check` 会运行单元测试和生产构建。浏览器回归使用 `npm run test:e2e`。

## 3D 地牢与猎人试演

地牢只提供 3D 俯视画面，需要浏览器支持 WebGL 2。出战前会检查显卡环境，检查失败不会扣除装备。画面中断后会暂停本局，点击重试即可重新建立 3D 画面。旧画面偏好不会影响出战。运行 `npm run test:3d` 可检查搜刮、撤离、装备特效、首领攻击和中断恢复。

战斗音效使用 Web Audio 合成。挥击、命中和暴击有各自的音色，首领蓄力与技能释放分开播放。按 `M` 静音，按 `Esc` 在设置中调整音量。

启动开发服务器后，在本地地址后加上 `/hunter.html` 即可进入独立试演场。浏览器需要支持 WebGL 2。试演场只演示角色、装备与镜头，不读写主游戏存档。

按 `C` 切换近景和战斗俯视，拖动鼠标旋转镜头，滚轮缩放。用 `WASD` 移动，`Shift` 翻滚，`1` / `2` 切换长剑和法杖，左键或空格播放攻击动作。

`npm run preview:hunter` 将模型、材质与脚本打包为可双击打开的 `hunter-preview.html`。`npm run test:hunter` 会重新打包并在离线浏览器里检查操作和动作切换。

## GitHub Pages 发布

仓库的 **Settings → Pages → Build and deployment → Source** 使用 **GitHub Actions**。向 `codex/container-system-hardening` 推送后，工作流会测试并发布 `dist/`。 [发布记录](https://github.com/YuZizhen/MyGame/actions)

## 设计与美术

- [玩法、腐化曲线、撤离与第二层构想](docs/design/ashen-vault.md)
- [胸挂和背包规则](docs/design/loadout-containers.md) · [搜箱交互](docs/design/loot-search.md)
- [场景与角色美术](docs/ARTWORK-V2.md) · [物品美术](docs/INVENTORY-ART.md)
