/**
 * Anonymous counts on GoatCounter, only the mod version is sent:
 * `/logins/<version>` at every start, `/players/<version>` once a day per account
 * (the day is remembered in this browser only).
 */
import { MOD_KEY, MOD_VERSION, TELEMETRY_URL } from "@/config";

const CHECK_EVERY_MS = 60 * 60 * 1000;

function ping(kind: "logins" | "players"): void {
    if (!TELEMETRY_URL) return;
    const params = new URLSearchParams({ p: `/${kind}/${MOD_VERSION}`, t: MOD_VERSION, rnd: Math.random().toString(36).slice(2) });
    // An image needs no CORS; a blocked or failed ping changes nothing.
    new Image().src = `${TELEMETRY_URL}?${params}`;
}

/** Once per UTC day for this account. */
function countPlayer(): void {
    const key = `${MOD_KEY}_counted_${Player.MemberNumber}`;
    const today = new Date().toISOString().slice(0, 10);
    try {
        if (localStorage.getItem(key) === today) return;
        localStorage.setItem(key, today);
    } catch {
        // Storage blocked: counted at each start instead.
    }
    ping("players");
}

export function startTelemetry(): void {
    ping("logins");
    countPlayer();
    // Still online when the day changes.
    setInterval(countPlayer, CHECK_EVERY_MS);
}
