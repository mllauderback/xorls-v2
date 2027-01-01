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
        await diagram.placeGateAndInput();
    });

    /** Moves the mouse to a point relative to where the drag started. */
    async function dragTo(by: Point) {
        const start = await diagram.atCenter(from);
        await diagram.page.mouse.move(start.x + by.x, start.y + by.y, { steps: 5 });
        await settle(diagram.page);
    }
    /** Which layers have something drawn on them: the regular ones, and the one selected components are on. */
    async function drawnOn() {
        const { component, io, active } = await diagram.drawn();
        return { component: component !== null, io: io !== null, active: active !== null };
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

    test('keeps the start of the box on the diagram and its other corner under the pointer when zooming', async ({ page }) => {
        const by: Point = { x: 130, y: 100 }; // only part of the gate
        await diagram.drag(from, by, { release: false });
        const layer = diagram.layer('mouseActive');
        const gateBefore = (await diagram.drawn()).component!;
        const boxBefore = (await layer.drawn())!;

        await page.mouse.wheel(0, -300);
        await expect.poll(async () => (await layer.drawn())!.count).toBeGreaterThan(boxBefore.count);
        const gate = (await diagram.drawn()).component!;
        const box = (await layer.drawn())!;

        const growth = (gate.right - gate.left + 1) / (gateBefore.right - gateBefore.left + 1);
        expect(growth).toBeGreaterThan(1.4);
        const start = await diagram.atCenter(from);
        const pointer = { x: start.x + by.x, y: start.y + by.y };
        expect(Math.abs(box.right - pointer.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(box.bottom - pointer.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(box.left - (pointer.x - by.x * growth))).toBeLessThanOrEqual(2);
        expect(Math.abs(box.top - (pointer.y - by.y * growth))).toBeLessThanOrEqual(2);
        await page.mouse.up();
    });

    test('keeps selecting while the mouse is over the sidebar, and ends the box when it is released there', async ({ page }) => {
        const layer = diagram.layer('mouseActive');
        const start = await diagram.atCenter({ x: 0, y: -80 });
        const sidebar = (await diagram.palette.sidebar.panel('components').boundingBox())!;
        const over = { x: sidebar.x + sidebar.width / 2, y: start.y + 160 };
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(start.x - 20, start.y + 20, { steps: 3 });
        await page.mouse.move(over.x, start.y + 20, { steps: 10 });
        await settle(page);
        expect(await drawnOn()).toEqual(NONE_SELECTED); // too low a box for the gate

        await page.mouse.move(over.x, over.y, { steps: 5 }); // all of it over the sidebar
        await settle(page);
        expect(await drawnOn()).toEqual(GATE_SELECTED);
        expect((await layer.drawn())!.bottom).toBe(over.y);

        await page.mouse.up();
        await settle(page);
        expect(await layer.drawn()).toBeNull();

        await diagram.moveFromCenterTo({ x: 200, y: 100 });
        expect(await layer.drawn()).toBeNull();
        expect(await drawnOn()).toEqual(GATE_SELECTED);
    });
});
