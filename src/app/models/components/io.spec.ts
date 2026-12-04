import { describe, it, expect } from 'vitest';
import type { DrawState } from '../Drawable';
import type { Point } from '../Point';
import { Enable, IOFormat, Orientation } from '../Property';
import type { Component } from './Component';
import * as io from './io';

interface Rect { x: number, y: number, width: number, height: number }

/** What a component drew on a stand-in canvas: the paths it moved and lined to, its text and its filled rectangles. */
interface Drawing {
    /** Each subpath, from its moveTo, with the points it lined to. */
    paths: Point[][];
    /** Each text, where its middle is, how far it is turned and the colour it is filled in. */
    texts: { text: string, at: Point, turn: number, fill: string }[];
    rects: (Rect & { fill: string })[];
}

/** Draws a component on a stand-in canvas context that records what it is asked to draw. */
function record(component: Component, strokeStyle = '#000000'): Drawing {
    const drawing: Drawing = { paths: [], texts: [], rects: [] };
    let at: Point = { x: 0, y: 0 };
    let turn = 0;
    const saved: { at: Point, turn: number, fillStyle: string }[] = [];
    const ctx = {
        strokeStyle,
        fillStyle: '#123456',
        font: '',
        textAlign: 'start',
        textBaseline: 'alphabetic',
        save() {
            saved.push({ at, turn, fillStyle: ctx.fillStyle });
        },
        restore() {
            ({ at, turn, fillStyle: ctx.fillStyle } = saved.pop()!);
        },
        transform() {
            throw new Error('an IO component is never turned');
        },
        translate(x: number, y: number) {
            at = { x: at.x + x, y: at.y + y };
        },
        rotate(angle: number) {
            turn += angle;
        },
        moveTo(x: number, y: number) {
            drawing.paths.push([{ x, y }]);
        },
        lineTo(x: number, y: number) {
            drawing.paths.at(-1)!.push({ x, y });
        },
        closePath() {
            const path = drawing.paths.at(-1)!;
            path.push(path[0]);
        },
        fillText(text: string, x: number, y: number) {
            drawing.texts.push({ text, at: { x: at.x + x, y: at.y + y }, turn, fill: this.fillStyle });
        },
        fillRect(x: number, y: number, width: number, height: number) {
            drawing.rects.push({ x, y, width, height, fill: this.fillStyle });
        },
    };
    component.draw(ctx as unknown as OffscreenCanvasRenderingContext2D, {} as DrawState);
    return drawing;
}

/** The box a selectable covers, in the diagram. */
function footprint(component: Component) {
    const box = component.getBoundingBox();
    return { left: component.position.x + box.left, top: component.position.y + box.top, width: box.width, height: box.height };
}

const position = { x: 5, y: 10 };
const ORIENTATIONS = [Orientation.east, Orientation.south, Orientation.west, Orientation.north];

