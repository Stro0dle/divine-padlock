/** Who may allow or refuse the wearer's anti deafen. Checked on the wearer's side. */
import { meetsRole, PutRole, type Relationship } from "./roles";

export type AntiDeafPermission = "direct" | "consent" | "denied";

export const DEFAULT_ANTI_DEAF_ROLE = PutRole.OWNER;

/** The owner needs no consent; anyone else the role lets in needs the wearer's. */
export function antiDeafPermission(role: PutRole | undefined, rel: Relationship): AntiDeafPermission {
    if (rel.isSelf) return "denied";
    if (rel.isOwner) return "direct";
    return meetsRole(role ?? DEFAULT_ANTI_DEAF_ROLE, rel) ? "consent" : "denied";
}
