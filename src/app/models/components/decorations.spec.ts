import { describe, it, expect } from 'vitest';
import { recordDrawing } from '../../../../vitest.setup';
import type { PropertyField, PropertyType } from '../Property';
import { Orientation } from '../Property';
import { Text } from './decorations';

const position = { x: 5, y: 10 };

function text(changes: Partial<Record<PropertyField, PropertyType>> = {}) {
    const decoration = new Text({ ...position });
    for (const [field, value] of Object.entries(changes)) decoration.updateProperty(field as PropertyField, value);
    return decoration;
}

describe('Text', () => {
    it('should start as the word Text in size 14, facing east, so there is something to see', () => {
        const decoration = text();

        expect(decoration.text).toBe('Text');
        expect(decoration.fontSize).toBe(14);
        expect(decoration.orientation).toBe(Orientation.east);
    });

    it('should carry no logic state: only an orientation, a label and a font size', () => {
        const decoration = text();

        expect(Object.keys(decoration.properties.serialize())).toEqual(['Orientation', 'Label', 'Font Size']);
        for (const member of ['inodes', 'onodes', 'state']) expect(member in decoration, member).toBe(false);
    });

    // the stand-in font: n characters are drawn 0.6 n - 0.2 of the font size wide and 0.9 tall. A cell is 20 pixels, and
    // the margin 4 on each side, so 0.4 cells in all.
    describe('bounding box', () => {
        /** The box, without the floating point error in its size. */
        function box(decoration: Text) {
            const { left, top, width, height } = decoration.getBoundingBox();
            return [left, top, width, height].map(n => Math.round(n * 1e6) / 1e6 + 0);
        }

        it.each([
            ['Text', 14, 1.54 + 0.4, 0.63 + 0.4],
            ['Text', 20, 2.2 + 0.4, 0.9 + 0.4],
            ['Text', 40, 4.4 + 0.4, 1.8 + 0.4],
            ['Carry', 20, 2.8 + 0.4, 0.9 + 0.4],
        ])('should wrap %s in size %i with a margin of 4 pixels that doesn\'t grow with the font', (label, fontSize, width, height) => {
            const [left, top, ...size] = box(text({ 'Label': label, 'Font Size': fontSize }));

            expect([left, top]).toEqual([0, 0]);
            expect(size[0]).toBeCloseTo(width);
            expect(size[1]).toBeCloseTo(height);
        });

        it('should keep its margins to select it by when the label is empty', () => {
            expect(box(text({ 'Label': '' }))).toEqual([0, 0, 0.4, 0.4]);
        });

        it.each([
            [Orientation.east, [0, 0, 4.8, 2.2]],
            [Orientation.west, [0, 0, 4.8, 2.2]],
            [Orientation.south, [1.3, -1.3, 2.2, 4.8]],
            [Orientation.north, [1.3, -1.3, 2.2, 4.8]],
        ])('should turn around its middle facing %s', (orientation, turned) => {
            expect(box(text({ 'Font Size': 40, 'Orientation': orientation }))).toEqual(turned);
        });

        it('should be selected where it is drawn once turned', () => {
            const decoration = text({ 'Font Size': 40, 'Orientation': Orientation.south });

            expect(decoration.isSelected({ x: 7, y: 9 })).toBe(true);
            expect(decoration.isSelected({ x: 5.5, y: 11 })).toBe(false);
        });
    });

    describe('drawing', () => {
        it('should write its label scaled to its font size, in cells', () => {
            const { texts, points } = recordDrawing(text({ 'Label': 'Carry', 'Font Size': 30 }));

            expect(texts).toHaveLength(1);
            expect(texts[0]).toMatchObject({ text: 'Carry', font: '100px monospace', align: 'left', baseline: 'alphabetic' });
            expect(100 * texts[0].scale).toBeCloseTo(1.5);
            // nothing is added to the path the layer strokes
            expect(points).toEqual([]);
        });

        it('should write in the colour the layer strokes in, so a ghost\'s is grey', () => {
            expect(recordDrawing(text(), '#808080').texts[0].fill).toBe('#808080');
        });

        it.each([
            // size 40 is 4.8 x 2.2 cells at (5, 10). Its baseline starts at (5, 11.6) facing east: the margin of 0.2 in,
            // less the 0.2 the first character is drawn in from its start, and the margin and 1.4 of ascent down
            [Orientation.east, 0, { x: 5, y: 11.6 }],
            [Orientation.south, Math.PI / 2, { x: 6.9, y: 8.7 }],
            [Orientation.west, Math.PI, { x: 9.8, y: 10.6 }],
            [Orientation.north, -Math.PI / 2, { x: 7.9, y: 13.5 }],
        ])('should turn to face %s without being mirrored', (orientation, turn, at) => {
            const [drawn] = recordDrawing(text({ 'Font Size': 40, 'Orientation': orientation })).texts;

            // half a turn is the same either way around
            expect(Math.cos(drawn.turn)).toBeCloseTo(Math.cos(turn));
            expect(Math.sin(drawn.turn)).toBeCloseTo(Math.sin(turn));
            expect(drawn.mirrored).toBe(false);
            expect(drawn.at.x).toBeCloseTo(at.x);
            expect(drawn.at.y).toBeCloseTo(at.y);
        });
    });
});