describe('Input', () => {
    function input(changes: [Parameters<io.Input['updateProperty']>[0], Parameters<io.Input['updateProperty']>[1]][] = []) {
        const component = new io.Input({ ...position });
        for (const [field, value] of changes) component.updateProperty(field, value);
        return component;
    }

    it('should start as a 1 bit binary 0, facing east', () => {
        const component = input();

        expect(component.properties.get('Output Value')?.value).toBe(0n);
        expect(component.properties.get('Output Format')?.value).toBe(IOFormat.binary);
        expect(component.properties.get('Bus Width')?.value).toBe(1);
        expect(component.orientation).toBe(Orientation.east);
        expect(component.displayedValue).toBe('0');
    });

    it('should let its value, format and bus width be edited', () => {
        const component = input();

        for (const field of ['Output Value', 'Output Format', 'Bus Width', 'Orientation', 'Label'] as const) {
            expect(component.properties.get(field)?.isReadonly, field).toBe(false);
        }
    });

    it('should have one output node and no input nodes', () => {
        const component = input();

        expect(component.inodes).toEqual([]);
        expect(component.onodes).toHaveLength(1);
    });

    describe('displayed value', () => {
        it.each([
            [IOFormat.binary, 4, 0n, '0000'],
            [IOFormat.binary, 8, 200n, '11001000'],
            [IOFormat.octal, 8, 5n, '005'],
            [IOFormat.octal, 8, 200n, '310'],
            [IOFormat.hex, 8, 0n, '00'],
            [IOFormat.hex, 8, 200n, 'C8'],
            [IOFormat.hex, 12, 0xabcn, 'ABC'],
        ])('should write a %s value padded to the bus width (%i bits, %s)', (format, busWidth, value, text) => {
            const component = input([['Output Format', format], ['Bus Width', busWidth], ['Output Value', value]]);

            expect(component.displayedValue).toBe(text);
        });

        it.each([
            [0n, '0'],
            [5n, '5'],
            [200n, '200'],
        ])('should not pad a decimal value: %s is %s', (value, text) => {
            const component = input([['Output Format', IOFormat.decimal], ['Bus Width', 8], ['Output Value', value]]);

            expect(component.displayedValue).toBe(text);
        });

        it('should write the value in the middle of its box, never turned', () => {
            for (const orientation of ORIENTATIONS) {
                const { texts } = record(input([['Orientation', orientation]]));

                expect(texts, orientation).toEqual([{ text: '0', at: { x: 6, y: 11 }, turn: 0, fill: '#000000' }]);
            }
        });

        it('should write its value in the colour it strokes in, so a ghost\'s is grey', () => {
            const { texts } = record(input(), '#808080');

            expect(texts[0].fill).toBe('#808080');
        });
    });

    describe('box', () => {
        it('should draw a 2 x 2 box with its point half a cell out of the side its handle is on, and the handle', () => {
            const { paths } = record(input());

            expect(paths).toEqual([
                [{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7.5, y: 11 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 5, y: 10 }],
                [{ x: 7.5, y: 11 }, { x: 8, y: 11 }],
            ]);
        });

        it.each([
            [Orientation.north, [{ x: 5, y: 10 }, { x: 6, y: 9.5 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 5, y: 10 }], [{ x: 6, y: 9.5 }, { x: 6, y: 9 }]],
            [Orientation.south, [{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 6, y: 12.5 }, { x: 5, y: 12 }, { x: 5, y: 10 }], [{ x: 6, y: 12.5 }, { x: 6, y: 13 }]],
            [Orientation.west, [{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 4.5, y: 11 }, { x: 5, y: 10 }], [{ x: 4.5, y: 11 }, { x: 4, y: 11 }]],
        ])('should keep the box where it is facing %s, and move only its point and handle', (orientation, box, handle) => {
            const { paths } = record(input([['Orientation', orientation]]));

            expect(paths).toEqual([box, handle]);
        });

        it.each([
            [IOFormat.binary, 1, 2],
            [IOFormat.binary, 2, 4],
            [IOFormat.binary, 4, 4],
            [IOFormat.binary, 8, 8],
            [IOFormat.octal, 8, 4],
            [IOFormat.decimal, 8, 4],
            [IOFormat.hex, 8, 4],
            [IOFormat.hex, 64, 14],
        ])('should be wide enough for the largest %s value of its bus width (%i bits): %i cells', (format, busWidth, width) => {
            const component = input([['Output Format', format], ['Bus Width', busWidth]]);

            expect(footprint(component).width).toBe(width + 1);
        });

        it('should stay the same width whatever value it holds', () => {
            const component = input([['Output Format', IOFormat.decimal], ['Bus Width', 8]]);
            const width = footprint(component).width;

            component.updateProperty('Output Value', 255n);

            expect(footprint(component).width).toBe(width);
        });

        it('should grow two cells at a time, so the middle of its top and bottom stays on a grid point', () => {
            for (let busWidth = 1; busWidth <= 64; busWidth++) {
                const component = input([['Bus Width', busWidth], ['Orientation', Orientation.north]]);

                expect(Number.isInteger(component.onodes[0].position.x), `${busWidth} bits`).toBe(true);
            }
        });
    });

    describe('output node', () => {
        it.each([
            [Orientation.east, { x: 8, y: 11 }],
            [Orientation.south, { x: 6, y: 13 }],
            [Orientation.west, { x: 4, y: 11 }],
            [Orientation.north, { x: 6, y: 9 }],
        ])('should be at the end of the handle facing %s', (orientation, node) => {
            const component = input([['Orientation', orientation]]);

            expect(component.onodes[0].position).toEqual(node);
            expect(component.outputNodePositions()).toEqual([node]);
        });

        it('should move to the end of the handle when the box gets wider', () => {
            const component = input();

            component.updateProperty('Bus Width', 8);
            expect(component.onodes[0].position).toEqual({ x: 14, y: 11 });

            component.updateProperty('Output Format', IOFormat.hex);
            expect(component.onodes[0].position).toEqual({ x: 10, y: 11 });
        });

        it('should move with the Input', () => {
            const component = input();

            component.position = { x: 20, y: 30 };

            expect(component.onodes[0].position).toEqual({ x: 23, y: 31 });
        });
    });

    describe('bounding box', () => {
        it.each([
            [Orientation.east, { left: 5, top: 10, width: 3, height: 2 }],
            [Orientation.south, { left: 5, top: 10, width: 2, height: 3 }],
            [Orientation.west, { left: 4, top: 10, width: 3, height: 2 }],
            [Orientation.north, { left: 5, top: 9, width: 2, height: 3 }],
        ])('should cover the box and the handle facing %s', (orientation, box) => {
            expect(footprint(input([['Orientation', orientation]]))).toEqual(box);
        });

        it('should be selected on its box and its handle, and not past the end of the handle', () => {
            const component = input([['Orientation', Orientation.west]]);

            expect(component.isSelected({ x: 6, y: 11 })).toBe(true);
            expect(component.isSelected({ x: 4, y: 11 })).toBe(true);
            expect(component.isSelected({ x: 3.9, y: 11 })).toBe(false);
            expect(component.isSelected({ x: 7.1, y: 11 })).toBe(false);
        });
    });
});

