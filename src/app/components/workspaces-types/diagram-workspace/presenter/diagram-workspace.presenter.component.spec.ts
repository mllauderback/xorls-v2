import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Component, Input } from '@angular/core';
import { By } from '@angular/platform-browser';
import { vi, describe, it, expect, beforeEach } from 'vitest';

import { DiagramWorkspacePresenterComponent } from './diagram-workspace.presenter.component';
import { RenderService } from '../../../../services/render/render.service';
import type { WorkspaceSettingsState } from '../../../../store/settings/state';
import type { DiagramWorkspaceState } from '../../../../store/workspace/state';
import { createPlaceable } from '../../../../models/components/ComponentFactory';
import type { Placeable } from '../../../../models/components/ComponentFactory';
import type { Drawable, DrawState } from '../../../../models/Drawable';
import { SelectionBox } from '../../../../models/SelectionBox';
import { ComponentType } from '../../../../models/components/Component';

@Component({ selector: 'app-grid-canvas-layer', template: '' })
class MockGridCanvasLayerComponent {
    @Input() zIndex!: number;
    @Input() bground!: string;
    @Input() gridSettings: unknown = null;
}

@Component({ selector: 'app-component-canvas-layer', template: '' })
class MockComponentCanvasLayerComponent {
    @Input() zIndex!: number;
    @Input() bground!: string;
}

@Component({ selector: 'app-io-canvas-layer', template: '' })
class MockIOCanvasLayerComponent {
    @Input() zIndex!: number;
    @Input() bground!: string;
}

@Component({ selector: 'app-wire-canvas-layer', template: '' })
class MockWireCanvasLayerComponent {
    @Input() zIndex!: number;
    @Input() bground!: string;
}

@Component({ selector: 'app-active-component-canvas-layer', template: '' })
class MockActiveComponentCanvasLayerComponent {
    @Input() zIndex!: number;
    @Input() bground!: string;
}

@Component({ selector: 'app-active-wire-canvas-layer', template: '' })
class MockActiveWireCanvasLayerComponent {
    @Input() zIndex!: number;
    @Input() bground!: string;
}

@Component({ selector: 'app-active-mouse-canvas-layer', template: '' })
class MockActiveMouseCanvasLayerComponent {
    @Input() zIndex!: number;
    @Input() bground!: string;
}

class MockRenderService {
    activeId = 'workspace-1';
    activeViewTransform: DrawState | null = { origin: { x: 0, y: 0 }, scale: 1, version: 0 };
    add = vi.fn();
    remove = vi.fn();
    panActiveDiagram = vi.fn();
    redrawNow = vi.fn();
}

/** Stands in for a canvas layer: records which drawables were added/removed/redrawn. */
class FakeLayer {
    drawables: Drawable[] = [];
    viewportOffset = { x: 0, y: 0 };
    clientRect: Pick<DOMRect, 'left' | 'top'> | null = { left: 0, top: 0 };
    add = vi.fn((d: Drawable) => { this.drawables.push(d); });
    removeDrawable = vi.fn((d: Drawable) => { this.drawables = this.drawables.filter(x => x !== d); });
    redrawAll = vi.fn();
    getDrawableList = () => this.drawables;
    nodeAt = () => null;
    getClientRect = () => this.clientRect;
}

const WORKSPACE_SETTINGS: WorkspaceSettingsState = {
    gridSettings: {
        gridSpacing: 20,
        gridMode: 'dots',
    },
} as WorkspaceSettingsState;

const DIAGRAM_WORKSPACE_STATE: DiagramWorkspaceState = {} as DiagramWorkspaceState;

