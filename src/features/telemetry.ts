/**
 * Anonymous counts on GoatCounter, no member number or name is sent.
 * Each counter is sent once per period and account (remembered in the account's mod data):
 * `/daily`, `/weekly`, `/monthly`, `/players/<version>` per day, `/lang/<code>` per month.
 * `/logins/<version>` at every start.
 */
import { MOD_KEY, MOD_VERSION, TELEMETRY_URL } from "@/config";
import { activeLanguage } from "@/i18n";
import { modStorage, saveStorage } from "@/storage";

const CHECK_EVERY_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function ping(path: string, title: string): void {
    if (!TELEMETRY_URL) return;
    const params = new URLSearchParams({ p: path, t: title, rnd: Math.random().toString(36).slice(2) });
    // An image needs no CORS; a blocked or failed ping changes nothing.
    new Image().src = `${TELEMETRY_URL}?${params}`;
}

/** UTC periods; weeks start on Monday. */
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
        // Storage blocked.
    }
    ping(`/logins/${MOD_VERSION}`, MOD_VERSION);
    countPeriods();
    // Still online when the day changes.
    setInterval(countPeriods, CHECK_EVERY_MS);
}
