import type { AfterViewInit, ElementRef } from "@angular/core";
import { Directive, Input } from "@angular/core";
import type { Drawable, DrawState } from "../../models/Drawable";
import type { Point } from "../../models/Point";
import { applyDrawState } from "../../services/render/view-transform";

@Directive()
export abstract class AbstractCanvasLayerComponent implements AfterViewInit {

    @Input() zIndex?: number;
    @Input() bground?: string;

    protected drawableList: Drawable[];
    protected updateDrawableList: Drawable[];
    protected canvas!: HTMLCanvasElement;
    private ctx!: CanvasRenderingContext2D | null;
    protected offscreen!: OffscreenCanvas;
    private offscreenCtx!: OffscreenCanvasRenderingContext2D | null;
    protected forceClearAll: boolean;
    private _forceRepaint: boolean;
    private _viewportOffset: Point;
    /** The version of the draw state this layer last drew with; null before the first refresh. */
    private drawnVersion: number | null = null;

    private cachedOffscreenImage?: ImageBitmap;

    constructor() {
        this.drawableList = [];
        this.updateDrawableList = [];
        this.forceClearAll = true;
        this._forceRepaint = false;
        this._viewportOffset = { x: 0, y: 0 };
    }

    /**
     * Sets the layer canvas reference and context.
     * Should be called in the subclass's AfterViewInit hook.
     * @param canvasRef HTMLCanvasElement reference for the layer
     */
    protected initCanvas(offscreen: OffscreenCanvas, canvasRef: ElementRef<HTMLCanvasElement>) {
        this.canvas = canvasRef.nativeElement;
        this.ctx = this.canvas.getContext('2d');
        this.offscreen = offscreen;
        this.offscreenCtx = this.offscreen.getContext('2d');
    }

    /**
     * Returns the viewport offset used for drawing the offscreen canvas at a location on the main canvas
     */
    public get viewportOffset() {
        return this._viewportOffset;
    }

    /**
     * Change the viewport offset by dx,dy and force a repaint
     * @param dx x amount to change
     * @param dy y amount to change
     */
    public shiftViewportOffsetBy(dx: number, dy: number) {
        this._viewportOffset.x += dx;
        this._viewportOffset.y += dy;
        this._forceRepaint = true;
    }

    /**
     * Force or reset the main canvas to repaint.  Does not redraw the offscreen canvas.
     */
    public set forceRepaint(force: boolean) {
        this._forceRepaint = force;
    }

    /**
     * Return the value of forceRepaint
     */
    public get forceRepaint() {
        return this._forceRepaint;
    }

    /**
     * Sets the layer's canvas width and marks all drawables for updates
     */
    protected set width(width: number) {
        if (this.canvas.width === width) return;
        this.canvas.width = width;
        this.offscreen.width = width;
        this.markAllDrawablesForUpdates();
    }

    /**
     * The layer's canvas width
     */
    public get width() {
        return this.canvas.width;
    }

    /**
     * Sets the layer's canvas height and marks all drawables for updates.
     */
    protected set height(height: number) {
        if (this.canvas.height === height) return;
        this.canvas.height = height;
        this.offscreen.height = height;
        this.markAllDrawablesForUpdates();
    }

    /**
     * The layer's canvas height
     */
    public get height() {
        return this.canvas.height;
    }

    /**
     * Resizes the layer's canvas and marks all drawables for updates.
     * @param width New canvas width
     * @param height New canvas height
     */
    public resize(width: number, height: number) {
        if (this.canvas.width === width && this.canvas.height === height) return;
        this.width = width;
        this.height = height;
        this.markAllDrawablesForUpdates();
        this._forceRepaint = true;
    }

    /**
     * The layer's canvas context
     */
    public get context(): CanvasRenderingContext2D | null {
        return this.ctx;
    }

    /**
     * The layer's offscreen canvas context
     */
    public get offscreenContext(): OffscreenCanvasRenderingContext2D | null {
        return this.offscreenCtx;
    }

    /**
     * The layer's canvas context z-index
     * @returns Z index as a string
     */
    public getZ(): string {
        return this.canvas.style.zIndex;
    }

    /**
     * Adds the drawable to the drawable list and marks it to be drawn on the next refresh cycle.
     * Existing drawables are not redrawn.
     * 
     * @param drawable Drawable instance to add
     * @param index Where in the drawable list to add it: drawables later in the list are drawn over earlier ones. At
     * the end by default. Call redrawAll after adding one anywhere else, so the ones after it are drawn over it.
     */
    public add(drawable: Drawable, index = this.drawableList.length) {
        this.drawableList.splice(index, 0, drawable);
        this.updateDrawableList.push(drawable);
    }

    /**
     * Removes the drawable at index from the drawables list and flags all
     * remaining drawables to be redrawn on the next refresh call.
     * 
     * @param drawable Drawable instance to remove
     * @returns void
     */
    public removeByIndex(index: number) {
        if (index < 0 || index >= this.drawableList.length) {
            throw new Error('Index out of bounds.');
        }
        this.drawableList.splice(index, 1);
        this.markAllDrawablesForUpdates();
    }

