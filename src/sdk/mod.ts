/** Only module talking to bondage-club-mod-sdk (shared registry, so mods' hooks chain). */
import bcModSdkImport, { type GetDotedPathType, type ModSDKGlobalAPI, type ModSDKModAPI, type PatchHook } from "bondage-club-mod-sdk";
import { logger } from "./log";

/** CJS interop: the bundled default import may be `{ default: api }`. */
function resolveSdk(imported: unknown): ModSDKGlobalAPI {
    const candidate = imported as Partial<ModSDKGlobalAPI> & { default?: ModSDKGlobalAPI };
    if (typeof candidate?.registerMod === "function") return candidate as ModSDKGlobalAPI;
    if (typeof candidate?.default?.registerMod === "function") return candidate.default;
    throw new Error("bondage-club-mod-sdk could not be loaded");
}

const bcModSdk = resolveSdk(bcModSdkImport);

export interface ModInfo {
    name: string
    /** Storage / network key; unique among mods. */
    key: string
    version: string
    repository?: string
}

/** Higher runs first. */
export enum HookPriority {
    OBSERVE = 0,
    ADD_BEHAVIOR = 1,
    MODIFY_BEHAVIOR = 5,
    OVERRIDE_BEHAVIOR = 10,
    TOP = 100
}

let info: ModInfo | null = null;
let api: ModSDKModAPI | null = null;

export function registerMod(modInfo: ModInfo): void {
    if (api) throw new Error(`${modInfo.name} is already registered`);
    info = Object.freeze({ ...modInfo });
    api = bcModSdk.registerMod({
        name: modInfo.name,
        fullName: modInfo.name,
        version: modInfo.version,
        repository: modInfo.repository
    });
}

export function modInfo(): ModInfo {
    if (!info) throw new Error("The mod is not registered yet");
    return info;
}

function requireApi(): ModSDKModAPI {
    if (!api) throw new Error("The mod is not registered yet");
    return api;
}

/** Dots reach into objects (`"ElementButton.CreateForAsset"`). Returns the unhook; a no-op on failure. */
export function hook<TFunctionName extends string>(
    functionName: TFunctionName,
    priority: HookPriority,
    callback: PatchHook<GetDotedPathType<typeof globalThis, TFunctionName>>
): () => void {
    try {
        return requireApi().hookFunction(functionName, priority, callback);
    } catch (error) {
        logger.error(`Could not hook ${functionName}:`, error);
        return () => undefined;
    }
}

/** Bypasses every mod's hooks. */
export function callOriginal<TFunctionName extends string>(
    functionName: TFunctionName,
    args: [...Parameters<GetDotedPathType<typeof globalThis, TFunctionName>>],
    context?: unknown
): ReturnType<GetDotedPathType<typeof globalThis, TFunctionName>> {
    return requireApi().callOriginal(functionName, args, context);
}
