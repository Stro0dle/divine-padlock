import { faCheck } from "@fortawesome/free-solid-svg-icons";
import { el } from "@/sdk/ui/dom";
import { icon } from "@/sdk/ui/icons";
import { Screen } from "@/sdk/ui/screen";
import { bindZone, canvasRectOf, DEFAULT_STAGE, paintPaper, previewIn, type CanvasRect, type ZonedGroup } from "./padlockEditor/shared";

let previewCharacter: Character | null = null;

function createPreview(): Character {
    const character = CharacterCreate(Player.AssetFamily, CharacterType.NPC, "UltimatePadlock_PreviewCharacter");
    // BC lowers kneeling characters to the floor, out of the frame.
    Object.defineProperty(character, "HeightModifier", { get: () => 0, set: () => {} });
    return character;
}

export interface ZoneControls {
    row: HTMLButtonElement
    status: HTMLElement
    overlays: HTMLElement[]
    place: () => void
}

interface StageColumns { side: HTMLElement; stage: HTMLElement; sheet: HTMLElement }

export abstract class StageScreen extends Screen {
    private preview = previewIn(DEFAULT_STAGE);
    private sheet: CanvasRect | null = null;

    protected dressPreview(target: Character): void {
        previewCharacter ??= createPreview();
        ServerAppearanceLoadFromBundle(previewCharacter, previewCharacter.AssetFamily, ServerAppearanceBundle(target.Appearance));
        CharacterRefresh(previewCharacter, false);
    }

    protected stageColumns(page: HTMLElement): StageColumns {
        const sheet = page.parentElement!;
        page.classList.add("up-main--fill");
        sheet.classList.add("up-book__page--window");
        this.onDispose(() => {
            page.classList.remove("up-main--fill");
            sheet.classList.remove("up-book__page--window");
        });
        const layout = this.container({ parent: page, className: "up-sync" });
        return { side: this.container({ parent: layout, className: "up-sync__side" }), stage: this.container({ parent: layout }), sheet };
    }

    protected placeStage({ stage, sheet }: StageColumns): void {
        this.sheet = canvasRectOf(sheet);
        const rect = canvasRectOf(stage) ?? DEFAULT_STAGE;
        this.preview = previewIn(rect);
        this.container({ ...rect, className: "up-stage" });
    }

    protected zoneControls(group: ZonedGroup, onClick: () => void): ZoneControls {
        const row = el("button", "up-zone-row");
        row.type = "button";
        const tick = el("span", "up-zone-row__tick");
        tick.append(icon(faCheck));
        const status = el("span", "up-chip");
        row.append(tick, el("span", "up-zone-row__name", group.Description), status);
        const boxes = group.Zone.map((zone) => ({ zone, box: { x: 0, y: 0, width: 0, height: 0, fontSize: 2.2, tooltip: group.Description } }));
        const place = () => {
            const { x, y, zoom } = this.preview;
            for (const { zone, box } of boxes) {
                [box.x, box.y, box.width, box.height] = DialogGetCharacterZone(previewCharacter!, zone, x, y, zoom, previewCharacter!.HeightRatio);
                // BC flips zones around the full canvas, not the preview.
                if (CharacterAppearsInverted(previewCharacter!)) box.y += 2 * y + 1000 * zoom - 1000;
            }
        };
        place();
        const overlays = boxes.map(({ box }) => {
            const overlay = this.button(box);
            overlay.className = "up-el up-zone";
            return overlay;
        });
        const hover = (on: boolean) => {
            row.classList.toggle("up-zone-row--hover", on);
            for (const overlay of overlays) overlay.classList.toggle("up-zone--hover", on);
        };
        for (const node of [row, ...overlays]) bindZone(node, onClick, hover);
        return { row, status, overlays, place };
    }

    protected followHeight(zones: Iterable<ZoneControls>): void {
        const placed = [...zones];
        const height = () => `${previewCharacter!.HeightRatio}:${previewCharacter!.HeightRatioProportion}`;
        let placedFor = height();
        this.onRefresh(() => {
            if (height() === placedFor) return;
            placedFor = height();
            for (const zone of placed) zone.place();
            this.relayout();
        });
    }

    protected drawStage(): void {
        if (!previewCharacter) return;
        if (this.sheet) paintPaper(this.sheet);
        const { x, y, zoom } = this.preview;
        DrawCharacter(previewCharacter, x, y, zoom, true);
    }
}
