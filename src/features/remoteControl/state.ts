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
    sendingUpdate: false
};
