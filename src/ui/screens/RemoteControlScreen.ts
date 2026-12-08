import { createElement, Radio } from "lucide";
import { REMOTE_ROLES, RemoteRole } from "@/core/roles";
import { t } from "@/i18n";
import { Screen } from "@/sdk/ui/screen";
import { modStorage } from "@/storage";
import { roleLabel } from "../labels";

export class RemoteControlScreen extends Screen {
    public static icon(): SVGElement {
        return createElement(Radio);
    }

    public get title(): string {
        return t("settings.remote_control.name");
    }

    protected override onLoad(): void {
        this.checkbox({
            label: t("settings.enabled"),
            x: 100, y: 300,
            checked: !!modStorage.remoteControl.enabled,
            onChange: (checked) => {
                modStorage.remoteControl.enabled = checked;
            }
        });
        this.checkbox({
            label: t("settings.remote_control.notify_others"),
            x: 100, y: 400,
            checked: modStorage.remoteControl.notifyOthers ?? true,
            onChange: (checked) => {
                modStorage.remoteControl.notifyOthers = checked;
            }
        });

        this.text({
            text: t("settings.remote_control.minimum_role_to_connect_remotely"),
            x: 100, y: 520, width: 750, height: 50, align: "center"
        });
        const current = modStorage.remoteControl.connectMinimumRole ?? RemoteRole.FRIEND;
        this.stepper({
            x: 100, y: 585, width: 750, height: 80,
            index: Math.max(0, REMOTE_ROLES.indexOf(current)),
            items: REMOTE_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            onChange: (value) => {
                modStorage.remoteControl.connectMinimumRole = value;
            }
        });

        this.text({ text: t("settings.remote_control.description"), x: 925, y: 250, width: 800, panel: true, padding: 2 });
    }
}
