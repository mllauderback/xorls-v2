import type { DrawState } from "../Drawable";
import type { Point } from "../Point";
import { Property, Orientation, PropertyRecord, IOFormat, Enable, type PropertyField, type PropertyType, formatSignalValue, maxSignalValue } from "../Property";
import { BoundingBox } from "../Selectable";
import { Component, ComponentType, Node } from "./Component";

const VALUE_BOX_HEIGHT = 2;
const MIN_VALUE_BOX_WIDTH = 2;
const VALUE_FONT_SIZE = 1.25;
const DIGIT_WIDTH = 0.6 * VALUE_FONT_SIZE;
const VALUE_PADDING = 0.5;
const HANDLE_LENGTH = 1;
/** How far the point of an Input's box sticks out of the side its handle comes out of, in cells. */
const ARROW_HEIGHT = 0.5;

/**
 * An input or output component. It is never turned to face its orientation: its drawing and its text stay as they
 * are, and only where its handles come out changes with the way it faces.
 */
export abstract class IO extends Component {

    constructor(position: Point, properties: PropertyRecord) {
        super(position, properties);
    }

    /** Draws the component and then its text, if it has any, none of them turned. */
    override draw(ctx: OffscreenCanvasRenderingContext2D, state: DrawState): void {
        this.drawFacingEast(ctx, state);
        this.drawText?.(ctx);
    }

    protected drawText?(ctx: OffscreenCanvasRenderingContext2D): void;

