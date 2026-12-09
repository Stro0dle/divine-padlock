/** Font Awesome Free icons (CC BY 4.0) as inline SVG; no FA CSS or font bundled. */
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";

const SVG_NS = "http://www.w3.org/2000/svg";

export function icon(definition: IconDefinition): SVGElement {
    const [width, height, , , pathData] = definition.icon;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.classList.add("up-icon");
    for (const d of Array.isArray(pathData) ? pathData : [pathData]) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", d);
        svg.append(path);
    }
    return svg;
}
