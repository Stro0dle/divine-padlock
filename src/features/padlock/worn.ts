export interface WornState {
    appearance: Item[]
    pose: Partial<Record<AssetPoseCategory, AssetPoseName>>
}

const copy = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

export function wornState(): WornState {
    return {
        appearance: Player.Appearance.map((item) => ({
            ...item,
            Color: copy(item.Color),
            Craft: copy(item.Craft),
            Property: copy(item.Property)
        })),
        pose: { ...(Player.ActivePoseMapping ?? {}) }
    };
}

export function putWornBack(state: WornState): void {
    Player.Appearance = state.appearance;
    Player.ActivePoseMapping = state.pose;
}

const isClothing = (item: Item) => item.Asset.Group.Category === "Appearance";

const clothingKey = (appearance: readonly Item[]) => JSON.stringify(appearance.filter(isClothing)
    .map((item) => [item.Asset.Group.Name, item.Asset.Name, item.Color, item.Craft, item.Property])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0]))));

export function clothesChangedSince(state: WornState): boolean {
    return clothingKey(state.appearance) !== clothingKey(Player.Appearance);
}

export function clothingBundle(): ItemBundle[] {
    return ServerAppearanceBundle(Player.Appearance.filter(isClothing));
}

export function putMissingClothesBack(saved: readonly ItemBundle[]): boolean {
    let changed = false;
    for (const bundle of saved) {
        if (InventoryGet(Player, bundle.Group)) continue;
        const item = ServerBundledItemToAppearanceItem(Player.AssetFamily, copy(bundle));
        if (!item || !isClothing(item)) continue;
        Player.Appearance.push(item);
        changed = true;
    }
    return changed;
}

export function putClothesBack(state: WornState): void {
    Player.Appearance = [...Player.Appearance.filter((item) => !isClothing(item)), ...state.appearance.filter(isClothing)];
}
