/** Character and item lookups. */

/** Display name of a character (nickname when set). */
export function nickname(character: Character): string {
    return CharacterNickname(character);
}

/** The player or a character of the current room, by member number. */
export function findCharacter(memberNumber: number | undefined | null): Character | undefined {
    if (typeof memberNumber !== "number") return undefined;
    if (Player?.MemberNumber === memberNumber) return Player;
    return ChatRoomCharacter?.find((character) => character.MemberNumber === memberNumber);
}

/** Name shown for a worn item: its crafted name when it has one. */
export function itemDisplayName(item: Item | null | undefined): string {
    return item?.Craft?.Name || item?.Asset?.Description || "item";
}
