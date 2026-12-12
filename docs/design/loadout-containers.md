# Loadout and Extraction Container Design

## Terminology

- **Weapon slot**: an equipped slot outside every storage container. It only accepts weapon-tagged items.
- **Rig** · A smaller retained container with independent compartments. Any item category can use a compartment that fits the item footprint, including red cargo.
- **Backpack**: a larger loot container made of independent pockets or a large main compartment. Drop-pack extraction leaves the backpack and all of its contents behind.
- **Pocket**: an isolated placement region. An item may never cross from one pocket into another, even when the combined free-cell count would be sufficient.

The rig and backpack are peers in both the domain model and UI. Neither is a child of a generic “retained area.” Retention is an extraction rule, not a visual hierarchy.

## Domain invariants

1. Every item instance has a stable ID.
2. An item exists in exactly one location: weapon slot, one pocket placement, chest, warehouse, or dropped world state.
3. A placement belongs to exactly one pocket.
4. A placement must remain inside its pocket mask and cannot overlap another placement.
5. Equipped slots validate item type. Placement in a universal storage grid depends on item dimensions and available cells.
6. Failed moves leave the entire source state unchanged.
7. Extraction settlement is produced as an immutable result before profile state is written.

## 可选胸挂与背包

在战前配装点击当前胸挂或背包，可预览隔舱、选择免费型号或购买付费背包。突击胸挂和远征背包是默认组合。每件物资必须完整放入同一个通用隔舱，可旋转摆放。切换前会检查整备物品是否适配新组合。每个付费型号可持有一件，出战时从持有列表领出。完整撤离返还该背包，丢包、阵亡或放弃行动会损失该背包，下一局默认使用免费远征款。背包价格显示在战前配装的购买按钮上。

| 胸挂 | 格数 | 格式 |
| --- | ---: | --- |
| 侦察胸挂 | 6 | 2×2 + 1×2 |
| 突击胸挂 | 9 | 2×3 + 1×3 |
| 横式胸挂 | 10 | 4×2 + 2×1 |
| 重型胸挂 | 12 | 3×3 + 3×1 |
| 巡防胸挂 | 14 | L 形主舱 7 格 + 2×3 + 1×1 |

| 背包 | 格数 | 格式 |
| --- | ---: | --- |
| 随行背包 | 20 | 3×4 + 2×3 + 1×2 |
| 轻型背包 | 25 | 4×4 + 3×2 + 1×3 |
| 运输背包 | 32 | 6×3 + 3×4 + 2×1 |
| 远征背包 | 42 | 4×5 + 四个 2×2 + 三个 2×1，免费 |
| 拓仓背包 | 42 | 7×5 + 3×2 + 1×1，240 币/件 |
| 整仓背包 | 42 | 7×6 单仓，650 币/件 |
| 山地背包 | 44 | L 形主仓 32 格 + 4×2 + 2×2，450 币/件 |

侦察胸挂的总容量是 6 格，两个隔舱都放不下 2×3 红货。横式胸挂的主舱可以横向放入同一件红货。42 格背包的价格体现连续仓位大小，远征适合分装，拓仓和整仓能装下更多同类大件或更宽的单件物资。

用空包试装 2×2 藏品，远征、拓仓、整仓分别可装 8、7、9 件。只装 2×3 物资时，自动摆放分别装入 3、6、6 件。拓仓获得了更大的主仓，同时保留了两个独立小舱。

## MVP extraction rules

### Normal extraction

- Retain equipped weapon.
- Retain the rig instance and every rig placement.
- Retain the backpack instance and every backpack placement.

### Drop-pack extraction

- Retain equipped weapon.
- Retain the rig instance and every rig placement.
- Convert the backpack instance and every backpack placement into a dropped-bag result.
- Remove corruption contributed by dropped backpack contents.
- Apply the light-load escape modifier after the drop transaction succeeds.

### Death

- Deployed paid backpacks and their contents are lost on death or abandonment.
- The next preparation uses the free Expedition backpack when the selected paid backpack was lost.

## Initial item sizes

- `1×1`: medicine, gems, rings, small currency bundles.
- `1×2`: magazines, long medicine, compact weapons.
- `2×1`: tools, helmets, horizontal valuables.
- `2×2`: armor plates and large relics.
- `2×3` · Red valuables occupy six cells within a single compartment.

## UI contract

- Weapon slot appears separately.
- Rig and backpack render side by side at equal hierarchy.
- Both use a shared pocket renderer.
- Revealed chest items have pickup actions for either the rig or the backpack. Double-clicking defaults to the backpack.
- Pocket boundaries remain visible; items cannot visually bridge gaps.
- Extraction preview explicitly lists retained and dropped instances before confirmation.

