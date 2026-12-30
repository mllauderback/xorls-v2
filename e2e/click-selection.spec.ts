import type { CanvasLayer } from './support/canvas-layer';
import { DiagramWorkspace } from './support/diagram-workspace';
import type { Point } from './support/draw-helpers';
import { settle } from './support/draw-helpers';
import { expect } from './support/draw-matchers';
import { test } from './support/test';
import { WorkspaceTabs } from './support/workspace-tabs';

const BLUE = { r: 0, g: 0, b: 255, a: 255 };

/** Pressing the mouse on a placed component selects it: it moves to the active layer, and the panel shows its properties. */
test.describe('Click selection', () => {
    /** The gate is 120x80 around its middle. */
    const gate: Point = { x: -100, y: 0 };
    const input: Point = { x: 100, y: 0 };
    const empty: Point = { x: 0, y: -150 };
    let diagram: DiagramWorkspace;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        await diagram.load();
        await diagram.place(gate);
    });

    async function placeInput() {
        await diagram.pickPaletteComponent('Input', 'I/O');
        await diagram.placePicked(input);
    }
    /** What is drawn on the regular layers, and on the one selected components are on. */
    async function drawn() {
        await settle(diagram.page);
        const [component, io, active] = await Promise.all(
            (['component', 'io', 'activeComponent'] as const).map(name => diagram.layer(name).drawn()));
        return { component, io, active };
    }
    async function ctrlClick(at: Point) {
        await diagram.page.keyboard.down('Control');
        await diagram.clickFromCenterAt(at);
        await diagram.page.keyboard.up('Control');
    }

    test('draws the clicked component in blue where it was, and shows its properties', async () => {
        const before = await drawn();

        await diagram.clickFromCenterAt(gate);

        const { component, active } = await drawn();
        expect(component).toBeNull();
        expect(await diagram.layer('activeComponent').colors()).toMatchColor(BLUE);
        for (const side of ['left', 'top', 'right', 'bottom'] as const) {
            expect(Math.abs(active![side] - before.component![side]), side).toBeLessThanOrEqual(1); // its lines are bolder
        }
        await expect(diagram.palette.propertiesPanel).toContainText('AndGate Properties');
    });

    test('selects when the mouse goes down, before it is released', async ({ page }) => {
        await diagram.moveFromCenterTo(gate);
        await page.mouse.down();

        expect(await drawn()).toMatchObject({ component: null });
        await expect(diagram.palette.propertiesPanel).toContainText('AndGate Properties');
        await page.mouse.up();
        expect(await drawn()).toMatchObject({ component: null });
    });

    test('gives a number still being typed to the component it was typed for, not the one pressed next', async ({ page }) => {
        const inputs = diagram.palette.property('Number of Inputs').locator('input');
        await diagram.place({ x: 100, y: 0 });
        await diagram.clickFromCenterAt(gate);
        await inputs.press('ControlOrMeta+A');
        await page.keyboard.type('7');

        await diagram.clickFromCenterAt({ x: 100, y: 0 });
        await expect(inputs).toHaveValue('2');

        await diagram.clickFromCenterAt(gate);
        await expect(inputs).toHaveValue('7');
    });

    const deselections = [
        { name: 'an empty part of the diagram is clicked', deselect: () => diagram.clickFromCenterAt(empty) },
        { name: 'Escape is pressed', deselect: () => diagram.page.keyboard.press('Escape') },
        { name: 'a palette component is picked', deselect: () => diagram.pickPaletteComponent('OrGate') },
    ];
    for (const { name, deselect } of deselections) {
        test(`puts the component back as it was when ${name}`, async () => {
            const before = await drawn();
            await diagram.clickFromCenterAt(gate);

            await deselect();

            const { component } = await drawn();
            expect(component).toEqual(before.component);
            expect(await diagram.layer('activeComponent').colors()).not.toMatchColor(BLUE);
            await expect(diagram.palette.propertiesPanel).not.toContainText('AndGate Properties');
        });
    }

    test('selects one component with a click, and adds and takes out others with Ctrl', async () => {
        const panel = diagram.palette.propertiesPanel;
        await placeInput();
        const before = await drawn();

        await diagram.clickFromCenterAt(gate);
        await ctrlClick(input);
        await expect(panel).toContainText('2 components selected.');
        expect(await drawn()).toMatchObject({ component: null, io: null });

        await ctrlClick(empty);
        await expect(panel).toContainText('2 components selected.');

        await ctrlClick(gate);
        await expect(panel).toContainText('Input Properties');
        expect(await drawn()).toMatchObject({ component: before.component, io: null });

        await diagram.clickFromCenterAt(gate);
        await expect(panel).toContainText('AndGate Properties');
        expect(await drawn()).toMatchObject({ component: null, io: before.io });
    });

    test('edits the selected component, which can then be clicked at its new size', async () => {
        const { component: before } = await drawn();
        await diagram.clickFromCenterAt(gate);

        await diagram.palette.setField('Number of Inputs', 7);
        await expect.poll(async () => (await drawn()).active!.top).toBeLessThan(before!.top - 20);

        await diagram.clickFromCenterAt(empty);
        const { component: edited, active } = await drawn();
        expect(active).toBeNull();
        expect(edited!.top).toBeLessThan(before!.top - 20);

        const center = await diagram.center();
        await diagram.clickFromCenterAt({ x: gate.x, y: edited!.top + 5 - center.y }); // above where it reached before
        expect(await drawn()).toMatchObject({ component: null });
        await expect(diagram.palette.property('Number of Inputs').locator('input')).toHaveValue('7');
    });

    test('selects the component on top where two overlap, and puts it back on top', async () => {
        const layer = diagram.layer('component');
        const { component: gateOnly } = await drawn();
        await diagram.place({ x: gate.x + 60, y: 0 }, 'OrGate');
        const both = await layer.fingerprint();
        const overlap = { x: gate.x + 30, y: 0 };

        await diagram.clickFromCenterAt(overlap);
        await expect(diagram.palette.propertiesPanel).toContainText('OrGate Properties');
        expect((await drawn()).component).toEqual(gateOnly);

        // the one below goes back below, so the other is still the one that is clicked
        await diagram.clickFromCenterAt({ x: gate.x - 40, y: 0 });
        await expect(diagram.palette.propertiesPanel).toContainText('AndGate Properties');
        await diagram.clickFromCenterAt(empty);
        expect(await layer.fingerprint()).toBe(both);
        await diagram.clickFromCenterAt(overlap);
        await expect(diagram.palette.propertiesPanel).toContainText('OrGate Properties');
    });

    test('selects the component under the pointer after panning and zooming', async ({ page }) => {
        await diagram.pan(empty, { x: 170, y: 90 });
        await diagram.moveFromCenterTo();
        await page.mouse.wheel(0, 300);
        await settle(page);
        const center = await diagram.center();
        const moved = (await diagram.layer('component').drawnCenter())!;

        await diagram.clickFromCenterAt(gate); // where it was
        expect((await drawn()).active).toBeNull();

        await diagram.clickFromCenterAt({ x: moved.x - center.x, y: moved.y - center.y });
        expect(await drawn()).toMatchObject({ component: null });
    });

    test.describe('with two workspaces', () => {
        let tabs: WorkspaceTabs;

        test.beforeEach(async ({ page }) => {
            tabs = new WorkspaceTabs(page);
            await diagram.clickFromCenterAt(gate);
        });

        test('keeps the selection when another tab is shown, until something is clicked there', async () => {
            const panel = diagram.palette.propertiesPanel;
            await tabs.activate('Tab 2');
            await expect(panel).toContainText('AndGate Properties');

            await diagram.clickFromCenterAt(empty);
            await expect(panel).toContainText('Nothing is selected.');

            await tabs.activate('Tab 1');
            const { component, active } = await drawn();
            expect(component).not.toBeNull();
            expect(active).toBeNull();
        });

        test('clears the selection when its tab is closed, and not when another one is', async () => {
            const panel = diagram.palette.propertiesPanel;
            await tabs.close('Tab 2');
            await expect(panel).toContainText('AndGate Properties');

            await tabs.close('Tab 1');
            await expect(panel).toContainText('Nothing is selected.');
        });
    });
});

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
            expect(edge.color).toEqual({ ...BLUE, a: 255 });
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

