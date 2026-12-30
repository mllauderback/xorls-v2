import { DiagramWorkspace } from './support/diagram-workspace';
import { settle } from './support/draw-helpers';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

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
