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

    // Page-element profile (R134+).
    hookOptional("InformationSheetLoad", HookPriority.ADD_BEHAVIOR, async (args, next) => {
        await next(args);
        addMenuButton();
    });

    // Canvas profile (older BC), next to LSCG's button at (90, 60).
    hookOptional("InformationSheetRun", HookPriority.ADD_BEHAVIOR, (args, next) => {
        const result = next(args);
        if (sheetTarget() && !sheetIsDom()) {
            const [x, y, size] = CANVAS_BUTTON;
            DrawButton(x, y, size, size, "", "White", "", buttonLabel());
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

const buttonLabel = () => `${MOD_NAME}: ${t("settings.padlock.strict_title")}`;
const sheetIsDom = () => !!document.getElementById("information-sheet-screen");

/** The profile shown, if it is another player with the mod. */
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
    menu.append(InformationSheetMenuButton(BUTTON_ID, () => openFor(C), PADLOCK_IMAGE, buttonLabel()));
}
