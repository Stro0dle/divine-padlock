import { nickname } from "@/sdk/characters";
import { sendAction } from "@/sdk/messaging";
import { t } from "@/i18n";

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
    if (by.IsPlayer()) announce(`config:${by.MemberNumber}`, () => t("room.config_self", { name: nickname(Player) }));
    else announceConfigChangeBy(by.MemberNumber!, nickname(by));
}

export function announceConfigChangeBy(member: number, name: string): void {
    const text = t("room.config_other", { name, wearer: nickname(Player) });
    announce(`config:${member}`, () => text);
}
