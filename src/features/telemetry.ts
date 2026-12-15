import { MOD_KEY, MOD_VERSION, TELEMETRY_URL } from "@/config";
import { activeLanguage } from "@/i18n";
import { modStorage, saveStorage } from "@/storage";

const CHECK_EVERY_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function ping(path: string, title: string): void {
    if (!TELEMETRY_URL) return;
    const params = new URLSearchParams({ p: path, t: title, rnd: Math.random().toString(36).slice(2) });
    new Image().src = `${TELEMETRY_URL}?${params}`;
}

function periods(now: Date): { day: string; week: string; month: string } {
    const day = now.toISOString().slice(0, 10);
    const week = `w${Math.floor((now.getTime() / DAY_MS + 3) / 7)}`;
    return { day, week, month: day.slice(0, 7) };
}

function countPeriods(): void {
    const { day, week, month } = periods(new Date());
    const language = activeLanguage();
    const counters: [key: string, period: string, path: string, title: string][] = [
        ["daily", day, "/daily", "Daily players"],
        ["weekly", week, "/weekly", "Weekly players"],
        ["monthly", month, "/monthly", "Monthly players"],
        ["version", `${day} ${MOD_VERSION}`, `/players/${MOD_VERSION}`, MOD_VERSION],
        ["lang", `${month} ${language}`, `/lang/${language}`, language]
    ];
    const counted = (modStorage.misc.counted ??= {});
    let changed = false;
    for (const [key, period, path, title] of counters) {
        if (counted[key] === period) continue;
        counted[key] = period;
        ping(path, title);
        changed = true;
    }
    if (changed) saveStorage();
}

export function startTelemetry(): void {
    try {
        localStorage.removeItem(`${MOD_KEY}_counted_${Player.MemberNumber}`);
    } catch {
    }
    ping(`/logins/${MOD_VERSION}`, MOD_VERSION);
    countPeriods();
    setInterval(countPeriods, CHECK_EVERY_MS);
}
