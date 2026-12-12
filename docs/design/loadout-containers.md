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

在战前配装点击胸挂或背包，可以预览隔舱、装备已持有型号或按件购买。唯一免费的容器是 5 格简易胸挂。玩家可以空着背包位出战，双击和数字键拾取会将物资放入胸挂。每件物资必须完整放入同一个通用隔舱，可旋转摆放。切换前检查已选物资是否适配。每个付费型号可持有一件，出战时领出，按撤离和阵亡规则返还或损失。价格显示在战前配装的购买按钮上。

| 胸挂 | 格数 | 格式 | 灰烬币 |
| --- | ---: | --- | ---: |
| 简易胸挂 | 5 | 2×2 + 1×1 | 0 |
| 侦察胸挂 | 6 | 2×2 + 1×2 | 35 |
| 突击胸挂 | 9 | 2×3 + 1×3 | 85 |
| 横式胸挂 | 10 | 4×2 + 2×1 | 110 |
| 重型胸挂 | 12 | 3×3 + 3×1 | 155 |
| 巡防胸挂 | 14 | L 形主舱 7 格 + 2×3 + 1×1 | 220 |

| 背包 | 格数 | 格式 | 灰烬币 |
| --- | ---: | --- | ---: |
| 随行背包 | 20 | 3×4 + 2×3 + 1×2 | 55 |
| 轻型背包 | 25 | 4×4 + 3×2 + 1×3 | 90 |
| 运输背包 | 32 | 6×3 + 3×4 + 2×1 | 140 |
| 远征背包 | 42 | 4×5 + 四个 2×2 + 三个 2×1 | 180 |
| 拓仓背包 | 42 | 7×5 + 3×2 + 1×1 | 240 |
| 整仓背包 | 42 | 7×6 单仓 | 650 |
| 山地背包 | 44 | L 形主仓 32 格 + 4×2 + 2×2 | 450 |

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
- Convert the backpack and its contents into a dropped-bag result when a backpack is equipped.
- Players with no backpack can use the same exit to extract with their rig.
- Remove corruption contributed by dropped backpack contents.
- Apply the light-load escape modifier after the drop transaction succeeds.

### Death

- Deployed paid rigs and backpacks are lost along with their contents on death or abandonment.
- After a loss the rig slot falls back to the free five-cell rig and the backpack slot becomes empty.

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
- Revealed chest items can go into either equipped container. Double-clicking uses the backpack when equipped and the rig when the backpack slot is empty.
- Pocket boundaries remain visible; items cannot visually bridge gaps.
- Extraction preview explicitly lists retained and dropped instances before confirmation.