    /**
     * Removes the drawable instance from the drawables list and flags all
     * remaining drawables to be redrawn on the next refresh call.
     * 
     * @param drawable Drawable instance to remove
     * @returns void
     */
    public removeDrawable(drawable: Drawable) {
        const index = this.drawableList.indexOf(drawable);
        if (index === -1) {
            console.warn('Drawable not found in layer');
            return;
        }
        this.drawableList.splice(index, 1);
        this.markAllDrawablesForUpdates();
    }

    /**
     * The list of Drawable object which are painted on the layer's canvas
     * @returns The list of drawables in the layer
     */
    public getDrawableList(): Drawable[] {
        return this.drawableList;
    }

    /**
     * The list of Drawable objects which are marked for updates on the next render cycle.
     * @returns The list of drawables needing updates.
     */
    public getUpdateDrawablesList(): Drawable[] {
        return this.updateDrawableList;
    }

    /**
     * Marks a drawable instace to be repainted on the next render cycle.
     * If the layer doesn't have the drawable, the update list is left unchanged.
     * @param drawable The Drawable instace to repaint
     */
    public markForUpdate(drawable: Drawable) {
        if (!this.drawableList.includes(drawable)) {
            console.warn('Drawable marked for update not found.  Skipping.');
            return;
        }
        // a drawable is painted once per refresh no matter how many times it was marked
        if (!this.updateDrawableList.includes(drawable)) {
            this.updateDrawableList.push(drawable);
        }
    }

    /**
     * Sets the update drawables list to the list of all drawables which will be updated on the next refresh call.
     */
    public markAllDrawablesForUpdates() {
        // a copy, not the same array: otherwise marking or adding a drawable later would push it into drawableList too
        this.updateDrawableList = [...this.drawableList];
    }

    /**
     * Clears the layer and redraws every drawable on the next refresh.
     */
    public redrawAll() {
        this.forceClearAll = true;
        this.markAllDrawablesForUpdates();
    }

    /**
     * The layer's canvas position on screen, or null if the canvas hasn't been initialized yet.
     * @returns 
     */
    public getClientRect(): DOMRect | null {
        return this.canvas?.getBoundingClientRect() ?? null;
    }

    /**
     * Resets the update drawable list to empty.
     */
    public resetAllDrawablesForUpdates() {
        this.updateDrawableList = [];
        this.forceClearAll = false;
    }

    /**
     * Clears the whole offscreen canvas. The context draws in diagram coordinates, so the clear happens with the
     * transform set aside and then put back.
     */
    protected clearOffscreenCanvas() {
        if (this.offscreenCtx === null) {
            console.warn('offscreen context is null.  skipping clear.');
            return;
        }
        this.offscreenCtx.save();
        this.offscreenCtx.resetTransform();
        this.offscreenCtx.clearRect(0, 0, this.width, this.height);
        this.offscreenCtx.restore();
    }

    /**
     * Clears the main canvas. Its context is never transformed: the cached offscreen image is copied onto it 1:1.
     */
    protected clearCanvas() {
        if (this.ctx === null) {
            console.warn('canvas context is null.  skipping clear.');
            return;
        }
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    /**
     * Cache the offscreen canvas as a bitmap.
     */
    protected updateCachedOffscreenImage() {
        this.cachedOffscreenImage = this.offscreen.transferToImageBitmap();
    }

    /**
     * Repaint the main canvas.  The cached offscreen canvas image is updated if its null.
     * The offscreen canvas is not redrawn.
     */
    protected repaintCanvas() {
        this.clearCanvas();
        const image = this.cachedOffscreenImage ?? this.offscreen.transferToImageBitmap();
        this.context!.drawImage(image, this._viewportOffset.x, this._viewportOffset.y);
        this._forceRepaint = false;
    }

    /**
     * Intelligently repaints the canvas layer.
     *
     * If the draw state changed since the layer last drew (the origin moved or the zoom changed), everything on the
     * layer is in the wrong place, so it is all cleared and redrawn. The offscreen context is then set to draw in
     * diagram coordinates before the layer's own render step.
     *
     * @param drawState The diagram's view transform
     */
    public refresh(drawState: DrawState): void {
        if (drawState.version !== this.drawnVersion) {
            this.drawnVersion = drawState.version;
            this.redrawAll();
        }
        if (this.offscreenCtx) applyDrawState(this.offscreenCtx, drawState);
        this.render(drawState);
    }

    /**
     * The layer's own drawing: clear what needs clearing, draw the drawables marked for update onto the offscreen
     * canvas, and repaint the main canvas. The offscreen context already draws in diagram coordinates.
     * @param drawState The diagram's view transform
     */
    protected abstract render(drawState: DrawState): void;
    abstract ngAfterViewInit(): void;
}
