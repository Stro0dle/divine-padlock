export function nickname(character: Character): string {
    return CharacterNickname(character);
}

/** Player or a character of the current room. */
export function findCharacter(memberNumber: number | undefined | null): Character | undefined {
    if (typeof memberNumber !== "number") return undefined;
    if (Player?.MemberNumber === memberNumber) return Player;
    return ChatRoomCharacter?.find((character) => character.MemberNumber === memberNumber);
}

/** By member number, name or nickname; the player wins a tie. */
export function findRoomCharacter(query: string): Character | undefined {
    const lower = query.trim().toLowerCase();
    if (!lower) return undefined;
    const matches = (c: Character) =>
        String(c.MemberNumber) === lower || c.Name?.toLowerCase() === lower || nickname(c).toLowerCase() === lower;
    if (matches(Player)) return Player;
    return (ChatRoomCharacter ?? []).find((c) => !c.IsPlayer() && matches(c));
}

/** Crafted name first. */
export function itemDisplayName(item: Item | null | undefined): string {
    return item?.Craft?.Name || item?.Asset?.Description || "item";
}

/** "ShinyArmbinder" -> "Shiny Armbinder". */
export function assetDisplayName(group: string | undefined, name: string, family: IAssetFamily = "Female3DCG"): string {
    if (!group) return name;
    try {
        return AssetGet(family, group as AssetGroupName, name)?.Description || name;
    } catch {
        return name;
    }
}