    /** Writes text centered on a point, in the colour the layer strokes in, reading left to right. */
    protected writeText(ctx: OffscreenCanvasRenderingContext2D, text: string, at: Point, fontSize: number): void {
        ctx.save();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = `${fontSize}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, at.x, at.y);
        ctx.restore();
    }
}

/**
 * Sets the value of an input in the diagram. It is a box with its value written in it, and one output handle out of
 * the middle of the side its orientation names, with the output node at the handle's end. The box and its value stay
 * as they are whichever way the Input faces: only the handle moves. The box is 2 x 2 cells for one digit and grows to
 * the right, two cells at a time, to hold a value with more digits, so the middle of its top and bottom, where a handle
 * comes out facing north or south, stays on a grid point.
 *
 * Its value is the Output Value property, written in the Output Format, binary by default. It holds only what its Bus
 * Width has room for: 0 or 1 for the default single bit.
 */
export class Input extends IO {
    readonly type: ComponentType = ComponentType.Input;

    constructor(position: Point) {
        super(position, new PropertyRecord({
            'Orientation': new Property(Orientation.east),
            'Bus Width': new Property(1),
            'Label': new Property(''),
            'Output Value': new Property(0n),
            'Output Format': new Property(IOFormat.binary)
        }));
        this.onodes = this.createOutputNodes();
    }

    private get format(): IOFormat {
        return this.properties.get('Output Format')!.value as IOFormat;
    }

    /** How many bits the value has, and the output node carries: 1 to start with. */
    private get busWidth(): number {
        return this.properties.get('Bus Width')!.value as number;
    }

    /**
     * How many characters the largest value the Bus Width has room for takes in the format, with its prefix: 6 for 4
     * bits in binary (0b1111), 4 for 8 bits in hex (0xFF).
     */
    private get textLength(): number {
        return formatSignalValue(maxSignalValue(this.busWidth), this.format, null).length;
    }

    /**
     * The value, as it is written in the box, with its format's prefix like the properties panel shows it. In binary,
     * octal and hex it is padded with zeros to as many digits as the Bus Width has room for, so it shows every bit: 0
     * with a Bus Width of 4 is 0b0000. Decimal digits don't line up with bits, so a decimal value isn't padded, but its
     * box is still as wide as the largest value needs.
     */
    get displayedValue(): string {
        return formatSignalValue(this.properties.get('Output Value')!.value as bigint, this.format, maxSignalValue(this.busWidth));
    }

    /**
     * How wide the box is: room for as many characters as the largest value the Bus Width has room for takes, or for
     * the value if it is longer, so the box stays the same width as the value changes.
     */
    private get valueBoxWidth(): number {
        const characters = Math.max(this.textLength, this.displayedValue.length);
        const width = characters * DIGIT_WIDTH + 2 * VALUE_PADDING;
        return Math.max(MIN_VALUE_BOX_WIDTH, 2 * Math.ceil(width / 2));
    }

    /**
     * Where the output handle starts, at the point of the box, and ends, a whole cell out from the side of the box, so the
     * node is on a grid point.
     */
    private outputHandle(): { start: Point, end: Point } {
        const width = this.valueBoxWidth;
        const middle = { x: width / 2, y: VALUE_BOX_HEIGHT / 2 };
        switch (this.orientation) {
            case Orientation.north:
                return { start: { x: middle.x, y: -ARROW_HEIGHT }, end: { x: middle.x, y: -HANDLE_LENGTH } };
            case Orientation.south:
                return {
                    start: { x: middle.x, y: VALUE_BOX_HEIGHT + ARROW_HEIGHT },
                    end: { x: middle.x, y: VALUE_BOX_HEIGHT + HANDLE_LENGTH },
                };
            case Orientation.west:
                return { start: { x: -ARROW_HEIGHT, y: middle.y }, end: { x: -HANDLE_LENGTH, y: middle.y } };
            default:
                return { start: { x: width + ARROW_HEIGHT, y: middle.y }, end: { x: width + HANDLE_LENGTH, y: middle.y } };
        }
    }

    /**
     * The corners of the box, clockwise from its top-left, with the point of the arrow in the middle of the side the
     * handle comes out of, like the Input's icon in the palette. The handle starts at the point.
     */
    private outline(): Point[] {
        const width = this.valueBoxWidth;
        const corners: Point[] = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: VALUE_BOX_HEIGHT }, { x: 0, y: VALUE_BOX_HEIGHT }];
        // the side the point is on comes after this corner
        const side = { [Orientation.north]: 0, [Orientation.east]: 1, [Orientation.south]: 2, [Orientation.west]: 3 }[this.orientation];
        corners.splice(side + 1, 0, this.outputHandle().start);
        return corners;
    }

    /**
     * Sets a property. A value or format with a different number of digits changes the width of the box, so the output
     * node moves to the end of the handle again. Changing the Bus Width changes how many bits the output node carries:
     * it stays the same node, so what is connected to it stays connected. It also lowers the value to the largest the
     * new Bus Width has room for if it no longer fits.
     */
    override updateProperty(field: PropertyField, value: PropertyType): void {
        super.updateProperty(field, value);
        if (field === 'Bus Width') {
            const max = maxSignalValue(this.busWidth);
            if ((this.properties.get('Output Value')!.value as bigint) > max) this.setPropertyValue('Output Value', max);
            this.updateNodes();
        }
        if (field === 'Output Value' || field === 'Output Format') this.placeNodes();
    }

    /** The box, and the handle on whichever side it comes out of. */
    override getBoundingBox(): BoundingBox {
        const { end } = this.outputHandle();
        const left = Math.min(0, end.x);
        const top = Math.min(0, end.y);
        const right = Math.max(this.valueBoxWidth, end.x);
        const bottom = Math.max(VALUE_BOX_HEIGHT, end.y);
        return new BoundingBox(right - left, bottom - top, top, left);
    }

    protected override drawText(ctx: OffscreenCanvasRenderingContext2D): void {
        const { x, y } = this.position;
        this.writeText(ctx, this.displayedValue, { x: x + this.valueBoxWidth / 2, y: y + VALUE_BOX_HEIGHT / 2 }, VALUE_FONT_SIZE);
    }

    protected drawFacingEast(ctx: OffscreenCanvasRenderingContext2D) {
        const { x, y } = this.position;

        const [first, ...rest] = this.outline();
        ctx.moveTo(x + first.x, y + first.y);
        for (const corner of rest) ctx.lineTo(x + corner.x, y + corner.y);
        ctx.closePath();

        const { start, end } = this.outputHandle();
        ctx.moveTo(x + start.x, y + start.y);
        ctx.lineTo(x + end.x, y + end.y);
    }

    override createInputNodes(): Node[] {
        return [];
    }

    /** One node, carrying as many bits as the Bus Width. */
    override createOutputNodes(): Node[] {
        return this.outputNodePositions().map(position => new Node(position, this.busWidth));
    }

    override inputNodePositions(): Point[] {
        return [];
    }

    override outputNodePositions(): Point[] {
        const { x, y } = this.position;
        const { end } = this.outputHandle();
        return [{ x: x + end.x, y: y + end.y }];
    }
}

/**
 * Shows the value on a wire in the diagram, drawn like an Input: a box with its value written in it, facing east
 * whichever way it faces. Its box points the way it faces, and its input handle comes out of the middle of the opposite
 * side, with the input node at the handle's end, like the Output's icon in the palette.
 *
 * Its value is the Input Value property, written in the Input Format, binary by default, and padded to its Bus Width
 * like an Input's. The value and the Bus Width are readonly: the simulation will set the value, and the wire connected
 * to the input node the Bus Width, which is 1 until then.
 */
export class Output extends IO {
    readonly type: ComponentType = ComponentType.Output;

    constructor(position: Point) {
        super(position, new PropertyRecord({
            'Orientation': new Property(Orientation.east),
            'Bus Width': new Property(1, true),
            'Label': new Property(''),
            'Input Value': new Property(0n, true),
            'Input Format': new Property(IOFormat.binary)
        }));
        this.inodes = this.createInputNodes();
    }

    private get format(): IOFormat {
        return this.properties.get('Input Format')!.value as IOFormat;
    }

    /** How many bits the value has. It is 1 until the wire connected to the input node sets it. */
    private get busWidth(): number {
        return this.properties.get('Bus Width')!.value as number;
    }

    /** How many characters the largest value the Bus Width has room for takes in the format, with its prefix. */
    private get textLength(): number {
        return formatSignalValue(maxSignalValue(this.busWidth), this.format, null).length;
    }

    /**
     * The value, as it is written in the box: with its format's prefix, and padded with zeros to the Bus Width in
     * binary, octal and hex, and not padded in decimal, like an Input's.
     */
    get displayedValue(): string {
        return formatSignalValue(this.properties.get('Input Value')!.value as bigint, this.format, maxSignalValue(this.busWidth));
    }

    /** How wide the box is: room for the largest value the Bus Width has room for, two cells at a time. */
    private get valueBoxWidth(): number {
        const characters = Math.max(this.textLength, this.displayedValue.length);
        const width = characters * DIGIT_WIDTH + 2 * VALUE_PADDING;
        return Math.max(MIN_VALUE_BOX_WIDTH, 2 * Math.ceil(width / 2));
    }

    /** The point of the box, half a cell out from the middle of the side the Output faces. */
    private arrowPoint(): Point {
        const width = this.valueBoxWidth;
        const middle = { x: width / 2, y: VALUE_BOX_HEIGHT / 2 };
        switch (this.orientation) {
            case Orientation.north:
                return { x: middle.x, y: -ARROW_HEIGHT };
            case Orientation.south:
                return { x: middle.x, y: VALUE_BOX_HEIGHT + ARROW_HEIGHT };
            case Orientation.west:
                return { x: -ARROW_HEIGHT, y: middle.y };
            default:
                return { x: width + ARROW_HEIGHT, y: middle.y };
        }
    }

    /**
     * Where the input handle starts, on the middle of the side opposite the point, and ends, a whole cell out from it,
     * so the node is on a grid point.
     */
    private inputHandle(): { start: Point, end: Point } {
        const width = this.valueBoxWidth;
        const middle = { x: width / 2, y: VALUE_BOX_HEIGHT / 2 };
        switch (this.orientation) {
            case Orientation.north:
                return { start: { x: middle.x, y: VALUE_BOX_HEIGHT }, end: { x: middle.x, y: VALUE_BOX_HEIGHT + HANDLE_LENGTH } };
            case Orientation.south:
                return { start: { x: middle.x, y: 0 }, end: { x: middle.x, y: -HANDLE_LENGTH } };
            case Orientation.west:
                return { start: { x: width, y: middle.y }, end: { x: width + HANDLE_LENGTH, y: middle.y } };
            default:
                return { start: { x: 0, y: middle.y }, end: { x: -HANDLE_LENGTH, y: middle.y } };
        }
    }

    /** The corners of the box, clockwise from its top-left, with its point in the middle of the side it faces. */
    private outline(): Point[] {
        const width = this.valueBoxWidth;
        const corners: Point[] = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: VALUE_BOX_HEIGHT }, { x: 0, y: VALUE_BOX_HEIGHT }];
        // the side the point is on comes after this corner
        const side = { [Orientation.north]: 0, [Orientation.east]: 1, [Orientation.south]: 2, [Orientation.west]: 3 }[this.orientation];
        corners.splice(side + 1, 0, this.arrowPoint());
        return corners;
    }

    /** A format with a different number of digits changes the width of the box, so the node moves with it. */
    override updateProperty(field: PropertyField, value: PropertyType): void {
        super.updateProperty(field, value);
        if (field === 'Input Format') this.placeNodes();
    }

    /** The box, its point and its handle, out to whole cells, since the point is half a cell out from the box. */
    override getBoundingBox(): BoundingBox {
        const points = [{ x: 0, y: 0 }, { x: this.valueBoxWidth, y: VALUE_BOX_HEIGHT }, this.arrowPoint(), this.inputHandle().end];
        const left = Math.floor(Math.min(...points.map(p => p.x)));
        const top = Math.floor(Math.min(...points.map(p => p.y)));
        const right = Math.ceil(Math.max(...points.map(p => p.x)));
        const bottom = Math.ceil(Math.max(...points.map(p => p.y)));
        return new BoundingBox(right - left, bottom - top, top, left);
    }

    protected override drawText(ctx: OffscreenCanvasRenderingContext2D): void {
        const { x, y } = this.position;
        this.writeText(ctx, this.displayedValue, { x: x + this.valueBoxWidth / 2, y: y + VALUE_BOX_HEIGHT / 2 }, VALUE_FONT_SIZE);
    }

    protected drawFacingEast(ctx: OffscreenCanvasRenderingContext2D) {
        const { x, y } = this.position;

        const [first, ...rest] = this.outline();
        ctx.moveTo(x + first.x, y + first.y);
        for (const corner of rest) ctx.lineTo(x + corner.x, y + corner.y);
        ctx.closePath();

        const { start, end } = this.inputHandle();
        ctx.moveTo(x + start.x, y + start.y);
        ctx.lineTo(x + end.x, y + end.y);
    }

    override createInputNodes(): Node[] {
        return this.inputNodePositions().map(position => new Node(position));
    }

    override createOutputNodes(): Node[] {
        return [];
    }

    override inputNodePositions(): Point[] {
        const { x, y } = this.position;
        const { end } = this.inputHandle();
        return [{ x: x + end.x, y: y + end.y }];
    }

    override outputNodePositions(): Point[] {
        return [];
    }
}

const DIGIT_BODY_WIDTH = 4;
const DIGIT_HEIGHT = 8;
const DISPLAY_MARGIN = 1;
const DISPLAY_HEIGHT = DIGIT_HEIGHT + 2 * DISPLAY_MARGIN;
const SEGMENT_COUNT = 7;
const SEGMENT_THICKNESS = 0.7;
const SEGMENT_GAP = 0.1;

/**
 * The outline of each segment of a digit, in cells from the digit's top-left corner, in the order of its bits: a (top),
 * b (top right), c (bottom right), d (bottom), e (bottom left), f (top left) and g (middle), like the seven-segment
 */
const SEGMENTS: readonly (readonly Point[])[] = (() => {
    const g = SEGMENT_GAP, h = SEGMENT_THICKNESS / 2;
    // the digit fills its 8 cells top to bottom, and leaves half a cell either side so digits side by side are a cell apart
    const left = 0.5, right = 3.5, top = 0, middle = 4, bottom = 8;
    // each segment runs along a line half its thickness in from the outside, so the digit still covers left to right
    // and top to bottom, and its ends are where those lines cross
    const [x0, x1, y0, y1] = [left + h, right - h, top + h, bottom - h];
    const across = (y: number): Point[] => [
        { x: x0 + g, y }, { x: x0 + h + g, y: y - h }, { x: x1 - h - g, y: y - h },
        { x: x1 - g, y }, { x: x1 - h - g, y: y + h }, { x: x0 + h + g, y: y + h },
    ];
    const down = (x: number, from: number, to: number): Point[] => [
        { x, y: from + g }, { x: x + h, y: from + h + g }, { x: x + h, y: to - h - g },
        { x, y: to - g }, { x: x - h, y: to - h - g }, { x: x - h, y: from + h + g },
    ];
    return [
        across(y0),
        down(x1, y0, middle),
        down(x1, middle, y1),
        across(y1),
        down(x0, middle, y1),
        down(x0, y0, middle),
        across(middle),
    ];
})();

/**
 * Shows digits in the diagram, one seven-segment digit 4 cells wide and 8 tall for each of its Digits, side by side in a
 * body with an empty cell around them: 6 x 10 cells for one digit, and 4 cells wider for each more. Like an Output, the
 * body faces east whichever way the display faces, and its input handles come out of the side opposite the way it
 * faces, one for each digit, with a 7 bit input node at each handle's end. Facing east, they are on its left like the
 * display's icon in the palette.
 *
 * Its segments come from the Input Value: the rightmost digit takes its 7 lowest bits, and each digit takes the next 7
 * bits to the left. In each digit the lowest bit is segment a, up to segment g. The Enable property picks which level
 * turns a segment on: with Low, the default, a segment is on when its bit is 0, and with High, when it is 1. A segment
 * that is on is solid, and one that is off isn't drawn. The simulation will set the value: until then it is 0, so with
 * Low every segment is on.
 */
export class SevenSegmentDisplay extends IO {
    readonly type: ComponentType = ComponentType.SevenSeg;

    constructor(position: Point) {
        super(position, new PropertyRecord({
            'Orientation': new Property(Orientation.east),
            'Digits': new Property(1),
            'Enable': new Property(Enable.low),
            'Bus Width': new Property(SEGMENT_COUNT, true),
            'Label': new Property(''),
            'Input Value': new Property(0n, true),
            'Input Format': new Property(IOFormat.binary)
        }));
        this.inodes = this.createInputNodes();
    }

    private get digits(): number {
        return this.properties.get('Digits')!.value as number;
    }

    private get bodyWidth(): number {
        return this.digits * DIGIT_BODY_WIDTH + 2 * DISPLAY_MARGIN;
    }

    /** The side of the body the handles come out of: the one opposite the way the display faces. */
    private get handleSide(): Orientation {
        switch (this.orientation) {
            case Orientation.north: return Orientation.south;
            case Orientation.south: return Orientation.north;
            case Orientation.west: return Orientation.east;
            default: return Orientation.west;
        }
    }

    /**
     * Where each digit's handle starts, on the body, and ends, a cell out from it, from the display's position. They are
     * laid out like a gate's inputs: a cell apart, centered on the side, with the middle cell left empty for an even
     * number of digits. The first digit's is at the top, or at the left on the top or bottom.
     */
    private inputHandles(): { start: Point, end: Point }[] {
        const side = this.handleSide;
        const along = side === Orientation.north || side === Orientation.south;
        const center = (along ? this.bodyWidth : DISPLAY_HEIGHT) / 2;
        const half = Math.floor(this.digits / 2);
        const offsets: number[] = [];
        for (let i = 0; i < half; i++) offsets.push(center - half + i);
        if (this.digits % 2 === 1) offsets.push(center);
        for (let i = 0; i < half; i++) offsets.push(center + 1 + i);

        const edge = { [Orientation.north]: 0, [Orientation.south]: DISPLAY_HEIGHT, [Orientation.west]: 0, [Orientation.east]: this.bodyWidth }[side];
        const out = side === Orientation.north || side === Orientation.west ? -HANDLE_LENGTH : HANDLE_LENGTH;
        return offsets.map(offset => along
            ? { start: { x: offset, y: edge }, end: { x: offset, y: edge + out } }
            : { start: { x: edge, y: offset }, end: { x: edge + out, y: offset } });
    }

    /** Which segments of a digit are on, from the Input Value: bit 0 for segment a up to bit 6 for segment g. */
    private segmentsOn(digit: number): boolean[] {
        const value = this.properties.get('Input Value')!.value as bigint;
        const onWhen = this.properties.get('Enable')!.value === Enable.high ? 1n : 0n;
        const fromRight = this.digits - 1 - digit;
        const bits = (value >> BigInt(fromRight * SEGMENT_COUNT)) & ((1n << BigInt(SEGMENT_COUNT)) - 1n);
        return SEGMENTS.map((_, segment) => ((bits >> BigInt(segment)) & 1n) === onWhen);
    }

    /**
     * Fills the segments that are on, in the colour the layer strokes in, so a ghost's are grey like the rest of it.
     * Each is filled as a path of its own, which doesn't add to the path the layer strokes.
     */
    private drawSegments(ctx: OffscreenCanvasRenderingContext2D): void {
        const x = this.position.x + DISPLAY_MARGIN;
        const top = this.position.y + DISPLAY_MARGIN;
        ctx.save();
        ctx.fillStyle = ctx.strokeStyle;
        for (let digit = 0; digit < this.digits; digit++) {
            const left = x + digit * DIGIT_BODY_WIDTH;
            this.segmentsOn(digit).forEach((on, segment) => {
                if (!on) return;
                // a path of its own, so filling it leaves the outline path the layer strokes as it is
                const path = new Path2D();
                const [first, ...rest] = SEGMENTS[segment];
                path.moveTo(left + first.x, top + first.y);
                for (const point of rest) path.lineTo(left + point.x, top + point.y);
                path.closePath();
                ctx.fill(path);
            });
        }
        ctx.restore();
    }

    /**
     * Changing the number of digits gives each digit a handle and a node, keeping the nodes it has so their connections
     * stay, and widens the body.
     */
    override updateProperty(field: PropertyField, value: PropertyType): void {
        super.updateProperty(field, value);
        if (field === 'Digits') this.updateNodes();
    }

    /** The body and its handles, on whichever side they come out of. */
    override getBoundingBox(): BoundingBox {
        const ends = this.inputHandles().map(handle => handle.end);
        const left = Math.min(0, ...ends.map(p => p.x));
        const top = Math.min(0, ...ends.map(p => p.y));
        const right = Math.max(this.bodyWidth, ...ends.map(p => p.x));
        const bottom = Math.max(DISPLAY_HEIGHT, ...ends.map(p => p.y));
        return new BoundingBox(right - left, bottom - top, top, left);
    }

    /** Draws the body, its handles and the segments that are on. */
    protected drawFacingEast(ctx: OffscreenCanvasRenderingContext2D) {
        const { x, y } = this.position;

        ctx.moveTo(x, y);
        ctx.lineTo(x + this.bodyWidth, y);
        ctx.lineTo(x + this.bodyWidth, y + DISPLAY_HEIGHT);
        ctx.lineTo(x, y + DISPLAY_HEIGHT);
        ctx.closePath();

        for (const { start, end } of this.inputHandles()) {
            ctx.moveTo(x + start.x, y + start.y);
            ctx.lineTo(x + end.x, y + end.y);
        }

        this.drawSegments(ctx);
    }

    /** A 7 bit node for each digit, one for each segment. */
    override createInputNodes(): Node[] {
        return this.inputNodePositions().map(position => new Node(position, SEGMENT_COUNT));
    }

    override createOutputNodes(): Node[] {
        return [];
    }

    override inputNodePositions(): Point[] {
        const { x, y } = this.position;
        return this.inputHandles().map(({ end }) => ({ x: x + end.x, y: y + end.y }));
    }

    override outputNodePositions(): Point[] {
        return [];
    }
}

/**
 * Gives the diagram a clock signal. It is a 2 x 2 box with a rising edge drawn in it and its Clock Speed written under
 * the edge, and one output handle a cell long out of the middle of the side its orientation names, with the output node
 * at the handle's end. Like an Input, the box, the edge and the speed stay as they are whichever way the clock faces:
 * only the handle moves.
 *
 * Its Clock Speed is how many times a second its signal rises, in Hz: a whole number from 1 to 500, 5 to start with.
 * Its Bus Width is how many bits the signal has, like an Input's: 1 to start with, and its output node carries that many.
 * Emitting the signal is left to the simulation.
 */
export class Clock extends IO {
    static readonly CLOCK_SIZE = 2;
    static readonly CLOCK_FONT_SIZE = 0.45;
    static readonly RISING_EDGE: readonly Point[] = [{ x: 0.4, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0.4 }, { x: 1.6, y: 0.4 }];
    static readonly CLOCK_SPEED_AT: Point = { x: 1, y: 1.45 };

    readonly type: ComponentType = ComponentType.Clock;

    constructor(position: Point) {
        super(position, new PropertyRecord({
            'Orientation': new Property(Orientation.east),
            'Clock Speed': new Property(5),
            'Bus Width': new Property(1),
            'Label': new Property('')
        }));
        this.onodes = this.createOutputNodes();
    }

    /**
     * Changing the Bus Width changes how many bits the output node carries: it stays the same node, so what is connected
     * to it stays connected.
     */
    override updateProperty(field: PropertyField, value: PropertyType): void {
        super.updateProperty(field, value);
        if (field === 'Bus Width') this.updateNodes();
    }

    /** How many bits the signal has, and the output node carries: 1 to start with. */
    private get busWidth(): number {
        return this.properties.get('Bus Width')!.value as number;
    }

    /** The clock speed, as it is written in the box: 5 Hz to start with. */
    get displayedSpeed(): string {
        return `${this.properties.get('Clock Speed')!.value as number} Hz`;
    }

    /**
     * Where the output handle starts, on the middle of the side the clock faces, and ends, a cell out from it, so the
     * node is on a grid point.
     */
    private outputHandle(): { start: Point, end: Point } {
        const middle = Clock.CLOCK_SIZE / 2;
        switch (this.orientation) {
            case Orientation.north:
                return { start: { x: middle, y: 0 }, end: { x: middle, y: -HANDLE_LENGTH } };
            case Orientation.south:
                return { start: { x: middle, y: Clock.CLOCK_SIZE }, end: { x: middle, y: Clock.CLOCK_SIZE + HANDLE_LENGTH } };
            case Orientation.west:
                return { start: { x: 0, y: middle }, end: { x: -HANDLE_LENGTH, y: middle } };
            default:
                return { start: { x: Clock.CLOCK_SIZE, y: middle }, end: { x: Clock.CLOCK_SIZE + HANDLE_LENGTH, y: middle } };
        }
    }

    /** The box, and the handle on whichever side it comes out of. */
    override getBoundingBox(): BoundingBox {
        const { end } = this.outputHandle();
        const left = Math.min(0, end.x);
        const top = Math.min(0, end.y);
        const right = Math.max(Clock.CLOCK_SIZE, end.x);
        const bottom = Math.max(Clock.CLOCK_SIZE, end.y);
        return new BoundingBox(right - left, bottom - top, top, left);
    }

    protected override drawText(ctx: OffscreenCanvasRenderingContext2D): void {
        const { x, y } = this.position;
        this.writeText(ctx, this.displayedSpeed, { x: x + Clock.CLOCK_SPEED_AT.x, y: y + Clock.CLOCK_SPEED_AT.y }, Clock.CLOCK_FONT_SIZE);
    }

    protected drawFacingEast(ctx: OffscreenCanvasRenderingContext2D) {
        const { x, y } = this.position;

        ctx.moveTo(x, y);
        ctx.lineTo(x + Clock.CLOCK_SIZE, y);
        ctx.lineTo(x + Clock.CLOCK_SIZE, y + Clock.CLOCK_SIZE);
        ctx.lineTo(x, y + Clock.CLOCK_SIZE);
        ctx.closePath();

        const [first, ...rest] = Clock.RISING_EDGE;
        ctx.moveTo(x + first.x, y + first.y);
        for (const point of rest) ctx.lineTo(x + point.x, y + point.y);

        const { start, end } = this.outputHandle();
        ctx.moveTo(x + start.x, y + start.y);
        ctx.lineTo(x + end.x, y + end.y);
    }

    override createInputNodes(): Node[] {
        return [];
    }

    /** One node, carrying as many bits as the Bus Width. */
    override createOutputNodes(): Node[] {
        return this.outputNodePositions().map(position => new Node(position, this.busWidth));
    }

    override inputNodePositions(): Point[] {
        return [];
    }

    override outputNodePositions(): Point[] {
        const { x, y } = this.position;
        const { end } = this.outputHandle();
        return [{ x: x + end.x, y: y + end.y }];
    }
}