describe('Output', () => {
    function output(changes: [Parameters<io.Output['updateProperty']>[0], Parameters<io.Output['updateProperty']>[1]][] = []) {
        const component = new io.Output({ ...position });
        for (const [field, value] of changes) component.updateProperty(field, value);
        return component;
    }

    it('should start as a 1 bit binary 0, facing east', () => {
        const component = output();

        expect(component.properties.get('Input Value')?.value).toBe(0n);
        expect(component.properties.get('Input Format')?.value).toBe(IOFormat.binary);
        expect(component.properties.get('Bus Width')?.value).toBe(1);
        expect(component.orientation).toBe(Orientation.east);
        expect(component.displayedValue).toBe('0');
    });

    it('should leave its value and bus width to the simulation and the wire, and let its format be edited', () => {
        const component = output();

        expect(() => component.updateProperty('Input Value', 1n)).toThrow('Input Value of Output is readonly');
        expect(() => component.updateProperty('Bus Width', 8)).toThrow('Bus Width of Output is readonly');
        component.updateProperty('Input Format', IOFormat.hex);
        expect(component.properties.get('Input Format')?.value).toBe(IOFormat.hex);
    });

    it('should have one input node and no output nodes', () => {
        const component = output();

        expect(component.inodes).toHaveLength(1);
        expect(component.onodes).toEqual([]);
    });

    it('should write its value in the middle of its box, never turned', () => {
        for (const orientation of ORIENTATIONS) {
            const { texts } = record(output([['Orientation', orientation]]));

            expect(texts, orientation).toEqual([{ text: '0', at: { x: 6, y: 11 }, turn: 0, fill: '#000000' }]);
        }
    });

    describe('box', () => {
        it('should draw a 2 x 2 box pointing east, with its handle out of the other side', () => {
            const { paths } = record(output());

            expect(paths).toEqual([
                [{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7.5, y: 11 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 5, y: 10 }],
                [{ x: 5, y: 11 }, { x: 4, y: 11 }],
            ]);
        });

        it.each([
            [Orientation.north, [{ x: 5, y: 10 }, { x: 6, y: 9.5 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 5, y: 10 }], [{ x: 6, y: 12 }, { x: 6, y: 13 }]],
            [Orientation.south, [{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 6, y: 12.5 }, { x: 5, y: 12 }, { x: 5, y: 10 }], [{ x: 6, y: 10 }, { x: 6, y: 9 }]],
            [Orientation.west, [{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 4.5, y: 11 }, { x: 5, y: 10 }], [{ x: 7, y: 11 }, { x: 8, y: 11 }]],
        ])('should keep the box where it is facing %s, pointing that way, with its handle out of the opposite side', (orientation, box, handle) => {
            const { paths } = record(output([['Orientation', orientation]]));

            expect(paths).toEqual([box, handle]);
        });
    });

    describe('input node', () => {
        it.each([
            [Orientation.east, { x: 4, y: 11 }],
            [Orientation.south, { x: 6, y: 9 }],
            [Orientation.west, { x: 8, y: 11 }],
            [Orientation.north, { x: 6, y: 13 }],
        ])('should be at the end of the handle facing %s', (orientation, node) => {
            const component = output([['Orientation', orientation]]);

            expect(component.inodes[0].position).toEqual(node);
            expect(component.inputNodePositions()).toEqual([node]);
        });

        it('should move with the Output', () => {
            const component = output();

            component.position = { x: 20, y: 30 };

            expect(component.inodes[0].position).toEqual({ x: 19, y: 31 });
        });
    });

    describe('bounding box', () => {
        it.each([
            [Orientation.east, { left: 4, top: 10, width: 4, height: 2 }],
            [Orientation.south, { left: 5, top: 9, width: 2, height: 4 }],
            [Orientation.west, { left: 4, top: 10, width: 4, height: 2 }],
            [Orientation.north, { left: 5, top: 9, width: 2, height: 4 }],
        ])('should cover the box, its point and its handle, out to whole cells, facing %s', (orientation, box) => {
            expect(footprint(output([['Orientation', orientation]]))).toEqual(box);
        });
    });
});

