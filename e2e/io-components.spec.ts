import type { Page } from '@playwright/test';
import type { CanvasLayer, Drawn } from './support/canvas-layer';
import type { ComponentPalette } from './support/component-palette';
import { DEFAULT_GRID_SPACING as CELL, DiagramWorkspace } from './support/diagram-workspace';
import type { Point } from './support/draw-helpers';
import { settle } from './support/draw-helpers';
import { expect } from './support/draw-matchers';
import { test } from './support/test';

/** The size of a drawing, in pixels. */
function size(drawn: Drawn | null) {
    expect(drawn, 'something is drawn').not.toBeNull();
    return { width: drawn!.right - drawn!.left + 1, height: drawn!.bottom - drawn!.top + 1 };
}

/**
 * The Input, Output, seven-segment display and clock, from the I/O category of the palette: their properties in the panel,
 * and how they are drawn once placed. Wires aren't there yet, so nothing here sets an Output's or a display's value,
 * or an Output's bus width: they keep the values they start with.
 *
 * Placed IO components are drawn on the IO layer, in black. Each test that measures a drawing places one component in
 * an empty diagram, so the layer holds only that drawing.
 */
test.describe('IO components', () => {
    let diagram: DiagramWorkspace;
    let palette: ComponentPalette;
    let layer: CanvasLayer;
    let page: Page;

    test.beforeEach(async ({ page: p }) => {
        page = p;
        diagram = new DiagramWorkspace(page);
        palette = diagram.palette;
        layer = diagram.layer('io');
        await diagram.load();
    });

    /** Picks an IO component in the palette, so its properties are shown and edits go to the next one placed. */
    async function pick(type: string): Promise<void> {
        await diagram.pickPaletteComponent(type, 'I/O');
        await expect(palette.propertiesPanel).toContainText(`${type} Properties`);
    }

    /** Places the picked component at a point relative to the middle of the workspace, and waits for it to be drawn. */
    async function placePicked(offset: Point = { x: 0, y: 0 }): Promise<Drawn> {
        const before = (await layer.drawn())?.count ?? 0;
        // come in from the side, so the ghost is shown before the click
        await diagram.moveFromCenterTo({ x: offset.x - 30, y: offset.y - 30 });
        await diagram.clickFromCenterAt(offset);
        await page.keyboard.press('Escape');
        await expect(palette.checkedCheckboxes).toHaveCount(0);
        await expect.poll(async () => (await layer.drawn())?.count ?? 0).toBeGreaterThan(before);
        await settle(page);
        return (await layer.drawn())!;
    }

    /** Starts over with an empty diagram, picks a component, edits it and places it. Returns what is drawn. */
    async function drawAlone(type: string, edit?: () => Promise<void>): Promise<Drawn> {
        await diagram.load();
        await pick(type);
        await edit?.();
        return placePicked();
    }

    /** The text field of a signal value in the properties panel. */
    function valueField(field: 'Output Value' | 'Input Value') {
        return palette.property(field).locator('input');
    }

    /** Types into a number field in the properties panel, presses Enter and waits until it shows what it holds. */
    async function setNumber(field: string, value: number, shown = value): Promise<void> {
        const input = palette.property(field).locator('input');
        await input.fill(String(value));
        await input.press('Enter');
        await expect(input).toHaveValue(String(shown));
        // the field shows what was typed at once: let the panel take the new value before the next edit reads it
        await settle(page);
    }

    /** Clears a signal value field and types into it a key at a time, the way a person would. */
    async function typeValue(field: 'Output Value' | 'Input Value', text: string): Promise<void> {
        await valueField(field).fill('');
        await valueField(field).pressSequentially(text);
    }

    /** Picks an option of a dropdown in the properties panel, and waits until the dropdown is closed and shows it. */
    async function choose(field: string, option: string): Promise<void> {
        const select = palette.property(field).locator('p-select');
        const options = page.getByRole('option');
        await expect(async () => {
            if (await options.count() === 0) await select.click();
            await options.getByText(option, { exact: true }).click({ timeout: 1000 });
            await expect(select.getByRole('combobox')).toHaveText(option, { timeout: 1000 });
        }).toPass();
        await expect(options).toHaveCount(0);
    }

    /** The labels of the properties panel's rows, in order. */
    function labels() {
        return palette.propertiesPanel.locator('.property label');
    }

    for (const type of ['Input', 'Output', 'SevenSegmentDisplay', 'Clock']) {
        test(`draws a${type === 'Input' || type === 'Output' ? 'n' : ''} ${type} on the IO layer in black, and not on the component layer`, async () => {
            await pick(type);
            await placePicked();

            expect((await layer.colors())[0].color).toEqual({ r: 0, g: 0, b: 0, a: 255 });
            expect(await diagram.layer('component').drawn()).toBeNull();
        });
    }

    test.describe('Input', () => {
        test.describe('properties', () => {
            test('shows its properties, with a binary value of 0 and a bus width of 1 to start with', async () => {
                await pick('Input');

                await expect(labels()).toHaveText(['Orientation', 'Output Value', 'Output Format', 'Bus Width', 'Label']);
                await expect(valueField('Output Value')).toHaveValue('0b0');
                await expect(valueField('Output Value')).toBeEnabled();
                await expect(palette.property('Output Format').getByRole('combobox')).toHaveText('Binary');
                await expect(palette.property('Bus Width').locator('input')).toHaveValue('1');
            });

            test('shows the value in the format picked, with the format\'s prefix', async () => {
                await pick('Input');
                await setNumber('Bus Width', 8);
                await valueField('Output Value').fill('11001000');
                await expect(valueField('Output Value')).toHaveValue('0b11001000');

                for (const [format, text] of [['Hex', '0xC8'], ['Octal', '0o310'], ['Decimal', '200'], ['Binary', '0b11001000']]) {
                    await choose('Output Format', format);
                    await expect(valueField('Output Value'), format).toHaveValue(text);
                }
            });

            test('ignores what is typed that its format or its bus width has no room for', async () => {
                await pick('Input');
                await setNumber('Bus Width', 2);
                await choose('Output Format', 'Octal');

                // 9 isn't an octal digit, so it is left out, and 7 is more than 2 bits have room for: it is ignored
                await typeValue('Output Value', '927');

                await expect(valueField('Output Value')).toHaveValue('0o2');
            });

            test('leaves out what its format doesn\'t have as it is typed', async () => {
                await pick('Input');
                await setNumber('Bus Width', 8);
                await choose('Output Format', 'Hex');

                await typeValue('Output Value', 'g1z-F');

                await expect(valueField('Output Value')).toHaveValue('0x1F');
                await valueField('Output Value').blur();
                await expect(valueField('Output Value')).toHaveValue('0x1F');
            });

            test('pads the value to its bus width once the field loses focus, keeping zeros typed in front', async () => {
                await pick('Input');
                await setNumber('Bus Width', 4);

                for (const [typed, shown] of [['100', '0b100'], ['0100', '0b0100']]) {
                    await typeValue('Output Value', typed);
                    await expect(valueField('Output Value'), typed).toHaveValue(shown);
                    await valueField('Output Value').blur();
                    await expect(valueField('Output Value'), typed).toHaveValue('0b0100');
                }
            });

            test('ignores digits typed past its bus width', async () => {
                await pick('Input');
                await setNumber('Bus Width', 4);

                await typeValue('Output Value', '01101');

                await expect(valueField('Output Value')).toHaveValue('0b0110');
                await valueField('Output Value').blur();
                await expect(valueField('Output Value')).toHaveValue('0b0110');
            });

            test('keeps the value typed once the field loses focus', async () => {
                await pick('Input');
                await setNumber('Bus Width', 4);

                await valueField('Output Value').fill('101');
                await valueField('Output Value').blur();

                await expect(valueField('Output Value')).toHaveValue('0b0101');
            });
        });

        test.describe('drawing', () => {
            test('is a 4 cell box, with room for 0b0, and its handle a cell out to the east, to start with', async () => {
                const drawn = size(await drawAlone('Input'));

                // the box and the point and handle out of its right side; the box's lines are centered on its sides
                expect(drawn.width, 'width').toBeCloseInPixelsTo(5 * CELL + 1);
                expect(drawn.height, 'height').toBeCloseInPixelsTo(2 * CELL + 2);
            });

            test('grows to the right two cells at a time, to hold the largest value of its bus width', async () => {
                // it places the component in an empty diagram several times
                test.slow();
                const one = size(await drawAlone('Input'));
                const eight = size(await drawAlone('Input', () => setNumber('Bus Width', 8)));
                const eightHex = size(await drawAlone('Input', async () => {
                    await setNumber('Bus Width', 8);
                    await choose('Output Format', 'Hex');
                }));

                // 0b and 8 binary digits take a 10 cell box, and 0x and 2 hex digits a 4 cell box, as 0b0 does
                expect(eight.width - one.width, '8 bits in binary').toBeCloseInPixelsTo(6 * CELL);
                expect(eightHex.width - one.width, '8 bits in hex').toBeCloseInPixelsTo(0);
                expect(eight.height, 'height').toBeCloseInPixelsTo(one.height);
            });

            test('moves its handle to the side it faces and keeps its box as it is', async () => {
                // it places the component in an empty diagram several times
                test.slow();
                const east = size(await drawAlone('Input'));
                const west = size(await drawAlone('Input', () => choose('Orientation', 'West')));
                const north = size(await drawAlone('Input', () => choose('Orientation', 'North')));
                const south = size(await drawAlone('Input', () => choose('Orientation', 'South')));

                expect(west.width, 'west width').toBeCloseInPixelsTo(east.width);
                expect(west.height, 'west height').toBeCloseInPixelsTo(east.height);
                for (const [name, drawn] of [['north', north], ['south', south]] as const) {
                    // the handle is out of the top or bottom: a cell narrower, and a cell taller
                    expect(drawn.width, `${name} width`).toBeCloseInPixelsTo(east.width - CELL + 1);
                    expect(drawn.height, `${name} height`).toBeCloseInPixelsTo(east.height + CELL - 1);
                }
            });
        });
    });

    test.describe('Output', () => {
        test.describe('properties', () => {
            test('shows its properties, with its value and bus width left to the simulation and the wire', async () => {
                await pick('Output');

                await expect(labels()).toHaveText(['Orientation', 'Input Value', 'Input Format', 'Bus Width', 'Label']);
                await expect(valueField('Input Value')).toHaveValue('0b0');
                await expect(valueField('Input Value')).toBeDisabled();
                await expect(palette.property('Bus Width').locator('input')).toHaveValue('1');
                await expect(palette.property('Bus Width').locator('input')).toBeDisabled();
                await expect(palette.property('Input Format').getByRole('combobox')).toHaveText('Binary');
            });

            test('lets its format be picked', async () => {
                await pick('Output');

                await choose('Input Format', 'Hex');

                await expect(valueField('Input Value')).toHaveValue('0x0');
            });
        });

        test.describe('drawing', () => {
            test('is a 4 cell box, with room for 0b0, pointing east, with its handle a cell out to the west, to start with', async () => {
                const drawn = size(await drawAlone('Output'));

                // the handle, the box and its point half a cell out
                expect(drawn.width, 'width').toBeCloseInPixelsTo(5.5 * CELL);
                expect(drawn.height, 'height').toBeCloseInPixelsTo(2 * CELL + 2);
            });

            test('points the way it faces, with its handle out of the opposite side, and keeps its box as it is', async () => {
                // it places the component in an empty diagram several times
                test.slow();
                const east = size(await drawAlone('Output'));
                const west = size(await drawAlone('Output', () => choose('Orientation', 'West')));
                const north = size(await drawAlone('Output', () => choose('Orientation', 'North')));
                const south = size(await drawAlone('Output', () => choose('Orientation', 'South')));

                expect(west.width, 'west width').toBeCloseInPixelsTo(east.width);
                expect(west.height, 'west height').toBeCloseInPixelsTo(east.height);
                for (const [name, drawn] of [['north', north], ['south', south]] as const) {
                    // the point and the handle are on the top and bottom
                    expect(drawn.width, `${name} width`).toBeCloseInPixelsTo(4 * CELL + 2);
                    expect(drawn.height, `${name} height`).toBeCloseInPixelsTo(3.5 * CELL);
                }
            });
        });
    });

    test.describe('seven-segment display', () => {
        const DISPLAY = 'SevenSegmentDisplay';

        test.describe('properties', () => {
            test('shows its properties, with one digit enabled low to start with', async () => {
                await pick(DISPLAY);

                await expect(labels()).toHaveText(['Digits', 'Enable', 'Orientation', 'Input Value', 'Input Format', 'Bus Width', 'Label']);
                await expect(palette.property('Digits').locator('input')).toHaveValue('1');
                await expect(palette.property('Enable').getByRole('combobox')).toHaveText('Low');
                await expect(valueField('Input Value')).toBeDisabled();
                await expect(palette.property('Bus Width').locator('input')).toHaveValue('7');
                await expect(palette.property('Bus Width').locator('input')).toBeDisabled();
            });

            test('takes up to 8 digits', async () => {
                await pick(DISPLAY);

                await setNumber('Digits', 9, 8);

                await expect(palette.property('Digits').locator('input')).toHaveValue('8');
            });
        });

        test.describe('drawing', () => {
            test('is a body 6 cells wide and 10 tall with its handle a cell out to the west, to start with', async () => {
                const drawn = size(await drawAlone(DISPLAY));

                expect(drawn.width, 'width').toBeCloseInPixelsTo(7 * CELL + 1);
                expect(drawn.height, 'height').toBeCloseInPixelsTo(10 * CELL + 2);
            });

            test('grows 4 cells wider for each digit, and stays 10 cells tall', async () => {
                // it places the component in an empty diagram several times
                test.slow();
                const one = size(await drawAlone(DISPLAY));
                const two = size(await drawAlone(DISPLAY, () => setNumber('Digits', 2)));
                const eight = size(await drawAlone(DISPLAY, () => setNumber('Digits', 8)));

                expect(two.width - one.width, '2 digits').toBeCloseInPixelsTo(4 * CELL);
                expect(eight.width - one.width, '8 digits').toBeCloseInPixelsTo(28 * CELL);
                // 8 digits' handles stay a cell inside the top and bottom of the body
                expect(two.height, '2 digits\' height').toBeCloseInPixelsTo(one.height);
                expect(eight.height, '8 digits\' height').toBeCloseInPixelsTo(one.height);
            });

            test('moves its handles to the side opposite the way it faces, and keeps its body as it is', async () => {
                // it places the component in an empty diagram several times
                test.slow();
                const east = size(await drawAlone(DISPLAY, () => setNumber('Digits', 2)));
                const west = size(await drawAlone(DISPLAY, async () => {
                    await setNumber('Digits', 2);
                    await choose('Orientation', 'West');
                }));
                const north = size(await drawAlone(DISPLAY, async () => {
                    await setNumber('Digits', 2);
                    await choose('Orientation', 'North');
                }));

                expect(west.width, 'west width').toBeCloseInPixelsTo(east.width);
                expect(west.height, 'west height').toBeCloseInPixelsTo(east.height);
                // the handles are out of the bottom: a cell narrower, and a cell taller
                expect(north.width, 'north width').toBeCloseInPixelsTo(east.width - CELL + 1);
                expect(north.height, 'north height').toBeCloseInPixelsTo(east.height + CELL - 1);
            });

            test('lights every segment while its value is 0 and it is enabled low, and none enabled high', async () => {
                // it places the component in an empty diagram several times
                test.slow();
                const low = await drawAlone(DISPLAY);
                const high = await drawAlone(DISPLAY, () => choose('Enable', 'High'));

                // the same body and handle, with the segments filled in or left out
                expect(size(high)).toEqual(size(low));
                // the 7 segments of a digit fill more than its outline and handle take
                expect(low.count).toBeGreaterThan(2 * high.count);
            });
        });
    });

    test.describe('clock', () => {
        const CLOCK = 'Clock';

        test.describe('properties', () => {
            test('shows its properties, with a clock speed of 5 Hz and a bus width of 1 to start with', async () => {
                await pick(CLOCK);

                await expect(labels()).toHaveText(['Clock Speed', 'Orientation', 'Bus Width', 'Label']);
                await expect(palette.property('Clock Speed').locator('input')).toHaveValue('5');
                await expect(palette.property('Clock Speed').locator('input')).toBeEnabled();
                await expect(palette.property('Bus Width').locator('input')).toHaveValue('1');
                await expect(palette.property('Bus Width').locator('input')).toBeEnabled();
            });

            test('takes a bus width from 1 to 64', async () => {
                await pick(CLOCK);

                await setNumber('Bus Width', 65, 64);
                await setNumber('Bus Width', 0, 1);
                await setNumber('Bus Width', 8);

                await expect(palette.property('Bus Width').locator('input')).toHaveValue('8');
            });

            test('takes a clock speed from 1 to 500 Hz', async () => {
                await pick(CLOCK);

                await setNumber('Clock Speed', 501, 500);
                await setNumber('Clock Speed', 0, 1);
                await setNumber('Clock Speed', 60);

                await expect(palette.property('Clock Speed').locator('input')).toHaveValue('60');
            });
        });

        test.describe('drawing', () => {
            test('is a 2 cell box with its handle a cell out to the east, to start with', async () => {
                const drawn = size(await drawAlone(CLOCK));

                expect(drawn.width, 'width').toBeCloseInPixelsTo(3 * CELL + 1);
                expect(drawn.height, 'height').toBeCloseInPixelsTo(2 * CELL + 2);
            });

            test('stays the same size whatever its clock speed', async () => {
                // it places the component in an empty diagram twice
                test.slow();
                const five = await drawAlone(CLOCK);
                const fast = await drawAlone(CLOCK, () => setNumber('Clock Speed', 500));

                expect(size(fast)).toEqual(size(five));
                // the speed is written in the box: more digits draw more
                expect(fast.count).toBeGreaterThan(five.count);
            });

            test('moves its handle to the side it faces and keeps its box as it is', async () => {
                // it places the component in an empty diagram several times
                test.slow();
                const east = size(await drawAlone(CLOCK));
                const west = size(await drawAlone(CLOCK, () => choose('Orientation', 'West')));
                const south = size(await drawAlone(CLOCK, () => choose('Orientation', 'South')));
                const north = size(await drawAlone(CLOCK, () => choose('Orientation', 'North')));

                expect(west.width, 'west width').toBeCloseInPixelsTo(east.width);
                expect(west.height, 'west height').toBeCloseInPixelsTo(east.height);
                // the handle is out of the top or bottom: a cell narrower, and a cell taller
                for (const [name, turned] of [['south', south], ['north', north]] as const) {
                    expect(turned.width, `${name} width`).toBeCloseInPixelsTo(east.width - CELL + 1);
                    expect(turned.height, `${name} height`).toBeCloseInPixelsTo(east.height + CELL - 1);
                }
            });
        });
    });
});
