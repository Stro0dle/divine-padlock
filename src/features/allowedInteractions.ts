export function setAllowedInteractions(level: AllowedInteractions): void {
    Player.AllowedInteractions = level;
    if (Player.GetDifficulty() >= Difficulty.EXTREME) LoginExtremeItemSettings(level === AllowedInteractions.Everyone);
    ServerAccountUpdate.QueueData({ ItemPermission: level, AllowedInteractions: level, ...ServerPackItemPermissions(Player.PermissionItems) }, true);
    // The server only shows the new level to the room with the next character update.
    if (ServerPlayerIsInChatRoom()) ChatRoomCharacterUpdate(Player);
}
