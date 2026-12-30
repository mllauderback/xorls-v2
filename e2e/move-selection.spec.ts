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
        await diagram.place(gate);
        await diagram.pickPaletteComponent('Input', 'I/O');
        await diagram.placePicked(input);
    });

    /** What is drawn on the regular layers, and on the one selected components are on. */
    async function drawn() {
        await settle(diagram.page);
        const [component, io, active] = await Promise.all(
            (['component', 'io', 'activeComponent'] as const).map(name => diagram.layer(name).drawn()));
        return { component, io, active };
    }
    function moved(drawing: Drawn | null, { x, y }: Point) {
        const { left, top, right, bottom, count } = drawing!;
        return { left: left + x, top: top + y, right: right + x, bottom: bottom + y, count };
    }

    test('moves a component that was not selected yet in one drag, and leaves the others', async () => {
        const before = await drawn();

        await diagram.drag(gate, by);
        const { component, io, active } = await drawn();
        expect(component).toBeNull();
        expect(io).toEqual(before.io);
        expect(active).not.toBeNull();

        await diagram.clickFromCenterAt(empty);
        expect((await drawn()).component).toMatchObject(moved(before.component, snapped));

        // it is found where it is now, and not where it was
        await diagram.clickFromCenterAt({ x: gate.x - 50, y: gate.y });
        expect((await drawn()).active).toBeNull();
        await diagram.clickFromCenterAt({ x: gate.x + snapped.x, y: gate.y + snapped.y });
        expect((await drawn()).component).toBeNull();
    });

    test('moves everything selected together while it is dragged, and puts it back with Escape', async ({ page }) => {
        const before = await drawn();
        await diagram.drag({ x: -200, y: -80 }, { x: 400, y: 160 }); // a box around both
        const selected = (await drawn()).active;

        await diagram.drag(input, by, { release: false });
        expect((await drawn()).active).toMatchObject(moved(selected, snapped));
        expect(await diagram.cursor()).toBe('move');

        await page.keyboard.press('Escape');
        expect(await diagram.cursor()).toBe('default');
        await page.mouse.up();
        expect(await drawn()).toEqual({ component: null, io: null, active: selected });

        await diagram.drag(gate, by);
        await expect(diagram.palette.propertiesPanel).toContainText('2 components selected.');
        await diagram.clickFromCenterAt(empty);
        const after = await drawn();
        expect(after.component).toMatchObject(moved(before.component, snapped));
        expect(after.io).toMatchObject(moved(before.io, snapped));
    });
});
