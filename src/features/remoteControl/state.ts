/** Shared remote-control state (kept separate to avoid import cycles with the padlock feature). */
export const remoteControlState = {
    /** The player is currently editing a remote character's appearance. */
    interacting: false,
    /** A `remoteControlUpdate` request is in flight (prevents double submits). */
    sendingUpdate: false
};
