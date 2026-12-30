import type { Box } from "./orientation";
import type { Point } from "./Point";
import type { Selectable } from "./Selectable";

/** The width and height of a bucket, in diagram units (grid cells). */
const BUCKET_SIZE = 8;

/** The bucket a diagram coordinate is in, along one axis. */
function toBucket(coordinate: number): number {
    return Math.floor(coordinate / BUCKET_SIZE);
}

function keyOf(bucketX: number, bucketY: number): string {
    return `${bucketX},${bucketY}`;
}

/**
 * Finds the selectables at a point or in an area without checking every one. The diagram is divided into square buckets, and each
 * selectable is listed in every bucket its bounding box touches, so only the buckets of the point or area have to be checked.
 * Buckets with nothing in them aren't stored: a point in one is known to be on nothing right away.
 *
 * The index can't tell when a bounding box changes. Call update after moving a selectable or changing a property that
 * its box depends on.
 */
export class SelectableIndex {
    private buckets = new Map<string, Set<Selectable>>();
    /** The keys of the buckets each selectable is in. Its box may have changed by the time it is taken out of them. */
    private keysOf = new Map<Selectable, string[]>();

    /** Adds a selectable. Does nothing if it was already added. */
    add(selectable: Selectable): void {
        if (this.keysOf.has(selectable)) return;
        const keys = this.keysCovering(selectable);
        this.keysOf.set(selectable, keys);
        for (const key of keys) {
            const bucket = this.buckets.get(key);
            if (bucket) bucket.add(selectable);
            else this.buckets.set(key, new Set([selectable]));
        }
    }

    /** Removes a selectable. Does nothing if it isn't there. */
    remove(selectable: Selectable): void {
        for (const key of this.keysOf.get(selectable) ?? []) {
            const bucket = this.buckets.get(key)!;
            bucket.delete(selectable);
            if (bucket.size === 0) this.buckets.delete(key);
        }
        this.keysOf.delete(selectable);
    }

    /** Puts a selectable in the buckets its bounding box touches now. Does nothing if it isn't there. */
    update(selectable: Selectable): void {
        if (!this.keysOf.has(selectable)) return;
        this.remove(selectable);
        this.add(selectable);
    }

    /**
     * Every selectable at a point, in no particular order.
     * @param point The point, in diagram coordinates
     */
    allAt(point: Point): Selectable[] {
        const bucket = this.buckets.get(keyOf(toBucket(point.x), toBucket(point.y)));
        return bucket ? [...bucket].filter(selectable => selectable.isSelected(point)) : [];
    }

    /**
     * Every selectable whose whole bounding box is inside an area, in no particular order.
     * @param area The area, in diagram coordinates
     */
    allInside(area: Box): Selectable[] {
        const { firstX, firstY, lastX, lastY } = this.bucketsTouching(area);
        const bucketCount = (lastX - firstX + 1) * (lastY - firstY + 1);
        // a big area can cover more buckets than there are selectables, and then checking them all is less work
        const candidates = bucketCount > this.keysOf.size
            ? [...this.keysOf.keys()]
            // a selectable can be in several of the buckets
            : [...new Set(this.keysTouching(area).flatMap(key => [...this.buckets.get(key) ?? []]))];
        return candidates.filter(selectable => selectable.isInside(area));
    }

    /** The keys of every bucket the selectable's bounding box touches. */
    private keysCovering(selectable: Selectable): string[] {
        const { left, top, width, height } = selectable.getBoundingBox();
        return this.keysTouching({ left: selectable.position.x + left, top: selectable.position.y + top, width, height });
    }

    private keysTouching(area: Box): string[] {
        const { firstX, firstY, lastX, lastY } = this.bucketsTouching(area);
        const keys: string[] = [];
        for (let x = firstX; x <= lastX; x++) {
            for (let y = firstY; y <= lastY; y++) keys.push(keyOf(x, y));
        }
        return keys;
    }

    /**
     * The first and last bucket an area touches, along each axis. Its right and bottom edges count as inside it, so an
     * area that ends exactly where a bucket starts touches that bucket too.
     */
    private bucketsTouching({ left, top, width, height }: Box) {
        return { firstX: toBucket(left), firstY: toBucket(top), lastX: toBucket(left + width), lastY: toBucket(top + height) };
    }
}
