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

/** Matches a bounding box with these sides, give or take floating point error. */
function boxCloseTo(left: number, top: number, width: number, height: number) {
    return expect.objectContaining({
        left: expect.closeTo(left),
        top: expect.closeTo(top),
        width: expect.closeTo(width),
        height: expect.closeTo(height),
    });
}

describe('Text', () => {
    it('should start with an empty label in size 14, facing east, written as the placeholder Text', () => {
        const decoration = text();

        expect(decoration.properties.get('Label')!.value).toBe('');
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
        it.each([
            ['Text', 14, 1.94, 1.03],
            ['Text', 20, 2.6, 1.3],
            ['Text', 40, 4.8, 2.2],
            ['Carry', 20, 3.2, 1.3],
        ])('should wrap %s in size %i with a margin of 4 pixels that doesn\'t grow with the font', (label, fontSize, width, height) => {
            expect(text({ 'Label': label, 'Font Size': fontSize }).getBoundingBox()).toEqual(boxCloseTo(0, 0, width, height));
        });

        it('should wrap the placeholder when the label is emptied', () => {
            const decoration = text({ 'Label': 'Carry' });
            decoration.updateProperty('Label', '');

            expect(decoration.getBoundingBox()).toEqual(text({ 'Label': 'Text' }).getBoundingBox());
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

        it('should write the placeholder when the label is emptied, and leave the label empty', () => {
            const decoration = text({ 'Label': 'Carry' });
            decoration.updateProperty('Label', '');

            expect(recordDrawing(decoration).texts.map(({ text }) => text)).toEqual(['Text']);
            expect(decoration.properties.get('Label')!.value).toBe('');
        });

        it('should write in the colour the layer strokes in, so a ghost\'s is grey', () => {
            expect(recordDrawing(text(), '#808080').texts[0].fill).toBe('#808080');
        });
    });

    it.each([
        // size 40 is 4.8 x 2.2 cells at (5, 10). Its baseline starts at (5, 11.6) facing east: the margin of 0.2 in,
        // less the 0.2 the first character is drawn in from its start, and the margin and 1.4 of ascent down
        [Orientation.east, boxCloseTo(0, 0, 4.8, 2.2), 0, { x: 5, y: 11.6 }],
        [Orientation.south, boxCloseTo(1.3, -1.3, 2.2, 4.8), Math.PI / 2, { x: 6.9, y: 8.7 }],
        [Orientation.west, boxCloseTo(0, 0, 4.8, 2.2), Math.PI, { x: 9.8, y: 10.6 }],
        [Orientation.north, boxCloseTo(1.3, -1.3, 2.2, 4.8), -Math.PI / 2, { x: 7.9, y: 13.5 }],
    ])('should turn its box and its text to face %s, without mirroring it', (orientation, turnedBox, turn, at) => {
        const decoration = text({ 'Font Size': 40, 'Orientation': orientation });
        const [drawn] = recordDrawing(decoration).texts;

        expect(decoration.getBoundingBox()).toEqual(turnedBox);
        // half a turn is the same either way around
        expect(Math.cos(drawn.turn)).toBeCloseTo(Math.cos(turn));
        expect(Math.sin(drawn.turn)).toBeCloseTo(Math.sin(turn));
        expect(drawn.mirrored).toBe(false);
        expect(drawn.at.x).toBeCloseTo(at.x);
        expect(drawn.at.y).toBeCloseTo(at.y);
    });
});
