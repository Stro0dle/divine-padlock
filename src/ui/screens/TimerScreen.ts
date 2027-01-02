import { shiftedUnlockTime, type TimerConfig, type TimerKey } from "@/core/timerRules";
import { eventTime } from "@/features/padlock/clock";
import { t } from "@/i18n";
import { toasts } from "@/sdk/ui/toasts";
import { leftLabel } from "@/ui/components/labels";
import { tx } from "./padlockEditor/shared";
import { StageScreen } from "./StageScreen";

const HOUR = 3_600_000;
const STEPS: readonly [string, number][] = [["timer_minus_day", -24 * HOUR], ["timer_minus_hour", -HOUR], ["timer_plus_hour", HOUR], ["timer_plus_day", 24 * HOUR]];

interface TimerSections {
    timer: TimerConfig
    hidden: boolean
    disabled: () => boolean
    outdated: string | undefined
    removal: { label: string; description?: string }
}

function toLocalInput(iso: string | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export abstract class TimerScreen extends StageScreen {
    protected timerSections(page: HTMLElement, sections: TimerSections): void {
        const { timer, hidden, disabled, removal } = sections;
        const first = this.section({ parent: page, title: tx("unlock_time"), description: tx("timer_description") });
        if (hidden) {
            this.text({ parent: first, text: tx("timer_hidden"), tone: "muted" });
            return;
        }
        this.dateControls(first, timer, "unlockTime", disabled);
        const flags = [
            ["hideTimer", tx("hide_timer_label"), tx("hide_timer_description")],
            ["onlineTimer", tx("online_timer_label"), tx("online_timer_description")],
            ["removeOnTimer", removal.label, removal.description]
        ] as const;
        for (const [flag, label, description] of flags) {
            this.toggle({
                parent: first, label, description, disabled,
                checked: () => !!timer[flag],
                onChange: (checked) => {
                    timer[flag] = checked;
                }
            });
        }
        this.secondTimer(page, sections);
    }

    private secondTimer(page: HTMLElement, { timer, disabled, outdated }: TimerSections): void {
        const section = this.section({ parent: page, title: tx("real_time"), description: tx("real_time_description") });
        if (outdated) this.text({ parent: section, text: outdated, tone: "warning" });
        const locked = () => outdated !== undefined || disabled();
        this.dateControls(section, timer, "realTime", locked);
        this.segmented({
            parent: this.row({ parent: section, label: tx("timers_open") }),
            menu: true,
            label: tx("timers_open"),
            items: [{ label: tx("timers_either"), value: false }, { label: tx("timers_both"), value: true }],
            value: () => !!timer.bothTimers,
            onChange: (value) => {
                timer.bothTimers = value;
            },
            isDisabled: locked
        });
        this.onRefresh(() => {
            section.parentElement!.hidden = !timer.onlineTimer;
        });
    }

    private dateControls(section: HTMLElement, timer: TimerConfig, key: TimerKey, disabled: () => boolean): void {
        const row = this.container({ parent: section, className: "up-row", style: { flexWrap: "nowrap" } });
        const date = this.input({
            parent: row,
            type: "datetime-local",
            value: toLocalInput(timer[key]),
            disabled,
            onChange: (value) => {
                timer[key] = value ? new Date(value).toISOString() : "";
            }
        });
        this.button({
            parent: row, text: tx("clear"), variant: "ghost",
            disabled,
            onClick: () => {
                timer[key] = "";
                date.value = "";
                toasts.success({ message: t("toasts.timer_reset"), duration: 3500 });
            }
        });
        const left = this.text({ parent: section, text: "", tone: "small" });
        this.onRefresh(() => {
            const time = timer[key];
            const text = time ? leftLabel(Date.parse(time), eventTime()) : "";
            if (left.textContent !== text) left.textContent = text;
            left.hidden = text === "";
        });
        const steps = this.container({ parent: section, className: "up-row" });
        for (const [label, delta] of STEPS) {
            this.button({
                parent: steps, text: tx(label), variant: "ghost",
                disabled,
                onClick: () => {
                    timer[key] = shiftedUnlockTime(timer[key], delta, eventTime());
                    date.value = toLocalInput(timer[key]);
                }
            });
        }
    }
}
