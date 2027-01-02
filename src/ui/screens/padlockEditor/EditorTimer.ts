import { setTimers, shiftedUnlockTime, type TimerKey } from "@/core/timerRules";
import type { PADLOCK_FLAGS } from "@/core/types";
import { eventTime } from "@/features/padlock/clock";
import { t } from "@/i18n";
import { nickname } from "@/sdk/characters";
import { el } from "@/sdk/ui/dom";
import { toasts } from "@/sdk/ui/toasts";
import { formatDateTime, leftLabel } from "@/ui/components/labels";
import { tx } from "./shared";
import { EditorState } from "./EditorState";

const HOUR = 3_600_000;
const STEPS: readonly [string, number][] = [["timer_minus_day", -24 * HOUR], ["timer_minus_hour", -HOUR], ["timer_plus_hour", HOUR], ["timer_plus_day", 24 * HOUR]];

function toLocalInput(iso: string | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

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

    private left(key: TimerKey): string {
        const time = this.settings[key];
        return time ? leftLabel(Date.parse(time), eventTime()) : "";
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
                const left = this.left(key);
                const text = formatDateTime(this.settings[key]!) + (left && ` (${left})`);
                if (value.textContent !== text) value.textContent = text;
            });
            this.kv(status, tx(!two ? "unlock_time" : key === "realTime" ? "real_time" : "online_time"), value);
        }
        if (two) this.kv(status, tx("timers_open"), tx(this.settings.bothTimers ? "timers_both" : "timers_either"));
    }

    protected timerSections(page: HTMLElement, disabled: () => boolean): void {
        const first = this.section({ parent: page, title: tx("unlock_time"), description: tx("timer_description") });
        if (this.timerHidden) {
            this.text({ parent: first, text: tx("timer_hidden"), tone: "muted" });
            return;
        }
        this.dateControls(first, "unlockTime", disabled);
        this.flagToggle(first, "hideTimer", tx("hide_timer_label"), tx("hide_timer_description"), disabled);
        this.flagToggle(first, "onlineTimer", tx("online_timer_label"), tx("online_timer_description"), disabled);
        this.flagToggle(first, "removeOnTimer", tx("remove_on_timer_label"), undefined, disabled);
        this.secondTimer(page, disabled);
    }

    private secondTimer(page: HTMLElement, disabled: () => boolean): void {
        const section = this.section({ parent: page, title: tx("real_time"), description: tx("real_time_description") });
        const outdated = !this.knowsTwoTimers;
        if (outdated) this.text({ parent: section, text: t("owner_settings.outdated", { name: nickname(this.target) }), tone: "warning" });
        const locked = () => outdated || disabled();
        this.dateControls(section, "realTime", locked);
        this.segmented({
            parent: this.row({ parent: section, label: tx("timers_open") }),
            menu: true,
            label: tx("timers_open"),
            items: [{ label: tx("timers_either"), value: false }, { label: tx("timers_both"), value: true }],
            value: () => !!this.settings.bothTimers,
            onChange: (value) => {
                this.settings.bothTimers = value;
            },
            isDisabled: locked
        });
        this.onRefresh(() => {
            section.parentElement!.hidden = !this.settings.onlineTimer;
        });
    }

    private dateControls(section: HTMLElement, key: TimerKey, disabled: () => boolean): void {
        const row = this.container({ parent: section, className: "up-row", style: { flexWrap: "nowrap" } });
        const date = this.input({
            parent: row,
            type: "datetime-local",
            value: toLocalInput(this.settings[key]),
            disabled,
            onChange: (value) => {
                this.settings[key] = value ? new Date(value).toISOString() : "";
            }
        });
        this.button({
            parent: row, text: tx("clear"), variant: "ghost",
            disabled,
            onClick: () => {
                this.settings[key] = "";
                date.value = "";
                toasts.success({ message: t("toasts.timer_reset"), duration: 3500 });
            }
        });
        const left = this.text({ parent: section, text: "", tone: "small" });
        this.onRefresh(() => {
            const text = this.left(key);
            if (left.textContent !== text) left.textContent = text;
            left.hidden = text === "";
        });
        const steps = this.container({ parent: section, className: "up-row" });
        for (const [label, delta] of STEPS) {
            this.button({
                parent: steps, text: tx(label), variant: "ghost",
                disabled,
                onClick: () => {
                    this.settings[key] = shiftedUnlockTime(this.settings[key], delta, eventTime());
                    date.value = toLocalInput(this.settings[key]);
                }
            });
        }
    }
}
