import { LIMITS } from "@/config";
import { isCombinationType } from "./combination";
import { isPenaltyMinutes } from "./timerRules";
import { isBaseLock, isKeyHolderRole, isPutRole, isRemoteRole, KeyHolderRole } from "./roles";
import { sanitizeMemberNumbers, sanitizeNote } from "./updates";

type Dict = Record<string, unknown>;

export const isRecord = (value: unknown): value is Dict => typeof value === "object" && value !== null && !Array.isArray(value);
const isGroupName = (value: unknown): value is string => typeof value === "string" && /^Item\w{1,40}$/.test(value);

const TIGHT_FLAGS = ["preventCheatCommands", "preventCheatButtons", "soleKey", "lockOutfit", "onlineTimer"] as const;
const PLAIN_FLAGS = ["opaque", "hideTimer", "removeOnTimer"] as const;

function repairCombination(raw: unknown): Dict | undefined {
    if (!isRecord(raw) || !isCombinationType(raw.type)) return undefined;
    const combination: Dict = { ...raw };
    for (const key of ["hash", "salt", "value"]) if (key in combination && typeof combination[key] !== "string") delete combination[key];
    if ("iterations" in combination && !(Number.isSafeInteger(combination.iterations) && (combination.iterations as number) > 0)) delete combination.iterations;
    return combination;
}

function repairConfig(config: Dict): void {
    if ("baseLock" in config && !isBaseLock(config.baseLock)) delete config.baseLock;
    if ("minimumRole" in config && !isKeyHolderRole(config.minimumRole)) config.minimumRole = KeyHolderRole.OWNER;
    if ("memberNumbers" in config) {
        const members = sanitizeMemberNumbers(config.memberNumbers);
        if (members.length > 0) config.memberNumbers = members;
        else delete config.memberNumbers;
    }
    if ("note" in config) {
        if (typeof config.note === "string") config.note = sanitizeNote(config.note);
        else delete config.note;
    }
    if ("unlockTime" in config && !(typeof config.unlockTime === "string" && config.unlockTime.length <= 40)) delete config.unlockTime;
    if ("penaltyMinutes" in config && !isPenaltyMinutes(config.penaltyMinutes)) delete config.penaltyMinutes;
    for (const flag of TIGHT_FLAGS) {
        if (!(flag in config)) continue;
        if (config[flag]) config[flag] = true;
        else delete config[flag];
    }
    for (const flag of PLAIN_FLAGS) if (flag in config && config[flag] !== true) delete config[flag];
    if ("combination" in config) {
        const combination = repairCombination(config.combination);
        if (combination) config.combination = combination;
        else delete config.combination;
    }
}

function repairEntry(raw: unknown): Dict | null {
    if (!isRecord(raw) || !isRecord(raw.item) || typeof raw.item.name !== "string") return null;
    const entry: Dict = { ...raw };
    repairConfig(entry);
    if (!Number.isSafeInteger(entry.owner)) entry.owner = 0;
    if ("placedAt" in entry && !(typeof entry.placedAt === "number" && Number.isFinite(entry.placedAt))) delete entry.placedAt;
    return entry;
}

export function repairLocks(raw: unknown): Dict | undefined {
    if (!isRecord(raw)) return undefined;
    const locks: Dict = {};
    for (const [group, value] of Object.entries(raw)) {
        if (!isGroupName(group)) continue;
        const entry = repairEntry(value);
        if (entry) locks[group] = entry;
    }
    return Object.keys(locks).length > 0 ? locks : undefined;
}

export function repairSynced(raw: unknown): Dict[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const synced: Dict[] = [];
    for (const value of raw.slice(0, LIMITS.groupNamesMax)) {
        if (!isRecord(value) || !Array.isArray(value.groupNames)) continue;
        const groupNames = [...new Set(value.groupNames.filter(isGroupName))].slice(0, LIMITS.groupNamesMax);
        if (groupNames.length === 0) continue;
        const entry: Dict = { ...value, groupNames };
        repairConfig(entry);
        synced.push(entry);
    }
    return synced.length > 0 ? synced : undefined;
}

export function repairProfiles(raw: unknown): Dict[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const profiles: Dict[] = [];
    for (const value of raw.slice(0, LIMITS.profilesMax)) {
        if (!isRecord(value) || typeof value.name !== "string" || value.name === "") continue;
        const profile: Dict = { ...value };
        repairConfig(profile);
        profiles.push(profile);
    }
    return profiles.length > 0 ? profiles : undefined;
}

function setOrDelete(target: Dict, key: string, value: unknown): void {
    if (value === undefined) delete target[key];
    else target[key] = value;
}

export function repairSections(storage: Dict): void {
    for (const key of ["padlock", "remoteControl", "misc"]) if (!isRecord(storage[key])) storage[key] = {};
    const padlock = storage.padlock as Dict;
    if ("locks" in padlock) setOrDelete(padlock, "locks", repairLocks(padlock.locks));
    if ("synced" in padlock) setOrDelete(padlock, "synced", repairSynced(padlock.synced));
    if ("profiles" in padlock) setOrDelete(padlock, "profiles", repairProfiles(padlock.profiles));
    if ("putMinimumRole" in padlock && !isPutRole(padlock.putMinimumRole)) delete padlock.putMinimumRole;
    if ("enabled" in padlock && typeof padlock.enabled !== "boolean") padlock.enabled = true;
    const remote = storage.remoteControl as Dict;
    for (const key of ["enabled", "notifyOthers"]) if (key in remote && typeof remote[key] !== "boolean") delete remote[key];
    if ("connectMinimumRole" in remote && !isRemoteRole(remote.connectMinimumRole)) delete remote.connectMinimumRole;
    if ("memberNumbers" in remote) {
        const members = sanitizeMemberNumbers(remote.memberNumbers);
        setOrDelete(remote, "memberNumbers", members.length > 0 ? members : undefined);
    }
    const misc = storage.misc as Dict;
    if ("language" in misc && typeof misc.language !== "string") delete misc.language;
    if ("showRoomIndicator" in misc && typeof misc.showRoomIndicator !== "boolean") delete misc.showRoomIndicator;
}
