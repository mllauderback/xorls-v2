import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AndGate } from '../../models/components/gates';
import { ComponentCanvasLayerComponent } from './component-canvas-layer/component-canvas-layer.component';

// SelectableCanvasLayerComponent can't be instantiated directly, so these tests go through a concrete layer.
describe('SelectableCanvasLayerComponent', () => {
    /** Three gates over each other, 6 cells wide and 4 high, each a cell to the right of the one below it. */
    let bottom: AndGate, middle: AndGate, top: AndGate;
    let layer: ComponentCanvasLayerComponent;
    const onAll = { x: 4, y: 2 };
    const aroundAll = { left: 0, top: 0, width: 8, height: 4 };

    beforeEach(() => {
        layer = TestBed.createComponent(ComponentCanvasLayerComponent).componentInstance;
        [bottom, middle, top] = [0, 1, 2].map(x => new AndGate({ x, y: 0 }, 2));
        [bottom, middle, top].forEach(gate => layer.add(gate));
    });

    /** Compares by identity: gates of the same kind look alike to toEqual. */
    function expectDrawn(...gates: AndGate[]) {
        expect(layer.getDrawableList().map(drawable => gates.indexOf(drawable as AndGate))).toEqual(gates.map((_, i) => i));
    }

    it('should find the drawable drawn on top at a point, or null when there is none', () => {
        expect(layer.selectableAt(onAll)).toBe(top);
        expect(layer.selectableAt({ x: 0.5, y: 2 })).toBe(bottom);
        expect(layer.selectableAt({ x: 20, y: 2 })).toBeNull();
    });

    it('should put the drawable that was taken off back in its place in the drawing order', () => {
        layer.removeDrawable(bottom);
        layer.removeDrawable(middle);
        expectDrawn(top);

        layer.add(middle);
        layer.add(bottom);

        expectDrawn(bottom, middle, top);
        expect(layer.selectableAt(onAll)).toBe(top);
    });

    it('should put the drawable that was on top back on top, but under what was added since', () => {
        const added = new AndGate({ x: 3, y: 0 }, 2);
        layer.removeDrawable(top);
        layer.add(added);
        layer.add(top);

        expectDrawn(bottom, middle, top, added);
    });

    it('should give the drawables inside an area in the order they are drawn', () => {
        layer.removeDrawable(bottom);
        layer.add(bottom); // the last one indexed, but still drawn first

        const inside = layer.selectablesInside(aroundAll);

        expect(inside.map(gate => [bottom, middle, top].indexOf(gate as AndGate))).toEqual([0, 1, 2]);
    });

    it.each([
        { name: 'removeDrawable', remove: () => layer.removeDrawable(top) },
        { name: 'removeByIndex', remove: () => layer.removeByIndex(2) },
    ])('should not find the drawable that was taken off with $name', ({ remove }) => {
        remove();

        expect(layer.selectableAt(onAll)).toBe(middle);
        expect(layer.selectablesInside(aroundAll)).toHaveLength(2);
    });

    it('should not find a drawable that cannot be selected', () => {
        layer.add({ draw: () => { /* only drawn */ } });

        expect(layer.getDrawableList()).toHaveLength(4);
        expect(layer.selectableAt(onAll)).toBe(top);
        expect(layer.selectablesInside(aroundAll)).toHaveLength(3);
    });
});
