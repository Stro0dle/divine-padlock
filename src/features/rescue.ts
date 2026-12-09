/**
 * The Magic School laboratory teacher can remove every Divine Lockpadlock for a fee,
 * unless the player plays on a high difficulty.
 *
 * Since R134, BC prefixes NPC dialog functions with the screen name and resolves
 * prerequisites containing "(" through `CommonDynamicFunctionParams`, which also prefixes
 * the current screen. So we simply expose `MagicSchoolLaboratory<Prefix>...` globals.
 */
import { DIALOG_FUNCTION_PREFIX, RESCUE_PRICE_PER_PADLOCK } from "@/config";
import { countPadlocks, isUltimatePadlock } from "@/features/padlock";
import { logPadlockEvent } from "@/features/padlock/eventLog";
import { runInternal } from "@/features/padlock/guards";
import { modStorage, saveStorage } from "@/storage";
import { hook, HookPriority } from "@/utils/hooks";

const TEACHER = "NPC_MagicSchoolLaboratory_Teacher";
const SCREEN = "MagicSchoolLaboratory";
const RESCUE_STAGE = `${DIALOG_FUNCTION_PREFIX}Rescue`;

const fn = {
    canBeRescued: `${DIALOG_FUNCTION_PREFIX}CanBeRescued`,
    canPay: `${DIALOG_FUNCTION_PREFIX}CanPayRescue`,
    rescue: `${DIALOG_FUNCTION_PREFIX}Rescue`
};

const rescuePrice = () => countPadlocks(Player) * RESCUE_PRICE_PER_PADLOCK;

function canBeRescued(): boolean {
    // Strict mode (chosen by the wearer) turns the paid rescue off.
    if (modStorage.padlock.strict) return false;
    return Object.keys(modStorage.padlock.locks ?? {}).length > 0 && Player.GetDifficulty() < 2;
}

function rescue(): void {
    const price = rescuePrice();
    if (Player.Money < price) return;
    // Collect before clearing the storage: detection also relies on the stored entries.
    if (!canBeRescued()) return;
    const locked = Player.Appearance.filter((item) => isUltimatePadlock(item, Player));
    for (const group of Object.keys(modStorage.padlock.locks ?? {})) {
        logPadlockEvent({ kind: "unlocked_rescue", group });
    }
    delete modStorage.padlock.locks;
    delete modStorage.padlock.synced;
    runInternal(() => {
        for (const item of locked) InventoryUnlock(Player, item);
    });
    DialogChangeMoney(-price);
    ServerPlayerSync();
    ServerPlayerAppearanceSync();
    saveStorage();
}

function dialogLines(): DialogLine[] {
    return [
        {
            Stage: "0",
            NextStage: RESCUE_STAGE,
            Option: "Can you help me with my Divine Lockpadlocks?",
            Result: `(She giggles.) I see you are in trouble. I can remove them with my magic, at ${RESCUE_PRICE_PER_PADLOCK}$ per padlock. (She winks.)`,
            Function: null,
            Prerequisite: `${fn.canBeRescued}()`,
            Group: null,
            Trait: null
        },
        {
            Stage: RESCUE_STAGE,
            NextStage: "0",
            Option: `Pay ${RESCUE_PRICE_PER_PADLOCK}$ per padlock`,
            Result: "(She casts a spell and the Divine Lockpadlocks vanish.) There you go! Be more careful next time, okay?",
            Function: `${fn.rescue}()`,
            Prerequisite: `${fn.canPay}()`,
            Group: null,
            Trait: null
        },
        {
            Stage: RESCUE_STAGE,
            NextStage: "0",
            Option: "I don't have that much money.",
            Result: "Not my problem, come back when you have enough money.",
            Function: null,
            Prerequisite: null,
            Group: null,
            Trait: null
        }
    ];
}

export function loadRescueDialog(): void {
    const globals = window as unknown as Record<string, unknown>;
    globals[`${SCREEN}${fn.canBeRescued}`] = canBeRescued;
    globals[`${SCREEN}${fn.canPay}`] = () => Player.Money >= rescuePrice();
    globals[`${SCREEN}${fn.rescue}`] = rescue;

    hook("CharacterBuildDialog", HookPriority.OBSERVE, (args, next) => {
        const result = next(args);
        const [C, , functionPrefix] = args;
        if (C?.AccountName === TEACHER) {
            // Our lines are added after BC's own prefixing, so prefix their functions the same way.
            const lines = dialogLines().map((line) => (line.Function ? { ...line, Function: `${functionPrefix ?? ""}${line.Function}` } : line));
            C.Dialog.unshift(...lines);
        }
        return result;
    });
}
