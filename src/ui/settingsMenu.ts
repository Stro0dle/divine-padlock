/** Entry of the mod in BC's Preferences > Extensions menu. */
import settingsIcon from "@/assets/settings-icon.png";
import { MOD_KEY, MOD_NAME } from "@/config";
import { closeScreens, currentScreen, openScreen } from "@/sdk/ui/screen";
import { MainScreen } from "./screens/MainScreen";

export function registerSettingsMenu(): void {
    PreferenceRegisterExtensionSetting({
        Identifier: MOD_KEY,
        ButtonText: `${MOD_NAME} Settings`,
        Image: settingsIcon,
        load: () => openScreen(new MainScreen()),
        run: () => currentScreen()?.run(),
        click: () => currentScreen()?.click(),
        resize: () => currentScreen()?.relayout(),
        // Also called on disconnect / relog: the window must not stay over BC's screens.
        unload: () => closeScreens(),
        // Escape is routed to our screens by the SDK; BC must not leave on its own.
        exit: () => false
    });
}
