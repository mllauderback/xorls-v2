import { Directive } from "@angular/core";
import type { Drawable } from "../../models/Drawable";
import type { Point } from "../../models/Point";
import { Selectable } from "../../models/Selectable";
import { SelectableIndex } from "../../models/SelectableIndex";
import { AbstractCanvasLayerComponent } from "./abstract-canvas-layer.component";

/**
 * A layer whose drawables can be selected. It keeps an index of them alongside its drawable list, to find the one at a
 * point quickly.
 */
@Directive()
export abstract class SelectableCanvasLayerComponent extends AbstractCanvasLayerComponent {
    private selectableIndex = new SelectableIndex();

    override add(drawable: Drawable, index?: number) {
        super.add(drawable, index);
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
}
