import type { Point } from "../Point";
import type { Decoration } from "./Decoration";
import { ComponentType } from "./Component";
import { Selectable, BoundingBox } from "../Selectable";
import { Property, Orientation, PropertyRecord } from "../Property";
import { orient } from "../orientation";

/** How many font pixels a cell is: a cell's size on the screen at the default grid spacing and no zoom. */
const FONT_PIXELS_PER_CELL = 20;
/** The space between the text and each side of its box, in font pixels. */
const TEXT_MARGIN = 4;
/**
 * The size text is measured and written at, in pixels, before it is scaled to its Font Size. Browsers round the
 * measurements of small fonts, and space their characters differently, so using one large size for both keeps the box
 * on the text at any Font Size and zoom.
 */
const MEASURED_FONT_SIZE = 100;

/** Where the drawn part of a text is, from the start of its baseline. */
interface TextExtent {
    left: number;
    top: number;
    width: number;
    height: number;
}

/**
 * Text written in the diagram: its Label, in its Font Size. The Font Size is in pixels at the default grid spacing and no
 * zoom, and the text scales with the diagram like everything else in it.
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
            'Label': new Property('Text'),
            'Font Size': new Property(14)
        }));
        this.position = position;
    }

    /** Writes the text in the colour the layer strokes in, a margin in from the sides of its box. */
    draw(ctx: OffscreenCanvasRenderingContext2D): void {
        const { left, top } = this.extent();
        const margin = TEXT_MARGIN / FONT_PIXELS_PER_CELL;
        const scale = this.scale;
        const { a, b, c, d, e, f } = this.oriented().transform;
        ctx.save();
        ctx.transform(a, b, c, d, e, f);
        ctx.transform(scale, 0, 0, scale, this.position.x + margin - left, this.position.y + margin - top);
        ctx.fillStyle = ctx.strokeStyle;
        setFont(ctx, this.font);
        ctx.fillText(this.text, 0, 0);
        ctx.restore();
    }

    /** The box around the text, facing its orientation. */
    getBoundingBox(): BoundingBox {
        const { box } = this.oriented();
        return new BoundingBox(box.width, box.height, box.top - this.position.y, box.left - this.position.x);
    }

    /** The text that is written, from the Label property. */
    get text(): string {
        return this.properties.get('Label')!.value as string;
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

    /** How many cells a pixel of the size the text is measured at is, in its Font Size. */
    private get scale(): number {
        return this.fontSize / FONT_PIXELS_PER_CELL / MEASURED_FONT_SIZE;
    }

    /** Where the drawn part of the text is when it faces east, in cells. */
    private extent(): TextExtent {
        const { left, top, width, height } = measureText(this.text, this.font);
        const scale = this.scale;
        return { left: left * scale, top: top * scale, width: width * scale, height: height * scale };
    }

    /** The transform from facing east to facing the text's orientation, and the box the text then covers. */
    private oriented() {
        const { width, height } = this.extent();
        const margins = 2 * TEXT_MARGIN / FONT_PIXELS_PER_CELL;
        return orient(this.orientation, {
            left: this.position.x,
            top: this.position.y,
            width: width + margins,
            height: height + margins,
        }, false);
    }
}

/** Text is measured and written with the same font settings, so it is drawn where it was measured. */
function setFont(ctx: OffscreenCanvasRenderingContext2D, font: string): void {
    ctx.font = `${MEASURED_FONT_SIZE}px ${font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
}

let measuringContext: OffscreenCanvasRenderingContext2D | null = null;

/** Measures the drawn part of a text, in pixels at MEASURED_FONT_SIZE. Text with nothing to draw has no size. */
function measureText(text: string, font: string): TextExtent {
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
