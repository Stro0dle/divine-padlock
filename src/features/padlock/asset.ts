/** Registration of the Divine Lockpadlock lock asset in the `ItemMisc` group. */
import padlockImage from "@/assets/divine-lockpadlock.png";
import { PADLOCK_ASSET_NAME } from "@/config";
import { t } from "@/i18n";
import { waitFor } from "@/sdk/async";
import { logger } from "@/sdk/log";

export const PADLOCK_IMAGE: string = padlockImage;

export const padlockAsset: AssetDefinition.Item = {
    Name: PADLOCK_ASSET_NAME,
    Effect: [],
    Extended: true,
    IsLock: true,
    Time: 10,
    Value: 70,
    Wear: false,
    RemoveTime: 1000,
    DynamicDescription: () => t("common.padlock")
};

export function isPadlockAsset(asset: Asset | null | undefined): boolean {
    return asset?.Name === PADLOCK_ASSET_NAME;
}

function assetSystemReady(): boolean {
    return typeof AssetAdd === "function" &&
        typeof AssetFemale3DCGExtended === "object" && AssetFemale3DCGExtended !== null &&
        AssetGroupGet("Female3DCG", "ItemMisc") != null;
}

const BOOT_TIMEOUT_MS = 60_000;

/** Waits for BC's asset system, then registers the asset and grants it to the player. */
export async function registerPadlockAsset(): Promise<boolean> {
    await waitFor(assetSystemReady, { timeoutMs: BOOT_TIMEOUT_MS });
    const group = AssetGroupGet("Female3DCG", "ItemMisc");
    if (!assetSystemReady() || !group) {
        logger.error("Divine Lockpadlock not registered: the ItemMisc asset group never became ready");
        return false;
    }
    if (!AssetGet("Female3DCG", "ItemMisc", PADLOCK_ASSET_NAME)) {
        // R134 signature: AssetAdd(Group, AssetDef, ExtendedConfig, GroupDef)
        const groupDefinition = AssetFemale3DCG.find((definition) => definition.Group === "ItemMisc");
        AssetAdd(group, padlockAsset, AssetFemale3DCGExtended, groupDefinition!);
    }
    InventoryAdd(Player, PADLOCK_ASSET_NAME, "ItemMisc");
    return true;
}
