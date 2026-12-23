import { sendLocal } from "@/sdk/messaging";
import { toasts } from "@/sdk/ui/toasts";

export function chatNotice(text: string): void {
    if (ServerPlayerIsInChatRoom()) sendLocal(text);
    else toasts.info({ message: text, duration: 5000 });
}
