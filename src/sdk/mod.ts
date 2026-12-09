/**
 * Mod registration and function hooking.
 *
 * Hooks go through the community `bondage-club-mod-sdk`: it is the shared registry every BC mod
 * uses, so hooks from different mods chain instead of overwriting each other and conflicts are
 * reported. This module is the only place that talks to it.
 */
import bcModSdkImport, { type GetDotedPathType, type ModSDKGlobalAPI, type ModSDKModAPI, type PatchHook } from "bondage-club-mod-sdk";
import { logger } from "./log";

/**
 * The SDK ships as CommonJS with `exports.default`. Bundled from an ESM package, the default
 * import is the whole `exports` object (`{ default: api }`), not the API: unwrap it.
 */
function resolveSdk(imported: unknown): ModSDKGlobalAPI {
    const candidate = imported as Partial<ModSDKGlobalAPI> & { default?: ModSDKGlobalAPI };
    if (typeof candidate?.registerMod === "function") return candidate as ModSDKGlobalAPI;
    if (typeof candidate?.default?.registerMod === "function") return candidate.default;
    throw new Error("bondage-club-mod-sdk could not be loaded");
}

const bcModSdk = resolveSdk(bcModSdkImport);

export interface ModInfo {
    /** Display name, e.g. "Divine Lockpadlock". */
    name: string
    /** Storage / network key, e.g. "ULTIMATE_PADLOCK". Must be unique among mods. */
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

/**
 * Hooks a BC function (dots reach into objects, e.g. `"ElementButton.CreateForAsset"`).
 * Returns a function removing the hook. A failure is logged and yields a no-op remover.
 */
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

/** Calls the unmodified BC function, bypassing every mod's hooks. */
export function callOriginal<TFunctionName extends string>(
    functionName: TFunctionName,
    args: [...Parameters<GetDotedPathType<typeof globalThis, TFunctionName>>],
    context?: unknown
): ReturnType<GetDotedPathType<typeof globalThis, TFunctionName>> {
    return requireApi().callOriginal(functionName, args, context);
}
