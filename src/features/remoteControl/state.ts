/** Separate module to avoid import cycles with the padlock feature. */
export const remoteControlState = {
    /** Editing a remote character's appearance. */
    interacting: false,
    /** Request in flight; prevents double submits. */
    sendingUpdate: false
};
