import { hook, HookPriority } from "@/sdk/hooks";
import { resendSave } from "./index";

// Saves sent just before BC notices the cut are lost too.
const UNNOTICED_CUT_MS = 60_000;

let lostAt: number | null = null;

export function resendAfterReconnect(): void {
    hook("ServerDisconnect", HookPriority.OBSERVE, (args, next) => {
        // After a login elsewhere, that session has the newer save.
        if (ServerIsConnected && args[0] !== "ErrorDuplicatedLogin") lostAt ??= performance.now();
        return next(args);
    });
    hook("LoginResponse", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        if (lostAt === null || typeof args[0] === "string") return result;
        const since = lostAt - UNNOTICED_CUT_MS;
        lostAt = null;
        resendSave(since);
        return result;
    });
}
