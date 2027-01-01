import { describe, it, expect } from 'vitest';
import { ORDERED_PROPERTY_FIELDS, PROPERTY_DEFINITIONS, validatePropertyValue } from '../Property';
import { Node, NODE_SIZE, type Component } from './Component';
import * as gates from './gates';
import * as io from './io';

const everyComponent: (() => Component)[] = [
    () => new gates.AndGate({ x: 0, y: 0 }, 2),
    () => new gates.OrGate({ x: 0, y: 0 }, 2),
    () => new gates.XorGate({ x: 0, y: 0 }, 2),
    () => new gates.NotGate({ x: 0, y: 0 }),
    () => new gates.Buffer({ x: 0, y: 0 }),
    () => new gates.NandGate({ x: 0, y: 0 }, 2),
    () => new gates.NorGate({ x: 0, y: 0 }, 2),
    () => new gates.XnorGate({ x: 0, y: 0 }, 2),
    () => new io.Input({ x: 0, y: 0 }),
    () => new io.Output({ x: 0, y: 0 }),
    () => new io.SevenSegmentDisplay({ x: 0, y: 0 }),
    () => new io.Clock({ x: 0, y: 0 }),
];

describe('Component', () => {
    describe.each(everyComponent.map(create => [create().type, create] as const))('%s', (_type, create) => {
        it('should only hold values its fields accept', () => {
            const component = create();
            for (const field of ORDERED_PROPERTY_FIELDS) {
                const property = component.properties.get(field);
                // readonly fields may hold a value no one could set, like the single input of a NOT gate
                if (property && !property.isReadonly) expect(validatePropertyValue(field, property.value), field).toBe(true);
            }
        });

        it('should make the nodes it has: as many, where they are and as wide', () => {
            const component = create();
            const summary = (nodes: Node[]) => nodes.map(node => ({ position: node.position, busWidth: node.busWidth }));

            expect(summary(component.createInputNodes())).toEqual(summary(component.inodes));
            expect(summary(component.createOutputNodes())).toEqual(summary(component.onodes));
        });

        it('should move its nodes with it', () => {
            const component = create();
            const nodes = [...component.inodes, ...component.onodes];
            const before = nodes.map(node => node.position);

            component.position = { x: 20, y: 30 };

            expect(nodes.length).toBeGreaterThan(0);
            expect(nodes.map(node => node.position)).toEqual(before.map(({ x, y }) => ({ x: x + 20, y: y + 30 })));
        });

        it('should keep its value and its nodes as they are when it refuses a value', () => {
            const component = create();
            const fields = ORDERED_PROPERTY_FIELDS.filter(field => {
                const property = component.properties.get(field);
                return property && !property.isReadonly && PROPERTY_DEFINITIONS[field].kind === 'integer';
            });
            const nodes = () => [...component.inodes, ...component.onodes].map(node => ({ node, position: node.position, busWidth: node.busWidth }));

            for (const field of fields) {
                const definition = PROPERTY_DEFINITIONS[field] as { min: number, max: number };
                const value = component.properties.get(field)!.value;
                const before = nodes();

                for (const refused of [definition.min - 1, definition.max + 1, definition.min + 0.5]) {
                    expect(() => component.updateProperty(field, refused), `${field} ${refused}`).toThrow(`${field} must be`);
                }

                expect(component.properties.get(field)!.value, field).toBe(value);
                const after = nodes();
                expect(after, field).toEqual(before);
                after.forEach(({ node }, i) => expect(node, field).toBe(before[i].node));
            }
        });

        it('should be selected inside its bounding box and not outside it', () => {
            const component = create();
            const box = component.getBoundingBox();

            expect(component.isSelected({ x: box.width / 2, y: box.height / 2 })).toBe(true);
            expect(component.isSelected({ x: box.width + 0.1, y: 0 })).toBe(false);
        });
    });

    describe('Number of Inputs', () => {
        it('should make that many input nodes', () => {
            const gate = new gates.AndGate({ x: 0, y: 0 }, 2);

            gate.updateProperty('Number of Inputs', 5);

            expect(gate.properties.get('Number of Inputs')?.value).toBe(5);
            expect(gate.inodes).toHaveLength(5);
        });

        it('should keep the input nodes it has, so their connections stay, and move them to the new handles', () => {
            const gate = new gates.AndGate({ x: 0, y: 0 }, 2);
            const [first, second] = gate.inodes;

            gate.updateProperty('Number of Inputs', 5);
            expect(gate.inodes[0]).toBe(first);
            expect(gate.inodes[1]).toBe(second);
            expect(gate.inodes.map(node => node.position)).toEqual(gate.inputNodePositions());

            gate.updateProperty('Number of Inputs', 3);
            expect(gate.inodes).toHaveLength(3);
            expect(gate.inodes[0]).toBe(first);
            expect(gate.inodes[1]).toBe(second);
            expect(gate.inodes.map(node => node.position)).toEqual(gate.inputNodePositions());
        });

        it.each([1, 33, 2.5])('should refuse %s inputs and keep the nodes it has', count => {
            const gate = new gates.OrGate({ x: 0, y: 0 }, 2);
            const inodes = gate.inodes;

            expect(() => gate.updateProperty('Number of Inputs', count)).toThrow('Number of Inputs must be a whole number from 2 to 32');
            expect(gate.inodes).toBe(inodes);
            expect(gate.properties.get('Number of Inputs')?.value).toBe(2);
        });

        it.each([
            ['NotGate', () => new gates.NotGate({ x: 0, y: 0 })],
            ['Buffer', () => new gates.Buffer({ x: 0, y: 0 })],
        ])('should be fixed at 1 for a %s', (name, create) => {
            const gate = create();

            expect(gate.properties.get('Number of Inputs')?.value).toBe(1);
            // the message names the component's type, which is its display name
            expect(() => gate.updateProperty('Number of Inputs', 2)).toThrow(`Number of Inputs of ${name} is readonly`);
        });
    });
});

