/**
 * Font Awesome Free icons (https://fontawesome.com, CC BY 4.0) rendered as inline SVG elements.
 *
 * Only the icon definitions are bundled (no Font Awesome CSS or web font), so icons work offline
 * and inherit `currentColor` like text.
 */
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Builds an `<svg>` element for a Font Awesome icon definition. */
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
