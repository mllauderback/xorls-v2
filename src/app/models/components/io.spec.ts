import { describe, it, expect } from 'vitest';
import type { Point } from '../Point';
import { Enable, IOFormat, Orientation } from '../Property';
import type { Component } from './Component';
import * as io from './io';
import { recordDrawing } from '../../../../vitest.setup';

/** The box a selectable covers, in the diagram. */
function footprint(component: Component) {
    const box = component.getBoundingBox();
    return { left: component.position.x + box.left, top: component.position.y + box.top, width: box.width, height: box.height };
}

const position = { x: 5, y: 10 };
const ORIENTATIONS = [Orientation.east, Orientation.south, Orientation.west, Orientation.north];

describe('every IO component', () => {
    it.each([
        ['Input', () => new io.Input({ ...position })],
        ['Output', () => new io.Output({ ...position })],
        ['SevenSegmentDisplay', () => new io.SevenSegmentDisplay({ ...position })],
        ['Clock', () => new io.Clock({ ...position })],
    ])('should write and fill a %s in the colour it strokes in, so a ghost\'s is grey', (_type, create) => {
        const { texts, shapes } = recordDrawing(create(), '#808080');

        expect(texts.length + shapes.length).toBeGreaterThan(0);
        for (const { fill } of [...texts, ...shapes]) expect(fill).toBe('#808080');
    });
});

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
        expect(component.displayedValue).toBe('0b0');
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

    it('should make its output node carry as many bits as its bus width, at the end of the handle', () => {
        const component = input([['Orientation', Orientation.south], ['Bus Width', 8]]);

        expect(component.onodes).toHaveLength(1);
        expect(component.onodes[0].busWidth).toBe(8);
        expect(component.onodes[0].position).toEqual({ x: 10, y: 13 });
    });

    it('should start with a 1 bit output node', () => {
        expect(input().onodes[0].busWidth).toBe(1);
    });

    it('should keep the same output node when its bus width changes, so its connections stay', () => {
        const component = input();
        const node = component.onodes[0];

        component.updateProperty('Bus Width', 8);

        expect(component.onodes).toHaveLength(1);
        expect(component.onodes[0]).toBe(node);
        expect(node.busWidth).toBe(8);
    });

    it('should lower its value to the largest a lower bus width has room for', () => {
        const component = input([['Bus Width', 8], ['Output Value', 255n], ['Bus Width', 2]]);

        expect(component.properties.get('Output Value')?.value).toBe(3n);
        expect(component.displayedValue).toBe('0b11');
        expect(recordDrawing(component).paths).toEqual(recordDrawing(input([['Bus Width', 2], ['Output Value', 3n]])).paths);
    });

    it('should keep a value that still fits when the bus width changes', () => {
        const component = input([['Bus Width', 8], ['Output Value', 2n], ['Bus Width', 2]]);

        expect(component.properties.get('Output Value')?.value).toBe(2n);
    });

    describe('displayed value', () => {
        it.each([
            [IOFormat.binary, 4, 0n, '0b0000'],
            [IOFormat.binary, 8, 200n, '0b11001000'],
            [IOFormat.octal, 8, 5n, '0o005'],
            [IOFormat.octal, 8, 200n, '0o310'],
            [IOFormat.hex, 8, 0n, '0x00'],
            [IOFormat.hex, 8, 200n, '0xC8'],
            [IOFormat.hex, 12, 0xabcn, '0xABC'],
        ])('should write a %s value with its prefix, padded to the bus width (%i bits, %s)', (format, busWidth, value, text) => {
            const component = input([['Output Format', format], ['Bus Width', busWidth], ['Output Value', value]]);

            expect(component.displayedValue).toBe(text);
        });

        it.each([
            [0n, '0'],
            [5n, '5'],
            [200n, '200'],
        ])('should not pad a decimal value, or give it a prefix: %s is %s', (value, text) => {
            const component = input([['Output Format', IOFormat.decimal], ['Bus Width', 8], ['Output Value', value]]);

            expect(component.displayedValue).toBe(text);
        });

        it('should write the value in the middle of its box, never turned', () => {
            for (const orientation of ORIENTATIONS) {
                const { texts } = recordDrawing(input([['Output Format', IOFormat.decimal], ['Orientation', orientation]]));

                expect(texts, orientation).toMatchObject([{ text: '0', at: { x: 6, y: 11 }, turn: 0, fill: '#000000' }]);
            }
        });
    });

    describe('box', () => {
        it('should draw a 2 x 2 box for a 1 bit decimal value, with its point half a cell out of the side its handle is on, and the handle', () => {
            const { paths } = recordDrawing(input([['Output Format', IOFormat.decimal]]));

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
            const { paths } = recordDrawing(input([['Output Format', IOFormat.decimal], ['Orientation', orientation]]));

            expect(paths).toEqual([box, handle]);
        });

        it.each([
            [IOFormat.binary, 1, 4],
            [IOFormat.binary, 2, 4],
            [IOFormat.binary, 4, 6],
            [IOFormat.binary, 8, 10],
            [IOFormat.octal, 8, 6],
            [IOFormat.decimal, 1, 2],
            [IOFormat.decimal, 8, 4],
            [IOFormat.hex, 8, 4],
            [IOFormat.hex, 64, 16],
        ])('should be wide enough for the largest %s value of its bus width, with its prefix (%i bits): %i cells', (format, busWidth, width) => {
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
            const component = input([['Output Format', IOFormat.decimal], ['Orientation', orientation]]);

            expect(component.onodes[0].position).toEqual(node);
            expect(component.outputNodePositions()).toEqual([node]);
        });

        it('should move to the end of the handle when the box gets wider', () => {
            const component = input();

            component.updateProperty('Bus Width', 8);
            expect(component.onodes[0].position).toEqual({ x: 16, y: 11 });

            component.updateProperty('Output Format', IOFormat.hex);
            expect(component.onodes[0].position).toEqual({ x: 10, y: 11 });
        });
    });

    describe('bounding box', () => {
        it.each([
            [Orientation.east, { left: 5, top: 10, width: 3, height: 2 }],
            [Orientation.south, { left: 5, top: 10, width: 2, height: 3 }],
            [Orientation.west, { left: 4, top: 10, width: 3, height: 2 }],
            [Orientation.north, { left: 5, top: 9, width: 2, height: 3 }],
        ])('should cover the box and the handle facing %s', (orientation, box) => {
            expect(footprint(input([['Output Format', IOFormat.decimal], ['Orientation', orientation]]))).toEqual(box);
        });

        it('should be selected on its box and its handle, and not past the end of the handle', () => {
            const component = input([['Output Format', IOFormat.decimal], ['Orientation', Orientation.west]]);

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
        expect(component.displayedValue).toBe('0b0');
    });

    it('should leave its value and bus width to the simulation and the wire, and let its format be edited', () => {
        const component = output();

        expect(() => component.updateProperty('Input Value', 1n)).toThrow('Input Value of Output is readonly');
        expect(() => component.updateProperty('Bus Width', 8)).toThrow('Bus Width of Output is readonly');
        component.updateProperty('Input Format', IOFormat.hex);
        expect(component.properties.get('Input Format')?.value).toBe(IOFormat.hex);
    });

    it.each([
        [IOFormat.binary, '0b0'],
        [IOFormat.octal, '0o0'],
        [IOFormat.hex, '0x0'],
    ])('should show its 1 bit value as one digit after the %s prefix, in the same box at the same node', (format, text) => {
        const component = output([['Input Format', format]]);

        expect(component.displayedValue).toBe(text);
        expect(recordDrawing(component).paths).toEqual(recordDrawing(output()).paths);
        expect(component.inodes[0].position).toEqual({ x: 4, y: 11 });
    });

    it('should show its 1 bit decimal value as one digit, with no prefix, in a box 2 cells narrower', () => {
        const component = output([['Input Format', IOFormat.decimal]]);

        expect(component.displayedValue).toBe('0');
        expect(footprint(component).width).toBe(footprint(output()).width - 2);
    });

    it('should have one input node and no output nodes', () => {
        const component = output();

        expect(component.inodes).toHaveLength(1);
        expect(component.onodes).toEqual([]);
    });

    it('should write its value in the middle of its box, never turned', () => {
        for (const orientation of ORIENTATIONS) {
            const { texts } = recordDrawing(output([['Input Format', IOFormat.decimal], ['Orientation', orientation]]));

            expect(texts, orientation).toMatchObject([{ text: '0', at: { x: 6, y: 11 }, turn: 0, fill: '#000000' }]);
        }
    });

    describe('box', () => {
        it('should draw a 2 x 2 box for a 1 bit decimal value pointing east, with its handle out of the other side', () => {
            const { paths } = recordDrawing(output([['Input Format', IOFormat.decimal]]));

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
            const { paths } = recordDrawing(output([['Input Format', IOFormat.decimal], ['Orientation', orientation]]));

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
            const component = output([['Input Format', IOFormat.decimal], ['Orientation', orientation]]);

            expect(component.inodes[0].position).toEqual(node);
            expect(component.inputNodePositions()).toEqual([node]);
        });
    });

    describe('bounding box', () => {
        it.each([
            [Orientation.east, { left: 4, top: 10, width: 4, height: 2 }],
            [Orientation.south, { left: 5, top: 9, width: 2, height: 4 }],
            [Orientation.west, { left: 4, top: 10, width: 4, height: 2 }],
            [Orientation.north, { left: 5, top: 9, width: 2, height: 4 }],
        ])('should cover the box, its point and its handle, out to whole cells, facing %s', (orientation, box) => {
            expect(footprint(output([['Input Format', IOFormat.decimal], ['Orientation', orientation]]))).toEqual(box);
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
        return recordDrawing(component).paths.slice(1).map(path => path[1]);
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

    describe('body', () => {
        it('should draw a body 6 cells wide and 10 tall for one digit: the digit and a cell around it', () => {
            const [body] = recordDrawing(display()).paths;

            expect(body).toEqual([{ x: 5, y: 10 }, { x: 11, y: 10 }, { x: 11, y: 20 }, { x: 5, y: 20 }, { x: 5, y: 10 }]);
        });

        it.each([2, 5, 8])('should be 4 cells wider for each digit, and stay 10 tall: %i digits', digits => {
            const [body] = recordDrawing(display([['Digits', digits]])).paths;

            expect(body[2]).toEqual({ x: 5 + 4 * digits + 2, y: 20 });
        });

        it.each(ORIENTATIONS)('should keep the body where it is facing %s', orientation => {
            const [body] = recordDrawing(display([['Digits', 2], ['Orientation', orientation]])).paths;

            expect(body).toEqual([{ x: 5, y: 10 }, { x: 15, y: 10 }, { x: 15, y: 20 }, { x: 5, y: 20 }, { x: 5, y: 10 }]);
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

            expect(recordDrawing(component).paths[1]).toEqual([{ x: 5, y: 15 }, { x: 4, y: 15 }]);
            expect(component.inodes[0].position).toEqual({ x: 4, y: 15 });
        });

        it.each([
            [1, [15]],
            [2, [14, 16]],
            [3, [14, 15, 16]],
            [4, [13, 14, 16, 17]],
            [7, [12, 13, 14, 15, 16, 17, 18]],
            [8, [11, 12, 13, 14, 16, 17, 18, 19]],
        ])('should be laid out like a gate\'s inputs: %i digits', (digits, ys) => {
            const component = display([['Digits', digits]]);

            expect(component.inodes.map(node => node.position)).toEqual(ys.map(y => ({ x: 4, y })));
            expect(handleEnds(component)).toEqual(ys.map(y => ({ x: 4, y })));
        });

        it('should keep its outer handles a cell from the corners of the body with 8 digits', () => {
            const ys = display([['Digits', 8]]).inodes.map(node => node.position.y);

            expect(Math.min(...ys)).toBe(11);
            expect(Math.max(...ys)).toBe(19);
        });

        it.each([
            [Orientation.west, [{ x: 16, y: 14 }, { x: 16, y: 16 }]],
            [Orientation.north, [{ x: 9, y: 21 }, { x: 11, y: 21 }]],
            [Orientation.south, [{ x: 9, y: 9 }, { x: 11, y: 9 }]],
        ])('should come out of the side opposite the way it faces, facing %s', (orientation, nodes) => {
            const component = display([['Digits', 2], ['Orientation', orientation]]);

            expect(component.inodes.map(node => node.position)).toEqual(nodes);
            expect(handleEnds(component)).toEqual(nodes);
        });

        it.each([
            [1, [8]],
            [2, [9, 11]],
            [3, [11, 12, 13]],
        ])('should be centered along the bottom facing north: %i digits', (digits, xs) => {
            const component = display([['Digits', digits], ['Orientation', Orientation.north]]);

            expect(component.inodes.map(node => node.position)).toEqual(xs.map(x => ({ x, y: 21 })));
        });

        it('should make a node for each digit when the digits change, at the ends of the new handles', () => {
            const component = display([['Digits', 4]]);

            component.updateProperty('Digits', 2);

            expect(component.inodes.map(node => node.position)).toEqual([{ x: 4, y: 14 }, { x: 4, y: 16 }]);
        });

        it('should keep the nodes it has when digits are added, and add 7 bit nodes after them', () => {
            const component = display([['Digits', 2]]);
            const [first, second] = component.inodes;

            component.updateProperty('Digits', 4);

            expect(component.inodes).toHaveLength(4);
            expect(component.inodes[0]).toBe(first);
            expect(component.inodes[1]).toBe(second);
            expect(component.inodes.map(node => node.busWidth)).toEqual([7, 7, 7, 7]);
            expect(component.inodes.map(node => node.position)).toEqual(component.inputNodePositions());
        });

        it('should keep the first nodes when digits are taken away, and drop the last ones', () => {
            const component = display([['Digits', 4]]);
            const [first, second] = component.inodes;

            component.updateProperty('Digits', 2);

            expect(component.inodes).toHaveLength(2);
            expect(component.inodes[0]).toBe(first);
            expect(component.inodes[1]).toBe(second);
        });
    });

    describe('segments', () => {
        /** The box the points cover: where its left, right, top and bottom are. */
        function extent(points: Point[]) {
            const xs = points.map(p => p.x), ys = points.map(p => p.y);
            return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
        }
        function moved(points: Point[], dx: number): Point[] {
            return points.map(({ x, y }) => ({ x: x + dx, y }));
        }

        it('should light all 7 segments of every digit while its value is 0, enabled low, each digit 4 cells right of the last', () => {
            const { shapes } = recordDrawing(display([['Digits', 2]]));

            expect(shapes).toHaveLength(14);
            shapes.slice(7).forEach((shape, i) => {
                const first = moved(shapes[i].points, 4);
                shape.points.forEach((point, j) => {
                    expect(point.x, `segment ${i} point ${j}`).toBeCloseTo(first[j].x);
                    expect(point.y, `segment ${i} point ${j}`).toBeCloseTo(first[j].y);
                });
            });
        });

        it('should fill a digit 3 cells wide and 8 tall, a cell in from the top and bottom of the body', () => {
            const { shapes } = recordDrawing(display());

            expect(extent(shapes.flatMap(shape => shape.points))).toEqual({ left: 6.5, right: 9.5, top: 11, bottom: 19 });
        });

        it('should make every segment a hexagon pointed at both ends, the outer ones reaching the outside of the digit', () => {
            const { shapes } = recordDrawing(display());
            const [a, b, c, d, e, f] = shapes.map(shape => extent(shape.points));

            // 6 corners and the point it closes back to
            for (const shape of shapes) expect(shape.points).toHaveLength(7);
            expect(a.top).toBeCloseTo(11);
            expect(d.bottom).toBeCloseTo(19);
            for (const side of [e, f]) expect(side.left).toBeCloseTo(6.5);
            for (const side of [b, c]) expect(side.right).toBeCloseTo(9.5);
        });

        it('should leave a gap between segments that meet, so they don\'t touch', () => {
            const [a, b, c, d, e, f, g] = recordDrawing(display()).shapes.map(shape => extent(shape.points));

            expect(b.top).toBeGreaterThan(a.top);
            expect(f.top).toBeGreaterThan(a.top);
            expect(c.top).toBeGreaterThan(b.bottom);
            expect(e.top).toBeGreaterThan(f.bottom);
            expect(d.bottom).toBeGreaterThan(c.bottom);
            expect(d.bottom).toBeGreaterThan(e.bottom);
            expect(g.left).toBeGreaterThan(f.left);
            expect(g.right).toBeLessThan(b.right);
        });

        it('should light no segment while its value is 0, enabled high', () => {
            const { shapes } = recordDrawing(display([['Digits', 2], ['Enable', Enable.high]]));

            expect(shapes).toEqual([]);
        });

        describe('each segment', () => {
            /**
             * The simulation will set the Input Value, which is readonly until then. This display takes one, so a test
             * can light the segments it picks.
             */
            class LitDisplay extends io.SevenSegmentDisplay {
                show(value: bigint): this {
                    this.setOwnPropertyValue('Input Value', value);
                    return this;
                }
            }
            function lit(value: bigint, changes: [Parameters<io.SevenSegmentDisplay['updateProperty']>[0], Parameters<io.SevenSegmentDisplay['updateProperty']>[1]][] = []) {
                const component = new LitDisplay({ ...position });
                for (const [field, change] of changes) component.updateProperty(field, change);
                return recordDrawing(component.show(value)).shapes.map(shape => extent(shape.points));
            }
            function expectExtent(actual: ReturnType<typeof extent>, expected: ReturnType<typeof extent>, what: string) {
                for (const key of ['left', 'right', 'top', 'bottom'] as const) expect(actual[key], `${what} ${key}`).toBeCloseTo(expected[key]);
            }

            /** Where each segment of a digit at the display's position is, in the order of its bits. */
            const SEGMENTS = [
                ['a, the top', { left: 6.95, right: 9.05, top: 11, bottom: 11.7 }],
                ['b, the top right', { left: 8.8, right: 9.5, top: 11.45, bottom: 14.9 }],
                ['c, the bottom right', { left: 8.8, right: 9.5, top: 15.1, bottom: 18.55 }],
                ['d, the bottom', { left: 6.95, right: 9.05, top: 18.3, bottom: 19 }],
                ['e, the bottom left', { left: 6.5, right: 7.2, top: 15.1, bottom: 18.55 }],
                ['f, the top left', { left: 6.5, right: 7.2, top: 11.45, bottom: 14.9 }],
                ['g, the middle', { left: 6.95, right: 9.05, top: 14.65, bottom: 15.35 }],
            ] as const;

            it.each(SEGMENTS.map(([name, box], bit) => [bit, name, box] as const))('should light only bit %i\'s segment, %s, enabled high', (bit, name, box) => {
                const shapes = lit(1n << BigInt(bit), [['Enable', Enable.high]]);

                expect(shapes).toHaveLength(1);
                expectExtent(shapes[0], box, name);
            });

            it.each(SEGMENTS.map(([name], bit) => [bit, name] as const))('should turn off only bit %i\'s segment, %s, enabled low', bit => {
                const shapes = lit(1n << BigInt(bit));

                expect(shapes).toHaveLength(6);
                SEGMENTS.filter((_, segment) => segment !== bit).forEach(([name, box], i) => expectExtent(shapes[i], box, name));
            });

            it('should show a 1 with segments b and c', () => {
                const shapes = lit(0b0000110n, [['Enable', Enable.high]]);

                expectExtent(shapes[0], SEGMENTS[1][1], 'b');
                expectExtent(shapes[1], SEGMENTS[2][1], 'c');
                expect(shapes).toHaveLength(2);
            });

            it('should give the rightmost digit the lowest 7 bits, and each digit to its left the next 7', () => {
                // a 1 in the right digit, segment a in the middle one and segment g in the left one
                const value = 0b0000110n | (0b0000001n << 7n) | (0b1000000n << 14n);

                const shapes = lit(value, [['Digits', 3], ['Enable', Enable.high]]);

                const moved = (box: ReturnType<typeof extent>, dx: number) => ({ ...box, left: box.left + dx, right: box.right + dx });
                expect(shapes).toHaveLength(4);
                expectExtent(shapes[0], SEGMENTS[6][1], 'left digit g');
                expectExtent(shapes[1], moved(SEGMENTS[0][1], 4), 'middle digit a');
                expectExtent(shapes[2], moved(SEGMENTS[1][1], 8), 'right digit b');
                expectExtent(shapes[3], moved(SEGMENTS[2][1], 8), 'right digit c');
            });

            it('should leave out bits past its digits', () => {
                expect(lit(1n << 7n, [['Enable', Enable.high]])).toEqual([]);
            });
        });

        it('should keep its segments where they are whichever way it faces', () => {
            const east = recordDrawing(display()).shapes;
            for (const orientation of ORIENTATIONS) {
                expect(recordDrawing(display([['Orientation', orientation]])).shapes, orientation).toEqual(east);
            }
        });

        it('should write no text', () => {
            expect(recordDrawing(display()).texts).toEqual([]);
        });
    });

    describe('bounding box', () => {
        it.each([
            [Orientation.east, 1, { left: 4, top: 10, width: 7, height: 10 }],
            [Orientation.east, 2, { left: 4, top: 10, width: 11, height: 10 }],
            [Orientation.west, 2, { left: 5, top: 10, width: 11, height: 10 }],
            [Orientation.north, 2, { left: 5, top: 10, width: 10, height: 11 }],
            [Orientation.south, 2, { left: 5, top: 9, width: 10, height: 11 }],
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

    it('should keep the same output node when its bus width changes, so its connections stay', () => {
        const component = clock();
        const node = component.onodes[0];

        component.updateProperty('Bus Width', 8);

        expect(component.onodes).toHaveLength(1);
        expect(component.onodes[0]).toBe(node);
        expect(node.busWidth).toBe(8);
    });

    it('should keep its box the same size whatever its bus width', () => {
        expect(recordDrawing(clock([['Bus Width', 64]])).paths).toEqual(recordDrawing(clock()).paths);
    });

    describe('drawing', () => {
        it('should draw a 2 x 2 box', () => {
            const [box] = recordDrawing(clock()).paths;

            expect(box).toEqual([{ x: 5, y: 10 }, { x: 7, y: 10 }, { x: 7, y: 12 }, { x: 5, y: 12 }, { x: 5, y: 10 }]);
        });

        it('should draw a rising edge in the top half of the box: low, up, then high', () => {
            const [, edge] = recordDrawing(clock()).paths;

            expect(edge).toEqual([{ x: 5.4, y: 11 }, { x: 6, y: 11 }, { x: 6, y: 10.4 }, { x: 6.6, y: 10.4 }]);
        });

        it('should write its speed in Hz under the rising edge, never turned', () => {
            const [speed] = recordDrawing(clock([['Clock Speed', 120]])).texts;

            expect(speed).toMatchObject({ text: '120 Hz', at: { x: 6, y: 11.45 }, turn: 0, fill: '#000000' });
        });

        it.each(ORIENTATIONS)('should keep the box, the edge and the speed where they are facing %s', orientation => {
            const east = recordDrawing(clock());
            const turned = recordDrawing(clock([['Orientation', orientation]]));

            expect(turned.paths.slice(0, 2)).toEqual(east.paths.slice(0, 2));
            expect(turned.texts).toEqual(east.texts);
        });

        it.each([
            [Orientation.east, [{ x: 7, y: 11 }, { x: 8, y: 11 }]],
            [Orientation.south, [{ x: 6, y: 12 }, { x: 6, y: 13 }]],
            [Orientation.west, [{ x: 5, y: 11 }, { x: 4, y: 11 }]],
            [Orientation.north, [{ x: 6, y: 10 }, { x: 6, y: 9 }]],
        ])('should draw its handle a cell out of the middle of the side it faces, facing %s', (orientation, handle) => {
            const { paths } = recordDrawing(clock([['Orientation', orientation]]));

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
