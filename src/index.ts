import { MOD_KEY, MOD_NAME, MOD_REPOSITORY_URL, MOD_VERSION } from "@/config";
import { announceSaveResetIfNeeded, announceUpdateIfNeeded, watchForNewVersion } from "@/updateNotice";
import { registerFriendPresence } from "@/features/padlock/integration/wceFriends";
import { loadPadlockFeature } from "@/features/padlock";
import { loadRemoteControl } from "@/features/remoteControl";
import { t } from "@/i18n";
import { bootstrap } from "@/sdk/bootstrap";
import { everyHookWorks } from "@/sdk/hooks";
import { logger, runStep } from "@/sdk/log";
import { toasts } from "@/sdk/ui/toasts";
import { loadStorage } from "@/storage";
import { resendAfterReconnect } from "@/storage/reconnect";
import { registerSettingsMenu } from "@/ui/components/settingsMenu";
import { setModalTheme } from "@/sdk/ui/modal";
import { setUiTexts } from "@/sdk/ui/texts";
import { PADLOCK_IMAGE } from "@/features/padlock/asset";
import { startTelemetry } from "@/features/telemetry";
import { registerCommandHelp } from "@/features/commandHelp";

async function initialize(): Promise<void> {
    let ok = runStep(loadStorage);
    runStep(resendAfterReconnect);
    ok = runStep(registerFriendPresence) && ok;
    runStep(function texts() {
        setUiTexts({
            confirm: () => t("common.confirm"),
            ok: () => t("common.ok"),
            cancel: () => t("common.cancel"),
            back: () => t("common.back")
        });
        setModalTheme({ mark: PADLOCK_IMAGE });
    });
    ok = runStep(registerSettingsMenu) && ok;
    ok = runStep(loadRemoteControl) && ok;
    runStep(registerCommandHelp);

    const padlock = await loadPadlockFeature().catch((error) => {
        logger.error("Failed to load the Divine Padlock:", error);
        return false;
    });
    if (ok && padlock) {
        logger.log(`Ready! ${MOD_VERSION}`);
        toasts.success({ title: t("toasts.mod_loaded", { name: MOD_NAME }), message: MOD_VERSION, duration: 4000 });
    } else {
        toasts.error({ title: t("toasts.mod_failed", { name: MOD_NAME }), message: MOD_VERSION, duration: 10000 });
    }
    if (!everyHookWorks()) toasts.warning({ title: t("toasts.mod_partial", { name: MOD_NAME }), message: MOD_VERSION, duration: 10000 });
    runStep(announceUpdateIfNeeded);
    runStep(announceSaveResetIfNeeded);
    runStep(watchForNewVersion);
    runStep(startTelemetry);
}

bootstrap({
    name: MOD_NAME,
    key: MOD_KEY,
    version: MOD_VERSION,
    repository: MOD_REPOSITORY_URL ?? undefined,
    onReady: initialize
});
