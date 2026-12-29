import type { CanvasLayer, Color } from './support/canvas-layer';
import { DiagramWorkspace } from './support/diagram-workspace';
import type { Point } from './support/draw-helpers';
import { settle } from './support/draw-helpers';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

const BLUE: Color = { r: 0, g: 0, b: 255, a: 255 };

/** The mouse active canvas layer draws what the mouse is drawing right now: the selection box of a left drag. */
test.describe('Mouse active canvas layer', () => {
    const from: Point = { x: -60, y: -40 };
    let diagram: DiagramWorkspace;
    let layer: CanvasLayer;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        layer = diagram.layer('mouseActive');
        await diagram.load();
    });

    for (const by of [{ x: 150, y: 90 }, { x: -150, y: -90 }, { x: 150, y: -90 }, { x: -150, y: 90 }]) {
        test(`draws a faint box with solid edges from the press to the pointer, dragged by ${by.x}, ${by.y}`, async () => {
            await diagram.drag(from, by, { release: false });

            const start = await diagram.atCenter(from);
            const left = Math.min(start.x, start.x + by.x);
            const top = Math.min(start.y, start.y + by.y);
            const width = Math.abs(by.x) + 1;
            const height = Math.abs(by.y) + 1;
            expect(await layer.drawn()).toMatchObject({ left, top, right: left + width - 1, bottom: top + height - 1 });

            // the see-through inside, and edges that are one opaque pixel wide. The corners can be antialiased.
            const [inside, edge] = await layer.colors();
            const outline = 2 * (width + height) - 4;
            expect(edge.color).toEqual(BLUE);
            expect(edge.count).toBeGreaterThanOrEqual(outline - 4);
            expect(edge.count).toBeLessThanOrEqual(outline);
            expect(inside.count).toBe((width - 2) * (height - 2));
            expect(inside.color.a).toBeGreaterThan(0);
            expect(inside.color.a).toBeLessThan(255 / 4);
        });
    }

    const endings = [
        { name: 'the mouse is released', end: () => diagram.page.mouse.up() },
        { name: 'Escape is pressed', end: () => diagram.page.keyboard.press('Escape') },
    ];
    for (const { name, end } of endings) {
        test(`clears the box for good when ${name}`, async ({ page }) => {
            await diagram.drag(from, { x: 150, y: 90 }, { release: false });
            expect(await layer.drawn()).not.toBeNull();

            await end();
            await settle(page);
            expect(await layer.drawn()).toBeNull();

            await diagram.moveFromCenterTo({ x: 100, y: 100 });
            expect(await layer.drawn()).toBeNull();

            await page.mouse.up();
            await diagram.pan({ x: 0, y: 0 }, { x: 80, y: 50 });
            expect(await layer.drawn()).toBeNull();
        });
    }

    test('draws the box under the pointer after the diagram was panned', async () => {
        await diagram.pan({ x: 0, y: 0 }, { x: 83, y: 47 });
        await diagram.drag(from, { x: 150, y: 90 }, { release: false });

        const start = await diagram.atCenter(from);
        expect(await layer.drawn()).toMatchObject({ left: start.x, top: start.y, right: start.x + 150, bottom: start.y + 90 });
    });

    test('draws no box while a palette component is waiting to be placed', async () => {
        await diagram.pickPaletteComponent();
        await diagram.drag(from, { x: 150, y: 90 }, { release: false });

        expect(await layer.drawn()).toBeNull();
    });
});
