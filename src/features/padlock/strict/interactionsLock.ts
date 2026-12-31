import { setAllowedInteractions } from "@/features/allowedInteractions";
import { t } from "@/i18n";
import { hookOptional, HookPriority } from "@/sdk/hooks";
import { pulse } from "@/sdk/pulse";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";
import { playerSettingsLocked } from "./ownerSettings";

function rememberLevel(level: AllowedInteractions | undefined): void {
    if (modStorage.padlock.lockedInteractions === level) return;
    if (level === undefined) delete modStorage.padlock.lockedInteractions;
    else modStorage.padlock.lockedInteractions = level;
    saveStorage();
}

export function keepLockedInteractions(): void {
    if (!playerSettingsLocked()) return rememberLevel(undefined);
    const { lockedInteractions, settingsLockedBy, settingsLockedByName } = modStorage.padlock;
    if (lockedInteractions === undefined) return rememberLevel(Player.AllowedInteractions);
    if (Player.AllowedInteractions === lockedInteractions) return;
    setAllowedInteractions(lockedInteractions);
    toasts.error({ message: t("owner_settings.wearer_locked", { name: settingsLockedByName ?? `#${settingsLockedBy}` }), duration: 5000 });
}

export function registerInteractionsLock(): void {
    hookOptional("ChatRoomSafewordRevert", HookPriority.OBSERVE, (args, next) => {
        const before = Player.AllowedInteractions;
        next(args);
        if (Player.AllowedInteractions !== before && playerSettingsLocked()) rememberLevel(Player.AllowedInteractions);
    });
    pulse(keepLockedInteractions, 1_000);
}
