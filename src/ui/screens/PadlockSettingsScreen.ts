import { createElement, LockKeyhole } from "lucide";
import { PUT_ROLES, PutRole } from "@/core/roles";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { t } from "@/i18n";
import { confirmDialog } from "@/sdk/ui/dialogs";
import { Screen } from "@/sdk/ui/screen";
import { modStorage, saveStorage } from "@/storage";
import { roleLabel } from "../labels";

/** Settings that weaken the padlocks are frozen while at least one padlock is worn. */
const wearsPadlocks = () => Object.keys(modStorage.padlock.locks ?? {}).length > 0;

/** Turns strict mode on and applies it to the padlocks already worn. */
function enableStrictMode(): void {
    const padlock = modStorage.padlock;
    padlock.strict = true;
    for (const config of [...Object.values(padlock.locks ?? {}), ...(padlock.synced ?? [])]) {
        if (!config) continue;
        config.preventCheatButtons = true;
        config.preventCheatCommands = true;
    }
    logPadlockEvent({ kind: "strict_enabled" });
    saveStorage();
}

export class PadlockSettingsScreen extends Screen {
    public static icon(): SVGElement {
        return createElement(LockKeyhole);
    }

    public get title(): string {
        return t("common.padlock");
    }

    protected override onLoad(): void {
        this.checkbox({
            label: t("settings.enabled"),
            x: 100, y: 260,
            checked: !!modStorage.padlock.enabled,
            disabled: () => wearsPadlocks(),
            tooltip: { text: t("settings.padlock.locked_while_worn"), side: "right" },
            onChange: (checked) => {
                if (wearsPadlocks()) return;
                modStorage.padlock.enabled = checked;
            }
        });

        this.text({
            text: t("settings.padlock.minimum_role_to_put_padlock"),
            x: 100, y: 370, width: 600, height: 50, align: "center"
        });
        const current = modStorage.padlock.putMinimumRole ?? PutRole.PUBLIC;
        this.stepper({
            x: 100, y: 435, width: 600, height: 80,
            index: Math.max(0, PUT_ROLES.indexOf(current)),
            items: PUT_ROLES.map((role) => ({ label: roleLabel(role), value: role })),
            onChange: (value) => {
                modStorage.padlock.putMinimumRole = value;
            }
        });

        const strictLabel = () => (modStorage.padlock.strict ? t("settings.padlock.strict_on") : t("settings.padlock.strict_off"));
        const strictButton = this.button({
            text: strictLabel(),
            x: 100, y: 570, width: 600, height: 80,
            variant: modStorage.padlock.strict ? "filled" : undefined,
            tooltip: { text: t("settings.padlock.strict_tooltip"), side: "right" },
            disabled: () => !!modStorage.padlock.strict && wearsPadlocks(),
            onClick: async () => {
                if (modStorage.padlock.strict) {
                    if (wearsPadlocks()) return;
                    modStorage.padlock.strict = false;
                } else {
                    if (!(await confirmDialog(t("dialogs.confirm_strict_mode")))) return;
                    enableStrictMode();
                }
                const label = strictButton.querySelector(".up-button__label");
                if (label) label.textContent = strictLabel();
            }
        });

        this.text({ text: t("settings.padlock.description"), x: 900, y: 220, width: 800, panel: true, padding: 2 });
        this.text({ text: t("settings.padlock.strict_description"), x: 900, y: 560, width: 800, fontSize: 2.5, padding: 2 });
        this.text({ text: t("settings.padlock.escape_tip"), x: 900, y: 760, width: 800, fontSize: 2.5, padding: 2 });
    }
}
