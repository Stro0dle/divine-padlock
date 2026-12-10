/** Built-in UI texts; the app replaces them with its translations. */
export const uiTexts = {
    confirm: () => "Confirm",
    ok: () => "OK",
    cancel: () => "Cancel",
    back: () => "Back"
};

export function setUiTexts(texts: Partial<typeof uiTexts>): void {
    Object.assign(uiTexts, texts);
}
