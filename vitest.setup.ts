import { vi, beforeEach, afterEach } from 'vitest';
import type { DrawState } from './src/app/models/Drawable';
import type { Point } from './src/app/models/Point';

export interface MockResizeObserverInstance {
    callback: ResizeObserverCallback;
    observe: ReturnType<typeof vi.fn>;
    unobserve: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
}

export const resizeObserverInstances: MockResizeObserverInstance[] = [];

/**
 * Stands in for Path2D, which jsdom doesn't have. It keeps the points of each subpath, closing it back to its first
 * point, so a test can see the shape that was filled.
 */
export class RecordingPath2D {
    readonly subpaths: Point[][] = [];

    moveTo(x: number, y: number): void {
        this.subpaths.push([{ x, y }]);
    }

    lineTo(x: number, y: number): void {
        this.subpaths.at(-1)!.push({ x, y });
    }

    closePath(): void {
        const subpath = this.subpaths.at(-1)!;
        subpath.push(subpath[0]);
    }
}

/** What something drew on the stand-in canvas context recordDrawing gives it, in diagram coordinates. */
export interface Drawing {
    /** Every point the path went through, in order: the ends of lines, and samples along arcs and bezier curves. */
    points: Point[];
    /** Each subpath, from its moveTo, with the points it went through, closed back to its first point by closePath. */
    paths: Point[][];
    /** Each text, the point it is written at, how far it is turned, whether it is mirrored, how much it is scaled, its font, how it lies on the point, and its colour. */
    texts: { text: string, at: Point, turn: number, mirrored: boolean, scale: number, font: string, align: string, baseline: string, fill: string }[];
    /** Each shape filled as a Path2D of its own, with the points of its outline, and the colour it is filled in. */
    shapes: { points: Point[], fill: string }[];
}

/**
 * Draws something, like a component, on a stand-in canvas context that records what it is asked to draw: its path,
 * through transform, with arcs and bezier curves sampled as points, its text and the shapes it fills.
 *
 * @param strokeStyle The colour the layer strokes in, which text is written in
 */
export function recordDrawing(
    drawable: { draw(ctx: OffscreenCanvasRenderingContext2D, state: DrawState): void },
    strokeStyle = '#000000',
): Drawing {
    const drawing: Drawing = { points: [], paths: [], texts: [], shapes: [] };
    const path = new RecordingPath2D();
    drawing.paths = path.subpaths;
    // the current point before the transform, which is what curves continue from
    let current: Point = { x: 0, y: 0 };
    let matrix = [1, 0, 0, 1, 0, 0];
    const saved: { matrix: number[], fillStyle: string }[] = [];
    function toDiagram(x: number, y: number): Point {
        const [a, b, c, d, e, f] = matrix;
        return { x: a * x + c * y + e, y: b * x + d * y + f };
    }
    function at(x: number, y: number, startsSubpath: boolean) {
        current = { x, y };
        const point = toDiagram(x, y);
        drawing.points.push(point);
        if (startsSubpath || path.subpaths.length === 0) path.moveTo(point.x, point.y);
        else path.lineTo(point.x, point.y);
    }
    const ctx = {
        strokeStyle,
        fillStyle: '#123456',
        font: '',
        textAlign: 'start',
        textBaseline: 'alphabetic',
        save() {
            saved.push({ matrix, fillStyle: ctx.fillStyle });
        },
        restore() {
            ({ matrix, fillStyle: ctx.fillStyle } = saved.pop()!);
        },
        transform(a: number, b: number, c: number, d: number, e: number, f: number) {
            const [ma, mb, mc, md, me, mf] = matrix;
            matrix = [ma * a + mc * b, mb * a + md * b, ma * c + mc * d, mb * c + md * d, ma * e + mc * f + me, mb * e + md * f + mf];
        },
        moveTo: (x: number, y: number) => at(x, y, true),
        lineTo: (x: number, y: number) => at(x, y, false),
        closePath: () => path.closePath(),
        bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
            const p0 = current;
            for (let i = 1; i <= 20; i++) {
                const t = i / 20, u = 1 - t;
                at(
                    u ** 3 * p0.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * x,
                    u ** 3 * p0.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * y,
                    false,
                );
            }
        },
        arc(cx: number, cy: number, r: number, start: number, end: number, ccw = false) {
            let sweep = end - start;
            if (!ccw && sweep < 0) sweep += 2 * Math.PI;
            if (ccw && sweep > 0) sweep -= 2 * Math.PI;
            if (Math.abs(end - start) >= 2 * Math.PI) sweep = ccw ? -2 * Math.PI : 2 * Math.PI;
            for (let i = 0; i <= 40; i++) {
                const angle = start + sweep * i / 40;
                at(cx + r * Math.cos(angle), cy + r * Math.sin(angle), false);
            }
        },
        fillText(text: string, x: number, y: number) {
            const [a, b, c, d] = matrix;
            drawing.texts.push({
                text, at: toDiagram(x, y), turn: Math.atan2(b, a), mirrored: a * d - b * c < 0, scale: Math.hypot(a, b),
                font: ctx.font, align: ctx.textAlign, baseline: ctx.textBaseline, fill: ctx.fillStyle,
            });
        },
        fill(filled: Path2D) {
            for (const points of (filled as unknown as RecordingPath2D).subpaths) {
                drawing.shapes.push({ points: points.map(({ x, y }) => toDiagram(x, y)), fill: ctx.fillStyle });
            }
        },
    };
    drawable.draw(ctx as unknown as OffscreenCanvasRenderingContext2D, {} as DrawState);
    return drawing;
}

