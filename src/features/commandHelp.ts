/** /help dlock: every command of the mod. */
import { MOD_NAME } from "@/config";
import { hook, HookPriority } from "@/sdk/mod";
import { sendLocal } from "@/sdk/messaging";

const TAGS = ["dlock", "strict", "rdress"];

function listCommands(): void {
    const list = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = MOD_NAME;
    list.append(title);
    for (const command of Commands.filter((entry) => TAGS.includes(entry.Tag))) {
        const line = document.createElement("div");
        line.textContent = `/${command.Tag} ${command.Description ?? ""}`;
        list.append(line);
    }
    sendLocal(list);
}

export function registerCommandHelp(): void {
    hook("CommandHelp", HookPriority.ADD_BEHAVIOR, (args, next) => {
        if (String(args[0] ?? "").trim().toLowerCase() !== "dlock") return next(args);
        listCommands();
    });
}
