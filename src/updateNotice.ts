import { MOD_NAME, MOD_VERSION } from "@/config";
import { t } from "@/i18n";
import { modStorage, saveStorage, saveWasUnreadable } from "@/storage";
import { showChangelog } from "@/ui/components/changelogWindow";
import { sendLocal } from "@/sdk/messaging";

function postWhenChatReady(text: string, onClick?: () => void): void {
    const timer = setInterval(() => {
        if (!document.getElementById("InputChat")) return;
        clearInterval(timer);
        const notice = document.createElement("p");
        notice.style.margin = "0";
        notice.textContent = text;
        if (onClick) {
            notice.style.cursor = "pointer";
            notice.onclick = onClick;
        }
        sendLocal(notice);
    }, 1000);
}

export function announceSaveResetIfNeeded(): void {
    if (saveWasUnreadable()) postWhenChatReady(t("changelog.save_reset", { name: MOD_NAME }));
}

export function announceUpdateIfNeeded(): void {
    if (modStorage.version === MOD_VERSION) return;
    const previous = modStorage.version;
    modStorage.version = MOD_VERSION;
    saveStorage();
    if (!previous) return;
    postWhenChatReady(t("changelog.updated", { name: MOD_NAME, version: MOD_VERSION }), showChangelog);
}
