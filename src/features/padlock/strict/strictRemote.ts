import { MOD_NAME, STRICT_REMOTE_SCREEN_NAME } from "@/config";
import { findCharacter } from "@/sdk/characters";
import { closeScreens, currentScreen, openScreen } from "@/sdk/ui/host";
import { StrictRemoteScreen } from "@/ui/screens/StrictRemoteScreen";
import { hook, hookOptional, HookPriority } from "@/sdk/hooks";
import { PADLOCK_IMAGE } from "../asset";
import { returnFromInspectScreen } from "../integration/inspect";

let member: number | null = null;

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

    hook("TextLoad", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        if ((CurrentScreen as string) === STRICT_REMOTE_SCREEN_NAME) return undefined as never;
        return next(args);
    });

    hookOptional("InformationSheetLoad", HookPriority.ADD_BEHAVIOR, async (args, next) => {
        await next(args);
        addMenuButton();
    });

    hookOptional("InformationSheetRun", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const result = next(args);
        if (sheetTarget() && !sheetIsDom()) {
            const [x, y, size] = CANVAS_BUTTON;
            DrawButton(x, y, size, size, "", "White", "", MOD_NAME);
            DrawImageResize(PADLOCK_IMAGE, x + 5, y + 5, size - 10, size - 10);
        }
        return result;
    });
    hookOptional("InformationSheetClick", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const C = sheetTarget();
        const [x, y, size] = CANVAS_BUTTON;
        if (C && !sheetIsDom() && MouseIn(x, y, size, size)) return openFor(C);
        return next(args);
    });
}

const BUTTON_ID = "divine-padlock-strict";
const CANVAS_BUTTON = [160, 60, 60] as const;

const sheetIsDom = () => !!document.getElementById("information-sheet-screen");

function sheetTarget(): Character | null {
    const C = InformationSheetSelection as Character | null;
    return C && !C.IsPlayer() && typeof C.MemberNumber === "number" && C.UltimatePadlock ? C : null;
}

function openFor(C: Character): void {
    member = C.MemberNumber!;
    void CommonSetScreen("Character", STRICT_REMOTE_SCREEN_NAME as ModuleScreens["Character"]);
}

function addMenuButton(): void {
    const C = sheetTarget();
    const menu = document.getElementById("information-sheet-screen-menu");
    if (!C || !menu || document.getElementById(BUTTON_ID) || typeof InformationSheetMenuButton !== "function") return;
    menu.append(InformationSheetMenuButton(BUTTON_ID, () => openFor(C), PADLOCK_IMAGE, MOD_NAME));
}
