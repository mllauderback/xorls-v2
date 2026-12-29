import type { ElementRef } from '@angular/core';
import { Component, ViewChild, inject } from '@angular/core';
import { AbstractCanvasLayerComponent } from '../abstract-canvas-layer.component';
import type { DrawState } from '../../../models/Drawable';
import { CommonModule } from '@angular/common';
import { RenderService } from '../../../services/render/render.service';
import { pixelsToDiagram } from '../../../services/render/view-transform';

/**
 * The top layer: what the mouse is drawing right now, such as the selection box. Nothing on it is part of the diagram.
 */
@Component({
    selector: 'app-mouse-active-canvas-layer',
    imports: [CommonModule],
    template: `
    <canvas #canvas (contextmenu)="$event.preventDefault()" [ngStyle]="{'z-index': zIndex, 'background': bground}"></canvas>
    `
})
export class MouseActiveCanvasLayerComponent extends AbstractCanvasLayerComponent {
    private readonly COLOR = 'blue';
    private readonly FILL_ALPHA = 0.08;

    private renderService = inject(RenderService);

    @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;

    override ngAfterViewInit(): void {
        const width = this.canvasRef.nativeElement.width;
        const height = this.canvasRef.nativeElement.height;
        this.initCanvas(new OffscreenCanvas(width, height), this.canvasRef);
    }

    protected override render(drawState: DrawState) {
        const ctx = this.offscreenContext;
        if (ctx === null) {
            console.warn('Mouse active context is null: Skipping refresh.');
            this.resetAllDrawablesForUpdates();
            return;
        }
        const updateDrawables = this.getUpdateDrawablesList();
        const redraw = updateDrawables.length > 0 || this.forceClearAll;
        if (this.forceClearAll) this.clearOffscreenCanvas();
        // After a clear, the cached image must be replaced even if nothing is left to draw. Otherwise the next repaint,
        // such as a pan, would bring back what was removed.
        if (redraw) {
            ctx.beginPath();
            updateDrawables.forEach(d => d.draw(ctx, drawState));
            ctx.fillStyle = this.COLOR;
            ctx.globalAlpha = this.FILL_ALPHA;
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.strokeStyle = this.COLOR;
            ctx.lineWidth = pixelsToDiagram(this.renderService.THIN_LINE_WIDTH, drawState);
            ctx.stroke();
            this.updateCachedOffscreenImage();
            this.resetAllDrawablesForUpdates();
        }
        if (redraw || this.forceRepaint) this.repaintCanvas();
    }
}
