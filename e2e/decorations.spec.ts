import type { CanvasLayer } from './support/canvas-layer';
import type { ComponentPalette } from './support/component-palette';
import { DEFAULT_GRID_SPACING as CELL, DiagramWorkspace } from './support/diagram-workspace';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

/**
 * Text, from the Decorations category of the palette: its properties in the panel, and how it is drawn once placed.
 * It is drawn on the component layer. Each test places one text in an empty diagram, so the layer holds only that text.
 */
test.describe('Text decoration', () => {
    let diagram: DiagramWorkspace;
    let palette: ComponentPalette;
    let layer: CanvasLayer;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        palette = diagram.palette;
        layer = diagram.layer('component');
        await diagram.load();
    });

    async function pick(): Promise<void> {
        await diagram.pickPaletteComponent('Text', 'Decorations');
        await expect(palette.propertiesPanel).toContainText('Text Properties');
    }

    test('shows its orientation, label and font size, and no logic properties', async () => {
        await pick();

        await expect(palette.propertiesPanel.locator('.property label')).toHaveText(['Orientation', 'Label', 'Font Size']);
        await expect(palette.property('Label').locator('input')).toHaveValue('');
        await expect(palette.property('Font Size').locator('input')).toHaveValue('14');
    });

    test('writes its label in black on the component layer', async () => {
        await pick();
        const drawn = await diagram.drawPicked(layer);

        const { r, g, b } = drawn.color;
        expect({ r, g, b }).toEqual({ r: 0, g: 0, b: 0 });
        expect(await diagram.layer('io').drawn()).toBeNull();
    });

    test('updates the preview in the diagram on each key typed into its label', async () => {
        await pick();
        const preview = diagram.layer('activeComponent');
        await diagram.moveFromCenterTo();
        await expect.poll(() => preview.drawn()).not.toBeNull();
        const input = palette.property('Label').locator('input');
        const placeholder = (await preview.drawn())!;
        await input.fill('Text');
        await input.press('End');

        // no Enter and no leaving the field: each key alone widens the text, and typing in the middle keeps the caret
        for (const [key, label] of [['H', 'TextH'], ['H', 'TextHH'], ['ArrowLeft', 'TextHH'], ['a', 'TextHaH'], ['b', 'TextHabH']]) {
            const before = (await preview.drawn())!;
            await input.press(key);
            await expect(input).toHaveValue(label);
            if (key === 'ArrowLeft') continue;
            await expect.poll(async () => (await preview.drawn())!.right).toBeGreaterThan(before.right);
        }
        await expect(input).toBeFocused();

        // emptied, the field stays empty and the diagram goes back to the placeholder
        await input.fill('');
        await expect.poll(() => preview.drawn()).toEqual(placeholder);
        await expect(input).toHaveValue('');
    });

    test('grows with its font size', async () => {
        await pick();
        await palette.setField('Label', 'HHHH');
        await palette.setField('Font Size', 40);
        const drawn = await diagram.drawPicked(layer);

        // 4 characters of 0.6 x 40 pixels, without the space at either side of the first and last
        const width = drawn.right - drawn.left + 1;
        expect(width).toBeGreaterThan(4 * CELL);
        expect(width).toBeLessThanOrEqual(5 * CELL);
        expect(drawn.bottom - drawn.top + 1).toBeLessThanOrEqual(2 * CELL);
    });

    // an L has its upright on the left and its foot at the bottom, so where those are says how it is turned. Mirrored
    // facing west, its foot would still be at the bottom.
    for (const [orientation, upright, foot] of [
        ['East', 'left', 'bottom'],
        ['South', 'top', 'left'],
        ['West', 'right', 'top'],
        ['North', 'bottom', 'right'],
    ] as const) {
        test(`turns without being mirrored to face ${orientation}`, async () => {
            await pick();
            await palette.setField('Label', 'L');
            await palette.setField('Font Size', 72);
            await palette.choose('Orientation', orientation);
            const { left, top, right, bottom } = await diagram.drawPicked(layer);

            const { columns, rows } = await layer.profile({ left, top, width: right - left + 1, height: bottom - top + 1 }, 128);
            /** The drawn pixels in the outer rows or columns of each side: the strokes of the L are at least 4 pixels thick. */
            const ink = {
                left: sum(columns.slice(0, 5)) / rows.length,
                right: sum(columns.slice(-5)) / rows.length,
                top: sum(rows.slice(0, 5)) / columns.length,
                bottom: sum(rows.slice(-5)) / columns.length,
            };
            const sides = (Object.keys(ink) as (keyof typeof ink)[]).sort((a, b) => ink[b] - ink[a]);
            expect(sides.slice(0, 2).sort()).toEqual([upright, foot].sort());
        });
    }
});

function sum(counts: number[]): number {
    return counts.reduce((total, count) => total + count, 0);
}
