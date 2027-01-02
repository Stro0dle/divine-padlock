export interface ChangelogEntry {
    version: string
    changes: string[]
}

export const CHANGELOG: readonly ChangelogEntry[] = [
    {
        version: "1.31.0",
        changes: [
            "The clothes lock is no longer set on each padlock: \"Lock the outfit\" is now the general \"Block changing clothes\" option. While you wear a Divine Padlock, you can't change your clothes, and a menu sets who else can. Padlocks that had it on are converted.",
            "\"Block changing clothes\" also covers the wardrobe, whole outfits and undo.",
            "New \"Locked slots\" page: pick slots on the body, like for sync. While you wear a Divine Padlock, what is in them can't be taken off or swapped, even items that can't take a padlock, like ropes. Only your owner and whoever set the slots can change them, or the role and the members you choose. Opening your last Divine Padlock frees them.",
            "Each locked slot can have its own timer, with the same options as a padlock timer: legs locked for good, collar until a date. It can also take the item off.",
            "New second timer: with \"Only while online\" on, you can add a timer in real time. The padlock opens when the first one ends, or when both have.",
            "The time left now shows next to the unlock time.",
            "When a setting blocks an action, a message now names the setting and who set it.",
            "Players you know, or who are in the room, now show by name instead of only a member number.",
            "Features the other player's version doesn't have are greyed out, with a note, until they update.",
            "This changelog has a new look: what is new, changed and fixed is now listed separately.",
            "New \"Allowed interactions\" section in the padlock settings: the game's own setting, which can now be locked. You choose who else can change or lock it: your owner directly, others if you accept. Nobody can choose a level that would shut themselves out, so only your owner can set \"Owner only\".",
            "New \"Hide online friends when blind\" option, off by default: when fully blind, you only see and beep the friends you listed, WCE included. You can still answer beeps. Thanks to Bawoo.",
            "\"Erase all my data\" now works with a Divine Padlock on, and opens your Divine Padlocks: at once on Regular difficulty or lower, after 3 days on Hardcore, after 7 days on Extreme or in strict mode. During the wait nothing opens, your owner and those who locked you are told, and only you can cancel.",
            "New message in the chat when a new version is out while you are playing. It also shows on the Overview page until you reload.",
            "A combination is only checked once you press \"Confirm\". With tied hands, the right one may take a few tries.",
            "Single key: your answer to a request covers all of that person's requests for 10 minutes. After a no, they are told when they can ask again.",
            "Permanent strict mode is turned off for everyone. Strict mode itself stays on, with its usual rules.",
            "Only the wearer can make strict mode permanent now, never the owner, after four confirmations. It gives up \"Erase all my data\", and no longer lifts when the owner is away. A full-collar owner can still lift it, if the wearer agrees.",
            "Fix: password managers (Bitwarden, 1Password…) no longer fill in the padlock fields.",
            "Fix: a Divine Padlock set to the Mistress base lock needs the Mistress key to open, and only those who have the Mistress Padlock can choose it. Whoever placed it, the listed members, the owner and the lovers don't need the key.",
            "Fix: AFC lovers can put on, change and remove Divine Padlocks set to the Lovers base lock.",
            "Fix: on the Sync page, a character kneeling, on all fours or upside down stays in the frame, with the zones on the body.",
            "Fix: two changes saved in quick succession are no longer taken for an attempt to remove the padlock, which could also add penalty time.",
            "Fix: in room games, or with a portal remote, what someone else tries on a padlock is still blocked, but no longer blamed on the wearer.",
            "Fix: changing several padlocks in a row no longer repeats the same message in the chat.",
            "An error in the mod no longer blocks the game.",
            "A message at login tells you when part of the mod doesn't work with the current version of the game.",
            "Fix: players with Divine Padlock sometimes didn't show as having it until you logged in again. Both players need this version.",
            "Fix: changes made while the connection drops are saved again once you are back online.",
            "Fix: on a phone held upright, the left page of the book scrolls, so every menu can be reached, and labels are no longer squeezed by the menus next to them.",
            "Fix: someone who was untied while you were away is no longer tied up again when you see them.",
            "Fix: repairing a padlocked item no longer undoes clothes changed by someone else.",
            "Fix: clothes you don't own are kept at login when your clothes are locked."
        ]
    },
    {
        version: "1.30.0",
        changes: [
            "New look: the settings open as a book. Each section turns a page; close it with the padlock clasp or Escape. On small screens it switches to a compact layout.",
            "Notifications are parchment notes with a wax seal.",
            "Passwords up to 64 characters, spaces allowed. New PINs are 8 to 16 digits.",
            "New \"Block OOC while deaf\" option, under \"Block anti deafen\". Works with MPA.",
            "New \"Block removing and changing restraints\" option: under a Divine Padlock, you can't take off or swap any of your restraints yourself, by struggling or with another mod. Other players, timers and the safeword still work.",
            "New \"Block changing clothes\" option: while bound under a Divine Padlock, other mods can't change your clothes. Both options are off by default; the owner sets them, others you allow need your consent.",
            "The anti-cheat only guards the items with a Divine Padlock: WCE auto-struggle works on your other restraints, strict mode included, and release buttons take off everything else.",
            "Keyholders see who locked your settings and who turned on each block.",
            "BC Cleanse: a message asks you to uninstall it; in strict mode your owner gets a beep.",
            "Leaving a room through BC or the addon is no longer counted as a cheat. Calling the maids is only refused in strict mode.",
            "New \"Erase all my data\" button (Overview > Data), only when you wear no Divine Padlock.",
            "Much smaller save: you only keep track of the padlocks you placed, one backup copy instead of three, and a shorter log.",
            "The log keeps the last 30 events: padlocks placed and opened, strict mode changes and cheat attempts. Settings changes are no longer logged.",
            "Fix: AFC lovers count as lovers when a padlock is removed."
        ]
    },
    {
        version: "1.29.0",
        changes: [
            "Owner absence: if the owner isn't seen for 30 days, \"Owner can't be changed\" and a strict mode set by the owner lift until they come back.",
            "Padlocks removed while your addon couldn't check are put back, and retried until they are.",
            "Losing a lover or owner turns Lovers/Owner padlocks into Exclusive ones instead of removing them.",
            "Server time jumps are refused: changing the clock no longer speeds up timers.",
            "Fix for BC R135: outfit protection works again when someone changes your whole outfit."
        ]
    },
    {
        version: "1.28.0",
        changes: [
            "Profiles: new, rename and duplicate buttons.",
            "Keyholders: your padlocks go back on by themselves when the wearer's addon stops responding or an item comes off. The alert messages are gone.",
            "Keyholders can turn the Owner, Lovers and Mistress Padlocks they placed into Divine Padlocks, with the same keyholders.",
            "Sturdier loading: the mod tries again until it is loaded, and loads faster after the first time."
        ]
    },
    {
        version: "1.27.0",
        changes: [
            "New \"Block BCX\" option: BCX global settings, modules and data reset are greyed out.",
            "A block turned on by someone else can't be lifted by the wearer.",
            "Turning a block on asks the wearer; lifting it doesn't.",
            "Keyholders are told when strict mode is lifted without them, or when the addon is off in strict mode.",
            "Fixes: no greyed BCX unlock button on padlocks you have no key to; better FPS; /dlock padlocks no longer left as plain Exclusive Padlocks."
        ]
    },
    {
        version: "1.26.0",
        changes: [
            "New /help dlock: every Divine Padlock command.",
            "Keyholders can ask to turn on or lock strict mode; the wearer accepts each time.",
            "While d-locked: leaving your owner, lowering the difficulty and removing the owner collar are blocked, console included.",
            "More console cheats blocked: edited save, strict mark, packets sent straight to the server.",
            "Anti garble and anti deafen are now \"Block\" options: ticked means blocked.",
            "Lighter on the network, for phones: /dlock and anti-cheat restores send much less.",
            "Unreadable save: a chat notice, and a permanent strict mode comes back.",
            "Fixes: padlocks from a room sync are no longer self-placed; padlock swaps through /rdress."
        ]
    },
    {
        version: "1.25.0",
        changes: [
            "Strict mode: a full-collar owner can make it permanent or lift that, even if the wearer turned it on.",
            "New \"Owner can't be changed\": full collar only, both must agree to turn it on and off.",
            "The owner can change the wearer's padlock settings from the profile page and lock them.",
            "Anti garble option: the owner or the wearer can block WCE's anti garble while a d-locked gag is worn.",
            "Anti deafen option: the owner changes it directly, others the wearer allows need her consent. A selector sets who can change it.",
            "Blocked anti deafen: WCE's and BC's \"Show ungarbled contents\" box too, except the BCX rule \"Hearing whitelist\".",
            "Strict mode, d-locked: WCE lockpick hints, auto struggle, layering while bound and IM beeps past BCX rules are blocked.",
            "/dlock locks every lockable item whatever the layers, and works on yourself while bound.",
            "More ULTRAbc cheat commands blocked: /pose2, /allcolor, /colorchanger, /mapx, /mapy, /timercell, /login.",
            "Locked outfit: clothes BC drops at login are put back.",
            "Settings changed by your own game (LSCG, vibrator modes, inflation) are kept.",
            "Keyholder alert: one \"Re-lock all\" button and a folded item list.",
            "Sturdier loading: an error message if the padlock did not load."
        ]
    },
    {
        version: "1.24.2",
        changes: [
            "Lock the outfit: only the clothes are locked. Anyone can still add or remove items.",
            "Lock the outfit: also holds the wearer. Her Dress button turns red; she can still tie herself.",
            "More cheat commands blocked on yourself (ULTRAbc). Outfit commands only when the outfit is locked.",
            "/infolock is blocked only when the padlock hides its settings or timer.",
            "Inspect the lock works on your own items from someone else's menu."
        ]
    },
    {
        version: "1.24.1",
        changes: [
            "Remote wardrobe: a Divine Padlock can be put on. It belongs to whoever put it.",
            "Remote wardrobe: Inspect the lock opens the padlock's settings, from any room: combination, removal, sync and log.",
            "Remote wardrobe: back to the item list after each action.",
            "Remote wardrobe: a keyholder's changes are no longer seen as cheat attempts.",
            "An outfit pasted on yourself: its padlocks are yours, as an exclusive padlock, with 5 minutes to change or remove them."
        ]
    },
    {
        version: "1.24.0",
        changes: [
            "New command /dlock (member number or name): a Divine Padlock on every free lockable item.",
            "New timer option \"Remove the item when it ends\".",
            "Other mods' commands (/release, /strip...) are no longer blocked when aimed at another player.",
            "The wearer can read the note, even with hidden settings.",
            "Badge above players who use Divine Padlock, with its version on hover.",
            "Divine Padlock button on profiles: the strict mode page, with every detail. Their owner can turn it on, off or lock it there.",
            "Remote wardrobe: choice between restraints and wardrobe.",
            "Remote wardrobe: Undo also removes the restraints and locks that were added, and only reverts what was changed.",
            "Remote wardrobe: nothing is sent or announced when nothing changed.",
            "Remote wardrobe: the owner can turn it on and lock it.",
            "Strict mode: option to turn off the remote wardrobe Undo.",
            "Remaining texts translated."
        ]
    },
    {
        version: "1.23.1",
        changes: [
            "You can remove a padlock you put on yourself again during its first 5 minutes. After that, you still can't.",
            "Players without item permissions can still view the padlock's settings.",
            "Room messages are in your language.",
            "AFC lovers count as lovers.",
            "New base lock: Mistress Padlock."
        ]
    },
    {
        version: "1.23.0",
        changes: [
            "You can never remove a padlock you put on yourself. You can still change it for 5 minutes.",
            "Padlocks opening at the same time are announced in one line.",
            "Repeated room messages (cheat attempts, escapes, wrong combinations, settings changes) are grouped.",
            "The log shows what was changed in the settings.",
            "Base lock moved to the Keyholders page.",
            "Clearer texts in every language."
        ]
    },
    {
        version: "1.22.0",
        changes: [
            "New option \"Lock the outfit\": only keyholders change the wearer's clothes or items.",
            "With hidden settings, the wearer still sees who placed the padlock and its lock.",
            "The padlock can be inspected while blind, with its settings visible.",
            "New timer option \"Only while online\": time offline doesn't count.",
            "New languages: French, German, Spanish, Portuguese, Italian, Polish, Ukrainian, Traditional Chinese, Japanese and Korean. Chinese and Russian redone.",
            "New English texts.",
            "Remote wardrobe: /connect is now /rdress.",
            "Remote wardrobe: member numbers that can always connect.",
            "Remote wardrobe: Undo button for 5 min after a change.",
            "Remote wardrobe: changes and undos in the log.",
            "Remote wardrobe: at most 3 connection attempts per minute per person.",
            "Remote wardrobe: all texts translated."
        ]
    },
    {
        version: "1.21.1",
        changes: [
            "The project moved to github.com/Stro0dle/divine-padlock."
        ]
    },
    {
        version: "1.21.0",
        changes: [
            "Single key: whitelist and above turn it on directly, others need the wearer's consent.",
            "The padlock shows as Divine Padlock in BC's menus."
        ]
    },
    {
        version: "1.20.4",
        changes: [
            "Chinese and Russian texts redone."
        ]
    },
    {
        version: "1.20.3",
        changes: [
            "New padlock image."
        ]
    },
    {
        version: "1.20.2",
        changes: [
            "Cancelling an escape attempt also adds the penalty."
        ]
    },
    {
        version: "1.20.1",
        changes: [
            "New English texts."
        ]
    },
    {
        version: "1.20.0",
        changes: [
            "Renamed to Divine Padlock."
        ]
    },
    {
        version: "1.19.2",
        changes: [
            "Single key: the wearer's owner keeps a key too, as a safety."
        ]
    },
    {
        version: "1.19.1",
        changes: [
            "Darker, easier to read text."
        ]
    },
    {
        version: "1.19.0",
        changes: [
            "Strict mode no longer locks your item permission, black and ghost lists, ownership or outfit."
        ]
    },
    {
        version: "1.18.0",
        changes: [
            "The penalty now also applies to failed escapes: struggling or picking the lock adds time to the timer."
        ]
    },
    {
        version: "1.17.0",
        changes: [
            "Single key option (Keyholders tab): only whoever placed the padlock can unlock it.",
            "From someone who is not your friend or closer, it needs your OK."
        ]
    },
    {
        version: "1.16.2",
        changes: [
            "The Magic School witch no longer removes padlocks."
        ]
    },
    {
        version: "1.16.1",
        changes: [
            "Softer, darker colors, easier on the eyes."
        ]
    },
    {
        version: "1.16.0",
        changes: [
            "Ivory and gold look for every screen."
        ]
    },
    {
        version: "1.15.4",
        changes: [
            "New look for confirmation windows."
        ]
    },
    {
        version: "1.15.3",
        changes: [
            "Plainer buttons."
        ]
    },
    {
        version: "1.15.2",
        changes: [
            "Even shorter room messages."
        ]
    },
    {
        version: "1.15.1",
        changes: [
            "Shorter, clearer texts and room messages."
        ]
    },
    {
        version: "1.15.0",
        changes: [
            "Ultimate Padlock is now Divine Padlock: a new winged gold padlock, and a gold and ivory look for every screen. Your settings and padlocks are kept."
        ]
    },
    {
        version: "1.14.3",
        changes: [
            "Lighter saving: unchanged data is no longer sent again to the server or to the room, and keyholder records of players not seen for 90 days are cleared."
        ]
    },
    {
        version: "1.14.2",
        changes: [
            "The padlock log shows 10 lines per page, with Newer / Older buttons."
        ]
    },
    {
        version: "1.14.1",
        changes: [
            "The padlock log and the keyholder alerts show items by the name you see in the game (\"Shiny Armbinder\") instead of their technical name (\"ShinyArmbinder\")."
        ]
    },
    {
        version: "1.14.0",
        changes: [
            "Language choice in the mod's settings (Overview → Display): same as Bondage Club, English, 简体中文 or Русский."
        ]
    },
    {
        version: "1.13.0",
        changes: [
            "Commands (/unlock, /leave, /naked...) are only ever blocked while you wear at least one Divine Padlock, strict mode included.",
            "New text when you look at an item held by a Divine Padlock."
        ]
    },
    {
        version: "1.12.0",
        changes: [
            "New wording everywhere: room messages (combination, timer, cheat attempts, padlock coming back), notifications and settings were rewritten. \"Remote control\" is now called \"Remote wardrobe\" (still /connect)."
        ]
    },
    {
        version: "1.11.0",
        changes: [
            "A padlock you put on yourself can be changed or removed by you for 5 minutes only. After that you cannot open or change it yourself, not even with its combination: only its keyholders, its timer, or someone else with the combination can.",
            "No more false \"padlock disappeared\" alerts after a normal unlock: the wearer's mod now tells how the padlock came off even to someone who no longer holds its key. These alerts only go to whoever put the padlock on."
        ]
    },
    {
        version: "1.10.0",
        changes: [
            "Chinese translation (Simplified): used when Bondage Club is set to Chinese.",
            "Penalty: besides the presets, a custom duration can be typed (from 1 min to 30 days, e.g. 45, 2h, 3d).",
            "Blocked cheat attempts are announced in the room without their technical label (\"release button\" etc.); the label stays in the padlock's log."
        ]
    },
    {
        version: "1.9.0",
        changes: [
            "Penalty: each wrong combination entered on a padlock, by the wearer or by anyone else, now also adds the padlock's penalty to its timer. The room is told who entered it. Set it in the padlock's Protection tab (only on a running timer)."
        ]
    },
    {
        version: "1.8.1",
        changes: [
            "Strict mode can be made permanent at any time, even while tied up or wearing padlocks: only turning it off is restricted.",
            "Your BC owner can keep you from turning strict mode off (button on the padlock's Overview and Protection pages, or /strict <number> lock), even if you did not allow keyholder locks. Only your owner can then unlock it."
        ]
    },
    {
        version: "1.8.0",
        changes: [
            "Timer: keyholders can add or remove time in one click (+1 h, +1 day, −1 h, −1 day) and hide the end date from the wearer, who then only sees that a timer runs.",
            "Cheat penalty (per padlock, Protection tab): each cheat attempt by the wearer adds 15 min to 1 day to the padlock's timer. Only on a running timer, once per attempt.",
            "Strict mode: your item permission cannot be made stricter (the safeword's change included), your owner and the keyholders of your padlocks cannot be put on your black or ghost list, and you cannot change your own outfit while you wear a Divine Padlock.",
            "Permanent strict mode: you cannot break your ownership yourself. Your owner can still release you."
        ]
    },
    {
        version: "1.7.0",
        changes: [
            "Strict mode: the safeword frees nothing. BC's safeword still runs, then everything you wore (restraints, locks, clothes, pose) is put back right away, even outside a room and even for items without a Divine Padlock."
        ]
    },
    {
        version: "1.6.1",
        changes: [
            "When a wearer's mod is missing, stops answering or is switched off, only the player who put the padlock on is warned: other keyholders and the rest of the room are not."
        ]
    },
    {
        version: "1.6.0",
        changes: [
            "Strict mode blocks the cheat commands of other mods (ULTRAbc, BCAR, WCE...), even without a padlock: escaping restraints, changing the outfit, cheating stats or maps. Commands that leave the room (/leave, /quit, /wcegotoroom...) are only refused while you could not leave normally.",
            "Divine Padlock can no longer be switched off in its settings while strict mode is on.",
            "Permanent strict mode is now shown on your account: when you are in a room without the mod running, the other players who have it are warned."
        ]
    },
    {
        version: "1.5.2",
        changes: [
            "Someone without Divine Padlock who removes a padlocked item (or its lock) no longer counts as a keyholder: the item is put back as it was, with its padlock and settings. Only keyholders running the mod can open it.",
            "Keyholder alert: the Re-lock button now puts the vanished item itself back (same colours and crafted item), then the padlock and its settings. The combination has to be set again, since it never leaves the wearer."
        ]
    },
    {
        version: "1.5.1",
        changes: [
            "Fixed the Divine Padlock icon repeating down the screen on an item's tile at some window sizes."
        ]
    },
    {
        version: "1.5.0",
        changes: [
            "Strict mode now stays on for at least 7 days once you turn it on (and still while you wear a padlock).",
            "After those 7 days, when you are not tied up and wear no padlock, you can make strict mode permanent: nobody can ever turn it off again.",
            "Your BC owner can turn your strict mode on and off at any time (padlock's Overview page or /strict <member number> on|off), unless you made it permanent. While they turned it on, only they can turn it off.",
            "New option: let your keyholders lock strict mode. Once locked, only that keyholder or your owner can unlock it (/strict <member number> lock|unlock).",
            "Opaque padlocks: a blind wearer cannot see their padlock's settings, and keyholders can hide them from the wearer with a new option on the Protection page.",
            "The log records strict mode changes."
        ]
    },
    {
        version: "1.4.2",
        changes: [
            "Fixed the close button (top right) not responding to clicks."
        ]
    },
    {
        version: "1.4.1",
        changes: [
            "The settings window fills the whole screen again: the side menu is a full-height pane with the title, and the pages use the rest of the width while keeping rows easy to read."
        ]
    },
    {
        version: "1.4.0",
        changes: [
            "The settings window is narrower and centred: the side menu is as tall as its items, and the pages sit right next to it.",
            "Every page of the padlock editor now has a title, and the texts are shorter and clearer.",
            "Remote control options are greyed out while remote control is off.",
            "Sync: the character is placed inside its frame at any window size, and the padlock being edited no longer shows as 'Different'.",
            "Dates are shown without seconds."
        ]
    },
    {
        version: "1.3.0",
        changes: [
            "Simpler interface laid out like the macOS settings: one column of grouped rows, explanations under each group, pop-up menus for roles and base locks. The banner, stat cards and per-card icons are gone."
        ]
    },
    {
        version: "1.2.0",
        changes: [
            "Apple-style interface: grey grouped cards, iOS switches and segmented controls, coloured icon tiles in the side menu, and Font Awesome icons.",
            "BCAR ear wiggling, tail wagging and wing flapping no longer trigger the 'external wardrobe button' bypass alert while you are restrained.",
            "The padlock editor now starts on the padlock's current combination type (password or PIN)."
        ]
    },
    {
        version: "1.1.0",
        changes: [
            "New interface: a dark bronze window with a side menu. Padlock, Profiles and Remote control are now pages of one settings window, and the padlock editor shows the padlock's status and ways to unlock at a glance.",
            "Syncing: padlocks can be picked from a list or on the character, every part of a zone is clickable (both arms, both hands...), the selection always stays visible, clicks on buttons no longer select zones by accident, and 'Select all' / 'Clear' were added.",
            "Syncing: padlocks that already use the chosen settings are recognised, and zones that the chosen profile cannot be applied to are deselected.",
            "Fixed raw <b> tags shown in the padlock editor."
        ]
    },
    {
        version: "1.0.0",
        changes: [
            "First release: the Divine Padlock, padlock profiles & syncing, and remote control.",
            "Combinations are hashed with PBKDF2 and never leave the wearer; wrong attempts lock the sender out for longer each time, even after a reload.",
            "Timers follow the server time: changing the computer's date no longer opens them.",
            "Protection cannot be switched off while a padlock is worn. Optional strict mode chosen by the wearer.",
            "Keyholders keep their own record of their padlocks, can read the wearer's padlock log and are alerted (with a re-lock button) when a padlock vanishes without a recorded unlock or the wearer's mod stops answering.",
            "Fixed the Magic School rescue dialog and the room-sync timing for Bondage Club R134."
        ]
    }
];
