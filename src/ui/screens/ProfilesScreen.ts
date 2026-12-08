import { createElement, Save } from "lucide";
import { t } from "@/i18n";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { Screen } from "@/sdk/ui/screen";
import { modStorage, saveStorage } from "@/storage";
import { PadlockEditorScreen } from "./PadlockEditorScreen";

export class ProfilesScreen extends Screen {
    public static icon(): SVGElement {
        return createElement(Save);
    }

    public get title(): string {
        return t("settings.profiles.name");
    }

    protected override onLoad(): void {
        const profiles = modStorage.padlock.profiles ?? [];
        if (profiles.length === 0) {
            this.text({ text: t("settings.profiles.profiles_empty"), width: 900, fontSize: 5, center: true, align: "center" });
            return;
        }

        const list = this.container({
            x: 200, y: 220, width: 600, height: 600, scroll: "y",
            style: { display: "flex", flexDirection: "column", rowGap: "0.5em" }
        });
        for (const profile of profiles) {
            const row = this.container({ parent: list, style: { display: "flex", alignItems: "center", columnGap: "0.5em" } });
            this.button({
                text: profile.name, parent: row, width: 500, height: 80, padding: 1,
                onClick: () => this.open(new PadlockEditorScreen({ mode: "profile", profile }))
            });
            this.button({
                icon: "Icons/Trash.png", parent: row, width: 80, height: 80,
                tooltip: { text: t("common.delete"), side: "right" },
                onClick: async () => {
                    if (!(await confirmDialog(t("dialogs.confirm_config_deleting")))) return;
                    modStorage.padlock.profiles = (modStorage.padlock.profiles ?? []).filter((p) => p !== profile);
                    saveStorage();
                    row.remove();
                    if (modStorage.padlock.profiles.length === 0) this.exit();
                }
            });
        }
    }

    protected override onExit(): void {
        saveStorage();
    }
}
