import { loadedModNames } from "@/sdk/mod";
import { nickname } from "@/sdk/characters";
import { modStorage } from "@/storage";
import { hook, HookPriority } from "@/utils/hooks";
import { pulse } from "@/utils/pulse";
import { t } from "@/i18n";
import { chatNotice } from "./chatNotice";

const CLEANSE_MOD = "BCCleanse";

let detected = false;
let ownerBeeped = false;

export function cleanseLoaded(): boolean {
    return loadedModNames().includes(CLEANSE_MOD) || CLEANSE_MOD in globalThis;
}

function beepOwner(): void {
    const owner = Player.Ownership?.MemberNumber;
    if (ownerBeeped || modStorage.padlock.strict !== true || typeof owner !== "number") return;
    ownerBeeped = true;
    const send = ServerSend as unknown as (event: "AccountBeep", data: ServerAccountBeepRequest) => void;
    send("AccountBeep", { MemberNumber: owner, BeepType: "", Message: t("cleanse.owner_beep", { name: nickname(Player) }) } as ServerAccountBeepRequest);
}

export function checkCleanse(): void {
    if (!cleanseLoaded()) return;
    if (!detected) {
        detected = true;
        chatNotice(t("cleanse.uninstall"));
    }
    beepOwner();
}

export function registerCleanseCheck(): void {
    checkCleanse();
    pulse(checkCleanse, 60_000);
    hook("ChatRoomSync", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        if (cleanseLoaded()) Promise.resolve(result).then(() => chatNotice(t("cleanse.uninstall")), () => undefined);
        return result;
    });
}
