/**
 * Storage schema of the mod. Everything here is plain data (JSON-serialisable).
 */
import type { BaseLock, KeyHolderRole, PutRole, RemoteRole } from "./roles";
import type { AttemptState, CombinationType, PublicCombination, StoredCombination } from "./combination";
import type { PadlockEvent } from "./eventLog";
import type { LedgerState } from "./ledger";
import type { StrictState } from "./strict";

/** Snapshot of the item a padlock protects, used to restore it when tampered with. */
export interface SavedItem {
    name: string
    color?: Item["Color"]
    craft?: CraftingItem | CraftingPartialItem
    property?: ItemPropertiesMinimized
}

/** Padlock options that can be edited, synced between padlocks and saved as profiles. */
export interface PadlockConfig {
    baseLock?: BaseLock
    minimumRole?: KeyHolderRole
    memberNumbers?: number[]
    note?: string
    preventCheatCommands?: boolean
    preventCheatButtons?: boolean
    /** The wearer cannot see this padlock's settings (they never can while blind). */
    opaque?: boolean
    /** ISO date string. */
    unlockTime?: string
    /** The wearer does not see when the timer ends. */
    hideTimer?: boolean
    /** Only whoever applied the padlock has a key, and the combination no longer opens it. */
    soleKey?: boolean
    /** Minutes added to the timer each time the wearer tries to cheat (absent: off). */
    penaltyMinutes?: number
    /** Full data in the wearer's own storage, only `{ type }` in what other players receive. */
    combination?: StoredCombination | PublicCombination
}

/** A padlock worn on one item group. */
export interface PadlockEntry extends PadlockConfig {
    item: SavedItem
    /** Member number of whoever applied the padlock. */
    owner: number
    /** Time (ms) it was put on; starts the setup window of a padlock the wearer put on themselves. */
    placedAt?: number
}

/** A configuration shared by several padlocks (see "Syncing" tab). */
export interface SyncedConfig extends PadlockConfig {
    groupNames: AssetGroupItemName[]
}

/** A reusable padlock configuration. Combinations are stored in plain text on purpose (local only). */
export interface PadlockProfile extends Omit<PadlockConfig, "combination"> {
    name: string
    combination?: {
        type: CombinationType
        value: string
    }
}

export interface ModStorage {
    version: string
    /**
     * Strict mode (see `core/strict.ts` for who may turn it on and off): cheat protections
     * always on, passwords only.
     */
    padlock: StrictState & {
        /** Forced on while padlocks are worn (see storage `withDefaults`). */
        enabled?: boolean
        putMinimumRole?: PutRole
        profiles?: PadlockProfile[]
        synced?: SyncedConfig[]
        locks?: Partial<Record<AssetGroupItemName, PadlockEntry>>
        /** Wrong combination attempts per sender (wearer only, never shared). */
        attempts?: AttemptState
        /** Event log, sent on request to keyholders (never in the room snapshot). */
        log?: PadlockEvent[]
    }
    /** Padlocks the player holds the key to on other players (local only). */
    ledger?: LedgerState
    remoteControl: {
        enabled?: boolean
        notifyOthers?: boolean
        connectMinimumRole?: RemoteRole
    }
    misc: {
        showRoomIndicator?: boolean
        /** Language chosen in the mod's settings (absent: follow Bondage Club's language). */
        language?: string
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

/** Effective settings of one padlock (its own entry merged with its synced config, if any). */
export type PadlockSettings = PadlockEntry;
