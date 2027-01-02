import { setTimers } from "@/core/timerRules";
import type { PADLOCK_FLAGS } from "@/core/types";
import { el } from "@/sdk/ui/dom";
import { timerLabel, timerText } from "@/ui/components/timerLabels";
import { tx } from "./shared";
import { EditorState } from "./EditorState";

export abstract class EditorTimer extends EditorState {
    protected flagToggle(parent: HTMLElement, flag: typeof PADLOCK_FLAGS[number], label: string, description: string | undefined, disabled: () => boolean, forced = () => false): void {
        this.toggle({
            parent, label, description,
            checked: () => !!this.settings[flag] || forced(),
            disabled: () => disabled() || forced(),
            onChange: (checked) => {
                this.settings[flag] = checked;
            }
        });
    }

    protected timerStatus(status: HTMLElement): void {
        const keys = setTimers(this.settings);
        if (this.timerHidden || keys.length === 0) {
            this.kv(status, tx("unlock_time"), tx(this.timerHidden ? "timer_hidden" : "no_timer"));
            return;
        }
        const two = keys.length > 1;
        for (const key of keys) {
            const value = el("span");
            this.onRefresh(() => {
                const text = timerText(this.settings[key]!);
                if (value.textContent !== text) value.textContent = text;
            });
            this.kv(status, timerLabel(key, two), value);
        }
        if (two) this.kv(status, tx("timers_open"), tx(this.settings.bothTimers ? "timers_both" : "timers_either"));
    }
}
