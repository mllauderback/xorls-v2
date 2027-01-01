import type { Point } from "../Point";
import type { Decoration } from "./Decoration";
import { ComponentType } from "./Component";
import { Selectable, BoundingBox } from "../Selectable";
import { Property, Orientation, PropertyRecord } from "../Property";
import { orient, type Affine, type Box } from "../orientation";

/** How many font pixels a cell is: a cell's size on the screen at the default grid spacing and no zoom. */
const FONT_PIXELS_PER_CELL = 20;
/** The space between the text and each side of its box: 4 font pixels, in cells. */
const TEXT_MARGIN = 4 / FONT_PIXELS_PER_CELL;
/**
 * The size text is measured and written at, in pixels, before it is scaled to its Font Size. Browsers round the
 * measurements of small fonts, and space their characters differently, so using one large size for both keeps the box
 * on the text at any Font Size and zoom.
 */
const MEASURED_FONT_SIZE = 100;
/** What is written in the diagram while the Label is empty, so there is always something to see and select. */
const PLACEHOLDER = 'Text';

/**
 * Text written in the diagram: its Label, or a placeholder while that is empty, in its Font Size. The Font Size is in
 * pixels at the default grid spacing and no zoom, and the text scales with the diagram like everything else in it.
 *
 * Its box wraps what is drawn of the text, with a margin of 4 pixels on each side, in the same pixels as the Font Size.
 * It isn't whole cells: text has no pins to keep on the grid.
 *
 * The whole text turns to face its orientation, around the middle of its box: it reads downward facing south, upward
 * facing north, and is upside down facing west. It is never mirrored.
 */
export class Text extends Selectable implements Decoration {
    /** The top-left corner of the text's box when it faces east, in diagram coordinates. */
    position: Point;
    readonly id: string = crypto.randomUUID();
    readonly type: ComponentType = ComponentType.Text;
    /** The font family. */
    readonly font = 'monospace';
    isGhost = false;

    constructor(position: Point) {
        super(new PropertyRecord({
            'Orientation': new Property(Orientation.east),
            'Label': new Property(''),
            'Font Size': new Property(14)
        }));
        this.position = position;
    }

    /** Writes the text in the colour the layer strokes in, a margin in from the sides of its box. */
    draw(ctx: OffscreenCanvasRenderingContext2D): void {
        const { transform: { a, b, c, d, e, f }, start, scale } = this.layout();
        ctx.save();
        ctx.transform(a, b, c, d, e, f);
        ctx.transform(scale, 0, 0, scale, start.x, start.y);
        ctx.fillStyle = ctx.strokeStyle;
        setFont(ctx, this.font);
        ctx.fillText(this.text, 0, 0);
        ctx.restore();
    }

    /** The box around the text, facing its orientation. */
    getBoundingBox(): BoundingBox {
        return BoundingBox.covering(this.layout().box, this.position);
    }

    /** The text that is written: the Label property, or the placeholder while it is empty. */
    get text(): string {
        return this.properties.get('Label')!.value as string || PLACEHOLDER;
    }

    /** The font size, from the Font Size property, so the panel and the drawing agree. */
    get fontSize(): number {
        return this.properties.get('Font Size')!.value as number;
    }

    get orientation(): Orientation {
        return this.properties.get('Orientation')!.value as Orientation;
    }

    protected get displayName(): string {
        return this.type;
    }

    /**
     * Where the text goes.
     * @returns The transform from facing east to facing its orientation, the box it then covers, where its baseline
     * starts facing east, and how many cells a pixel is of the size it is measured and written at
     */
    private layout(): { transform: Affine, box: Box, start: Point, scale: number } {
        const { x, y } = this.position;
        const scale = this.fontSize / FONT_PIXELS_PER_CELL / MEASURED_FONT_SIZE;
        const drawn = measureText(this.text, this.font);
        const eastBox = {
            left: x,
            top: y,
            width: drawn.width * scale + 2 * TEXT_MARGIN,
            height: drawn.height * scale + 2 * TEXT_MARGIN,
        };
        return {
            ...orient(this.orientation, eastBox, false),
            start: { x: x + TEXT_MARGIN - drawn.left * scale, y: y + TEXT_MARGIN - drawn.top * scale },
            scale,
        };
    }
}

/** Text is measured and written with the same font settings, so it is drawn where it was measured. */
function setFont(ctx: OffscreenCanvasRenderingContext2D, font: string): void {
    ctx.font = `${MEASURED_FONT_SIZE}px ${font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
}

let measuringContext: OffscreenCanvasRenderingContext2D | null = null;

/**
 * Measures the box around what is drawn of a text, from the start of its baseline, in pixels at MEASURED_FONT_SIZE.
 * Text with nothing to draw has no size.
 */
function measureText(text: string, font: string): Box {
    measuringContext ??= new OffscreenCanvas(1, 1).getContext('2d')!;
    setFont(measuringContext, font);
    const { actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent } = measuringContext.measureText(text);
    return {
        left: -actualBoundingBoxLeft,
        top: -actualBoundingBoxAscent,
        width: Math.max(0, actualBoundingBoxLeft + actualBoundingBoxRight),
        height: Math.max(0, actualBoundingBoxAscent + actualBoundingBoxDescent),
    };
}
