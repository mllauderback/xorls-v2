import type { Point } from "./Point";
import { Orientation } from "./Property";

/**
 * A 2D affine transform, in the order the canvas takes it: a point (x, y) goes to (a x + c y + e, b x + d y + f).
 * For an orientation, a, b, c and d are each 0, 1 or -1.
 */
export interface Affine {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
}

/** A box in diagram coordinates. */
export interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

type Turn = Pick<Affine, 'a' | 'b' | 'c' | 'd'>;

/**
 * How each orientation turns a point around the middle of its box, as the a, b, c and d of an Affine. Everything is drawn
 * facing east. South, west and north turn it a quarter, a half and three quarters clockwise, so west is upside down.
 */
const TURNS: Readonly<Record<Orientation, Turn>> = {
    [Orientation.east]: { a: 1, b: 0, c: 0, d: 1 },
    [Orientation.south]: { a: 0, b: 1, c: -1, d: 0 },
    [Orientation.west]: { a: -1, b: 0, c: 0, d: -1 },
    [Orientation.north]: { a: 0, b: -1, c: 1, d: 0 },
};

/** The same, but west mirrors it left to right, so it stays upright and a gate's inputs keep their order from top to bottom. */
const MIRROR_TURNS: Readonly<Record<Orientation, Turn>> = {
    ...TURNS,
    [Orientation.west]: { a: -1, b: 0, c: 0, d: 1 },
};

/**
 * Works out where something facing east ends up when it faces another way, turned around the middle of its box.
 *
 * A component is mirrored facing west, and has pins to keep on the grid. A box whose width and height differ by an odd
 * number of cells would have its corners half a cell off the grid once turned, and its pins with them. Its turned box
 * moves up and to the left by that half cell instead, so its corners and pins stay on the grid the east-facing box is on.
 *
 * Text isn't mirrored, because it couldn't be read. It has no pins, so it turns exactly around its middle, whatever
 * size its box is.
 *
 * @param orientation Which way it faces
 * @param box Its box when it faces east, in diagram coordinates
 * @param mirror Whether to treat it like a component, mirrored facing west and kept on the grid, or like text
 * @returns The transform that takes a point of it facing east to where it is facing this way, and the box it then covers
 */
export function orient(orientation: Orientation, box: Box, mirror = true): { transform: Affine, box: Box } {
    const turns = mirror ? MIRROR_TURNS : TURNS;
    const { a, b, c, d } = turns[orientation] ?? turns[Orientation.east];
    const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const width = Math.abs(a) * box.width + Math.abs(c) * box.height;
    const height = Math.abs(b) * box.width + Math.abs(d) * box.height;
    // turned around its middle, the box's corner moves by half the difference in size: a component's by whole cells
    const move = { x: (box.width - width) / 2, y: (box.height - height) / 2 };
    const left = box.left + (mirror ? Math.floor(move.x) : move.x);
    const top = box.top + (mirror ? Math.floor(move.y) : move.y);
    const shift = { x: left - (middle.x - width / 2), y: top - (middle.y - height / 2) };
    return {
        transform: {
            a, b, c, d,
            e: middle.x + shift.x - (a * middle.x + c * middle.y) + 0,
            f: middle.y + shift.y - (b * middle.x + d * middle.y) + 0,
        },
        box: { left, top, width, height },
    };
}

/** Where a transform takes a point. */
export function applyTransform(transform: Affine, point: Point): Point {
    const { a, b, c, d, e, f } = transform;
    return { x: a * point.x + c * point.y + e + 0, y: b * point.x + d * point.y + f + 0 };
}

/** Whether a transform leaves every point where it is. */
export function isIdentity(transform: Affine): boolean {
    const { a, b, c, d, e, f } = transform;
    return a === 1 && b === 0 && c === 0 && d === 1 && e === 0 && f === 0;
}
