import { Directive } from "@angular/core";
import type { Drawable } from "../../models/Drawable";
import type { Box } from "../../models/orientation";
import type { Point } from "../../models/Point";
import { Selectable } from "../../models/Selectable";
import { SelectableIndex } from "../../models/SelectableIndex";
import { AbstractCanvasLayerComponent } from "./abstract-canvas-layer.component";

/**
 * A layer whose drawables can be selected. It keeps an index of them alongside its drawable list, to find the one at a
 * point, or the ones in an area, quickly.
 */
@Directive()
export abstract class SelectableCanvasLayerComponent extends AbstractCanvasLayerComponent {
    private selectableIndex = new SelectableIndex();
    /** Counts up with every new drawable. Kept after a drawable is removed, so it can go back to its place. */
    private drawOrder = new WeakMap<Drawable, number>();
    private nextOrder = 0;

    /**
     * Adds a drawable on top of the others, or back in its old place in the drawing order if it was on the layer before.
     * Call redrawAll after putting one back, so the ones above it are drawn over it.
     */
    override add(drawable: Drawable) {
        const order = this.drawOrder.get(drawable);
        if (order === undefined) {
            this.drawOrder.set(drawable, this.nextOrder++);
            super.add(drawable);
        } else {
            const above = this.drawableList.findIndex(other => this.drawOrder.get(other)! > order);
            super.add(drawable, above === -1 ? undefined : above);
        }
        if (drawable instanceof Selectable) this.selectableIndex.add(drawable);
    }

    override removeByIndex(index: number) {
        const drawable = this.drawableList[index];
        super.removeByIndex(index);
        if (drawable instanceof Selectable) this.selectableIndex.remove(drawable);
    }

    override removeDrawable(drawable: Drawable) {
        super.removeDrawable(drawable);
        if (drawable instanceof Selectable) this.selectableIndex.remove(drawable);
    }

    /**
     * The selectable at a point on this layer: the one drawn on top, if there are several.
     * @param point The point, in diagram coordinates
     * @returns The selectable, or null if there is none
     */
    selectableAt(point: Point): Selectable | null {
        const found = this.selectableIndex.allAt(point);
        if (found.length <= 1) return found[0] ?? null;
        // later in the drawable list is drawn over earlier
        const topIndex = Math.max(...found.map(selectable => this.drawableList.indexOf(selectable as Selectable & Drawable)));
        return this.drawableList[topIndex] as Selectable & Drawable;
    }

    /**
     * The selectables on this layer that are fully inside an area, in the order they are drawn.
     * @param area The area, in diagram coordinates
     */
    selectablesInside(area: Box): Selectable[] {
        const orderOf = (selectable: Selectable) => this.drawOrder.get(selectable as Selectable & Drawable)!;
        return this.selectableIndex.allInside(area).sort((a, b) => orderOf(a) - orderOf(b));
    }
}
