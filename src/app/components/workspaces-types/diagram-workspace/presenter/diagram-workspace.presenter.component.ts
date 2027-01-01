import type { AfterViewInit, OnDestroy } from '@angular/core';
import { Component, ElementRef, EventEmitter, inject, Input, Output, ViewChild } from '@angular/core';
import type { WorkspaceSettingsState } from '../../../../store/settings/state';
import type { CodeWorkspaceState, DiagramWorkspaceState } from '../../../../store/workspace/state';
import { GridCanvasLayerComponent } from "../../../canvas-layers/grid-canvas-layer/grid-canvas-layer.component";
import { ComponentCanvasLayerComponent } from "../../../canvas-layers/component-canvas-layer/component-canvas-layer.component";
import { IOCanvasLayerComponent } from "../../../canvas-layers/io-canvas-layer/io-canvas-layer.component";
import { WireCanvasLayerComponent } from "../../../canvas-layers/wire-canvas-layer/wire-canvas-layer.component";
import { ActiveComponentCanvasLayerComponent } from "../../../canvas-layers/active-component-canvas-layer/active-component-canvas-layer.component";
import { ActiveWireCanvasLayerComponent } from "../../../canvas-layers/active-wire-canvas-layer/active-wire-canvas-layer.component";
import { ActiveMouseCanvasLayerComponent } from '../../../canvas-layers/mouse-active-canvas-layer/active-mouse-canvas-layer.component';
import { RenderService } from '../../../../services/render/render.service';
import { canvasToDiagram } from '../../../../services/render/view-transform';
import { AbstractCanvasLayerComponent } from '../../../canvas-layers/abstract-canvas-layer.component';
import type { SelectableCanvasLayerComponent } from '../../../canvas-layers/selectable-canvas-layer.component';
import type { Node } from '../../../../models/components/Component';
import { Component as DiagramComponent } from '../../../../models/components/Component';
import type { Placeable } from '../../../../models/components/ComponentFactory';
import { isIOComponent } from '../../../../models/components/ComponentFactory';
import type { Drawable } from '../../../../models/Drawable';
import type { Box } from '../../../../models/orientation';
import type { Point } from '../../../../models/Point';
import type { Selectable } from '../../../../models/Selectable';
import type { SelectionBox } from '../../../../models/SelectionBox';
import type { DiagramView } from '../controller/diagram-view';

/** A layer with selectables, and how to find the top one at a point and all that are fully inside an area. */
interface SearchableLayer {
    layer: AbstractCanvasLayerComponent;
    at: (point: Point) => Selectable | null;
    inside: (area: Box) => Selectable[];
}

/**
 * Shows a diagram on a stack of canvas layers and does nothing else. It doesn't listen to the mouse or the keyboard,
 * doesn't know what is selected and doesn't decide anything: the diagram controller does all of that, through
 * DiagramView, which is what this implements. viewReady hands the controller this view once the layers exist.
 */
@Component({
    selector: 'app-diagram-workspace-presenter',
    imports: [
        GridCanvasLayerComponent,
        ComponentCanvasLayerComponent,
        IOCanvasLayerComponent,
        WireCanvasLayerComponent,
        ActiveComponentCanvasLayerComponent,
        ActiveWireCanvasLayerComponent,
        ActiveMouseCanvasLayerComponent
    ],
    templateUrl: './diagram-workspace.presenter.component.html',
    // tabindex -1: focus() can give it the keyboard focus, but Tab doesn't stop on it
    host: { tabindex: '-1' },
    styles: `:host { display: block; width: 100%; height: 100%; } :host:focus { outline: none; }`
})
export class DiagramWorkspacePresenterComponent implements DiagramView, AfterViewInit, OnDestroy {
    private renderService = inject(RenderService);
    private host = inject<ElementRef<HTMLElement>>(ElementRef);

    @Input({ required: true }) id!: string;
    @Input({ required: true }) workspaceSettings!: WorkspaceSettingsState | null;
    @Input({ required: true }) workspaceState!: DiagramWorkspaceState | CodeWorkspaceState | null; // null would be if no workspaces are open

    /** Emits this view once its layers exist and are registered for rendering, so something can start controlling it. */
    @Output() viewReady = new EventEmitter<DiagramView>();

