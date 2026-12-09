export interface WornState {
    appearance: Item[]
    pose: Partial<Record<AssetPoseCategory, AssetPoseName>>
}

const copy = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

/** Assets stay shared references; everything that can change is copied. */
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
