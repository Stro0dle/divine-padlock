import { storageOf } from "@/storage";
import { createScopeFlag } from "@/sdk/hooks";
import { scheduleRestore } from "../enforcement/enforcement";
import { announce, repeated } from "../announce";
import { logPadlockEvent } from "../eventLog";
import { penalizeCheatAttempt } from "../enforcement/penalty";
import { notifyBypassAttempt } from "../guards";
import { getPadlockSettings, hasKeyToPadlock, playerCheatsBlocked } from "../registry";
import { toasts } from "@/sdk/ui/toasts";
import { t } from "@/i18n";
import { nickname } from "@/sdk/characters";

export type Group = AssetGroupItemName;
export type BundleEntry = { Group?: string; Name?: string; Property?: ItemPropertiesMinimized };

export function protectedGroups(target: Character): Group[] {
    const storage = storageOf(target);
    if (!storage?.padlock.enabled) return [];
    return Object.keys(storage.padlock.locks ?? {}) as Group[];
}

export function isGroupProtected(group: Group | string | null | undefined, target: Character | null | undefined): boolean {
    if (!group || !target) return false;
    if (!protectedGroups(target).includes(group as Group)) return false;
    if (!getPadlockSettings(target, group as Group)?.preventCheatButtons) return false;
    return !hasKeyToPadlock(group as Group, Player, target);
}

export function hasProtectedPadlock(target: Character | null | undefined): boolean {
    if (!target) return false;
    return protectedGroups(target).some((group) => isGroupProtected(group, target));
}

function strippedGroups(target: Character, findItem: (group: Group) => { name?: string; locked: boolean } | null): boolean {
    for (const group of protectedGroups(target)) {
        if (!isGroupProtected(group, target)) continue;
        const settings = getPadlockSettings(target, group);
        if (!settings) continue;
        const item = findItem(group);
        if (!item || item.name !== settings.item.name || !item.locked) return true;
    }
    return false;
}

export function stripsProtectedLockInAppearance(target: Character): boolean {
    return strippedGroups(target, (group) => {
        const item = InventoryGet(target, group);
        return item ? { name: item.Asset?.Name, locked: !!item.Property?.LockedBy } : null;
    });
}

export function stripsProtectedLockInBundle(target: Character, bundle: readonly BundleEntry[]): boolean {
    return strippedGroups(target, (group) => {
        const entry = bundle.find((e) => e?.Group === group);
        return entry ? { name: entry.Name, locked: !!entry.Property?.LockedBy } : null;
    });
}

// Portal remotes and room games run what someone else did on our side.
export const roomAction = createScopeFlag();

export function block(label: string, target: Character, penalize = true): void {
    if (!roomAction.active) notifyBypassAttempt(label, target);
    if (!target.IsPlayer()) return;
    scheduleRestore();
    if (penalize && !roomAction.active) penalizeCheatAttempt();
}

export function characterFromUpdatePacket(payload: Record<string, unknown>): Character | null {
    if (typeof payload.ID !== "string" || payload.ID === "") return null;
    if (payload.ID === Player.CharacterID) return Player;
    return ChatRoomCharacter?.find((c) => c.CharacterID === payload.ID) ?? null;
}

export const ownerRuleMessage = createScopeFlag();
export const bcExit = createScopeFlag();

export function consoleCheat(command: string): void {
    announce(`cheat:${command}`, (times) => t("room.cheat", { name: nickname(Player), command }) + repeated(times));
    logPadlockEvent({ kind: "bypass_blocked", detail: command });
    penalizeCheatAttempt();
    ChatRoomSendLocal(t("anti_cheat.command_blocked", { command }), 10_000);
}

export function refuseForPadlock(): void {
    toasts.error({ message: t("anti_cheat.padlock_keeps"), duration: 5000 });
}

export function removesOwnerCollar(target: Character, items: (Item | string | undefined)[]): boolean {
    if (!target.IsPlayer() || ownerRuleMessage.active || !Player.IsOwned() || !playerCheatsBlocked()) return false;
    return items.some((entry) => {
        const item = typeof entry === "string" ? InventoryGet(target, entry as AssetGroupName) : entry;
        return !!item?.Asset?.OwnerOnly;
    });
}

export type Difficulty = { Level: DifficultyLevel; LastChange?: number };
let keptDifficulty: Difficulty | null = null;

export function lowersDifficulty(level: unknown): boolean {
    return typeof level === "number" && !!keptDifficulty && level < keptDifficulty.Level && playerCheatsBlocked();
}

export function restoreDifficulty(): void {
    if (keptDifficulty) Player.Difficulty = { ...keptDifficulty };
}

export function keepDifficulty(): void {
    if (keptDifficulty && Player.GetDifficulty() < keptDifficulty.Level && playerCheatsBlocked()) {
        restoreDifficulty();
        consoleCheat("Player.Difficulty");
        return;
    }
    const current = Player.Difficulty;
    keptDifficulty = typeof current?.Level === "number" ? { Level: current.Level, LastChange: current.LastChange } : null;
}

export function fakeCollarRelease(data: unknown): boolean {
    return (data as { Content?: unknown } | null)?.Content === "PlayerOwnerCollarRelease" && !ownerRuleMessage.active && playerCheatsBlocked();
}
