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

/** Where a selectable is in the index. */
interface Entry {
    /** Counts up with every selectable added, so a later one, which is drawn over the earlier ones, has a higher order. */
    order: number;
    /** The keys of the buckets it is in. Kept because its box may have changed by the time it is taken out of them. */
    keys: string[];
}

/**
 * Finds the selectable at a point without checking every one. The diagram is divided into square buckets, and each
 * selectable is listed in every bucket its bounding box touches, so only the bucket the point is in has to be checked.
 * Buckets with nothing in them aren't stored: a point in one is known to be on nothing right away.
 *
 * The index can't tell when a bounding box changes. Call update after moving a selectable or changing a property that
 * its box depends on.
 */
export class SelectableIndex {
    private buckets = new Map<string, Set<Selectable>>();
    private entries = new Map<Selectable, Entry>();
    private nextOrder = 0;

    /** Adds a selectable, above the ones already there. Does nothing if it was already added. */
    add(selectable: Selectable): void {
        if (this.entries.has(selectable)) return;
        this.insert(selectable, this.nextOrder++);
    }

    /** Removes a selectable. Does nothing if it isn't there. */
    remove(selectable: Selectable): void {
        const entry = this.entries.get(selectable);
        if (!entry) return;
        for (const key of entry.keys) {
            const bucket = this.buckets.get(key)!;
            bucket.delete(selectable);
            if (bucket.size === 0) this.buckets.delete(key);
        }
        this.entries.delete(selectable);
    }

    /**
     * Puts a selectable in the buckets its bounding box touches now. It stays above and below the same selectables.
     * Does nothing if it isn't there.
     */
    update(selectable: Selectable): void {
        const entry = this.entries.get(selectable);
        if (!entry) return;
        this.remove(selectable);
        this.insert(selectable, entry.order);
    }

    /**
     * The selectable at a point: the one added last, if there are several.
     * @param point The point, in diagram coordinates
     * @returns The selectable, or null if there is none
     */
    at(point: Point): Selectable | null {
        const bucket = this.buckets.get(keyOf(toBucket(point.x), toBucket(point.y)));
        if (!bucket) return null;

        let top: Selectable | null = null;
        let topOrder = -1;
        for (const selectable of bucket) {
            const { order } = this.entries.get(selectable)!;
            if (order > topOrder && selectable.isSelected(point)) {
                top = selectable;
                topOrder = order;
            }
        }
        return top;
    }

    private insert(selectable: Selectable, order: number): void {
        const keys = this.keysCovering(selectable);
        this.entries.set(selectable, { order, keys });
        for (const key of keys) {
            const bucket = this.buckets.get(key);
            if (bucket) bucket.add(selectable);
            else this.buckets.set(key, new Set([selectable]));
        }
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