describe('SevenSegmentDisplay', () => {
    function display(changes: [Parameters<io.SevenSegmentDisplay['updateProperty']>[0], Parameters<io.SevenSegmentDisplay['updateProperty']>[1]][] = []) {
        const component = new io.SevenSegmentDisplay({ ...position });
        for (const [field, value] of changes) component.updateProperty(field, value);
        return component;
    }
    /** The ends of the handles, which are where the input nodes are. */
    function handleEnds(component: io.SevenSegmentDisplay): Point[] {
        return record(component).paths.slice(1).map(path => path[1]);
    }

    it('should start with one digit, enabled low, facing east', () => {
        const component = display();

        expect(component.properties.get('Digits')?.value).toBe(1);
        expect(component.properties.get('Enable')?.value).toBe(Enable.low);
        expect(component.orientation).toBe(Orientation.east);
    });

    it('should leave its value and bus width to the simulation, and let its digits and enable be edited', () => {
        const component = display();

        expect(() => component.updateProperty('Input Value', 1n)).toThrow('Input Value of SevenSegmentDisplay is readonly');
        expect(() => component.updateProperty('Bus Width', 8)).toThrow('Bus Width of SevenSegmentDisplay is readonly');
        component.updateProperty('Digits', 3);
        component.updateProperty('Enable', Enable.high);
        expect(component.properties.get('Digits')?.value).toBe(3);
        expect(component.properties.get('Enable')?.value).toBe(Enable.high);
    });

    it.each([0, 9, 1.5])('should refuse %s digits', digits => {
        const component = display();

        expect(() => component.updateProperty('Digits', digits)).toThrow('Digits must be a whole number from 1 to 8');
        expect(component.inodes).toHaveLength(1);
    });

    describe('body', () => {
        it('should draw a body 4 cells wide and 8 tall for one digit', () => {
            const [body] = record(display()).paths;

            expect(body).toEqual([{ x: 5, y: 10 }, { x: 9, y: 10 }, { x: 9, y: 18 }, { x: 5, y: 18 }, { x: 5, y: 10 }]);
        });

        it.each([2, 5, 8])('should be 4 cells wider for each digit, and stay 8 tall: %i digits', digits => {
            const [body] = record(display([['Digits', digits]])).paths;

            expect(body[2]).toEqual({ x: 5 + 4 * digits, y: 18 });
        });

        it.each(ORIENTATIONS)('should keep the body where it is facing %s', orientation => {
            const [body] = record(display([['Digits', 2], ['Orientation', orientation]])).paths;

            expect(body).toEqual([{ x: 5, y: 10 }, { x: 13, y: 10 }, { x: 13, y: 18 }, { x: 5, y: 18 }, { x: 5, y: 10 }]);
        });
    });

    describe('handles', () => {
        it('should have a 7 bit input node for each digit, and no output nodes', () => {
            const component = display([['Digits', 3]]);

            expect(component.inodes).toHaveLength(3);
            expect(component.inodes.map(node => node.properties.get('Bus Width')?.value)).toEqual([7, 7, 7]);
            expect(component.onodes).toEqual([]);
        });

        it('should come out of the left a cell long, facing east, with the node at the end', () => {
            const component = display();

            expect(record(component).paths[1]).toEqual([{ x: 5, y: 14 }, { x: 4, y: 14 }]);
            expect(component.inodes[0].position).toEqual({ x: 4, y: 14 });
        });

        it.each([
            [1, [14]],
            [2, [13, 15]],
            [3, [13, 14, 15]],
            [4, [12, 13, 15, 16]],
            [7, [11, 12, 13, 14, 15, 16, 17]],
            [8, [10, 11, 12, 13, 15, 16, 17, 18]],
        ])('should be laid out like a gate\'s inputs: %i digits', (digits, ys) => {
            const component = display([['Digits', digits]]);

            expect(component.inodes.map(node => node.position)).toEqual(ys.map(y => ({ x: 4, y })));
            expect(handleEnds(component)).toEqual(ys.map(y => ({ x: 4, y })));
        });

        it('should reach the top and bottom of the body with 8 digits', () => {
            const ys = display([['Digits', 8]]).inodes.map(node => node.position.y);

            expect(Math.min(...ys)).toBe(10);
            expect(Math.max(...ys)).toBe(18);
        });

        it.each([
            [Orientation.west, [{ x: 14, y: 13 }, { x: 14, y: 15 }]],
            [Orientation.north, [{ x: 8, y: 19 }, { x: 10, y: 19 }]],
            [Orientation.south, [{ x: 8, y: 9 }, { x: 10, y: 9 }]],
        ])('should come out of the side opposite the way it faces, facing %s', (orientation, nodes) => {
            const component = display([['Digits', 2], ['Orientation', orientation]]);

            expect(component.inodes.map(node => node.position)).toEqual(nodes);
            expect(handleEnds(component)).toEqual(nodes);
        });

        it.each([
            [1, [7]],
            [2, [8, 10]],
            [3, [10, 11, 12]],
        ])('should be centered along the bottom facing north: %i digits', (digits, xs) => {
            const component = display([['Digits', digits], ['Orientation', Orientation.north]]);

            expect(component.inodes.map(node => node.position)).toEqual(xs.map(x => ({ x, y: 19 })));
        });

        it('should make a node for each digit when the digits change, at the ends of the new handles', () => {
            const component = display([['Digits', 4]]);

            component.updateProperty('Digits', 2);

            expect(component.inodes.map(node => node.position)).toEqual([{ x: 4, y: 13 }, { x: 4, y: 15 }]);
        });

        it('should move its nodes with it', () => {
            const component = display([['Digits', 2]]);

            component.position = { x: 20, y: 30 };

            expect(component.inodes.map(node => node.position)).toEqual([{ x: 19, y: 33 }, { x: 19, y: 35 }]);
        });
    });

    describe('segments', () => {
        /** The segments of a digit 4 cells wide, from its top-left corner: a, b, c, d, e, f and g. */
        const SEGMENTS: Rect[] = [
            { x: 1.2, y: 0.8, width: 1.6, height: 0.4 },
            { x: 2.8, y: 1.2, width: 0.4, height: 2.6 },
            { x: 2.8, y: 4.2, width: 0.4, height: 2.6 },
            { x: 1.2, y: 6.8, width: 1.6, height: 0.4 },
            { x: 0.8, y: 4.2, width: 0.4, height: 2.6 },
            { x: 0.8, y: 1.2, width: 0.4, height: 2.6 },
            { x: 1.2, y: 3.8, width: 1.6, height: 0.4 },
        ];
        function expectRects(actual: Rect[], expected: Rect[]) {
            expect(actual).toHaveLength(expected.length);
            actual.forEach((rect, i) => {
                for (const key of ['x', 'y', 'width', 'height'] as const) expect(rect[key], `rect ${i} ${key}`).toBeCloseTo(expected[i][key]);
            });
        }

        it('should light every segment of every digit while its value is 0, enabled low', () => {
            const { rects } = record(display([['Digits', 2]]));

            expectRects(rects, [0, 4].flatMap(dx => SEGMENTS.map(s => ({ ...s, x: 5 + dx + s.x, y: 10 + s.y }))));
        });

        it('should light no segment while its value is 0, enabled high', () => {
            const { rects } = record(display([['Digits', 2], ['Enable', Enable.high]]));

            expect(rects).toEqual([]);
        });

        it('should keep its segments where they are whichever way it faces', () => {
            for (const orientation of ORIENTATIONS) {
                const { rects } = record(display([['Orientation', orientation]]));

                expectRects(rects, SEGMENTS.map(s => ({ ...s, x: 5 + s.x, y: 10 + s.y })));
            }
        });

        it('should fill its segments in the colour it strokes in, so a ghost\'s are grey', () => {
            const { rects } = record(display(), '#808080');

            expect(new Set(rects.map(rect => rect.fill))).toEqual(new Set(['#808080']));
        });

        it('should write no text', () => {
            expect(record(display()).texts).toEqual([]);
        });
    });

    describe('bounding box', () => {
        it.each([
            [Orientation.east, 1, { left: 4, top: 10, width: 5, height: 8 }],
            [Orientation.east, 2, { left: 4, top: 10, width: 9, height: 8 }],
            [Orientation.west, 2, { left: 5, top: 10, width: 9, height: 8 }],
            [Orientation.north, 2, { left: 5, top: 10, width: 8, height: 9 }],
            [Orientation.south, 2, { left: 5, top: 9, width: 8, height: 9 }],
        ])('should cover the body and the handles facing %s with %i digits', (orientation, digits, box) => {
            expect(footprint(display([['Digits', digits], ['Orientation', orientation]]))).toEqual(box);
        });
    });
});

