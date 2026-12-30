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

        it('should not find a selectable that was removed', () => {
            const gate = gateAt(0, 0);
            index.add(gate);
            index.remove(gate);

            expect(index.allInside({ left: 0, top: 0, width: 10, height: 10 })).toEqual([]);
        });
    });
});
