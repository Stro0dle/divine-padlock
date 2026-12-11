/** Separate module to avoid import cycles with the padlock feature. */
export const remoteControlState = {
    /** Editing a remote character's appearance. */
    interacting: false,
    /** The remote character being edited. */
    target: null as Character | null,
    /** Its appearance when opened, to send nothing when unchanged. */
    opened: [] as AppearanceBundle,
    /** Restraints menu rather than wardrobe. */
    restraints: false,
    /** Request in flight; prevents double submits. */
    sendingUpdate: false,
    /** The wearer's mod takes padlock changes with the outfit (older versions ignore them). */
    padlockChanges: false,
    /** It also takes syncs and answers log requests. */
    padlockSync: false,
    /** Group whose padlock settings are open, to come back to it. */
    inspecting: null as AssetGroupItemName | null
};

/** The item menu on the remote character, at `group`. */
export function openRemoteItems(character: Character, group: AssetGroupItemName = "ItemArms"): void {
    ChatRoomFocusCharacter(character as OnlineCharacter);
    DialogChangeMode("items");
    DialogChangeFocusToGroup(character, group);
    // Built while loading, before the opacity reset applied.
    CharacterAppearanceBuildCanvas(character);
}
