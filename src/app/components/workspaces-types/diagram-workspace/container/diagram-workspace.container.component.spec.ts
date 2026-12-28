import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, beforeEach, it, expect, vi } from 'vitest';
import { By } from '@angular/platform-browser';
import { Component, EventEmitter, Input, NgZone, Output } from '@angular/core';
import { provideStore, Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Subject } from 'rxjs';

import { DiagramWorkspaceContainerComponent } from './diagram-workspace.container.component';
import { DiagramWorkspacePresenterComponent } from '../presenter/diagram-workspace.presenter.component';
import { DiagramController } from '../controller/diagram.controller';
import type { DiagramView } from '../controller/diagram-view';
import { DEFAULT_ZOOM_SETTINGS, selectWorkspaceSettings } from '../../../../store/settings/feature';
import { RenderService } from '../../../../services/render/render.service';
import { selectDiagramWorkspaceState } from '../../../../store/workspace/feature';
import { componentsFeature, selectSelectableProperties, selectSelectedPaletteComponent, selectSelectedSelectables } from '../../../../store/components/feature';
import * as componentActions from '../../../../store/components/actions';
import * as workspaceActions from '../../../../store/workspace/actions';
import type { SelectableProperties, SelectableSelection, SelectedSelectable } from '../../../../store/components/state';
import type { Point } from '../../../../models/Point';
import type { PaletteComponent } from '../../../../models/components/PaletteComponent';
import type { WorkspaceSettingsState } from '../../../../store/settings/state';
import type { CodeWorkspaceState, DiagramWorkspaceState } from '../../../../store/workspace/state';
import { ComponentType } from '../../../../models/components/Component';

@Component({
    selector: 'app-diagram-workspace-presenter',
    template: '',
})
class MockDiagramWorkspacePresenterComponent {
    @Input({ required: true }) id!: string;
    @Input({ required: true }) workspaceSettings!: WorkspaceSettingsState | null;
    @Input({ required: true }) workspaceState!: DiagramWorkspaceState | CodeWorkspaceState | null;
    @Output() viewReady = new EventEmitter<DiagramView>();
}

/** Stands in for the controller, so it is only this container's part that is tested here. */
class MockDiagramController {
    attach = vi.fn();
    setPaletteComponent = vi.fn();
    setSelectedSelectables = vi.fn();
    setWorkspaceSettings = vi.fn();
    setSelectableProperties = vi.fn();
    selectionCleared$ = new Subject<void>();
    propertiesLoaded$ = new Subject<SelectableProperties>();
    selectionChanged$ = new Subject<SelectableSelection>();
}

const mockSettings: WorkspaceSettingsState = {} as unknown as WorkspaceSettingsState;

const mockWorkspaceState: DiagramWorkspaceState = {
    mouseMode: 'select',
    mousePosition: { x: 0, y: 0 },
};

const mockSelectedSelectables: SelectedSelectable[] = [];

