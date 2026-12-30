import { beforeEach, describe, expect, it } from 'vitest';
import { AndGate } from './components/gates';
import { SelectableIndex } from './SelectableIndex';

/** A gate with 2 inputs is 6 cells wide and 4 high. */
function gateAt(x: number, y: number) {
    return new AndGate({ x, y }, 2);
}

describe('SelectableIndex', () => {
    let index: SelectableIndex;

    beforeEach(() => { index = new SelectableIndex(); });

    describe('allAt', () => {
        // buckets are 8 cells wide and high
        it.each([
            { name: 'across the buckets either side of 0', at: { x: -3, y: -2 } },
            { name: 'ending where the next bucket starts', at: { x: 2, y: 4 } },
        ])('should find a selectable at each of its corners, $name', ({ at: { x, y } }) => {
            const gate = gateAt(x, y);
            index.add(gate);

            for (const corner of [{ x, y }, { x: x + 6, y }, { x, y: y + 4 }, { x: x + 6, y: y + 4 }]) {
                expect(index.allAt(corner), JSON.stringify(corner)).toEqual([gate]);
            }
        });

        it('should find every selectable at the point, and none that is only in the same bucket', () => {
            const [a, b, sameBucket] = [gateAt(0, 0), gateAt(1, 1), gateAt(0, 4)];
            [a, b, sameBucket].forEach(gate => index.add(gate));

            const found = index.allAt({ x: 2, y: 2 });

            expect(found).toHaveLength(2);
            expect(new Set(found)).toEqual(new Set([a, b]));
        });
    });

    describe('update', () => {
        it('should find a selectable where it was moved to', () => {
            const gate = gateAt(0, 0);
            index.add(gate);
            gate.position = { x: 100, y: 100 };

            index.update(gate);

            expect(index.allAt({ x: 102, y: 102 })).toEqual([gate]);
        });

        it('should not add a selectable that is not there', () => {
            index.update(gateAt(0, 0));

            expect(index.allAt({ x: 2, y: 2 })).toEqual([]);
        });
    });

    describe('allInside', () => {
        it('should find a selectable up to where its edges are on the edges of the area', () => {
            const gate = gateAt(-3, 2);
            index.add(gate);

            expect(index.allInside({ left: -3, top: 2, width: 6, height: 4 })).toEqual([gate]);
            expect(index.allInside({ left: -2.9, top: 2, width: 6, height: 4 })).toEqual([]);
            expect(index.allInside({ left: -3, top: 2.1, width: 6, height: 4 })).toEqual([]);
            expect(index.allInside({ left: -3, top: 2, width: 5.9, height: 4 })).toEqual([]);
            expect(index.allInside({ left: -3, top: 2, width: 6, height: 3.9 })).toEqual([]);
        });

        // the first area covers fewer buckets than there are selectables, the second one more
        it.each([{ width: 20, height: 20 }, { width: 5000, height: 5000 }])('should find each one inside $width x $height once', size => {
            const inside = Array.from({ length: 20 }, (_, i) => gateAt(5 + i % 5, 6 + i % 4)); // across several buckets
            const outside = gateAt(-100, 0);
            [...inside, outside].forEach(gate => index.add(gate));

            const found = index.allInside({ left: 0, top: 0, ...size });

            expect(found).toHaveLength(inside.length);
            expect(new Set(found)).toEqual(new Set(inside));
        });

        it('should not find a selectable that was removed, even if it moved to other buckets before that', () => {
            const gate = gateAt(0, 0);
            index.add(gate);
            gate.position = { x: 100, y: 100 };
            index.remove(gate);
            gate.position = { x: 0, y: 0 };

            expect(index.allAt({ x: 2, y: 2 })).toEqual([]);
            expect(index.allInside({ left: 0, top: 0, width: 10, height: 10 })).toEqual([]);
        });
    });
});
