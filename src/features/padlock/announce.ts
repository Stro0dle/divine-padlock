import { nickname } from "@/sdk/characters";
import { possessive, sendAction } from "@/sdk/messaging";

/** Repeats of one key within this window become a single summary line. */
const WINDOW_MS = 10_000;

type Render = (times: number, minutes: number) => string;

interface Burst {
    times: number
    minutes: number
    render: Render
}

const bursts = new Map<string, Burst>();

function close(key: string): void {
    const burst = bursts.get(key);
    if (!burst) return;
    if (burst.times === 0) {
        bursts.delete(key);
        return;
    }
    sendAction(burst.render(burst.times, burst.minutes));
    burst.times = 0;
    burst.minutes = 0;
    setTimeout(() => close(key), WINDOW_MS);
}

/** The first line goes out at once; repeats are summed and sent at most once per window. */
export function announce(key: string, render: Render, minutes = 0): void {
    const burst = bursts.get(key);
    if (burst) {
        burst.times++;
        burst.minutes += minutes;
        burst.render = render;
        return;
    }
    bursts.set(key, { times: 0, minutes: 0, render });
    sendAction(render(1, minutes));
    setTimeout(() => close(key), WINDOW_MS);
}

export const repeated = (times: number) => (times > 1 ? ` (×${times})` : "");

export function announceConfigChange(by: Character): void {
    const text = by.IsPlayer()
        ? `${nickname(Player)} changes ${possessive(Player)} padlock`
        : `${nickname(by)} changes ${nickname(Player)}'s padlock`;
    announce(`config:${by.MemberNumber}`, () => text);
}