describe('Node', () => {
    const nodeSize = 0.67;

    it('should have a size of 0.67 cells', () => {
        expect(NODE_SIZE).toEqual(nodeSize);
    });

    it('should have a bounding box half a cell square, centered on its position', () => {
        const node = new Node({ x: 6, y: 9 });
        const box = node.getBoundingBox();

        expect(box).toMatchObject({ width: nodeSize, height: nodeSize, top: -nodeSize / 2, left: -nodeSize / 2 });
        expect(box.containsPoint({ x: 6, y: 9 }, node.position)).toBe(true);
        expect(box.containsPoint({ x: 5.67, y: 8.67 }, node.position)).toBe(true);
        expect(box.containsPoint({ x: 6.33, y: 9.33 }, node.position)).toBe(true);
        expect(box.containsPoint({ x: 5 + nodeSize / 2 + 0.01, y: 9 - nodeSize / 2 - 0.01 }, node.position)).toBe(false);
        expect(box.containsPoint({ x: 6, y: 9.4 }, node.position)).toBe(false);
    });

    it('should be selected inside its box and not outside it', () => {
        const node = new Node({ x: 6, y: 9 });

        expect(node.isSelected({ x: 5.9, y: 8.7 })).toBe(true);
        expect(node.isSelected({ x: 6.4, y: 9 })).toBe(false);
    });

    it('should carry 1 bit unless it is made with more', () => {
        expect(new Node({ x: 0, y: 0 }).busWidth).toBe(1);
        expect(new Node({ x: 0, y: 0 }, 7).busWidth).toBe(7);
    });

    it('should let its component change how many bits it carries, keeping it readonly to the user', () => {
        const node = new Node({ x: 0, y: 0 });

        node.busWidth = 8;

        expect(node.busWidth).toBe(8);
        expect(node.properties.get('Bus Width')).toMatchObject({ value: 8, isReadonly: true });
        expect(() => node.updateProperty('Bus Width', 2)).toThrow('Bus Width of Node is readonly');
    });

    it.each([0, 65, 1.5])('should refuse to carry %s bits', busWidth => {
        const node = new Node({ x: 0, y: 0 }, 4);

        expect(() => node.busWidth = busWidth).toThrow('Bus Width must be a whole number from 1 to 64');
        expect(node.busWidth).toBe(4);
    });

    it('should move its box with it', () => {
        const node = new Node({ x: 6, y: 9 });

        node.position = { x: 2, y: 3 };

        expect(node.getBoundingBox().containsPoint({ x: 2.2, y: 2.8 }, node.position)).toBe(true);
        expect(node.getBoundingBox().containsPoint({ x: 6, y: 9 }, node.position)).toBe(false);
    });
});
