import { friendHidden } from "@/core/hideFriends";
import { t } from "@/i18n";
import { hookOptional, HookPriority } from "@/sdk/hooks";
import { modStorage } from "@/storage";

// WCE emits plain text via fbcChatNotify, outside BC's ChatRoomMessage pipeline.
// Match the notification class AND the exact WCE presence prefixes (EN and CN).
const NOTICE = ".ChatMessage.bce-notification";
const PREFIX = /^(?:Now (?:online|offline): |现在(?:在线|离线)：)/u;

function maskNotice(div: HTMLElement): void {
    if (!div.matches(NOTICE)) return;
    // On login, BC may already have prepended a timestamp. Leave metadata intact.
    const body = Array.from(div.childNodes).find(node => node.nodeType === Node.TEXT_NODE && PREFIX.test(node.textContent ?? ""));
    if (!body) return;
    const level = Player?.GetBlindLevel?.() ?? 0;
    if (level < 3) return;
    if (!modStorage.padlock.hideFriends) return;
    const text = body.textContent ?? "";
    const prefix = PREFIX.exec(text)![0];
    const list = text.slice(prefix.length);
    const anonymous = t("hide_friends.someone") + " (######)";
    // A name may contain a comma. Only a member number followed by a separator
    // or the end of the notice terminates an entry.
    const entries: string[] = [];
    let start = 0;
    for (const match of list.matchAll(/ \((\d+|######)\)(?=, |$)/g)) {
        const id = Number(match[1]);
        const end = match.index + match[0].length;
        const hidden = !Number.isSafeInteger(id) || friendHidden(modStorage.padlock, level, id);
        entries.push(hidden ? anonymous : list.slice(start, end));
        start = end + 2;
    }
    if (start < list.length) entries.push(anonymous);
    if (entries.length) body.textContent = prefix + entries.join(", ");
}

export function registerFriendPresence(): void {
    hookOptional("ChatRoomAppendChat", HookPriority.TOP, (args, next) => {
        if (args[0] instanceof HTMLElement) maskNotice(args[0]);
        return next(args);
    });
    document.getElementById("TextAreaChatLog")?.querySelectorAll<HTMLElement>(NOTICE).forEach(maskNotice);
}
