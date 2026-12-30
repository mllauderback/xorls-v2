import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { describe, beforeEach, it, expect, vi } from 'vitest';

import { WorkspaceTabsComponent } from './workspace-tabs.component';
import { RenderService } from '../../services/render/render.service';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { closeWorkspace } from '../../store/workspace/actions';
import { resizeObserverInstances } from '../../../../vitest.setup';


describe('WorkspaceTabsComponent', () => {
    let component: WorkspaceTabsComponent;
    let fixture: ComponentFixture<WorkspaceTabsComponent>;
    const initialWidth = 800;
    const initialHeight = 600;
    const mockRenderService = {
        getActiveDiagramWidth: vi.fn().mockReturnValue(initialWidth),
        getActiveDiagramHeight: vi.fn().mockReturnValue(initialHeight),
        start: vi.fn(),
        stop: vi.fn(),
        add: vi.fn(),
        remove: vi.fn(),
        resizeActiveDiagram: vi.fn(),
        // eslint-disable-next-line @typescript-eslint/no-empty-function
        set activeId(_: string) { },
    };

    function buildEntry(width: number, height: number): ResizeObserverEntry {
        return ({
            contentRect: { width, height } as DOMRectReadOnly
        } as ResizeObserverEntry);
    }

    // convenience getter — this component creates one observer, so index 0
    function observer() {
        return resizeObserverInstances[0];
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [WorkspaceTabsComponent],
            providers: [
                { provide: RenderService, useValue: mockRenderService },
                provideMockStore(),
            ],
            schemas: [NO_ERRORS_SCHEMA]
        }).compileComponents();

        mockRenderService.getActiveDiagramWidth.mockClear().mockReturnValue(initialWidth);
        mockRenderService.getActiveDiagramHeight.mockClear().mockReturnValue(initialHeight);
        mockRenderService.start.mockClear();
        mockRenderService.stop.mockClear();
        mockRenderService.resizeActiveDiagram.mockClear();

        fixture = TestBed.createComponent(WorkspaceTabsComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    describe('onViewportResize', () => {
        it('should not call resizeActiveDiagram when viewport is narrower than current render width', () => {
            observer().callback([buildEntry(initialWidth - 1, initialHeight)], null!);
            expect(mockRenderService.resizeActiveDiagram).not.toHaveBeenCalled();
        });

        it('should not call resizeActiveDiagram when viewport matches current render dimensions', () => {
            observer().callback([buildEntry(initialWidth, initialHeight)], null!);
            expect(mockRenderService.resizeActiveDiagram).not.toHaveBeenCalled();
        });

        it('should not call resizeActiveDiagram when viewport is shorter than current render height', () => {
            observer().callback([buildEntry(initialWidth, initialHeight - 1)], null!);
            expect(mockRenderService.resizeActiveDiagram).not.toHaveBeenCalled();
        });

        it('should grow width when viewport is wider than current render width', () => {
            observer().callback([buildEntry(initialWidth + 1, initialHeight)], null!);
            const [newWidth, newHeight] = mockRenderService.resizeActiveDiagram.mock.calls[0];
            expect(newWidth).toBeGreaterThan(initialWidth);
            expect(newHeight).toBe(initialHeight);
        });

        it('should grow height when viewport is taller than current render height', () => {
            observer().callback([buildEntry(initialWidth, initialHeight + 1)], null!);
            const [newWidth, newHeight] = mockRenderService.resizeActiveDiagram.mock.calls[0];
            expect(newWidth).toBe(initialWidth);
            expect(newHeight).toBeGreaterThan(initialHeight);
        });
    });

    describe('Resize observer', () => {
        it('should observe the first contentViewport element for resizing on init', () => {
            const firstViewport = component.viewports?.get(0)?.nativeElement;
            expect(observer().observe).toHaveBeenCalledWith(firstViewport);
        });

        it('should unobserve and re-observe the new viewport element when the active tab changes', () => {
            const firstViewport = component.viewports?.get(0)?.nativeElement;
            const secondViewport = component.viewports?.get(1)?.nativeElement;
            component['changeActiveWorkspace']({ id: component['tabs'][1].id, index: 1 });
            expect(observer().unobserve).toHaveBeenCalledWith(firstViewport);
            expect(observer().observe).toHaveBeenCalledWith(secondViewport);
        });

        it('should disconnect on destroy', () => {
            fixture.destroy();
            expect(observer().disconnect).toHaveBeenCalledOnce();
        });
    });

    describe('Render service', () => {
        it('should start render service on init', () => {
            expect(mockRenderService.start).toHaveBeenCalledOnce();
        });

        it('should stop render service on destroy', () => {
            fixture.destroy();
            expect(mockRenderService.stop).toHaveBeenCalledOnce();
        });
    });

    describe('closeTab', () => {
        it('should tell the store the workspace is closing while its tab is still there, then remove the tab', () => {
            const [closed, kept] = component['tabs'];
            const store = TestBed.inject(MockStore);
            const dispatch = vi.spyOn(store, 'dispatch')
                .mockImplementation((() => { expect(component['tabs']).toEqual([closed, kept]); }) as unknown as typeof store.dispatch);

            component['closeTab'](0);

            expect(dispatch).toHaveBeenCalledExactlyOnceWith(closeWorkspace({ workspaceId: closed.id }));
            expect(component['tabs']).toEqual([kept]);
        });
    });

    describe('changeActiveWorkspace', () => {
        it('should set the active id on the render service when the tab changes', () => {
            const activeIdSpy = vi.spyOn(mockRenderService, 'activeId', 'set');
            component['changeActiveWorkspace']({ id: 'some-uuid', index: 1 });
            expect(activeIdSpy).toHaveBeenCalledWith('some-uuid');
        });
    });
});
