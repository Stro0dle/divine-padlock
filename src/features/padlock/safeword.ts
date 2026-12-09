/**
 * Strict mode: the safeword frees nothing. BC's safeword runs untouched (Revert or Release, leaving
 * the room included); right after, everything the player wore (restraints, locks, clothes, pose)
 * is put back as it was just before.
 */
import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage } from "@/storage";
import { hookOptional, HookPriority } from "@/utils/hooks";
import { runInternal } from "./guards";
import { logPadlockEvent } from "./eventLog";

interface WornState {
    appearance: Item[]
    pose: Partial<Record<AssetPoseCategory, AssetPoseName>>
}

const copy = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

function wornState(): WornState {
    return {
        // Assets stay shared references; everything that can change is copied.
        appearance: Player.Appearance.map((item) => ({
            ...item,
            Color: copy(item.Color),
            Craft: copy(item.Craft),
            Property: copy(item.Property)
        })),
        pose: { ...(Player.ActivePoseMapping ?? {}) }
    };
}

function putBack(state: WornState): void {
    runInternal(() => {
        Player.Appearance = state.appearance;
        Player.ActivePoseMapping = state.pose;
        CharacterRefresh(Player);
        if (CurrentScreen === "ChatRoom" && ServerPlayerIsInChatRoom()) ChatRoomCharacterUpdate(Player);
        else ServerPlayerAppearanceSync();
    });
    logPadlockEvent({ kind: "safeword_undone" });
    toasts.warning({ message: t("strict.safeword_undone"), duration: 8000 });
}

export function registerStrictSafeword(): void {
    for (const fn of ["ChatRoomSafewordRevert", "ChatRoomSafewordRelease"]) {
        hookOptional(fn, HookPriority.OBSERVE, (args, next) => {
            if (modStorage.padlock.strict !== true) return next(args);
            const before = wornState();
            try {
                return next(args);
            } finally {
                // Let the safeword finish (leaving the room, screen change) before dressing back,
                // and dress back even if it failed halfway.
                setTimeout(() => putBack(before), 500);
            }
        });
    }
}
