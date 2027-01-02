export const slotNames = (groups: readonly AssetGroupItemName[]): string =>
    groups.map((group) => AssetGroupGet(Player.AssetFamily, group)?.Description ?? group).join(", ") || "—";
