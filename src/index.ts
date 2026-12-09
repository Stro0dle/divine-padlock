/**
 * Divine Lockpadlock — entry point.
 */
import { MOD_KEY, MOD_NAME, MOD_REPOSITORY_URL, MOD_VERSION } from "@/config";
import { announceUpdateIfNeeded } from "@/changelog";
import { loadPadlockFeature } from "@/features/padlock";
import { loadRemoteControl } from "@/features/remoteControl";
import { loadRescueDialog } from "@/features/rescue";
import { t } from "@/i18n";
import { bootstrap } from "@/sdk/bootstrap";
import { logger } from "@/sdk/log";
import { toasts } from "@/sdk/ui/toasts";
import { loadStorage } from "@/storage";
import { registerSettingsMenu } from "@/ui/settingsMenu";
import { setModalTheme } from "@/sdk/ui/modal";
import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { faFeatherPointed } from "@fortawesome/free-solid-svg-icons";

function initialize(): void {
    loadStorage();
    setModalTheme({ mark: PADLOCK_IMAGE, primaryIcon: faFeatherPointed });
    registerSettingsMenu();
    loadRescueDialog();
    loadRemoteControl();
    loadPadlockFeature().catch((error) => logger.error("Failed to load the Divine Lockpadlock:", error));

    logger.log(`Ready! ${MOD_VERSION}`);
    toasts.success({ title: t("toasts.mod_loaded", { name: MOD_NAME }), message: MOD_VERSION, duration: 4000 });
    announceUpdateIfNeeded();
}

bootstrap({
    name: MOD_NAME,
    key: MOD_KEY,
    version: MOD_VERSION,
    repository: MOD_REPOSITORY_URL ?? undefined,
    fontFamily: CommonGetFontName(),
    onReady: initialize
});