    @ViewChild('grid') gridCanvasLayerComponent!: GridCanvasLayerComponent;
    @ViewChild('component') componentCanvasLayerComponent!: ComponentCanvasLayerComponent;
    @ViewChild('activeComponent') activeComponentCanvasLayerComponent!: ActiveComponentCanvasLayerComponent;
    @ViewChild('io') ioCanvasLayerComponent!: IOCanvasLayerComponent;
    @ViewChild('wire') wireCanvasLayerComponent!: WireCanvasLayerComponent;
    @ViewChild('activeWire') activeWireCanvasLayerComponent!: ActiveWireCanvasLayerComponent;
    @ViewChild('activeMouse') activeMouseCanvasLayerComponent!: ActiveMouseCanvasLayerComponent;

    /** What setActive put on the active layers. A preview is on one too, but not in here. */
    private active: Placeable[] = [];
    /** The node on the active wire layer, if one is highlighted. */
    private highlightedNode: Node | null = null;

    get element(): HTMLElement {
        return this.host.nativeElement;
    }

    ngAfterViewInit(): void {
        const layers: AbstractCanvasLayerComponent[] = [
            this.gridCanvasLayerComponent,
            this.componentCanvasLayerComponent,
            this.ioCanvasLayerComponent,
            this.wireCanvasLayerComponent,
            this.activeComponentCanvasLayerComponent,
            this.activeWireCanvasLayerComponent,
            this.activeMouseCanvasLayerComponent
        ];
        this.renderService.add(this.id, layers);
        // console.log(`view inited for ${this.id}`);
        this.viewReady.emit(this);
    }

    ngOnDestroy(): void {
        this.renderService.remove(this.id);
    }

    /**
     * Undoes how drawables reach the screen: the view transform maps a diagram position onto the offscreen canvas,
     * and the offscreen canvas is painted at the layer's viewport offset.
     */
    clientToDiagram(client: Point): Point | null {
        const canvas = this.clientToCanvas(client);
        const viewTransform = this.renderService.activeViewTransform;
        if (!canvas || !viewTransform) return null;
        return canvasToDiagram(viewTransform, canvas);
    }

    /** Where a pointer position is on the layers' offscreen canvases, which are painted at the viewport offset. */
    clientToCanvas(client: Point): Point | null {
        const layer = this.activeComponentCanvasLayerComponent;
        const rect = layer?.getClientRect();
        if (!rect) return null;
        return {
            x: client.x - rect.left - layer.viewportOffset.x,
            y: client.y - rect.top - layer.viewportOffset.y
        };
    }

    isPreviewing(drawable: Drawable): boolean {
        return !!this.activeComponentCanvasLayerComponent?.getDrawableList().includes(drawable);
    }

    /** Previews go on the active component layer, which is drawn above the regular ones. */
    showPreview(drawable: Drawable): void {
        const layer = this.activeComponentCanvasLayerComponent;
        if (!layer) return;
        if (!this.isPreviewing(drawable)) layer.add(drawable);
        layer.redrawAll();
    }

    hidePreview(drawable: Drawable): void {
        const layer = this.activeComponentCanvasLayerComponent;
        if (!layer || !this.isPreviewing(drawable)) return; // it was never shown
        layer.removeDrawable(drawable);
        layer.redrawAll();
    }

    showSelectionBox(box: SelectionBox): void {
        const layer = this.activeMouseCanvasLayerComponent;
        if (!layer.getDrawableList().includes(box)) layer.add(box);
        layer.redrawAll();
    }

    hideSelectionBox(box: SelectionBox): void {
        const layer = this.activeMouseCanvasLayerComponent;
        layer.removeDrawable(box);
        layer.redrawAll();
    }

    /**
     * The node goes on the active wire layer, where it is drawn as a circle, because pressing on a node is about a wire
     * and not its component.
     */
    showNodeHighlight(node: Node): void {
        this.hideNodeHighlight();
        this.highlightedNode = node;
        const layer = this.activeWireCanvasLayerComponent;
        layer.add(node);
        layer.redrawAll();
    }

    hideNodeHighlight(): void {
        if (!this.highlightedNode) return;
        const layer = this.activeWireCanvasLayerComponent;
        layer.removeDrawable(this.highlightedNode);
        layer.redrawAll();
        this.highlightedNode = null;
    }

