import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage } from "@/storage";
import { hookOptional, HookPriority } from "@/sdk/hooks";
import { runInternal } from "../guards";
import { logPadlockEvent } from "../eventLog";
import { putWornBack, wornState, type WornState } from "../worn";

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
                setTimeout(() => putBack(before), 500);
            }
        });
    }
}
