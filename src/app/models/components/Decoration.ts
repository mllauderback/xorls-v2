import type { Drawable } from "../Drawable";
import type { Ghostable } from "../Ghostable";
import type { Point } from "../Point";
import type { Selectable } from "../Selectable";
import type { ComponentType } from "./Component";

/**
 * Something placed in a diagram only to be looked at. Unlike a Component it takes no part in the logic: it has no nodes
 * to connect and carries no signal.
 */
export interface Decoration extends Drawable, Selectable, Ghostable {
    /**
     * Identifies this component for as long as it exists, including while it is still a ghost. The store refers to
     * a selected component by this id instead of holding the instance, so that its state is plain data.
     */
    readonly id: string;
    readonly type: ComponentType;
    position: Point;
}
