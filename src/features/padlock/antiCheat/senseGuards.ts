import { WARDROBE_GUARD_IGNORED_GROUPS } from "@/config";
import { modStorage } from "@/storage";
import { hook, hookOptional, HookPriority } from "@/sdk/hooks";
import { hasKeyToPadlock, outfitLockedFor } from "../registry";
import { Group, protectedGroups } from "./protection";

const GAG_GROUPS: readonly Group[] = ["ItemMouth", "ItemMouth2", "ItemMouth3", "ItemHead", "ItemHood", "ItemNeck", "ItemDevices"];
const DEAF_EFFECTS: readonly EffectName[] = ["DeafLight", "DeafNormal", "DeafHeavy", "DeafTotal"];

function keylessPlayerGroups(): Group[] {
    return protectedGroups(Player).filter((group) => !hasKeyToPadlock(group, Player, Player));
}

export function boundUnderPadlock(): boolean {
    return !Player.CanInteract() && keylessPlayerGroups().length > 0;
}

export const selfRemovalBlocked = () => modStorage.padlock.itemRemovalOff === true && keylessPlayerGroups().length > 0;

export const isClothesGroup = (group: string) => !group.startsWith("Item") && !WARDROBE_GUARD_IGNORED_GROUPS.includes(group);

export const clothesBlocked = () => outfitLockedFor(Player, Player) || (modStorage.padlock.clothChangesOff === true && boundUnderPadlock());

export function gaggedUnderPadlock(): boolean {
    if (SpeechTransformGagGarbleIntensity(Player) <= 0) return false;
    const groups = keylessPlayerGroups().filter((group) => GAG_GROUPS.includes(group));
    return groups.length > 0 && SpeechGetGagLevel(Player, groups) > 0;
}

function gagIsLocked(): boolean {
    return modStorage.padlock.antiGarbleOff === true && gaggedUnderPadlock();
}

export function deafenedUnderPadlock(): boolean {
    if (Player.GetDeafLevel() <= 0) return false;
    return keylessPlayerGroups().some((group) => {
        const item = InventoryGet(Player, group);
        return !!item && (!!item.Craft?.Effects?.Deaf || DEAF_EFFECTS.some((effect) => InventoryItemHasEffect(item, effect)));
    });
}

function deafIsLocked(): boolean {
    return modStorage.padlock.antiDeafOff === true && deafenedUnderPadlock();
}

const deafOocIsLocked = () => modStorage.padlock.deafOocOff === true && deafIsLocked();

const OOC_PARTS = /\([^)]*|（[^）]*/g;
const LETTERS_BC_CANNOT_GARBLE = /(?![\p{Script=Latin}\p{Script=Cyrillic}])[\p{L}\p{M}]/gu;

// BC drops these letters or leaves some Chinese readable; "m" stays "m" at every deafness level.
const muffleOoc = (text: string) => text.replace(OOC_PARTS, (part) => part.replace(LETTERS_BC_CANNOT_GARBLE, "m"));

interface ImmersionCheckbox { label: string; check: () => boolean; disabled?: (disableButtons: boolean) => boolean }
declare const PreferenceSubscreenImmersionCheckboxes: ImmersionCheckbox[] | undefined;

function lockUngarbledSetting(): void {
    if (typeof PreferenceSubscreenImmersionCheckboxes === "undefined") return;
    const entry = PreferenceSubscreenImmersionCheckboxes?.find((box) => box.label === "ShowUngarbledMessages");
    if (!entry) return;
    let { check, disabled } = entry;
    Object.defineProperties(entry, {
        check: {
            configurable: true,
            get: () => () => !deafIsLocked() && check(),
            set: (fn: ImmersionCheckbox["check"]) => { check = fn; }
        },
        disabled: {
            configurable: true,
            get: () => (disableButtons: boolean) => deafIsLocked() || (disabled ? disabled(disableButtons) : disableButtons),
            set: (fn: ImmersionCheckbox["disabled"]) => { disabled = fn; }
        }
    });
}

export function registerSenseGuards(): void {
    lockUngarbledSetting();
    // MPA removes "deafen" from the effects at priority 10 and garbles with the original ignoreOOC.
    hookOptional("SpeechTransformProcess", HookPriority.TOP, (args, next) => {
        const [character, text, effects] = args as [Character, unknown, unknown];
        if (typeof text !== "string" || !Array.isArray(effects) || !effects.includes("deafen") || !deafOocIsLocked()) return next(args);
        return next([character, muffleOoc(text), effects, true]);
    });
    hook("ServerSend", HookPriority.OVERRIDE_BEHAVIOR, (args, next) => {
        const [command, data] = args as [string, { Type?: string; Dictionary?: unknown[] } | undefined];
        if (command !== "ChatRoomChat" || (data?.Type !== "Chat" && data?.Type !== "Whisper") || !Array.isArray(data.Dictionary)) {
            return next(args);
        }
        if (!gagIsLocked()) return next(args);
        const dictionary = data.Dictionary.map((entry) => {
            if (typeof entry !== "object" || entry === null || !("Original" in entry)) return entry;
            const { Original: _original, ...rest } = entry as Record<string, unknown>;
            return rest;
        });
        (args as unknown[])[1] = { ...data, Dictionary: dictionary };
        return next(args);
    });

    ChatRoomRegisterMessageHandler({
        Description: "Divine Padlock: no anti deafen",
        Priority: 450,
        Callback: (data, _sender, _msg, metadata) => {
            if (metadata?.OriginalMsg && (data.Type === "Chat" || data.Type === "Whisper") &&
                deafIsLocked()) {
                delete metadata.OriginalMsg;
            }
            return false;
        }
    });
}
