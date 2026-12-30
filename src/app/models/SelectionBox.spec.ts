import { describe, expect, it, vi } from 'vitest';
import { SelectionBox } from './SelectionBox';

describe('SelectionBox', () => {
    it.each([
        { name: 'down and right', start: { x: -1, y: 2 }, end: { x: 4, y: 5 } },
        { name: 'up and left', start: { x: 4, y: 5 }, end: { x: -1, y: 2 } },
        { name: 'up and right', start: { x: -1, y: 5 }, end: { x: 4, y: 2 } },
    ])('should cover the same part of the diagram when it is dragged $name', ({ start, end }) => {
        expect(new SelectionBox(start, end).bounds).toEqual({ left: -1, top: 2, width: 5, height: 3 });
    });

    it('should draw its corners in the middle of the pixels they are in, so its edges are sharp', () => {
        const rect = vi.fn<(x: number, y: number, width: number, height: number) => void>();
        const origin = { x: 100, y: 40 };
        const scale = 20;

        // on the canvas, from 120.2,60.6 to 160.8,80
        new SelectionBox({ x: 1.01, y: 1.03 }, { x: 3.04, y: 2 })
            .draw({ rect } as unknown as OffscreenCanvasRenderingContext2D, { origin, scale, version: 0 });

        const [x, y, width, height] = rect.mock.calls[0];
        expect(origin.x + x * scale).toBeCloseTo(120.5);
        expect(origin.y + y * scale).toBeCloseTo(60.5);
        expect(width * scale).toBeCloseTo(40);
        expect(height * scale).toBeCloseTo(20);
    });
});