describe('DiagramWorkspaceContainerComponent', () => {
    let component: DiagramWorkspaceContainerComponent;
    let fixture: ComponentFixture<DiagramWorkspaceContainerComponent>;
    let store: MockStore;
    let controller: MockDiagramController;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [DiagramWorkspaceContainerComponent],
            providers: [
                provideMockStore({
                    selectors: [
                        { selector: selectWorkspaceSettings, value: mockSettings },
                        { selector: selectDiagramWorkspaceState, value: mockWorkspaceState },
                        { selector: selectSelectedSelectables, value: mockSelectedSelectables },
                        { selector: selectSelectedPaletteComponent, value: null },
                        { selector: selectSelectableProperties, value: null },
                    ],
                }),
            ],
        })
            .overrideComponent(DiagramWorkspaceContainerComponent, {
                remove: { imports: [DiagramWorkspacePresenterComponent], providers: [DiagramController] },
                add: { imports: [MockDiagramWorkspacePresenterComponent], providers: [{ provide: DiagramController, useClass: MockDiagramController }] },
            })
            .compileComponents();

        store = TestBed.inject(MockStore);
        fixture = TestBed.createComponent(DiagramWorkspaceContainerComponent);
        component = fixture.componentInstance;
        component.id = 'test-diagram-id';
        controller = fixture.debugElement.injector.get(DiagramController) as unknown as MockDiagramController;
        fixture.detectChanges();
    });

    // the selectors are shared by every test in this file, and the real store needs them as they are
    afterEach(() => store.resetSelectors());

    describe('workspaceSettings$', () => {
        it('should emit the value from the settings selector', async () => {
            const settings = await firstValueFrom(component['workspaceSettings$']);
            expect(settings).toEqual(mockSettings);
        });

        it('should filter out undefined values', async () => {
            store.overrideSelector(selectWorkspaceSettings, undefined as unknown as WorkspaceSettingsState);
            store.refreshState();

            let emitted = false;
            component['workspaceSettings$'].subscribe(() => { emitted = true; });
            await Promise.resolve();
            expect(emitted).toBe(false);
        });
    });

    describe('workspaceState$', () => {
        it('should emit the value from the workspace selector', async () => {
            const state = await firstValueFrom(component['workspaceState$']);
            expect(state).toEqual(mockWorkspaceState);
        });

        it('should filter out undefined values', async () => {
            store.overrideSelector(selectDiagramWorkspaceState, undefined as unknown as DiagramWorkspaceState);
            store.refreshState();

            let emitted = false;
            component['workspaceState$'].subscribe(() => { emitted = true; });
            await Promise.resolve();
            expect(emitted).toBe(false);
        });
    });

    describe('template', () => {
        function getPresenter(f: ComponentFixture<DiagramWorkspaceContainerComponent>) {
            return f.debugElement.query(By.directive(MockDiagramWorkspacePresenterComponent))
                .componentInstance as MockDiagramWorkspacePresenterComponent;
        }

        it('should render the presenter component', () => {
            const presenter = fixture.debugElement.query(By.directive(MockDiagramWorkspacePresenterComponent));
            expect(presenter).toBeTruthy();
        });

        it('should pass the id input to the presenter', () => {
            expect(getPresenter(fixture).id).toBe('test-diagram-id');
        });

        it('should pass workspaceSettings to the presenter via async pipe', async () => {
            await fixture.whenStable();
            expect(getPresenter(fixture).workspaceSettings).toEqual(mockSettings);
        });

        it('should pass workspaceState to the presenter via async pipe', async () => {
            await fixture.whenStable();
            expect(getPresenter(fixture).workspaceState).toEqual(mockWorkspaceState);
        });

        it('should retain the last non-null workspaceState on the presenter when the selector emits null', async () => {
            store.overrideSelector(selectDiagramWorkspaceState, null as unknown as DiagramWorkspaceState);
            store.refreshState();
            fixture.detectChanges();
            await fixture.whenStable();

            // the filter() in the constructor blocks null from reaching the async pipe,
            // so the presenter keeps the last valid emission rather than receiving null
            expect(getPresenter(fixture).workspaceState).toEqual(mockWorkspaceState);
        });
        it('should retain the last non-null settings on the presenter when the selector emits null', async () => {
            store.overrideSelector(selectWorkspaceSettings, null as unknown as WorkspaceSettingsState);
            store.refreshState();
            fixture.detectChanges();
            await fixture.whenStable();

            // the filter() in the constructor blocks null from reaching the async pipe,
            // so the presenter keeps the last valid emission rather than receiving null
            expect(getPresenter(fixture).workspaceSettings).toEqual(mockSettings);
        });

        it('should update the presenter workspaceState when the store emits a new value', async () => {
            const updatedState: DiagramWorkspaceState = { mouseMode: 'place', mousePosition: { x: 5, y: 15 } };
            store.overrideSelector(selectDiagramWorkspaceState, updatedState);
            store.refreshState();
            fixture.detectChanges();
            await fixture.whenStable();

            expect(getPresenter(fixture).workspaceState).toEqual(updatedState);
        });

        it('should update the presenter workspaceSettingsState when the store emits a new value', async () => {
            const updatedSettings: WorkspaceSettingsState = {
                gridSettings: {
                    gridSpacing: 10,
                    gridMode: 'lines'
                },
                zoomSettings: { ...DEFAULT_ZOOM_SETTINGS }
            };
            store.overrideSelector(selectWorkspaceSettings, updatedSettings);
            store.refreshState();
            fixture.detectChanges();
            await fixture.whenStable();

            expect(getPresenter(fixture).workspaceSettings).toEqual(updatedSettings);
        });
    });

    describe('controller', () => {
        const paletteComponent: PaletteComponent = { type: ComponentType.AndGate, selected: true };
        const selection: SelectedSelectable[] = [{ workspaceId: 'test-diagram-id', id: 'gate-1', type: ComponentType.AndGate }];
        function presenterOf() {
            return fixture.debugElement.query(By.directive(MockDiagramWorkspacePresenterComponent))
                .componentInstance as MockDiagramWorkspacePresenterComponent;
        }

        it('should be provided by the container, so each workspace has its own', () => {
            expect(controller).toBeInstanceOf(MockDiagramController);
        });

        it('should attach the controller to the presenter once its view is ready, with the workspace id', () => {
            const view = {} as DiagramView;

            presenterOf().viewReady.emit(view);

            expect(controller.attach).toHaveBeenCalledOnce();
            expect(controller.attach).toHaveBeenCalledWith(view, 'test-diagram-id');
        });

        it('should not attach before the view is ready', () => {
            expect(controller.attach).not.toHaveBeenCalled();
        });

        it('should tell the controller what the store holds from the start', () => {
            expect(controller.setPaletteComponent).toHaveBeenCalledWith(null);
            expect(controller.setSelectedSelectables).toHaveBeenCalledWith([]);
            expect(controller.setWorkspaceSettings).toHaveBeenCalledWith(mockSettings);
        });

        it('should tell the controller when the palette selection changes', () => {
            store.overrideSelector(selectSelectedPaletteComponent, paletteComponent);
            store.refreshState();
            expect(controller.setPaletteComponent).toHaveBeenLastCalledWith(paletteComponent);

            store.overrideSelector(selectSelectedPaletteComponent, null);
            store.refreshState();
            expect(controller.setPaletteComponent).toHaveBeenLastCalledWith(null);
        });

        it('should tell the controller when the selected component changes', () => {
            store.overrideSelector(selectSelectedSelectables, selection);
            store.refreshState();

            expect(controller.setSelectedSelectables).toHaveBeenLastCalledWith(selection);
        });

        it('should tell the controller when the workspace settings change, but not when they are null', () => {
            const updated: WorkspaceSettingsState = {
                gridSettings: { gridSpacing: 10, gridMode: 'lines' },
                zoomSettings: { ...DEFAULT_ZOOM_SETTINGS },
            };
            store.overrideSelector(selectWorkspaceSettings, updated);
            store.refreshState();
            expect(controller.setWorkspaceSettings).toHaveBeenLastCalledWith(updated);

            controller.setWorkspaceSettings.mockClear();
            store.overrideSelector(selectWorkspaceSettings, null as unknown as WorkspaceSettingsState);
            store.refreshState();
            expect(controller.setWorkspaceSettings).not.toHaveBeenCalled();
        });

        it('should not pass the selection to the presenter, which only shows the diagram', () => {
            const presenter = presenterOf() as unknown as Record<string, unknown>;
            expect('selectedPaletteComponent' in presenter).toBe(false);
            expect('selectedSelectables' in presenter).toBe(false);
        });

        it('should stop listening to the store once destroyed', () => {
            fixture.destroy();
            controller.setPaletteComponent.mockClear();

            store.overrideSelector(selectSelectedPaletteComponent, paletteComponent);
            store.refreshState();

            expect(controller.setPaletteComponent).not.toHaveBeenCalled();
        });
    });

    describe('properties', () => {
        const properties: SelectableProperties = {
            target: { kind: 'preview', workspaceId: 'test-diagram-id', type: ComponentType.AndGate },
            values: { 'Number of Inputs': { value: 3, readonly: false } },
        };

        it('should tell the controller which properties the store shows', () => {
            expect(controller.setSelectableProperties).toHaveBeenCalledWith(null);

            store.overrideSelector(selectSelectableProperties, properties);
            store.refreshState();

            expect(controller.setSelectableProperties).toHaveBeenLastCalledWith(properties);
        });

        it('should load the properties the controller reports into the store, inside the Angular zone', () => {
            const dispatch = vi.spyOn(store, 'dispatch');
            const zone = TestBed.inject(NgZone);
            let inZone = false;
            dispatch.mockImplementation((() => { inZone = NgZone.isInAngularZone(); }) as unknown as typeof store.dispatch);

            zone.runOutsideAngular(() => controller.propertiesLoaded$.next(properties));

            expect(dispatch).toHaveBeenCalledWith(componentActions.loadSelectableProperties({ properties }));
            expect(inZone).toBe(true);
        });

        it('should stop loading properties once destroyed', () => {
            fixture.destroy();
            const dispatch = vi.spyOn(store, 'dispatch');

            controller.propertiesLoaded$.next(properties);

            expect(dispatch).not.toHaveBeenCalled();
        });
    });

    describe('selectionChanged', () => {
        it('should put the selection in the store, in the Angular zone: a click reports it outside of it', () => {
            const zone = TestBed.inject(NgZone);
            const selection: SelectableSelection = {
                selectables: [{ workspaceId: 'test-diagram-id', id: 'gate-1', type: ComponentType.AndGate }],
                properties: { 'Label': { value: 'a', readonly: false } },
            };
            let inZone = false;
            const dispatch = vi.spyOn(store, 'dispatch')
                .mockImplementation((() => { inZone = NgZone.isInAngularZone(); }) as unknown as typeof store.dispatch);

            zone.runOutsideAngular(() => controller.selectionChanged$.next(selection));

            expect(dispatch).toHaveBeenCalledExactlyOnceWith(componentActions.selectSelectables(selection));
            expect(inZone).toBe(true);
        });
    });

    describe('selectionCleared', () => {
        it('should clear the whole selection and go back to select mode when the controller reports Esc', () => {
            const dispatch = vi.spyOn(store, 'dispatch');

            controller.selectionCleared$.next();

            expect(dispatch).toHaveBeenCalledWith(componentActions.clearSelection());
            expect(dispatch).toHaveBeenCalledWith(workspaceActions.updateMouseMode({ mode: 'select' }));
        });

        it('should stop reacting once destroyed', () => {
            fixture.destroy();
            const dispatch = vi.spyOn(store, 'dispatch');

            controller.selectionCleared$.next();

            expect(dispatch).not.toHaveBeenCalled();
        });
    });
});

