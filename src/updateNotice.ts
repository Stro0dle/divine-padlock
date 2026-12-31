import { LATEST_VERSION_URL, MOD_NAME, MOD_VERSION } from "@/config";
import { t } from "@/i18n";
import { modStorage, saveStorage, saveWasUnreadable } from "@/storage";
import { showChangelog } from "@/ui/components/changelogWindow";
import { sendLocal } from "@/sdk/messaging";

const CHECK_EVERY_MS = 30 * 60_000;

let newVersion: string | null = null;

export function availableVersion(): string | null {
    return newVersion;
}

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

function isNewer(version: string, than: string): boolean {
    const [left, right] = [version, than].map((text) => text.split("-")[0].split(".").map(Number));
    const index = left.findIndex((part, i) => part !== right[i]);
    return index >= 0 && left[index] > right[index];
}

async function publishedVersion(): Promise<string | null> {
    try {
        const response = await fetch(LATEST_VERSION_URL, { cache: "no-store", credentials: "omit" });
        const { version } = await response.json();
        return typeof version === "string" && /^\d+\.\d+\.\d+(-dev)?$/.test(version) ? version : null;
    } catch {
        return null;
    }
}

async function checkNewVersion(): Promise<void> {
    const version = await publishedVersion();
    if (!version || !isNewer(version, newVersion ?? MOD_VERSION)) return;
    newVersion = version;
    postWhenChatReady(t("changelog.available", { name: MOD_NAME, version }));
}

export function watchForNewVersion(): void {
    setInterval(() => void checkNewVersion(), CHECK_EVERY_MS);
}