    place(placed: Placeable): void {
        const layer = this.layersOf(placed).regular;
        layer.add(placed);
        layer.redrawAll();
    }

    setActive(placed: readonly Placeable[]): void {
        const arriving = placed.filter(p => !this.active.includes(p));
        const leaving = this.active.filter(p => !placed.includes(p));
        this.active = [...placed];

        const moves = [
            ...arriving.map(p => ({ placed: p, from: this.layersOf(p).regular, to: this.layersOf(p).active })),
            ...leaving.map(p => ({ placed: p, from: this.layersOf(p).active, to: this.layersOf(p).regular })),
        ];
        // everything is drawn on the layer it goes to before it is removed from the one it was on, so nothing flickers
        moves.forEach(move => move.to.add(move.placed));
        new Set(moves.map(move => move.to)).forEach(layer => this.renderService.redrawNow(this.id, layer));

        moves.forEach(move => move.from.removeDrawable(move.placed));
        // the ones that stay active are redrawn too, because their properties may have changed
        new Set([...moves.map(move => move.from), ...placed.map(p => this.layersOf(p).active)]).forEach(layer => layer.redrawAll());
    }

    deleteActive(): void {
        const deleted = this.active;
        this.active = [];
        const affectedLayers = new Set<AbstractCanvasLayerComponent>();
        for (const placed of deleted) {
            const layer = this.layersOf(placed).active;
            layer.removeDrawable(placed);
            affectedLayers.add(layer);
        }
        affectedLayers.forEach(layer => layer.redrawAll());
    }

    /**
     * The layer something is on, and the one it moves to while it is active. This is the only place that decides it, so a
     * new kind of placeable with layers of its own, like a wire, only has to be added here.
     */
    private layersOf(placed: Placeable): { regular: SelectableCanvasLayerComponent, active: AbstractCanvasLayerComponent } {
        return {
            regular: isIOComponent(placed) ? this.ioCanvasLayerComponent : this.componentCanvasLayerComponent,
            active: this.activeComponentCanvasLayerComponent,
        };
    }

    /**
     * How to find the selectables of each layer that has any, highest z-index first. A new kind of selectable with a
     * layer of its own, like a wire, only has to be added here to be found by a press and by a selection box.
     *
     * Nodes count as being on the active wire layer, where their highlight is, whichever layer their component is on. A
     * selection box leaves them out: they are selected as part of their component.
     */
    private searchableLayers(): SearchableLayer[] {
        const layers: SearchableLayer[] = [
            { layer: this.activeWireCanvasLayerComponent, at: point => this.nodeAt(point), inside: () => [] },
            {
                // the active ones have left the layers that can be searched
                layer: this.activeComponentCanvasLayerComponent,
                at: point => this.active.filter(placed => placed.isSelected(point)).at(-1) ?? null,
                inside: area => this.active.filter(placed => placed.isInside(area)),
            },
            ...[this.ioCanvasLayerComponent, this.componentCanvasLayerComponent].map(layer => ({
                layer,
                at: (point: Point) => layer.selectableAt(point),
                inside: (area: Box) => layer.selectablesInside(area),
            })),
        ];
        return layers.sort((a, b) => (b.layer.zIndex ?? 0) - (a.layer.zIndex ?? 0));
    }

    /** Looks on the layer with the highest z-index first. */
    selectableAt(point: Point): Selectable | null {
        for (const { at } of this.searchableLayers()) {
            const selectable = at(point);
            if (selectable) return selectable;
        }
        return null;
    }

    /** Looks at the components on the highest layer first. */
    nodeAt(point: Point): Node | null {
        for (const placed of [...this.active].reverse()) {
            const node = placed instanceof DiagramComponent ? placed.nodeAt(point) : null;
            if (node) return node;
        }
        return this.ioCanvasLayerComponent.nodeAt(point) ?? this.componentCanvasLayerComponent.nodeAt(point);
    }

    /** Looks on every layer, and gives what is on the lowest one first. What is on top of something doesn't hide it. */
    selectablesInside(area: Box): Selectable[] {
        return this.searchableLayers().reverse().flatMap(({ inside }) => inside(area));
    }

    setCursor(cursor: string): void {
        this.element.style.cursor = cursor;
    }

    focus(): void {
        this.element.focus({ preventScroll: true });
    }
}
