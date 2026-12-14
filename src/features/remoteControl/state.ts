export const remoteControlState = {
    interacting: false,
    target: null as Character | null,
    opened: [] as AppearanceBundle,
    restraints: false,
    sendingUpdate: false,
    padlockChanges: false,
    padlockSync: false,
    inspecting: null as AssetGroupItemName | null
};

export function openRemoteItems(character: Character, group: AssetGroupItemName = "ItemArms"): void {
    ChatRoomFocusCharacter(character as OnlineCharacter);
    DialogChangeMode("items");
    DialogChangeFocusToGroup(character, group);
    CharacterAppearanceBuildCanvas(character);
}
