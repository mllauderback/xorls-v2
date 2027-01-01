import type { Drawable, DrawState } from "../Drawable";
import type { Ghostable } from "../Ghostable";
import type { Point } from "../Point";
import { Orientation, Property, PropertyRecord, type PropertyField, type PropertyType } from "../Property";
import { Selectable, BoundingBox } from "../Selectable";

/** The width and height of a node's bounding box, in cells. Nodes are on grid points, so two boxes never overlap unless the nodes are on the same one. */
export const NODE_SIZE = 0.67;

export class Node extends Selectable implements Drawable {
    public position: Point;
    public state: bigint;

    /** @param busWidth How many bits the node carries: 7 for a digit of a seven-segment display, for example */
    constructor(position: Point, busWidth = 1) {
        super(new PropertyRecord({
            'Bus Width': new Property(busWidth, true)
        }));
        this.position = { x: position.x, y: position.y };
        this.state = 0n;
    }

    /** How many bits the node carries. Its Bus Width is readonly to the user: the component it belongs to sets it. */
    get busWidth(): number {
        return this.properties.get('Bus Width')!.value as number;
    }

    /**
     * Changes how many bits the node carries, keeping the node itself, so whatever is connected to it stays connected.
     * @throws If Bus Width doesn't accept the value. Nothing changes then.
     */
    set busWidth(busWidth: number) {
        this.setOwnPropertyValue('Bus Width', busWidth);
    }

    getBoundingBox(): BoundingBox {
        return new BoundingBox(NODE_SIZE, NODE_SIZE, -NODE_SIZE / 2, -NODE_SIZE / 2);
    }

    /**
     * Adds a circle to the path, as wide as the node's bounding box, which is where the node can be hovered. The move
     * keeps it from being joined to what was added before it.
     */
    draw(ctx: OffscreenCanvasRenderingContext2D): void {
        const { x, y } = this.position;
        const radius = NODE_SIZE / 2;
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, 2 * Math.PI);
    }

    protected readonly displayName = 'Node';
}

export enum ComponentType {
    AndGate = "AndGate",
    OrGate = "OrGate",
    XorGate = "XorGate",
    NotGate = "NotGate",
    NandGate = "NandGate",
    NorGate = "NorGate",
    XnorGate = "XnorGate",
    Buffer = "Buffer",
    Input = "Input",
    Output = "Output",
    SevenSeg = "SevenSegmentDisplay",
    Clock = "Clock",
    Text = "Text"
}

/**
 * The base of every component that can be placed in a diagram. It holds what all components share, and the default
 * behaviour a subclass overrides when it needs something different.
 */
export abstract class Component extends Selectable implements Drawable, Ghostable {
    /**
     * Identifies this component for as long as it exists, including while it is still a ghost. The store refers to
     * a selected component by this id instead of holding the instance, so that its state is plain data.
     */
    readonly id: string = crypto.randomUUID();
    abstract readonly type: ComponentType;
    private _position!: Point;
    inodes: Node[] = [];
    onodes: Node[] = [];
    isGhost = false;

    /**
     * @param position The position of the component's top-left corner when it faces east, in diagram coordinates. The
     * component turns around the middle of its box, so the position stays the same whichever way it faces.
     * @param properties The component's properties: only the fields it has
     */
    constructor(position: Point, properties: PropertyRecord) {
        super(properties);
        this.position = position;
    }

    /**
     * The component's top-left corner when it faces east, in diagram coordinates. Moving the component moves its input
     * nodes with it.
     */
    get position(): Point {
        return this._position;
    }

    set position(position: Point) {
        this._position = position;
        this.placeNodes();
    }

    protected get displayName(): string {
        return this.type;
    }

    /**
     * Creates the component's input nodes, one for each of its inputs, each at the end of its handle for the way the
     * component faces. Set the Number of Inputs property first: the handles are laid out for it.
     */
    abstract createInputNodes(): Node[];

    /**
     * Creates the component's output nodes, one for each of its output handles, each at the end of its handle for the way
     * the component faces.
     */
    abstract createOutputNodes(): Node[];

    /** Where each input node goes: the end of its handle, for the way the component faces. */
    abstract inputNodePositions(): Point[];

    /** Where each output node goes: the end of its handle, for the way the component faces. */
    abstract outputNodePositions(): Point[];

    /**
     * How many inputs the component has: its Number of Inputs property, or as many input nodes as it has if it has no
     * such property. The property changes before the nodes are made, so the handles are laid out for the new number.
     */
    protected get inputCount(): number {
        return (this.properties.get('Number of Inputs')?.value as number | undefined) ?? this.inodes.length;
    }

    /**
     * Moves the input and output nodes to the ends of their handles, after the component moves, turns, or its box
     * changes size.
     */
    protected placeNodes(): void {
        this.inputNodePositions().forEach((position, i) => {
            if (this.inodes[i]) this.inodes[i].position = position;
        });
        this.outputNodePositions().forEach((position, i) => {
            if (this.onodes[i]) this.onodes[i].position = position;
        });
    }

    /**
     * The component's input or output node whose bounding box a point is in, or null if there is none.
     * @param point The point, in diagram coordinates
     */
    nodeAt(point: Point): Node | null {
        return [...this.inodes, ...this.onodes].find(node => node.isSelected(point)) ?? null;
    }

    /** Which way the component faces: the Orientation property, or east if it has none. */
    get orientation(): Orientation {
        return (this.properties.get('Orientation')?.value as Orientation | undefined) ?? Orientation.east;
    }

    /**
     * Draws the component facing its orientation. Each kind of component decides how: see Gate and IO.
     */
    abstract draw(ctx: OffscreenCanvasRenderingContext2D, state: DrawState): void;

    /** Draws the component facing east, in diagram coordinates. drawTurned turns it to face its orientation. */
    protected abstract drawFacingEast(ctx: OffscreenCanvasRenderingContext2D, state: DrawState): void;

    /**
     * Brings the component's nodes in line with its properties, keeping the nodes it has, so whatever is connected to
     * them stays connected. Each node it keeps takes the bus width and position a new node would have; new nodes are
     * added after them, or the last ones dropped, when the number of nodes changes.
     */
    protected updateNodes(): void {
        this.inodes = keepNodes(this.inodes, this.createInputNodes());
        this.onodes = keepNodes(this.onodes, this.createOutputNodes());
    }

    /**
     * Sets the value of one of the component's properties. Changing the number of inputs adds or drops input nodes,
     * keeping the others, and turning the component moves its nodes to the ends of their turned handles. A subclass
     * that has more to update calls this first.
     *
     * @throws If the component doesn't have the property, it is readonly, or the field doesn't accept the value.
     * Nothing changes then.
     */
    override updateProperty(field: PropertyField, value: PropertyType): void {
        super.updateProperty(field, value);
        // the box, and the middle it turns around, can change with the number of inputs, so the nodes move too
        if (field === 'Number of Inputs') this.updateNodes();
        if (field === 'Orientation') this.placeNodes();
    }
}

/** The nodes, as many as the new ones, each taking the bus width and position of the new node in its place. */
function keepNodes(nodes: Node[], newNodes: Node[]): Node[] {
    return newNodes.map((newNode, i) => {
        const node = nodes[i];
        if (!node) return newNode;
        node.busWidth = newNode.busWidth;
        node.position = newNode.position;
        return node;
    });
}
