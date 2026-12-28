import { DiagramWorkspace } from './support/diagram-workspace';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

/** Pressing Delete deletes the selected components from the diagram. */
test.describe('Deleting the selection', () => {
    let diagram: DiagramWorkspace;

    test.beforeEach(async ({ page }) => {
        diagram = new DiagramWorkspace(page);
        await diagram.load();
        await diagram.placeGateAndInput();
    });

    test('deletes only the selected component, and it does not come back', async ({ page }) => {
        const before = await diagram.drawn();
        await diagram.clickFromCenterAt({ x: -100, y: 0 });
        await expect(diagram.palette.property('Number of Inputs')).toBeVisible();

        await page.keyboard.press('Delete');

        const inputOnly = { component: null, io: before.io, active: null };
        expect(await diagram.drawn()).toEqual(inputOnly);
        await expect(diagram.palette.property('Number of Inputs')).toHaveCount(0);

        await diagram.clickFromCenterAt({ x: -100, y: 0 }); // nothing there to select
        await page.keyboard.press('Escape');
        expect(await diagram.drawn()).toEqual(inputOnly);
    });

    test('deletes every selected component, of any kind', async ({ page }) => {
        await diagram.drag({ x: -200, y: -80 }, { x: 400, y: 160 });
        await expect(page.getByText('2 components selected')).toBeVisible();

        await page.keyboard.press('Delete');

        expect(await diagram.drawn()).toEqual({ component: null, io: null, active: null });
        await expect(page.getByText('2 components selected')).toHaveCount(0);
    });

    test('deletes nothing while the mouse button is held, before or during a drag', async ({ page }) => {
        const gate = await diagram.moveFromCenterTo({ x: -100, y: 0 });
        await page.mouse.down();
        await page.keyboard.press('Delete');
        expect((await diagram.drawn()).active).not.toBeNull();

        await page.mouse.move(gate.x + 60, gate.y + 60, { steps: 5 });
        await page.keyboard.press('Delete');
        await page.mouse.up();
        expect((await diagram.drawn()).active).not.toBeNull();

        await page.keyboard.press('Delete');
        expect(await diagram.drawn()).toMatchObject({ component: null, active: null });
    });

    test('keeps the component while Delete is pressed in one of its property fields', async ({ page }) => {
        await diagram.clickFromCenterAt({ x: -100, y: 0 });
        const selected = await diagram.drawn();
        await diagram.palette.property('Number of Inputs').locator('input').first().focus();

        await page.keyboard.press('Delete');

        expect((await diagram.drawn()).active?.count).toBe(selected.active!.count);
    });
});
