# Loadout and Extraction Container Design

## Terminology

- **Weapon slot**: an equipped slot outside every storage container. It only accepts weapon-tagged items.
- **Rig** · A smaller retained container with one continuous grid. Any item category can use available cells, including red cargo.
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

在战前配装点击当前胸挂或背包，可预览网格并自由切换。突击胸挂和远征背包是默认组合，各型号都采用通用格，依靠尺寸、旋转和可用格判断是否放得下。切换前会检查整备物品是否能全部放入新组合。出战使用开始行动时锁定的组合，旧存档自动沿用默认组合。

| 胸挂 | 格数 | 格式 |
| --- | ---: | --- |
| 侦察胸挂 | 6 | 2×3 竖格 |
| 突击胸挂 | 9 | 3×3 方格 |
| 横式胸挂 | 10 | 5×2 横格 |
| 重型胸挂 | 12 | 4×3 横格 |
| 巡防胸挂 | 14 | 4×4 去掉右上、左下两角 |

| 背包 | 格数 | 格式 |
| --- | ---: | --- |
| 随行背包 | 20 | 4×5 竖格 |
| 轻型背包 | 25 | 5×5 方格 |
| 运输背包 | 32 | 8×4 宽格 |
| 远征背包 | 42 | 7×6 横格 |
| 山地背包 | 44 | 6×8 去掉四角 |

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

Death and insurance rules are intentionally separate from drop-pack extraction and will be added after the profile repository exists.

## Initial item sizes

- `1×1`: medicine, gems, rings, small currency bundles.
- `1×2`: magazines, long medicine, compact weapons.
- `2×1`: tools, helmets, horizontal valuables.
- `2×2`: armor plates and large relics.
- `2×3` · Red valuables occupy six cells in either grid.

## UI contract

- Weapon slot appears separately.
- Rig and backpack render side by side at equal hierarchy.
- Both use a shared pocket renderer.
- Revealed chest items have pickup actions for either the rig or the backpack. Double-clicking defaults to the backpack.
- Pocket boundaries remain visible; items cannot visually bridge gaps.
- Extraction preview explicitly lists retained and dropped instances before confirmation.

