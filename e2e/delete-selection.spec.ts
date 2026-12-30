import { DiagramWorkspace } from './support/diagram-workspace';
import { settle } from './support/draw-helpers';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

/** Pressing Delete deletes the selected components from the diagram. */
test.describe('Deleting the selection', () => {
    let diagram: DiagramWorkspace;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        await diagram.load();
        await diagram.place({ x: -100, y: 0 });
        await diagram.pickPaletteComponent('Input', 'I/O');
        await diagram.placePicked({ x: 100, y: 0 });
    });

    /** What is drawn on the regular layers, and on the one selected components are on. */
    async function drawn() {
        await settle(diagram.page);
        const [component, io, active] = await Promise.all(
            (['component', 'io', 'activeComponent'] as const).map(name => diagram.layer(name).drawn()));
        return { component, io, active };
    }

    test('deletes only the selected component, and it does not come back', async ({ page }) => {
        const before = await drawn();
        await diagram.clickFromCenterAt({ x: -100, y: 0 });
        await expect(diagram.palette.property('Number of Inputs')).toBeVisible();

        await page.keyboard.press('Delete');

        const inputOnly = { component: null, io: before.io, active: null };
        expect(await drawn()).toEqual(inputOnly);
        await expect(diagram.palette.property('Number of Inputs')).toHaveCount(0);

        await diagram.clickFromCenterAt({ x: -100, y: 0 }); // nothing there to select
        await page.keyboard.press('Escape');
        expect(await drawn()).toEqual(inputOnly);
    });

    test('deletes every selected component, of any kind', async ({ page }) => {
        await diagram.drag({ x: -200, y: -80 }, { x: 400, y: 160 });
        await expect(page.getByText('2 components selected')).toBeVisible();

        await page.keyboard.press('Delete');

        expect(await drawn()).toEqual({ component: null, io: null, active: null });
        await expect(page.getByText('2 components selected')).toHaveCount(0);
    });

    test('deletes nothing while the mouse button is held, before or during a drag', async ({ page }) => {
        const gate = await diagram.moveFromCenterTo({ x: -100, y: 0 });
        await page.mouse.down();
        await page.keyboard.press('Delete');
        expect((await drawn()).active).not.toBeNull();

        await page.mouse.move(gate.x + 60, gate.y + 60, { steps: 5 });
        await page.keyboard.press('Delete');
        await page.mouse.up();
        expect((await drawn()).active).not.toBeNull();

        await page.keyboard.press('Delete');
        expect(await drawn()).toMatchObject({ component: null, active: null });
    });

    test('keeps the component while Delete is pressed in one of its property fields', async ({ page }) => {
        await diagram.clickFromCenterAt({ x: -100, y: 0 });
        const selected = await drawn();
        await diagram.palette.property('Number of Inputs').locator('input').first().focus();

        await page.keyboard.press('Delete');

        expect((await drawn()).active?.count).toBe(selected.active!.count);
    });
});
