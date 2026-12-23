import settingsIcon from "@/assets/settings-icon.png";
import { MOD_KEY, MOD_NAME } from "@/config";
import { closeScreens, currentScreen, openScreen } from "@/sdk/ui/host";
import { MainScreen } from "../screens/main/MainScreen";

export function registerSettingsMenu(): void {
    PreferenceRegisterExtensionSetting({
        Identifier: MOD_KEY,
        ButtonText: `${MOD_NAME} Settings`,
        Image: settingsIcon,
        load: () => openScreen(new MainScreen()),
        run: () => currentScreen()?.run(),
        click: () => currentScreen()?.click(),
        resize: () => currentScreen()?.relayout(),
        unload: () => closeScreens(),
        exit: () => false
    });
}