describe('Clock', () => {
    function clock(changes: [Parameters<io.Clock['updateProperty']>[0], Parameters<io.Clock['updateProperty']>[1]][] = []) {
        const component = new io.Clock({ ...position });
        for (const [field, value] of changes) component.updateProperty(field, value);
        return component;
    }

    it('should start at 5 Hz, facing east', () => {
        const component = clock();

        expect(component.properties.get('Clock Speed')?.value).toBe(5);
        expect(component.properties.get('Bus Width')?.value).toBe(1);
        expect(component.orientation).toBe(Orientation.east);
        expect(component.displayedSpeed).toBe('5 Hz');
    });

    it('should let its clock speed, bus width, orientation and label be edited', () => {
        const component = clock();

        for (const field of ['Clock Speed', 'Bus Width', 'Orientation', 'Label'] as const) {
            expect(component.properties.get(field)?.isReadonly, field).toBe(false);
        }
        component.updateProperty('Clock Speed', 500);
        expect(component.properties.get('Clock Speed')?.value).toBe(500);
        expect(component.displayedSpeed).toBe('500 Hz');
    });

    it.each([0, 501, 2.5, -5])('should refuse a clock speed of %s', speed => {
        const component = clock();

        expect(() => component.updateProperty('Clock Speed', speed)).toThrow('Clock Speed must be a whole number from 1 to 500');
        expect(component.properties.get('Clock Speed')?.value).toBe(5);
    });

    it('should have one output node and no input nodes', () => {
        const component = clock();

        expect(component.inodes).toEqual([]);
        expect(component.onodes).toHaveLength(1);
        expect(component.onodes[0].properties.get('Bus Width')?.value).toBe(1);
    });

    it('should make its output node carry as many bits as its bus width, at the end of the handle', () => {
        const component = clock([['Orientation', Orientation.south], ['Bus Width', 8]]);

        expect(component.onodes).toHaveLength(1);
        expect(component.onodes[0].properties.get('Bus Width')?.value).toBe(8);
        expect(component.onodes[0].position).toEqual({ x: 6, y: 13 });
    });

    it('should keep its box the same size whatever its bus width', () => {
        expect(record(clock([['Bus Width', 64]])).paths).toEqual(record(clock()).paths);
    });

    it.each([0, 65, 1.5])('should refuse a bus width of %s', busWidth => {
        const component = clock();

        expect(() => component.updateProperty('Bus Width', busWidth)).toThrow('Bus Width must be a whole number from 1 to 64');
        expect(component.onodes[0].properties.get('Bus Width')?.value).toBe(1);
    });

    describe('drawing', () => {
        it('should draw a 2 x 2 box', () => {
            const [box] = record(clock()).paths;

            expect(box).toEqual([{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 5, y: 10 }]);
        });

        it('should draw a rising edge in the top half of the box: low, up, then high', () => {
            const [, edge] = record(clock()).paths;

            expect(edge).toEqual([{ x: 5.4, y: 11 }, { x: 6, y: 11 }, { x: 6, y: 10.4 }, { x: 6.6, y: 10.4 }]);
        });

        it('should write its speed in Hz under the rising edge, never turned, in the colour it strokes in', () => {
            const [speed] = record(clock([['Clock Speed', 120]]), '#808080').texts;

            expect(speed).toEqual({ text: '120 Hz', at: { x: 6, y: 11.45 }, turn: 0, fill: '#808080' });
        });

        it.each(ORIENTATIONS)('should keep the box, the edge and the speed where they are facing %s', orientation => {
            const east = record(clock());
            const turned = record(clock([['Orientation', orientation]]));

            expect(turned.paths.slice(0, 2)).toEqual(east.paths.slice(0, 2));
            expect(turned.texts).toEqual(east.texts);
        });

        it.each([
            [Orientation.east, [{ x: 7, y: 11 }, { x: 8, y: 11 }]],
            [Orientation.south, [{ x: 6, y: 12 }, { x: 6, y: 13 }]],
            [Orientation.west, [{ x: 5, y: 11 }, { x: 4, y: 11 }]],
            [Orientation.north, [{ x: 6, y: 10 }, { x: 6, y: 9 }]],
        ])('should draw its handle a cell out of the middle of the side it faces, facing %s', (orientation, handle) => {
            const { paths } = record(clock([['Orientation', orientation]]));

            expect(paths).toHaveLength(3);
            expect(paths[2]).toEqual(handle);
        });
    });

    describe('output node', () => {
        it.each([
            [Orientation.east, { x: 8, y: 11 }],
            [Orientation.south, { x: 6, y: 13 }],
            [Orientation.west, { x: 4, y: 11 }],
            [Orientation.north, { x: 6, y: 9 }],
        ])('should be at the end of the handle facing %s', (orientation, node) => {
            const component = clock([['Orientation', orientation]]);

            expect(component.onodes[0].position).toEqual(node);
            expect(component.outputNodePositions()).toEqual([node]);
        });

        it('should stay where it is when the clock speed changes', () => {
            const component = clock();

            component.updateProperty('Clock Speed', 500);

            expect(component.onodes[0].position).toEqual({ x: 8, y: 11 });
        });

        it('should move with the clock', () => {
            const component = clock([['Orientation', Orientation.north]]);

            component.position = { x: 20, y: 30 };

            expect(component.onodes[0].position).toEqual({ x: 21, y: 29 });
        });
    });

    describe('bounding box', () => {
        it.each([
            [Orientation.east, { left: 5, top: 10, width: 3, height: 2 }],
            [Orientation.south, { left: 5, top: 10, width: 2, height: 3 }],
            [Orientation.west, { left: 4, top: 10, width: 3, height: 2 }],
            [Orientation.north, { left: 5, top: 9, width: 2, height: 3 }],
        ])('should cover the box and the handle facing %s', (orientation, box) => {
            expect(footprint(clock([['Orientation', orientation]]))).toEqual(box);
        });

        it('should be selected on its box and its handle, and not past the end of the handle', () => {
            const component = clock([['Orientation', Orientation.south]]);

            expect(component.isSelected({ x: 6, y: 11 })).toBe(true);
            expect(component.isSelected({ x: 6, y: 13 })).toBe(true);
            expect(component.isSelected({ x: 6, y: 13.1 })).toBe(false);
            expect(component.isSelected({ x: 6, y: 9.9 })).toBe(false);
        });
    });
});