/**
 * Stands in for a canvas's measureText, with a made-up font: each character is 0.6 of the font size wide, and what is
 * drawn starts 0.1 of it in from the left and ends 0.1 before the right, 0.7 above the baseline and 0.2 below it.
 */
function measureMockText(text: string, font: string) {
    const size = text === '' ? 0 : parseFloat(font);
    return {
        width: 0.6 * size * text.length,
        actualBoundingBoxLeft: -0.1 * size,
        actualBoundingBoxRight: (0.6 * text.length - 0.1) * size,
        actualBoundingBoxAscent: 0.7 * size,
        actualBoundingBoxDescent: 0.2 * size,
    };
}

export function buildMockCanvasContext() {
    return {
        font: '',
        measureText(this: { font: string }, text: string) {
            return measureMockText(text, this.font);
        },
        scale: vi.fn(),
        setTransform: vi.fn(),
        resetTransform: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        clearRect: vi.fn(),
        drawImage: vi.fn(),
        beginPath: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        strokeStyle: '',
        fillStyle: '',
        lineWidth: 0,
    } as unknown as CanvasRenderingContext2D;
}

export function buildMockAnimation() {
    const animation: Partial<Animation> & { onfinish: ((ev: Event) => void) | null } = {
        onfinish: null,
        oncancel: null,
        cancel: vi.fn(),
        finish: vi.fn(function (this: typeof animation) {
            this.onfinish?.(new Event('finish'));
        }),
        play: vi.fn(),
        pause: vi.fn(),
    };
    return animation as unknown as Animation;
}

let animateMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
    vi.stubGlobal(
        'OffscreenCanvas',
        vi.fn().mockImplementation((width: number, height: number) => ({
            width,
            height,
            getContext: vi.fn(() => buildMockCanvasContext()),
            transferToImageBitmap: vi.fn(() => ({ close: vi.fn() })),
        }))
    );
    vi.stubGlobal('Path2D', RecordingPath2D);
    resizeObserverInstances.length = 0;

    vi.stubGlobal(
        'ResizeObserver',
        vi.fn().mockImplementation((callback: ResizeObserverCallback) => {
            const instance: MockResizeObserverInstance = {
                callback,
                observe: vi.fn(),
                unobserve: vi.fn(),
                disconnect: vi.fn(),
            };
            resizeObserverInstances.push(instance);
            return instance;
        })
    );

    animateMock = vi.fn().mockImplementation(() => buildMockAnimation());
    Element.prototype.animate = animateMock as unknown as typeof Element.prototype.animate;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () => buildMockCanvasContext()
    );

    vi.spyOn(Element.prototype, 'animate').mockImplementation(() => buildMockAnimation());
});

afterEach(() => {
    // @ts-expect-error - intentionally clearing a property jsdom may not define
    delete Element.prototype.animate;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});