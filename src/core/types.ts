import type { BaseLock, KeyHolderRole, PutRole, RemoteRole } from "./roles";
import type { AttemptState, CombinationType, PublicCombination, StoredCombination } from "./combination";
import type { PadlockEvent } from "./eventLog";
import type { LedgerState } from "./ledger";
import type { StrictState } from "./strict";
import type { CollarLockState } from "./collarLock";
import type { OwnerAbsenceState } from "./ownerAbsence";
import type { SettingsLockState } from "./ownerSettings";
import type { BlockedBy } from "./antiDeaf";
import type { SlotLock } from "./slotLock";
import type { KeyUse } from "./keyUses";

export interface SavedItem {
    name: string
    color?: Item["Color"]
    craft?: CraftingItem | CraftingPartialItem
    property?: ItemPropertiesMinimized
}

export const OPTION_FLAGS = ["opaque", "hideTimer", "onlineTimer", "bothTimers", "removeOnTimer", "soleKey"] as const;
export const PADLOCK_FLAGS = ["preventCheatCommands", "preventCheatButtons", ...OPTION_FLAGS] as const;

export interface PadlockConfig {
    baseLock?: BaseLock
    minimumRole?: KeyHolderRole
    memberNumbers?: number[]
    note?: string
    preventCheatCommands?: boolean
    preventCheatButtons?: boolean
    opaque?: boolean
    unlockTime?: string
    hideTimer?: boolean
    onlineTimer?: boolean
    realTime?: string
    bothTimers?: boolean
    removeOnTimer?: boolean
    soleKey?: boolean
    penaltyMinutes?: number
    combination?: StoredCombination | PublicCombination
}

export interface PadlockEntry extends PadlockConfig {
    item: SavedItem
    owner: number
    placedAt?: number
}

export interface SyncedConfig extends PadlockConfig {
    groupNames: AssetGroupItemName[]
}

export interface PadlockProfile extends Omit<PadlockConfig, "combination"> {
    name: string
    combination?: {
        type: CombinationType
        value: string
    }
}

export interface ModStorage {
    version: string
    padlock: StrictState & CollarLockState & SettingsLockState & OwnerAbsenceState & {
        enabled?: boolean
        putMinimumRole?: PutRole
        hideFriends?: boolean
        hideFriendsRole?: PutRole
        visibleFriends?: number[]
        antiGarbleOff?: boolean
        antiGarbleRole?: PutRole
        antiDeafOff?: boolean
        deafOocOff?: boolean
        antiDeafRole?: PutRole
        bcxOff?: boolean
        bcxRole?: PutRole
        itemRemovalOff?: boolean
        clothChangesOff?: boolean
        clothesRole?: PutRole
        changesRole?: PutRole
        slotLock?: SlotLock
        slotsRole?: PutRole
        slotsMembers?: number[]
        interactionsLocked?: boolean
        interactionsRole?: PutRole
        lockedInteractions?: AllowedInteractions
        blockedBy?: BlockedBy
        profiles?: PadlockProfile[]
        synced?: SyncedConfig[]
        locks?: Partial<Record<AssetGroupItemName, PadlockEntry>>
        attempts?: AttemptState
        log?: PadlockEvent[]
        lastSeen?: number
        outfit?: ItemBundle[]
        collarLockedSubs?: number[]
        eraseAt?: number
    }
    ledger?: LedgerState
    keyUses?: KeyUse[]
    remoteControl: {
        enabled?: boolean
        notifyOthers?: boolean
        connectMinimumRole?: RemoteRole
        memberNumbers?: number[]
        lockedBy?: number
        lockedByName?: string
    }
    misc: {
        showRoomIndicator?: boolean
        language?: string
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

export type PadlockSettings = PadlockEntry;
