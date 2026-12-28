import type { Drawable } from '../../../../models/Drawable';
import type { Placeable } from '../../../../models/components/ComponentFactory';
import type { Box } from '../../../../models/orientation';
import type { Point } from '../../../../models/Point';
import type { Selectable } from '../../../../models/Selectable';
import type { SelectionBox } from '../../../../models/SelectionBox';

/**
 * What the diagram controller needs from the view it controls. The presenter implements it. The controller knows
 * nothing about canvases, layers or templates: it says what should be shown, and the view decides how.
 */
export interface DiagramView {
    /** The element the diagram is shown in. The pointer is only followed over it, and it is what gets the cursor. */
    readonly element: HTMLElement;

    /**
     * Converts a pointer position (client coordinates) to diagram coordinates, i.e. relative to the diagram origin,
     * taking into account where the diagram is on screen and how far it is panned.
     *
     * @returns The position, or null while the view can't tell yet
     */
    clientToDiagram(client: Point): Point | null;

    /**
     * Converts a pointer position (client coordinates) to the point under it on the diagram's canvases, in canvas
     * pixels.
     *
     * @returns The point, or null while the view can't tell yet
     */
    clientToCanvas(client: Point): Point | null;

    /** Whether the drawable is currently shown as a preview. */
    isPreviewing(drawable: Drawable): boolean;

    /** Shows a drawable as a preview, above the diagram. Showing one that is already there redraws it where it is now. */
    showPreview(drawable: Drawable): void;

    /** Stops showing a drawable as a preview. Does nothing if it isn't. */
    hidePreview(drawable: Drawable): void;

    /** Shows a selection box above everything else. Showing one that is already there redraws it as it is now. */
    showSelectionBox(box: SelectionBox): void;

    /** Stops showing a selection box that is shown. */
    hideSelectionBox(box: SelectionBox): void;

    /** Makes a component a regular part of the diagram, shown with the other components of its kind. */
    place(placed: Placeable): void;

    /**
     * Makes these placed components and decorations the active ones: each is on its active layer, where it is drawn as
     * selected. Any other goes back to its own layer, to the same place in the drawing order. The ones that stay active
     * are redrawn.
     */
    setActive(placed: readonly Placeable[]): void;

    /** Takes the active components and decorations out of the diagram. They don't go back to their own layers. */
    deleteActive(): void;

    /**
     * The placed selectable at a point: the one shown on top, if there are several.
     *
     * @param point The point, in diagram coordinates
     * @returns The selectable, or null if the point is on an empty part of the diagram
     */
    selectableAt(point: Point): Selectable | null;

    /**
     * The placed selectables that are fully inside an area, selected or not.
     *
     * @param area The area, in diagram coordinates
     */
    selectablesInside(area: Box): Selectable[];

    /** Sets the mouse cursor over the diagram. */
    setCursor(cursor: string): void;

    /** Gives the diagram the keyboard focus. */
    focus(): void;
}
