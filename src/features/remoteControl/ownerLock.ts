/** The owner turns /rdress on for the wearer, chooses who can connect and locks it; checked on the wearer's side. */
import { canApplyRemoteLock, REMOTE_LOCK_ACTIONS, remoteLockBinds, type RemoteLockAction } from "@/core/remoteLock";
import { isRemoteRole, type RemoteRole } from "@/core/roles";
import { t } from "@/i18n";
import { findCharacter, nickname } from "@/sdk/characters";
import { onRequest, request, sendAction } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";
import { modStorage, saveStorage } from "@/storage";

const REQUEST = "remoteLockControl";

const isOwner = (member: number) => Player.IsOwnedByMemberNumber(member);
const isAction = (value: unknown): value is RemoteLockAction => REMOTE_LOCK_ACTIONS.includes(value as RemoteLockAction);

/** The wearer can't turn /rdress off nor change who can connect. */
export function playerRemoteLocked(): boolean {
    return remoteLockBinds(modStorage.remoteControl, isOwner);
}

function apply(action: RemoteLockAction, member: number, name: string, role: RemoteRole | undefined): void {
    const state = modStorage.remoteControl;
    if (action === "role") {
        state.connectMinimumRole = role;
    } else if (action === "unlock") {
        delete state.lockedBy;
        delete state.lockedByName;
    } else {
        state.enabled = true;
        if (action === "lock") {
            state.lockedBy = member;
            state.lockedByName = name;
        }
    }
    saveStorage();
}

export function registerRemoteLock(): void {
    onRequest<{ action?: unknown; role?: unknown }>(REQUEST, null, (data, sender) => {
        const action = data?.action;
        if (!isAction(action) || !canApplyRemoteLock(action, modStorage.remoteControl, sender.memberNumber, isOwner)) return { result: "refused" };
        const role = isRemoteRole(data?.role) ? data.role : undefined;
        if (action === "role" && !role) return { result: "refused" };
        apply(action, sender.memberNumber, sender.name, role);
        const who = sender.character ? nickname(sender.character) : sender.name;
        sendAction(t(`room.rdress_${action}`, { name: who, wearer: nickname(Player), role: role ? t(`common.minimum_roles.${role}`) : "" }));
        return { result: "ok" };
    });
}

export async function sendRemoteLockRequest(target: number, action: RemoteLockAction, role?: RemoteRole): Promise<boolean> {
    const response = await request<{ result?: unknown }>(REQUEST, {
        target,
        data: { action, role },
        transport: findCharacter(target) ? "packet" : "beep",
        timeoutMs: 8000
    });
    const ok = response.ok && response.data?.result === "ok";
    if (!ok) toasts.error({ message: t(response.ok ? "strict_control.refused" : "strict_control.no_answer"), duration: 6000 });
    return ok;
}
