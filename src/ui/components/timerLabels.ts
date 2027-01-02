import { setTimers, type TimerConfig, type TimerKey } from "@/core/timerRules";
import { eventTime } from "@/features/padlock/clock";
import { t } from "@/i18n";
import { formatDateTime, leftLabel } from "./labels";

const te = (key: string) => t(`settings.padlock_editor.${key}`);

export const timerLabel = (key: TimerKey, two: boolean): string => te(!two ? "unlock_time" : key === "realTime" ? "real_time" : "online_time");

export function timerText(time: string | number): string {
    const left = leftLabel(new Date(time).getTime(), eventTime());
    return formatDateTime(time) + (left && ` (${left})`);
}

export function timerSummary(timer: TimerConfig, hidden: boolean): string {
    const keys = setTimers(timer);
    if (keys.length === 0 || hidden) return `${te("unlock_time")}: ${te(hidden ? "timer_hidden" : "no_timer")}`;
    const two = keys.length > 1;
    const parts = keys.map((key) => `${timerLabel(key, two)}: ${timerText(timer[key]!)}`);
    if (two) parts.push(`${te("timers_open")}: ${te(timer.bothTimers ? "timers_both" : "timers_either")}`);
    else if (timer.onlineTimer) parts.push(te("online_timer_label"));
    if (timer.removeOnTimer) parts.push(te("remove_on_timer_label"));
    return parts.join(" · ");
}
