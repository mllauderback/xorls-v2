import { canvasToDiagram, diagramToCanvas } from "../services/render/view-transform";
import type { Drawable, DrawState } from "./Drawable";
import type { Point } from "./Point";

/**
 * The box drawn by dragging over the diagram, from where the drag started to where the pointer is, in any direction.
 * It is in diagram coordinates, so it stays over the same part of the diagram when the view changes.
 */
export class SelectionBox implements Drawable {
    constructor(readonly start: Point, public end: Point) { }

    /** Adds the box to the path. The corners are in the middle of a pixel, so lines 1 pixel wide are sharp. */
    draw(ctx: OffscreenCanvasRenderingContext2D, state: DrawState): void {
        const from = this.pixelCenter(this.start, state);
        const to = this.pixelCenter(this.end, state);
        ctx.rect(from.x, from.y, to.x - from.x, to.y - from.y);
    }

    /** The middle of the canvas pixel a point is in, in diagram coordinates. */
    private pixelCenter(point: Point, state: DrawState): Point {
        const pixel = diagramToCanvas(state, point);
        return canvasToDiagram(state, { x: Math.floor(pixel.x) + 0.5, y: Math.floor(pixel.y) + 0.5 });
    }
}