/**
 * A preview session lasts from picking a palette component until none is picked anymore. When it ends, the last
 * component placed during it is selected.
 */
test.describe('Preview session', () => {
    let diagram: DiagramWorkspace;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        await diagram.load();
    });

    /** What is drawn on the regular component layer, and on the one selected components are on. */
    async function drawn() {
        await settle(diagram.page);
        return { placed: await diagram.layer('component').drawn(), active: await diagram.layer('activeComponent').drawn() };
    }

    const endings = [
        { name: 'Escape', end: () => diagram.page.keyboard.press('Escape') },
        { name: 'toggling the palette component off', end: () => diagram.palette.clickTile('OrGate') },
    ];
    for (const { name, end } of endings) {
        test(`selects only the last placed component when it ends with ${name}`, async () => {
            await diagram.pickPaletteComponent('AndGate');
            await diagram.clickFromCenterAt({ x: -160, y: 0 });
            const first = (await drawn()).placed;
            await diagram.pickPaletteComponent('OrGate');
            await diagram.clickFromCenterAt({ x: 160, y: 0 });

            await end();

            const { placed, active } = await drawn();
            const center = await diagram.center();
            expect(placed).toEqual(first);
            expect(active!.left).toBeGreaterThan(center.x);
            await expect(diagram.palette.checkedCheckboxes).toHaveCount(0);
            await expect(diagram.palette.property('Number of Inputs')).toBeVisible();
        });
    }

    test('selects nothing when nothing was placed during it', async ({ page }) => {
        await diagram.place();
        const before = await drawn();

        await diagram.pickPaletteComponent('OrGate');
        await diagram.moveFromCenterTo({ x: 160, y: 0 });
        await page.keyboard.press('Escape');

        expect(await drawn()).toEqual({ placed: before.placed, active: null });
    });
});
