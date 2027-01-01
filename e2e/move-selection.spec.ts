import type { Drawn } from './support/canvas-layer';
import { DEFAULT_GRID_SPACING, DiagramWorkspace } from './support/diagram-workspace';
import type { Point } from './support/draw-helpers';
import { settle } from './support/draw-helpers';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

/** Dragging a component moves everything selected with the mouse, snapped to the grid. */
test.describe('Moving the selection', () => {
    const gate: Point = { x: -100, y: 0 };
    const input: Point = { x: 100, y: 0 };
    const empty: Point = { x: 0, y: -150 };
    /** 3 cells right and 2 down, not quite: it snaps to whole cells. */
    const by: Point = { x: 3 * DEFAULT_GRID_SPACING + 7, y: 2 * DEFAULT_GRID_SPACING - 6 };
    const snapped: Point = { x: 3 * DEFAULT_GRID_SPACING, y: 2 * DEFAULT_GRID_SPACING };
    let diagram: DiagramWorkspace;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        await diagram.load();
        await diagram.placeGateAndInput(gate, input);
    });

    function moved(drawing: Drawn | null, { x, y }: Point) {
        const { left, top, right, bottom, count } = drawing!;
        return { left: left + x, top: top + y, right: right + x, bottom: bottom + y, count };
    }

    test('moves a component that was not selected yet in one drag, and leaves the others', async () => {
        const before = await diagram.drawn();

        await diagram.drag(gate, by);
        const { component, io, active } = await diagram.drawn();
        expect(component).toBeNull();
        expect(io).toEqual(before.io);
        expect(active).not.toBeNull();

        await diagram.clickFromCenterAt(empty);
        expect((await diagram.drawn()).component).toMatchObject(moved(before.component, snapped));

        // it is found where it is now, and not where it was
        await diagram.clickFromCenterAt({ x: gate.x - 50, y: gate.y });
        expect((await diagram.drawn()).active).toBeNull();
        await diagram.clickFromCenterAt({ x: gate.x + snapped.x, y: gate.y + snapped.y });
        expect((await diagram.drawn()).component).toBeNull();
    });

    test('moves everything selected together while it is dragged, and puts it back with Escape', async ({ page }) => {
        const before = await diagram.drawn();
        await diagram.drag({ x: -200, y: -80 }, { x: 400, y: 160 }); // a box around both
        const selected = (await diagram.drawn()).active;

        await diagram.drag(input, by, { release: false });
        expect((await diagram.drawn()).active).toMatchObject(moved(selected, snapped));
        expect(await diagram.cursor()).toBe('move');

        await page.keyboard.press('Escape');
        expect(await diagram.cursor()).toBe('default');
        await page.mouse.up();
        expect(await diagram.drawn()).toEqual({ component: null, io: null, active: selected });

        await diagram.drag(gate, by);
        await expect(diagram.palette.propertiesPanel).toContainText('2 components selected.');
        await diagram.clickFromCenterAt(empty);
        const after = await diagram.drawn();
        expect(after.component).toMatchObject(moved(before.component, snapped));
        expect(after.io).toMatchObject(moved(before.io, snapped));
    });

    test('keeps the component under the pointer when zooming during the drag, and moves it by the bigger cells after', async ({ page }) => {
        await diagram.drag(gate, snapped, { release: false });
        const before = (await diagram.drawn()).active!;
        const pointer = await diagram.atCenter({ x: gate.x + snapped.x, y: gate.y + snapped.y });

        await page.mouse.wheel(0, -300);
        await expect.poll(async () => (await diagram.drawn()).active!.count).toBeGreaterThan(before.count);
        const zoomed = (await diagram.drawn()).active!;
        const growth = (zoomed.right - zoomed.left + 1) / (before.right - before.left + 1);
        expect(growth).toBeGreaterThan(1.4);
        expect(Math.abs(zoomed.left - (pointer.x - (pointer.x - before.left) * growth))).toBeLessThanOrEqual(1.5);
        expect(Math.abs(zoomed.top - (pointer.y - (pointer.y - before.top) * growth))).toBeLessThanOrEqual(1.5);

        const twoCells = 2 * DEFAULT_GRID_SPACING * growth;
        await page.mouse.move(pointer.x + twoCells, pointer.y, { steps: 5 });
        await settle(page);
        const after = (await diagram.drawn()).active!;
        expect(Math.abs(after.left - zoomed.left - twoCells)).toBeLessThanOrEqual(2);
        expect(Math.abs(after.top - zoomed.top)).toBeLessThanOrEqual(1);
        await page.mouse.up();
    });
});
