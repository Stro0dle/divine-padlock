declare const IS_DEV: boolean;

declare module "*.png" {
    const dataUrl: string;
    export default dataUrl;
}

interface Character {
    UltimatePadlock?: import("../core/types").ModStorage
}

interface ItemProperties {
    UltimatePadlock?: boolean
}
