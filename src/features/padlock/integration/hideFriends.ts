import { friendHidden, friendsHidden } from "@/core/hideFriends";
import { t } from "@/i18n";
import { hookOptional, HookPriority } from "@/sdk/hooks";
import { modStorage } from "@/storage";

// Presentation only: never replace server responses, FriendNames, or friend IDs.
// Older clients put a beep button directly in each row; newer clients use actions.
const BEEP_BUTTONS = 'button.fl-online-friends-content, button[id^="friend-list-action-beep-"]';
interface MaskedCell { cell: Element; children: Node[]; replacement: HTMLElement }
interface MaskedRow { member: number; cells: MaskedCell[]; buttons: HTMLButtonElement[] }
const masked = new Map<Element, MaskedRow>();
let lastSignature = "";
let loaded = false;

const blindLevel = () => typeof Player?.GetBlindLevel === "function" ? Player.GetBlindLevel() : 0;
const inFriends = () => typeof FriendListModeIndex !== "undefined" && FriendListModeIndex !== 1;

function restore(row: Element, state: MaskedRow): void {
    for (const { cell, children, replacement } of state.cells) {
        // Do not undo a later change made by the game or another mod.
        if (cell.childNodes.length === 1 && cell.firstChild === replacement) cell.replaceChildren(...children);
    }
    for (const button of state.buttons) button.disabled = false;
    masked.delete(row);
}

export function refreshHiddenFriends(): boolean {
    let changed = false;
    const level = blindLevel();
    const active = inFriends() && friendsHidden(modStorage.padlock, level);
    const root = document.getElementById("friend-list");
    for (const [row, state] of masked) {
        if (!row.isConnected || !root?.contains(row)) masked.delete(row);
        else if (!active || !friendHidden(modStorage.padlock, level, state.member)) {
            restore(row, state);
            changed = true;
        }
    }
    if (!active || !root) return changed;
    for (const row of root.querySelectorAll(".friend-list-row")) {
        if (masked.has(row)) continue;
        const name = row.querySelector(".MemberName");
        const number = row.querySelector(".MemberNumber");
        if (!name || !number) continue;
        const text = number.textContent?.trim() ?? "";
        // A masked row can still have a current-style action with a member ID.
        const action = row.querySelector<HTMLButtonElement>('button[id^="friend-list-action-beep-"]');
        const member = /^\d+$/.test(text) ? Number(text) : Number(action?.id.match(/-(\d+)$/)?.[1]);
        if (Number.isSafeInteger(member) && !friendHidden(modStorage.padlock, level, member)) continue;
        const cells: MaskedCell[] = [];
        for (const [cell, label] of [[name, t("hide_friends.someone")], [number, "######"]] as const) {
            const replacement = document.createElement("span");
            replacement.className = "friend-list-search-cell";
            replacement.textContent = label;
            const children = Array.from(cell.childNodes);
            cell.replaceChildren(replacement);
            cells.push({ cell, children, replacement });
        }
        const buttons = Array.from(row.querySelectorAll<HTMLButtonElement>(BEEP_BUTTONS)).filter((button) => !button.disabled);
        for (const button of buttons) button.disabled = true;
        masked.set(row, { member, cells, buttons });
        changed = true;
    }
    return changed;
}

function searchAgain(): void {
    const input = document.getElementById("friend-list-search-input") as HTMLInputElement | null;
    if (typeof FriendListSearchByProperties === "function") FriendListSearchByProperties(input?.value ?? "");
}

export function registerHideFriends(): void {
    if (loaded) return;
    loaded = true;
    hookOptional("FriendListLoadFriendList", HookPriority.TOP, (args, next) => {
        const result = next(args);
        if (refreshHiddenFriends()) searchAgain();
        return result;
    });
    // Mask before search/sort, including the calls made inside LoadFriendList.
    for (const fn of ["FriendListSearchByProperties", "FriendListSort"]) {
        hookOptional(fn, HookPriority.TOP, (args, next) => {
            refreshHiddenFriends();
            return next(args);
        });
    }
    hookOptional("FriendListDraw", HookPriority.TOP, (args, next) => {
        const signature = JSON.stringify([inFriends(), blindLevel(), modStorage.padlock.hideFriends, modStorage.padlock.visibleFriends]);
        if (signature !== lastSignature) {
            lastSignature = signature;
            if (refreshHiddenFriends()) searchAgain();
        }
        return next(args);
    });
    hookOptional("FriendListBeep", HookPriority.TOP, (args, next) => {
        const [member, receivedBeep, chatKey] = args;
        // The Beeps tab and received-message reply paths remain available.
        if (inFriends() && !receivedBeep && !chatKey && typeof member === "number" &&
            friendHidden(modStorage.padlock, blindLevel(), member)) return;
        return next(args);
    });
    hookOptional("FriendListUnload", HookPriority.TOP, (args, next) => {
        for (const [row, state] of masked) restore(row, state);
        lastSignature = "";
        return next(args);
    });
}
