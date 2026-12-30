import { DiagramWorkspace } from './support/diagram-workspace';
import type { Point } from './support/draw-helpers';
import { settle } from './support/draw-helpers';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

/** Dragging a box over placed components selects the ones fully inside it, while it is dragged. */
test.describe('Box selection', () => {
    /** Above and left of the gate, which is 120x80 around its middle. */
    const from: Point = { x: -200, y: -80 };
    let diagram: DiagramWorkspace;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        await diagram.load();
        await diagram.place({ x: -100, y: 0 });
        await diagram.pickPaletteComponent('Input', 'I/O');
        await diagram.placePicked({ x: 100, y: 0 });
    });

    /** Moves the mouse to a point relative to where the drag started. */
    async function dragTo(by: Point) {
        const start = await diagram.atCenter(from);
        await diagram.page.mouse.move(start.x + by.x, start.y + by.y, { steps: 5 });
        await settle(diagram.page);
    }
    /** Which layers have something drawn on them: the regular ones, and the one selected components are on. */
    async function drawnOn() {
        const [component, io, active] = await Promise.all(
            (['component', 'io', 'activeComponent'] as const).map(async name => await diagram.layer(name).drawn() !== null));
        return { component, io, active };
    }
    const NONE_SELECTED = { component: true, io: true, active: false };
    const GATE_SELECTED = { component: false, io: true, active: true };
    const BOTH_SELECTED = { component: false, io: false, active: true };

    test('selects components as the box covers them, deselects them as it shrinks, and keeps them on release', async ({ page }) => {
        await diagram.drag(from, { x: 120, y: 160 }, { release: false });
        expect(await drawnOn()).toEqual(NONE_SELECTED); // only part of the gate

        await dragTo({ x: 200, y: 160 });
        expect(await drawnOn()).toEqual(GATE_SELECTED);
        await dragTo({ x: 400, y: 160 });
        expect(await drawnOn()).toEqual(BOTH_SELECTED);
        await expect(page.getByText('2 components selected')).toBeVisible();
        await dragTo({ x: 200, y: 160 });
        expect(await drawnOn()).toEqual(GATE_SELECTED);

        await page.mouse.up();
        await settle(page);
        expect(await drawnOn()).toEqual(GATE_SELECTED);
    });

    test('adds to the selection with Ctrl, and replaces it without', async ({ page }) => {
        await diagram.clickFromCenterAt({ x: -100, y: 0 });
        await page.keyboard.down('Control');
        await diagram.drag({ x: 0, y: -80 }, { x: 200, y: 160 });
        await page.keyboard.up('Control');
        expect(await drawnOn()).toEqual(BOTH_SELECTED);

        await diagram.drag(from, { x: 200, y: 160 });
        expect(await drawnOn()).toEqual(GATE_SELECTED);
        await diagram.drag({ x: -200, y: -200 }, { x: 50, y: 50 });
        expect(await drawnOn()).toEqual(NONE_SELECTED);
    });

    test('puts the selection back when Escape is pressed during the drag', async ({ page }) => {
        await diagram.clickFromCenterAt({ x: -100, y: 0 });
        await diagram.drag(from, { x: 400, y: 160 }, { release: false });
        expect(await drawnOn()).toEqual(BOTH_SELECTED);

        await page.keyboard.press('Escape');
        await page.mouse.up();
        await settle(page);

        expect(await drawnOn()).toEqual(GATE_SELECTED);
    });
});