describe('DiagramWorkspacePresenterComponent', () => {
    let fixture: ComponentFixture<DiagramWorkspacePresenterComponent>;
    let component: DiagramWorkspacePresenterComponent;
    let renderService: MockRenderService;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [
                DiagramWorkspacePresenterComponent,
                MockGridCanvasLayerComponent,
                MockComponentCanvasLayerComponent,
                MockIOCanvasLayerComponent,
                MockWireCanvasLayerComponent,
                MockActiveComponentCanvasLayerComponent,
                MockActiveWireCanvasLayerComponent,
                MockActiveMouseCanvasLayerComponent,
            ],
            providers: [{ provide: RenderService, useClass: MockRenderService }],
        })
            .overrideComponent(DiagramWorkspacePresenterComponent, {
                set: {
                    imports: [
                        MockGridCanvasLayerComponent,
                        MockComponentCanvasLayerComponent,
                        MockIOCanvasLayerComponent,
                        MockWireCanvasLayerComponent,
                        MockActiveComponentCanvasLayerComponent,
                        MockActiveWireCanvasLayerComponent,
                        MockActiveMouseCanvasLayerComponent,
                    ],
                },
            })
            .compileComponents();

        renderService = TestBed.inject(RenderService) as unknown as MockRenderService;
        fixture = TestBed.createComponent(DiagramWorkspacePresenterComponent);
        component = fixture.componentInstance;

        component.id = 'workspace-1';
        component.workspaceSettings = WORKSPACE_SETTINGS;
        component.workspaceState = DIAGRAM_WORKSPACE_STATE;
    });

    describe('ngAfterViewInit', () => {
        it('should register its 7 layers with the render service once, in order (grid -> component -> io -> wire -> activeComponent -> activeWire -> mouseActive)', () => {
            fixture.detectChanges();
            const layers = [
                component.gridCanvasLayerComponent,
                component.componentCanvasLayerComponent,
                component.ioCanvasLayerComponent,
                component.wireCanvasLayerComponent,
                component.activeComponentCanvasLayerComponent,
                component.activeWireCanvasLayerComponent,
                component.activeMouseCanvasLayerComponent,
            ];

            // every @ViewChild resolves, so the order below can't pass on undefined layers
            expect(layers.every(Boolean)).toBe(true);
            expect(renderService.add).toHaveBeenCalledExactlyOnceWith('workspace-1', expect.any(Array));
            // by identity: two layers can look the same to toEqual, and the order matters
            const [, registered] = renderService.add.mock.calls[0] as [string, unknown[]];
            expect(registered).toHaveLength(layers.length);
            registered.forEach((layer, i) => expect(layer, `layer ${i}`).toBe(layers[i]));
        });
    });

    describe('template bindings', () => {
        beforeEach(() => fixture.detectChanges());

        it('should render all 7 canvas layer elements', () => {
            const selectors = [
                'app-grid-canvas-layer',
                'app-component-canvas-layer',
                'app-io-canvas-layer',
                'app-wire-canvas-layer',
                'app-active-component-canvas-layer',
                'app-active-wire-canvas-layer',
                'app-active-mouse-canvas-layer',
            ];
            for (const sel of selectors) {
                expect(fixture.debugElement.query(By.css(sel)), sel).toBeTruthy();
            }
        });

        it('should pass gridSettings from workspaceSettings to the grid layer', () => {
            const gridEl = fixture.debugElement.query(By.directive(MockGridCanvasLayerComponent));
            const gridInstance = gridEl.componentInstance as MockGridCanvasLayerComponent;
            expect(gridInstance.gridSettings).toBe(WORKSPACE_SETTINGS.gridSettings);
        });

        it('should pass null gridSettings when workspaceSettings is null', () => {
            component.workspaceSettings = null;
            fixture.detectChanges();
            const gridEl = fixture.debugElement.query(By.directive(MockGridCanvasLayerComponent));
            const gridInstance = gridEl.componentInstance as MockGridCanvasLayerComponent;
            expect(gridInstance.gridSettings).toBeNull();
        });

        it('should set zIndex 0 and white background on the grid layer', () => {
            const inst = fixture.debugElement.query(By.directive(MockGridCanvasLayerComponent))
                .componentInstance as MockGridCanvasLayerComponent;
            expect(inst.zIndex).toBe(0);
            expect(inst.bground).toBe('white');
        });

        it('should set zIndex 1 and transparent background on the component layer', () => {
            const inst = fixture.debugElement.query(By.directive(MockComponentCanvasLayerComponent))
                .componentInstance as MockComponentCanvasLayerComponent;
            expect(inst.zIndex).toBe(1);
            expect(inst.bground).toBe('transparent');
        });

        it('should set zIndex 2 and transparent background on the IO layer', () => {
            const inst = fixture.debugElement.query(By.directive(MockIOCanvasLayerComponent))
                .componentInstance as MockIOCanvasLayerComponent;
            expect(inst.zIndex).toBe(2);
            expect(inst.bground).toBe('transparent');
        });

        it('should set zIndex 3 and transparent background on the wire layer', () => {
            const inst = fixture.debugElement.query(By.directive(MockWireCanvasLayerComponent))
                .componentInstance as MockWireCanvasLayerComponent;
            expect(inst.zIndex).toBe(3);
            expect(inst.bground).toBe('transparent');
        });

        it('should set zIndex 4 and transparent background on the active-component layer', () => {
            const inst = fixture.debugElement.query(By.directive(MockActiveComponentCanvasLayerComponent))
                .componentInstance as MockActiveComponentCanvasLayerComponent;
            expect(inst.zIndex).toBe(4);
            expect(inst.bground).toBe('transparent');
        });

        it('should set zIndex 5 and transparent background on the active-wire layer', () => {
            const inst = fixture.debugElement.query(By.directive(MockActiveWireCanvasLayerComponent))
                .componentInstance as MockActiveWireCanvasLayerComponent;
            expect(inst.zIndex).toBe(5);
            expect(inst.bground).toBe('transparent');
        });

        it('should set zIndex 6 and transparent background on the mouse-active layer', () => {
            const inst = fixture.debugElement.query(By.directive(MockActiveMouseCanvasLayerComponent))
                .componentInstance as MockActiveMouseCanvasLayerComponent;
            expect(inst.zIndex).toBe(6);
            expect(inst.bground).toBe('transparent');
        });
    });


    describe('as a view', () => {
        let active: FakeLayer;
        let staticComponent: FakeLayer;
        let staticIO: FakeLayer;

        function gate() {
            return createPlaceable(ComponentType.AndGate, { x: 0, y: 0 });
        }

        beforeEach(() => {
            fixture.detectChanges();
            active = new FakeLayer();
            staticComponent = new FakeLayer();
            staticIO = new FakeLayer();
            Object.assign(component, {
                activeComponentCanvasLayerComponent: active,
                componentCanvasLayerComponent: staticComponent,
                ioCanvasLayerComponent: staticIO,
            });
        });

        describe('the selection box', () => {
            it('should be on the mouse active layer until it is hidden, and redrawn each time it is shown', () => {
                const mouseActive = new FakeLayer();
                Object.assign(component, { activeMouseCanvasLayerComponent: mouseActive });
                const box = new SelectionBox({ x: 0, y: 0 }, { x: 1, y: 1 });

                component.showSelectionBox(box);
                component.showSelectionBox(box);

                expect(mouseActive.drawables).toEqual([box]);
                expect(mouseActive.redrawAll).toHaveBeenCalledTimes(2);

                component.hideSelectionBox(box);

                expect(mouseActive.drawables).toEqual([]);
                expect(mouseActive.redrawAll).toHaveBeenCalledTimes(3);
            });
        });

        describe('selectablesInside', () => {
            it('should give what is inside on the component and I/O layers, and the active ones, which are on neither', () => {
                const [onComponentLayer, onIOLayer, activeInside, activeOutside] = [gate(), gate(), gate(), gate()];
                activeOutside.position = { x: 5, y: 0 };
                const area = { left: 0, top: 0, width: 10, height: 10 };
                const componentInside = vi.fn(() => [onComponentLayer]);
                Object.assign(staticComponent, { selectablesInside: componentInside });
                Object.assign(staticIO, { selectablesInside: () => [onIOLayer] });
                Object.assign(component, { active: [activeInside, activeOutside] });

                const inside = component.selectablesInside(area);

                expect(componentInside).toHaveBeenCalledWith(area);
                expect(inside).toHaveLength(3);
                [onComponentLayer, onIOLayer, activeInside].forEach((placed, i) => expect(inside[i]).toBe(placed));
            });
        });

        describe('viewReady', () => {
            it('should emit the presenter itself once its layers are registered', () => {
                const fresh = TestBed.createComponent(DiagramWorkspacePresenterComponent);
                fresh.componentInstance.id = 'workspace-2';
                fresh.componentInstance.workspaceSettings = WORKSPACE_SETTINGS;
                fresh.componentInstance.workspaceState = DIAGRAM_WORKSPACE_STATE;
                const ready = vi.fn(() => {
                    expect(renderService.add).toHaveBeenCalledWith('workspace-2', expect.any(Array));
                });
                fresh.componentInstance.viewReady.subscribe(ready);

                fresh.detectChanges();

                expect(ready).toHaveBeenCalledOnce();
                expect(ready).toHaveBeenCalledWith(fresh.componentInstance);
            });

            it('should emit only once, however often it is checked', () => {
                const fresh = TestBed.createComponent(DiagramWorkspacePresenterComponent);
                Object.assign(fresh.componentInstance, { id: 'workspace-2', workspaceSettings: null, workspaceState: null });
                const ready = vi.fn();
                fresh.componentInstance.viewReady.subscribe(ready);

                fresh.detectChanges();
                fresh.detectChanges();

                expect(ready).toHaveBeenCalledOnce();
            });
        });

        describe('element', () => {
            it('should be the host element, which is what the pointer is followed over', () => {
                expect(component.element).toBe(fixture.nativeElement);
            });
        });

        describe('clientToDiagram', () => {
            it('should take the position on screen to the position in the diagram', () => {
                expect(component.clientToDiagram({ x: 200, y: 100 })).toEqual({ x: 200, y: 100 });
            });

            it('should account for where the canvas is on screen, how far it is panned and the diagram origin', () => {
                active.clientRect = { left: 300, top: 50 };
                active.viewportOffset = { x: -40, y: -20 };
                renderService.activeViewTransform = { origin: { x: 10, y: 5 }, scale: 1, version: 0 };

                // 200,100 on the canvas is 240,120 in the panned layer, and 230,115 from the diagram origin
                expect(component.clientToDiagram({ x: 300 + 200, y: 50 + 100 })).toEqual({ x: 230, y: 115 });
            });

            it('should account for the zoom', () => {
                active.clientRect = { left: 300, top: 50 };
                active.viewportOffset = { x: -40, y: -20 };
                renderService.activeViewTransform = { origin: { x: 10, y: 5 }, scale: 2, version: 0 };

                // 240,120 in the panned layer is 230,115 canvas pixels from the origin: 115,57.5 diagram units at 2x
                expect(component.clientToDiagram({ x: 300 + 200, y: 50 + 100 })).toEqual({ x: 115, y: 57.5 });
            });

            it('should be null without a canvas on the screen', () => {
                active.clientRect = null;

                expect(component.clientToDiagram({ x: 200, y: 100 })).toBeNull();
            });

            it('should be null without a view transform', () => {
                renderService.activeViewTransform = null;

                expect(component.clientToDiagram({ x: 200, y: 100 })).toBeNull();
            });
        });

        describe('clientToCanvas', () => {
            it('should account for where the canvas is on screen and how far it is panned, in canvas pixels', () => {
                active.clientRect = { left: 300, top: 50 };
                active.viewportOffset = { x: -40, y: -20 };

                // 200,100 on the screen's canvas is 240,120 in the panned layer
                expect(component.clientToCanvas({ x: 300 + 200, y: 50 + 100 })).toEqual({ x: 240, y: 120 });
            });

            it('should not depend on the zoom or the diagram origin', () => {
                active.clientRect = { left: 300, top: 50 };
                active.viewportOffset = { x: -40, y: -20 };
                const client = { x: 300 + 200, y: 50 + 100 };
                const before = component.clientToCanvas(client);

                renderService.activeViewTransform = { origin: { x: 10, y: 5 }, scale: 3.7, version: 4 };

                expect(component.clientToCanvas(client)).toEqual(before);
            });

            it('should be exactly what clientToDiagram converts to the diagram', () => {
                active.clientRect = { left: 300.25, top: 50.5 };
                active.viewportOffset = { x: -40, y: -20 };
                renderService.activeViewTransform = { origin: { x: 10, y: 5 }, scale: 2, version: 0 };
                const client = { x: 517.3, y: 141.9 };

                const canvas = component.clientToCanvas(client)!;

                expect(component.clientToDiagram(client)).toEqual({ x: (canvas.x - 10) / 2, y: (canvas.y - 5) / 2 });
            });

            it('should be null without a canvas on the screen', () => {
                active.clientRect = null;

                expect(component.clientToCanvas({ x: 200, y: 100 })).toBeNull();
            });

            it('should not need a view transform', () => {
                renderService.activeViewTransform = null;

                expect(component.clientToCanvas({ x: 200, y: 100 })).toEqual({ x: 200, y: 100 });
            });
        });

        describe('previews', () => {
            it('should show a preview on the active component layer and redraw it', () => {
                const ghost = gate();

                component.showPreview(ghost);

                expect(active.add).toHaveBeenCalledWith(ghost);
                expect(active.redrawAll).toHaveBeenCalledOnce();
                expect(component.isPreviewing(ghost)).toBe(true);
            });

            it('should not add a preview twice, but redraw it where it moved', () => {
                const ghost = gate();
                component.showPreview(ghost);

                component.showPreview(ghost);

                expect(active.add).toHaveBeenCalledOnce();
                expect(active.redrawAll).toHaveBeenCalledTimes(2);
            });

            it('should not say it is previewing what it was not shown', () => {
                expect(component.isPreviewing(gate())).toBe(false);
            });

            it('should hide a preview and redraw', () => {
                const ghost = gate();
                component.showPreview(ghost);
                active.redrawAll.mockClear();

                component.hidePreview(ghost);

                expect(active.removeDrawable).toHaveBeenCalledWith(ghost);
                expect(active.redrawAll).toHaveBeenCalledOnce();
                expect(component.isPreviewing(ghost)).toBe(false);
            });

            it('should leave the layer alone when hiding what was never shown', () => {
                component.hidePreview(gate());

                expect(active.removeDrawable).not.toHaveBeenCalled();
                expect(active.redrawAll).not.toHaveBeenCalled();
            });

            it('should only hide the one it is asked to', () => {
                const first = gate();
                const second = gate();
                component.showPreview(first);
                component.showPreview(second);

                component.hidePreview(first);

                expect(active.getDrawableList()).toEqual([second]);
            });
        });

        describe('place', () => {
            it('should put a component on the component layer and redraw it', () => {
                const placed = gate();

                component.place(placed);

                expect(staticComponent.add).toHaveBeenCalledWith(placed);
                expect(staticComponent.redrawAll).toHaveBeenCalledOnce();
                expect(staticIO.add).not.toHaveBeenCalled();
            });

            it('should put an I/O component on the I/O layer and redraw it', () => {
                const placed = createPlaceable(ComponentType.Input, { x: 0, y: 0 });

                component.place(placed);

                expect(staticIO.add).toHaveBeenCalledWith(placed);
                expect(staticIO.redrawAll).toHaveBeenCalledOnce();
                expect(staticComponent.add).not.toHaveBeenCalled();
            });

            it('should leave the preview layer alone', () => {
                component.place(gate());

                expect(active.add).not.toHaveBeenCalled();
                expect(active.redrawAll).not.toHaveBeenCalled();
            });
        });

        describe('setActive', () => {
            let and: Placeable, or: Placeable, input: Placeable;

            beforeEach(() => {
                [and, or, input] = [ComponentType.AndGate, ComponentType.OrGate, ComponentType.Input]
                    .map(type => createPlaceable(type, { x: 0, y: 0 }));
                [and, or, input].forEach(placed => component.place(placed));
            });

            it('should move what becomes active to the active layer, and back to its own layer when it no longer is', () => {
                component.setActive([and, input]);

                expect(active.getDrawableList()).toEqual([and, input]);
                expect(staticComponent.getDrawableList()).toEqual([or]);
                expect(staticIO.getDrawableList()).toEqual([]);

                component.setActive([or]);

                expect(active.getDrawableList()).toEqual([or]);
                expect(staticComponent.getDrawableList()).toEqual([and]);
                expect(staticIO.getDrawableList()).toEqual([input]);
            });

            it.each([
                { name: 'activating', arrange: () => { /* nothing is active */ }, act: () => component.setActive([and]), to: () => active, from: () => staticComponent },
                { name: 'deactivating', arrange: () => component.setActive([and]), act: () => component.setActive([]), to: () => staticComponent, from: () => active },
            ])('should draw it on the layer it goes to before taking it off the other when $name, so it does not flicker', ({ arrange, act, to, from }) => {
                arrange();
                renderService.redrawNow.mockClear();
                from().redrawAll.mockClear();
                renderService.redrawNow.mockImplementation(() => {
                    expect(to().drawables).toContain(and);
                    expect(from().drawables).toContain(and);
                });

                act();

                expect(renderService.redrawNow).toHaveBeenCalledExactlyOnceWith('workspace-1', to());
                expect(from().drawables).not.toContain(and);
                expect(from().redrawAll).toHaveBeenCalled();
            });

            it('should only redraw what stays active, whose properties may have changed', () => {
                component.setActive([and]);
                [active, staticComponent].forEach(layer => layer.redrawAll.mockClear());
                active.add.mockClear();

                component.setActive([and]);

                expect(active.redrawAll).toHaveBeenCalledOnce();
                expect(active.add).not.toHaveBeenCalled();
                expect(staticComponent.redrawAll).not.toHaveBeenCalled();
            });
        });

        describe('selectableAt', () => {
            it('should look on the active layer first, then the I/O layer, then the component layer', () => {
                const [onComponentLayer, onIOLayer, firstActive, lastActive] = [gate(), gate(), gate(), gate()];
                const onIO = vi.fn<() => Placeable | null>(() => onIOLayer);
                Object.assign(staticComponent, { selectableAt: () => onComponentLayer });
                Object.assign(staticIO, { selectableAt: onIO });
                component.setActive([firstActive, lastActive]);

                expect(component.selectableAt({ x: 3, y: 2 })).toBe(lastActive); // drawn over the first
                expect(component.selectableAt({ x: 50, y: 2 })).toBe(onIOLayer);
                onIO.mockReturnValue(null);
                expect(component.selectableAt({ x: 50, y: 2 })).toBe(onComponentLayer);
            });
        });

        describe('deleteActive', () => {
            it('should take the active ones off the active layer, without putting them back on their own', () => {
                const [and, or, input] = [ComponentType.AndGate, ComponentType.OrGate, ComponentType.Input]
                    .map(type => createPlaceable(type, { x: 0, y: 0 }));
                [and, or, input].forEach(placed => component.place(placed));
                component.setActive([and, input]);
                active.redrawAll.mockClear();

                component.deleteActive();

                expect(active.getDrawableList()).toEqual([]);
                expect(active.redrawAll).toHaveBeenCalled();
                expect(staticComponent.getDrawableList()).toEqual([or]);
                expect(staticIO.getDrawableList()).toEqual([]);

                component.setActive([]); // they are not active anymore, so nothing goes back
                expect(staticComponent.getDrawableList()).toEqual([or]);
                expect(staticIO.getDrawableList()).toEqual([]);
            });
        });

        describe('setCursor', () => {
            it('should set the cursor of the host element', () => {
                component.setCursor('grabbing');

                expect((fixture.nativeElement as HTMLElement).style.cursor).toBe('grabbing');
            });
        });

        describe('focus', () => {
            it('should be focusable, without being a stop for the Tab key', () => {
                expect((fixture.nativeElement as HTMLElement).getAttribute('tabindex')).toBe('-1');
            });

            it('should give the host element the focus', () => {
                document.body.append(fixture.nativeElement);

                component.focus();

                expect(document.activeElement).toBe(fixture.nativeElement);
            });

            it('should not scroll the host element into view', () => {
                const focus = vi.spyOn(fixture.nativeElement as HTMLElement, 'focus');

                component.focus();

                expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
            });
        });

        describe('being dumb', () => {
            it('should not listen to the mouse or the keyboard itself', () => {
                const added = vi.spyOn(window, 'addEventListener');
                const addedToDocument = vi.spyOn(document, 'addEventListener');
                const fresh = TestBed.createComponent(DiagramWorkspacePresenterComponent);
                Object.assign(fresh.componentInstance, { id: 'workspace-2', workspaceSettings: null, workspaceState: null });

                fresh.detectChanges();

                const types = [...added.mock.calls, ...addedToDocument.mock.calls].map(([type]) => type);
                expect(types.filter(t => t.startsWith('pointer') || t.startsWith('mouse') || t.startsWith('key'))).toEqual([]);
                added.mockRestore();
                addedToDocument.mockRestore();
            });

            it('should not react to the mouse or Esc', () => {
                const host = fixture.nativeElement as HTMLElement;
                document.body.append(host);

                // a right drag, which would pan the workspace being shown
                host.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10, button: 2, buttons: 2, bubbles: true }));
                host.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, clientY: 10, buttons: 2, bubbles: true }));
                host.dispatchEvent(new MouseEvent('pointerup', { clientX: 20, clientY: 10, button: 2, bubbles: true }));
                document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

                expect(renderService.panActiveDiagram).not.toHaveBeenCalled();
                expect(active.add).not.toHaveBeenCalled();
                expect(host.style.cursor).toBe('');
                host.remove();
            });
        });

        describe('ngOnDestroy', () => {
            it('should remove the workspace from the render service', () => {
                fixture.destroy();

                expect(renderService.remove).toHaveBeenCalledWith('workspace-1');
            });
        });
    });
});