/** With the real controller and store, because what is selected depends on the order the store's changes reach it in. */
describe('DiagramWorkspaceContainerComponent ending a preview session', () => {
    const view = {
        element: document.createElement('div'),
        clientToDiagram: (point: Point) => point,
        isPreviewing: () => false,
        showPreview: vi.fn(),
        hidePreview: vi.fn(),
        place: vi.fn<DiagramView['place']>(),
        setActive: vi.fn<DiagramView['setActive']>(),
    };
    let store: Store;

    beforeEach(() => {
        view.place.mockClear();
        view.setActive.mockClear();
        document.body.append(view.element);
        TestBed.configureTestingModule({
            imports: [DiagramWorkspaceContainerComponent],
            providers: [
                provideStore({ [componentsFeature.name]: componentsFeature.reducer }),
                { provide: RenderService, useValue: { activeId: 'test-diagram-id' } },
            ],
        }).overrideComponent(DiagramWorkspaceContainerComponent, {
            remove: { imports: [DiagramWorkspacePresenterComponent] },
            add: { imports: [MockDiagramWorkspacePresenterComponent] },
        });
        store = TestBed.inject(Store);
        const fixture = TestBed.createComponent(DiagramWorkspaceContainerComponent);
        fixture.componentInstance.id = 'test-diagram-id';
        fixture.detectChanges();
        fixture.debugElement.query(By.directive(MockDiagramWorkspacePresenterComponent))
            .componentInstance.viewReady.emit(view as unknown as DiagramView);
    });

    afterEach(() => view.element.remove());

    const endings = [
        {
            name: 'Esc is pressed',
            end: () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
        },
        { name: 'the palette component is toggled off', end: () => store.dispatch(componentActions.clearSelectedPaletteComponent()) },
    ];
    it.each(endings)('should leave the last placed component selected when $name', ({ end }) => {
        store.dispatch(componentActions.selectPaletteComponent({ paletteComponent: { type: ComponentType.AndGate, selected: true } }));
        for (const type of ['pointerdown', 'pointerup']) view.element.dispatchEvent(new MouseEvent(type, { bubbles: true }));
        const placed = view.place.mock.calls[0][0];

        end();

        const selected = { workspaceId: 'test-diagram-id', id: placed.id, type: placed.type };
        expect(view.setActive).toHaveBeenLastCalledWith([placed]);
        expect(store.selectSignal(selectSelectedPaletteComponent)()).toBeNull();
        expect(store.selectSignal(selectSelectedSelectables)()).toEqual([selected]);
        expect(store.selectSignal(selectSelectableProperties)()?.target).toEqual({ kind: 'selected', ...selected });
    });
});
