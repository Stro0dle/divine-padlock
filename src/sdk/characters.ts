export function nickname(character: Character): string {
    return CharacterNickname(character);
}

export function findCharacter(memberNumber: number | undefined | null): Character | undefined {
    if (typeof memberNumber !== "number") return undefined;
    if (Player?.MemberNumber === memberNumber) return Player;
    return ChatRoomCharacter?.find((character) => character.MemberNumber === memberNumber);
}

function awayName(member: number, wearer: Character): string | undefined {
    if (wearer.MemberNumber === member) return nickname(wearer);
    const partners = [wearer.Ownership, ...(wearer.Lovership ?? [])];
    return partners.find((partner) => partner?.MemberNumber === member)?.Name ?? Player.FriendNames?.get(member);
}

export function knownName(member: number, keptName?: string, wearer: Character = Player): string | undefined {
    const character = findCharacter(member);
    return character ? nickname(character) : keptName || awayName(member, wearer);
}

export function memberName(member: number, keptName?: string): string {
    return knownName(member, keptName) ?? `#${member}`;
}

export function findRoomCharacter(query: string): Character | undefined {
    const lower = query.trim().toLowerCase();
    if (!lower) return undefined;
    const matches = (c: Character) =>
        String(c.MemberNumber) === lower || c.Name?.toLowerCase() === lower || nickname(c).toLowerCase() === lower;
    if (matches(Player)) return Player;
    return (ChatRoomCharacter ?? []).find((c) => !c.IsPlayer() && matches(c));
}

export function itemDisplayName(item: Item | null | undefined): string {
    return item?.Craft?.Name || item?.Asset?.Description || "item";
}

export function assetDisplayName(group: string | undefined, name: string, family: IAssetFamily = "Female3DCG"): string {
    if (!group) return name;
    try {
        return AssetGet(family, group as AssetGroupName, name)?.Description || name;
    } catch {
        return name;
    }
}
