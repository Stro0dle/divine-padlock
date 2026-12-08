import { createElement, Bug, Code2, GitPullRequest, PenSquare } from "lucide";
import { MOD_NAME, MOD_REPOSITORY_URL, MOD_VERSION } from "@/config";
import { showChangelog } from "@/changelog";
import { t } from "@/i18n";
import { closeModal } from "@/sdk/ui/modal";
import { closeScreens, Screen } from "@/sdk/ui/screen";
import { modStorage, saveStorage } from "@/storage";
import { PadlockSettingsScreen } from "./PadlockSettingsScreen";
import { ProfilesScreen } from "./ProfilesScreen";
import { RemoteControlScreen } from "./RemoteControlScreen";

const SIDE_BUTTON = { x: 80, width: 90, height: 90, anchor: "bottom-right" as const };

export class MainScreen extends Screen {
    public get title(): string {
        return MOD_NAME;
    }

    protected override onLoad(): void {
        const entries = [
            { text: t("common.padlock"), icon: PadlockSettingsScreen.icon, open: () => new PadlockSettingsScreen() },
            { text: t("settings.profiles.name"), icon: ProfilesScreen.icon, open: () => new ProfilesScreen() },
            { text: t("settings.remote_control.name"), icon: RemoteControlScreen.icon, open: () => new RemoteControlScreen() }
        ];
        entries.forEach((entry, index) => {
            this.button({
                text: entry.text,
                icon: entry.icon(),
                x: 220, y: 240 + index * 110, width: 700, height: 90, padding: 2,
                style: { fontWeight: "bold" },
                onClick: () => this.open(entry.open())
            });
        });

        this.checkbox({
            label: t("settings.main.show_room_indicator"),
            x: 220, y: 595, width: 760,
            checked: modStorage.misc.showRoomIndicator ?? true,
            onChange: (checked) => {
                modStorage.misc.showRoomIndicator = checked;
            }
        });

        this.card({
            label: t("common.version"),
            value: MOD_VERSION,
            icon: createElement(GitPullRequest),
            anchor: "bottom-right", x: 80, y: 65, width: 220,
            typewriter: true
        });

        let y = 200;
        if (MOD_REPOSITORY_URL) {
            this.button({
                ...SIDE_BUTTON, y,
                icon: createElement(Bug),
                tooltip: { text: t("tooltips.report_bug_or_suggest_feature"), side: "left" },
                href: `${MOD_REPOSITORY_URL}/issues`
            });
            y += 100;
            this.button({
                ...SIDE_BUTTON, y,
                icon: createElement(Code2),
                tooltip: { text: t("tooltips.view_source_code_on_github"), side: "left" },
                href: MOD_REPOSITORY_URL
            });
            y += 100;
        }
        this.button({
            ...SIDE_BUTTON, y,
            icon: createElement(PenSquare),
            variant: "filled",
            tooltip: { text: t("tooltips.view_changelog"), side: "left" },
            onClick: showChangelog
        });
    }

    /** Leaves the mod settings entirely, back to BC's extension list. */
    public override exit(): void {
        closeModal();
        saveStorage();
        closeScreens();
        void PreferenceSubscreenExtensionsClear();
    }
}
