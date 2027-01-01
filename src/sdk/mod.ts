import bcModSdkImport, { type GetDotedPathType, type ModSDKGlobalAPI, type ModSDKModAPI, type PatchHook } from "bondage-club-mod-sdk";
import { guarded } from "./guarded";
import { logger } from "./log";

function resolveSdk(imported: unknown): ModSDKGlobalAPI {
    const candidate = imported as Partial<ModSDKGlobalAPI> & { default?: ModSDKGlobalAPI };
    if (typeof candidate?.registerMod === "function") return candidate as ModSDKGlobalAPI;
    if (typeof candidate?.default?.registerMod === "function") return candidate.default;
    throw new Error("bondage-club-mod-sdk could not be loaded");
}

const bcModSdk = resolveSdk(bcModSdkImport);

export interface ModInfo {
    name: string
    key: string
    version: string
    repository?: string
}

export enum HookPriority {
    OBSERVE = 0,
    ADD_BEHAVIOR = 1,
    MODIFY_BEHAVIOR = 5,
    OVERRIDE_BEHAVIOR = 10,
    TOP = 100
}

let info: ModInfo | null = null;
let api: ModSDKModAPI | null = null;

export function registerMod(modInfo: ModInfo): boolean {
    if (api) throw new Error(`${modInfo.name} is already registered`);
    if (bcModSdk.getModsInfo().some((mod) => mod.name === modInfo.name)) return false;
    info = Object.freeze({ ...modInfo });
    api = bcModSdk.registerMod({
        name: modInfo.name,
        fullName: modInfo.name,
        version: modInfo.version,
        repository: modInfo.repository
    });
    return true;
}

export function loadedModNames(): string[] {
    return bcModSdk.getModsInfo().map((mod) => mod.name);
}

export function modInfo(): ModInfo {
    if (!info) throw new Error("The mod is not registered yet");
    return info;
}

function requireApi(): ModSDKModAPI {
    if (!api) throw new Error("The mod is not registered yet");
    return api;
}

const missingHooks: string[] = [];

export function everyHookWorks(): boolean {
    return missingHooks.length === 0;
}

export function hook<TFunctionName extends string>(
    functionName: TFunctionName,
    priority: HookPriority,
    callback: PatchHook<GetDotedPathType<typeof globalThis, TFunctionName>>
): () => void {
    try {
        return requireApi().hookFunction(functionName, priority, guarded(functionName, callback));
    } catch (error) {
        missingHooks.push(functionName);
        logger.error(`Could not hook ${functionName}:`, error);
        return () => undefined;
    }
}

export function callOriginal<TFunctionName extends string>(
    functionName: TFunctionName,
    args: [...Parameters<GetDotedPathType<typeof globalThis, TFunctionName>>],
    context?: unknown
): ReturnType<GetDotedPathType<typeof globalThis, TFunctionName>> {
    return requireApi().callOriginal(functionName, args, context);
}
