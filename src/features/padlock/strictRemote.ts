/** Profile button opening another player's strict mode page, hosted on its own BC screen. */
import { MOD_NAME, STRICT_REMOTE_SCREEN_NAME } from "@/config";
import { t } from "@/i18n";
import { findCharacter } from "@/sdk/characters";
import { closeScreens, currentScreen, openScreen } from "@/sdk/ui/screen";
import { StrictRemoteScreen } from "@/ui/screens/StrictRemoteScreen";
import { hook, hookOptional, HookPriority } from "@/utils/hooks";
import { PADLOCK_IMAGE } from "./asset";
import { returnFromInspectScreen } from "./inspect";

let member: number | null = null;

/** Back to the profile; it keeps its own return screen. */
function backToProfile(): void {
    const target = findCharacter(member ?? undefined);
    if (target) {
        InformationSheetSelection = target;
        void CommonSetScreen("Character", "InformationSheet");
    } else if (InformationSheetReturnScreen) {
        void CommonSetScreen(...InformationSheetReturnScreen);
        InformationSheetReturnScreen = null;
    } else {
        returnFromInspectScreen();
    }
}

export function registerStrictRemote(): void {
    const screen = window as unknown as Record<string, unknown>;
    screen[`${STRICT_REMOTE_SCREEN_NAME}Background`] = "Sheet";
    screen[`${STRICT_REMOTE_SCREEN_NAME}Load`] = () => {
        if (member === null || !findCharacter(member)?.UltimatePadlock) {
            backToProfile();
            return;
        }
        openScreen(new StrictRemoteScreen(member, backToProfile));
    };
    screen[`${STRICT_REMOTE_SCREEN_NAME}Run`] = () => currentScreen()?.run();
    screen[`${STRICT_REMOTE_SCREEN_NAME}Click`] = () => currentScreen()?.click();
    screen[`${STRICT_REMOTE_SCREEN_NAME}Resize`] = () => currentScreen()?.relayout();
    screen[`${STRICT_REMOTE_SCREEN_NAME}Unload`] = () => closeScreens();

    ServerPlayerChatRoom.register({
        screen: STRICT_REMOTE_SCREEN_NAME as ScreenName,
        callback: () => currentScreen() instanceof StrictRemoteScreen
    });

    // The screen has no CSV text file.
    hook("TextLoad", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if ((CurrentScreen as string) === STRICT_REMOTE_SCREEN_NAME) return undefined as never;
        return next(args);
    });

    hookOptional("InformationSheetMenuButtons", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const buttons = next(args) as HTMLElement[];
        const [C] = args as [Character];
        if (!C || C.IsPlayer() || typeof C.MemberNumber !== "number" || !C.UltimatePadlock) return buttons;
        const target = C.MemberNumber;
        buttons.push(InformationSheetMenuButton("divine-padlock-strict", () => {
            member = target;
            void CommonSetScreen("Character", STRICT_REMOTE_SCREEN_NAME as ModuleScreens["Character"]);
        }, PADLOCK_IMAGE, `${MOD_NAME}: ${t("settings.padlock.strict_title")}`));
        return buttons;
    });
}
