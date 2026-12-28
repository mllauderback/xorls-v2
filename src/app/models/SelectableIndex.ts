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
 * Finds the selectables at a point without checking every one. The diagram is divided into square buckets, and each
 * selectable is listed in every bucket its bounding box touches, so only the bucket the point is in has to be checked.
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
     * The keys of every bucket the selectable's bounding box touches. The box's right and bottom edges count as inside
     * it, so a box that ends exactly where a bucket starts is in that bucket too.
     */
    private keysCovering(selectable: Selectable): string[] {
        const box = selectable.getBoundingBox();
        const left = selectable.position.x + box.left;
        const top = selectable.position.y + box.top;
        const lastX = toBucket(left + box.width);
        const lastY = toBucket(top + box.height);

        const keys: string[] = [];
        for (let x = toBucket(left); x <= lastX; x++) {
            for (let y = toBucket(top); y <= lastY; y++) keys.push(keyOf(x, y));
        }
        return keys;
    }
}
