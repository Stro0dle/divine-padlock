/** Storage schema. Plain JSON data only. */
import type { BaseLock, KeyHolderRole, PutRole, RemoteRole } from "./roles";
import type { AttemptState, CombinationType, PublicCombination, StoredCombination } from "./combination";
import type { PadlockEvent } from "./eventLog";
import type { LedgerState } from "./ledger";
import type { StrictState } from "./strict";
import type { CollarLockState } from "./collarLock";
import type { SettingsLockState } from "./ownerSettings";
import type { BlockedBy } from "./antiDeaf";

/** Restored when the protected item is tampered with. */
export interface SavedItem {
    name: string
    color?: Item["Color"]
    craft?: CraftingItem | CraftingPartialItem
    property?: ItemPropertiesMinimized
}

/** Editable options, shared by synced configs and profiles. */
export interface PadlockConfig {
    baseLock?: BaseLock
    minimumRole?: KeyHolderRole
    memberNumbers?: number[]
    note?: string
    preventCheatCommands?: boolean
    preventCheatButtons?: boolean
    opaque?: boolean
    /** ISO date string. */
    unlockTime?: string
    hideTimer?: boolean
    lockOutfit?: boolean
    onlineTimer?: boolean
    /** Item removed when the timer ends. */
    removeOnTimer?: boolean
    /** Only the applier has a key; the combination no longer opens it. */
    soleKey?: boolean
    /** Added to the timer per cheat attempt; absent means off. */
    penaltyMinutes?: number
    /** Full data in the wearer's storage; others only receive `{ type }`. */
    combination?: StoredCombination | PublicCombination
}

export interface PadlockEntry extends PadlockConfig {
    item: SavedItem
    /** Member number of the applier. */
    owner: number
    /** Ms timestamp; starts the setup window of a self-applied padlock. */
    placedAt?: number
}

export interface SyncedConfig extends PadlockConfig {
    groupNames: AssetGroupItemName[]
}

/** Combination kept in plain text on purpose (local only). */
export interface PadlockProfile extends Omit<PadlockConfig, "combination"> {
    name: string
    combination?: {
        type: CombinationType
        value: string
    }
}

export interface ModStorage {
    version: string
    padlock: StrictState & CollarLockState & SettingsLockState & {
        /** Forced on while padlocks are worn. */
        enabled?: boolean
        putMinimumRole?: PutRole
        /** Anti garble refused while gagged under a d-lock. */
        antiGarbleOff?: boolean
        /** Who may change `antiGarbleOff`; below owner, with the wearer's consent. */
        antiGarbleRole?: PutRole
        /** Anti deafen refused while deafened under a d-lock. */
        antiDeafOff?: boolean
        /** Who may change `antiDeafOff`; below owner, with the wearer's consent. */
        antiDeafRole?: PutRole
        /** BCX global settings greyed while d-locked. */
        bcxOff?: boolean
        /** Who may change `bcxOff`; below owner, with the wearer's consent. */
        bcxRole?: PutRole
        /** Turned on by someone else: the wearer can't lift it. */
        blockedBy?: BlockedBy
        profiles?: PadlockProfile[]
        synced?: SyncedConfig[]
        locks?: Partial<Record<AssetGroupItemName, PadlockEntry>>
        /** Never shared. */
        attempts?: AttemptState
        /** Sent to keyholders on request, never in the room snapshot. */
        log?: PadlockEvent[]
        lastSeen?: number
        /** Locked outfit, put back at login. Not shared. */
        outfit?: ItemBundle[]
        /** As the owner: subs whose collar lock is with the player. Not shared. */
        collarLockedSubs?: number[]
    }
    /** Keys the player holds on others (local only). */
    ledger?: LedgerState
    remoteControl: {
        enabled?: boolean
        notifyOthers?: boolean
        connectMinimumRole?: RemoteRole
        memberNumbers?: number[]
        /** The owner's lock on `enabled`. */
        lockedBy?: number
        lockedByName?: string
    }
    misc: {
        showRoomIndicator?: boolean
        /** Absent: follow Bondage Club's language. */
        language?: string
        /** Last period each telemetry counter was sent for. */
        counted?: Record<string, string>
    }
}

export function createDefaultStorage(version: string): ModStorage {
    return {
        version,
        padlock: {},
        remoteControl: {},
        misc: {}
    };
}

/** Entry merged with its synced config, if any. */
export type PadlockSettings = PadlockEntry;
