# Chest Loot Identification

## Decision

1. Each item occupies its real footprint on a 7×7 grid. A dark rectangle covers its cells until identification reveals the icon, rarity, and value.
2. Identification starts automatically. Clicking a dark rectangle or pressing its number prioritizes that item.
3. Common items take 450 ms to identify. Magic items take 750 ms, rare items take 1100 ms, and red cargo takes 1600 ms.
4. Single-click a revealed item to inspect it. Double-click or press its number to move it to the backpack.
5. Closing the chest cancels the active identification and preserves identified items. Item positions stay fixed when a player takes an item. Returned items can overflow onto another page.

## Presentation

- Unknown items have a neutral border. The active item shows an amber progress bar and percentage inside its footprint.
- Search duration can hint at rarity. The item's color and sound appear on reveal.
- On reveal, the chest emits a short, narrow rarity-colored light echo and a matching synthesized cue.
- Item reveal leaves the loot in the chest until the player chooses to take it.

## Interaction guarantees

- Normal hold-to-open, mouse interaction, number keys, `E`, `Tab`, and `Escape` are covered by browser regression tests.
- Unidentified items cannot enter the loadout through mouse or keyboard shortcuts.
- Returned loadout items are already known and do not require identification again.
- Item search cancellation never deletes or mutates loot.
