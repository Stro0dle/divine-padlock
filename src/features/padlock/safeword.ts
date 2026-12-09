/** Strict mode: BC's safeword runs untouched, then everything worn and the pose are put back. */
import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage } from "@/storage";
import { hookOptional, HookPriority } from "@/utils/hooks";
import { runInternal } from "./guards";
import { logPadlockEvent } from "./eventLog";
import { putWornBack, wornState, type WornState } from "./worn";

function putBack(state: WornState): void {
    runInternal(() => {
        putWornBack(state);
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
                // Let the safeword finish (room leave, screen change); dress back even if it failed.
                setTimeout(() => putBack(before), 500);
            }
        });
    }
}
