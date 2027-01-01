import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import type { WorkspaceSettingsState, ZoomSettingsState } from '../../../../store/settings/state';
import { DEFAULT_ZOOM_SETTINGS } from '../../../../store/settings/feature';
import type { SelectableProperties, SelectableSelection, SelectedSelectable } from '../../../../store/components/state';
import { fromSerializedValue, ORDERED_PROPERTY_FIELDS, validatePropertyValue } from '../../../../models/Property';
import type { SerializedPropertyRecord } from '../../../../models/Property';
import { RenderService } from '../../../../services/render/render.service';
import { DEFAULT_CLICK_TOLERANCE, HeldButton, MouseButton, PointerService } from '../../../../services/pointer/pointer.service';
import { KeyboardService } from '../../../../services/keyboard/keyboard.service';
import { isEditableTarget } from '../../../../services/service-helpers';
import { Node } from '../../../../models/components/Component';
import type { Placeable } from '../../../../models/components/ComponentFactory';
import { createPlaceable, isPlaceable } from '../../../../models/components/ComponentFactory';
import type { PaletteComponent } from '../../../../models/components/PaletteComponent';
import type { Point } from '../../../../models/Point';
import { SelectionBox } from '../../../../models/SelectionBox';
import type { DiagramView } from './diagram-view';
import { GRID_SPACING, snapToGrid } from '../../../canvas-layers/grid-canvas-layer/Grid';
import { usableZoomSettings, zoomAfterScroll } from './zoom';

/**
 * The buttons that pan the diagram when dragged. The left button is kept for placing and selecting components, so a
 * left drag never pans.
 */
const PAN_BUTTONS: readonly number[] = [MouseButton.Middle, MouseButton.Right];

/**
 * Handles what the user does in one diagram workspace: it follows the mouse and the keyboard, and decides what that
 * means. Moving the mouse previews the palette component that is waiting to be placed and a left click places it. When
 * nothing is waiting, pressing the left button selects what is under the pointer, or with Ctrl or Cmd held adds it to the
 * selection or takes it out. Dragging a component moves everything selected, snapped to the grid, and dragging from an
 * empty part selects what is fully inside the box it draws. Delete deletes what is selected. A right or middle drag pans
 * the diagram, and Esc cancels. The node under the mouse is highlighted while no button is held and nothing is waiting to
 * be placed.
 * While a pan button is held on the workspace the preview stays where it is on the diagram, so a drag carries it along
 * with the diagram instead of moving it over the diagram.
 *
 * A preview session lasts from picking a palette component until none is picked anymore. Switching to another one
 * continues it. When it ends, the last component placed in this workspace during it is selected, if any was.
 *
 * It sits between the container and the presenter. The container tells it what the store holds (which palette
 * component is selected, the workspace settings) and acts on what it reports (the user cleared the selection). The
 * presenter is its view: the controller says what to show through DiagramView and never touches a canvas itself.
 * It doesn't use the store, so it can be tested with a stand-in view.
 *
 * Provide it where the workspace is made, so there is one for each workspace, and call attach() once the view exists.
 * It stops listening when what provides it is destroyed.
 *
 * The properties panel edits the previewed or selected component through the store: the container passes the shown
 * properties in with setSelectableProperties, and the controller keeps the component in step with them. When it makes a
 * ghost that the store has no properties for yet, it reports the ghost's own through propertiesLoaded$. A placed
 * component's go out with selectionChanged$ when it becomes the only one selected.
 *
 * Mouse events arrive outside the Angular zone, because moves and drags fire at display rate and only draw on a
 * canvas. Keys arrive inside it. What the controller reports can come from either, so whoever acts on it has to make
 * sure it is in the zone.
 */
@Injectable()
export class DiagramController {
    private renderService = inject(RenderService);
    private pointerService = inject(PointerService);
    private keyboardService = inject(KeyboardService);
    private destroyRef = inject(DestroyRef);
    /** How scrolling zooms, from the workspace settings: the usable ones, see usableZoomSettings. */
    private zoomSettings: ZoomSettingsState = { ...DEFAULT_ZOOM_SETTINGS };

    /**
     * Emits when the user pressed Esc to deselect a component or cancel a placement, or pressed on an empty part of the
     * diagram to deselect a component, or deleted the selected ones, while this workspace is the one shown. May emit
     * outside the Angular zone.
     */
    readonly selectionCleared$ = new Subject<void>();

    /**
     * Emits when pressing on placed components, dragging a selection box or ending a preview session changed which are
     * selected: all that are selected now, in this workspace, and the properties of the component if it is only one. May
     * emit outside the Angular zone.
     */
    readonly selectionChanged$ = new Subject<SelectableSelection>();

    /**
     * Emits the properties of a new ghost, when the store doesn't already hold properties for a preview of its kind in
     * this workspace. May emit outside the Angular zone.
     */
    readonly propertiesLoaded$ = new Subject<SelectableProperties>();

    private view: DiagramView | null = null;
    private workspaceId = '';

    private paletteComponent: PaletteComponent | null = null;
    /** The placed components the store says are selected, in this workspace or another. */
    private selectedSelectables: readonly SelectedSelectable[] = [];
    /** The properties the store shows, whoever they belong to. */
    private selectableProperties: SelectableProperties | null = null;

    /** The preview of the palette component being placed, if any. Not in app state: it only affects how it's drawn. */
    private ghost: Placeable | null = null;
    /** The last component placed in this workspace during the current preview session, if any. */
    private lastPlaced: Placeable | null = null;
    /** The placed components selected in this workspace, in the order they were selected. They are the view's active ones. */
    private selected: Placeable[] = [];
    /** The last pointer position (client coordinates) seen over the workspace. */
    private lastPointer: Point | null = null;
    /** Whether a mouse button that was pressed on the workspace is still held. */
    private buttonHeld = false;
    /**
     * Whether a pan button (right or middle) that was pressed on the workspace is still held. Dragging pans the diagram
     * then, and the ghost stays put on it.
     */
    private panPressed = false;
    private panning = false;
    /** Where the left button went down to select (client coordinates), until the press becomes a drag or is canceled. */
    private press: Point | null = null;
    /** The component the left button went down on, if any. Dragging it moves what is selected, instead of drawing a box. */
    private pressed: Placeable | null = null;
    /** What to select if the press turns out to be a click, when that is less than what is selected while it is held. */
    private clickSelection: Placeable[] | null = null;
    /**
     * The move of the selected components being dragged, if any: where on the diagram the drag started, where each
     * component was then, and how far they have moved.
     */
    private move: { start: Point, from: { placed: Placeable, position: Point }[], by: Point } | null = null;
    /** What was selected in this workspace before the left button went down. */
    private selectedBeforePress: Placeable[] = [];
    /** The selection box being drawn, if any. */
    private selectionBox: SelectionBox | null = null;
    /** Whether the selection box adds to the selection, because Ctrl or Cmd was held when the button went down. */
    private boxAdds = false;
    /** The node under the pointer, if any. It is the one the view highlights. */
    private hoveredNode: Node | null = null;

    /**
     * Starts controlling a view. Everything the controller was told before this is applied.
     *
     * @param view What to control
     * @param workspaceId The id of the workspace, to tell whether it is the one being shown
     * @throws If it is already controlling a view
     */
    attach(view: DiagramView, workspaceId: string): void {
        if (this.view) throw new Error('The diagram controller is already attached to a view.');
        this.view = view;
        this.workspaceId = workspaceId;

        // Only the pointer over this workspace counts.
        const pointer = this.pointerService.within(view.element);
        pointer.down$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ event }) => this.onMouseDown(event));
        pointer.move$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ event }) => this.onMouseMove(event));
        pointer.click$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ event }) => this.onMouseClick(event));
        pointer.drag$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ event }) => this.onMouseDrag(event));
        pointer.wheel$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ event }) => this.onWheel(event));
        pointer.enter$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.onPointerEnter());
        pointer.leave$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.setHoveredNode(null));
        // releasing ends the grab wherever the pointer is, even if the drag left the workspace. So does the browser
        // taking the pointer away.
        this.pointerService.up$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(event => this.onMouseUp(event));
        this.pointerService.cancel$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.onPointerCancel());

        // Every open workspace registers these, but only the one being shown handles them.
        const whileShown = { enabled: () => this.isActive(), destroyRef: this.destroyRef };
        this.keyboardService.on('Escape', () => this.onEscape(), whileShown);
        this.keyboardService.on('Delete', () => this.onDelete(), whileShown);

        this.ensureGhost();
    }

    /**
     * Tells the controller which palette component is waiting to be placed, or null when none is. While there is one,
     * a ghost of it follows the mouse in the workspace being shown, and each click places a component, so the same
     * one can be placed again and again. Going back to null ends the preview session, which selects the last component
     * placed during it.
     */
    setPaletteComponent(paletteComponent: PaletteComponent | null): void {
        const previous = this.paletteComponent?.type ?? null;
        const current = paletteComponent?.type ?? null;
        this.paletteComponent = paletteComponent;
        // The store hands over a new object for every update. The ghost only changes with the kind of component.
        if (previous === current) return;

        this.discardGhost();
        if (current) this.setHoveredNode(null);
        if (current && this.ensureGhost() && this.lastPointer) this.moveGhostTo(this.lastPointer);
        if (!current) this.selectLastPlaced();
    }

    /**
     * Selects the last component placed during the preview session that just ended, if any. Only the workspace being
     * shown does: there is one selection for all workspaces, and components may have been placed in several.
     */
    private selectLastPlaced() {
        const lastPlaced = this.lastPlaced;
        this.lastPlaced = null;
        if (lastPlaced && this.isActive()) this.select([lastPlaced]);
    }

    /**
     * Tells the controller which components that were already placed are selected. Any selected here that isn't one of them
     * goes back to its own layer: there is one selection, for all workspaces together.
     */
    setSelectedSelectables(selectedSelectables: readonly SelectedSelectable[]): void {
        this.selectedSelectables = selectedSelectables;
        const ids = new Set(selectedSelectables.filter(s => s.workspaceId === this.workspaceId).map(s => s.id));
        const stillSelected = this.selected.filter(placed => ids.has(placed.id));
        if (stillSelected.length === this.selected.length) return;
        this.selected = stillSelected;
        this.view!.setActive(stillSelected);
    }

    /**
     * Tells the controller which properties the store shows, or null when none are. When they are the properties of
     * this workspace's preview or selected component, the ghost or that component takes their values and is redrawn.
     */
    setSelectableProperties(selectableProperties: SelectableProperties | null): void {
        this.selectableProperties = selectableProperties;
        const ghost = this.ghost;
        const previewValues = this.previewValuesFor(ghost);
        if (ghost && previewValues && this.applyValues(ghost, previewValues) && this.view?.isPreviewing(ghost)) this.view.showPreview(ghost);

        // the store only holds properties for a selected component when it is the only one
        const [selected] = this.selected;
        const selectedValues = this.selectedValuesFor(selected);
        if (selectedValues && this.applyValues(selected, selectedValues)) {
            this.setHoveredNode(null);
            this.view!.setActive(this.selected);
        }
    }

    /**
     * Tells the controller about the settings of the workspace.
     *
     * The grid spacing scales the diagram: components still snap to GRID_SPACING in diagram units, and the render
     * service draws GRID_SPACING as the setting's size. A missing or invalid spacing leaves the scale as it is.
     *
     * The zoom settings say how scrolling zooms. A missing or invalid one leaves that one as it is.
     */
    setWorkspaceSettings(settings: WorkspaceSettingsState | null): void {
        this.zoomSettings = usableZoomSettings(settings?.zoomSettings, this.zoomSettings);

        const spacing = settings?.gridSettings?.gridSpacing;
        if (!spacing || !Number.isFinite(spacing) || spacing <= 0) return;
        this.renderService.setGridScale(spacing / GRID_SPACING);
    }

    /**
     * Esc clears the selection: a pending ghost disappears, the palette is un-highlighted and placed components are
     * deselected. Canceling a ghost ends the preview session, so the last component placed during it is selected then.
     * While a selection box is being drawn, Esc only cancels the box, which puts back the selection from before the press
     * it started with. While components are being moved, it only puts them back where they were. The keyboard service
     * already leaves out typing in a field and keys something else handled.
     *
     * @returns True if there was a box, a move or a selection to clear. Otherwise Esc is left for whatever else wants it.
     */
    private onEscape(): boolean {
        if (this.selectionBox) {
            this.cancelSelectionBox();
            return true;
        }
        if (this.move) {
            this.cancelMove();
            return true;
        }
        if (!this.paletteComponent && this.selectedSelectables.length === 0) return false;
        this.press = null; // or a drag from this press would bring back what is deselected here
        this.selectionCleared$.next();
        return true;
    }

    /**
     * Delete deletes the components selected in this workspace, and reports that nothing is selected anymore. It does
     * nothing from pressing a mouse button on the diagram to releasing it, so never in the middle of a click or a drag.
     *
     * @returns True if there was something to delete. Otherwise Delete is left for whatever else wants it.
     */
    private onDelete(): boolean {
        if (this.buttonHeld || this.selected.length === 0) return false;
        // before reporting it, so the deleted ones aren't put back on their own layers when the store deselects them
        this.selected = [];
        this.setHoveredNode(null); // it may be a node of a deleted one
        this.view!.deleteActive();
        this.selectionCleared$.next();
        return true;
    }

    /** Whether this workspace is the one currently shown. Every open workspace is listening to the mouse. */
    private isActive(): boolean {
        return this.view !== null && this.renderService.activeId === this.workspaceId;
    }

    /**
     * Makes the ghost for the selected palette component, if there should be one: a component is waiting to be placed
     * and this is the workspace being shown. A workspace that isn't being shown has no ghost, so one is made on the
     * first mouse move after the user switches to it.
     *
     * @returns The ghost, or null if there shouldn't be one
     */
    private ensureGhost(): Placeable | null {
        const type = this.paletteComponent?.type;
        if (!this.ghost && type && this.isActive()) {
            // The position is set from the pointer, as soon as there is one. It is shown then.
            this.ghost = createPlaceable(type, { x: 0, y: 0 });
            this.ghost.isGhost = true;
            // The next ghost after a placement keeps the values edited for the last one. A new kind starts from its defaults.
            const values = this.previewValuesFor(this.ghost);
            if (values) {
                this.applyValues(this.ghost, values);
            } else {
                this.propertiesLoaded$.next({
                    target: { kind: 'preview', workspaceId: this.workspaceId, type },
                    values: this.ghost.properties.serialize(),
                });
            }
        }
        return this.ghost;
    }

    /** The values the store holds for a preview of this kind of component in this workspace, if it holds any. */
    private previewValuesFor(ghost: Placeable | null): SerializedPropertyRecord | null {
        const target = this.selectableProperties?.target;
        if (!ghost || target?.kind !== 'preview' || target.workspaceId !== this.workspaceId || target.type !== ghost.type) return null;
        return this.selectableProperties!.values;
    }

    /** The values the store holds for the component selected in this workspace, if it holds any. */
    private selectedValuesFor(selected: Placeable | undefined): SerializedPropertyRecord | null {
        const target = this.selectableProperties?.target;
        if (!selected || target?.kind !== 'selected' || target.workspaceId !== this.workspaceId || target.id !== selected.id) return null;
        return this.selectableProperties!.values;
    }

    /**
     * Gives the selectable the values that differ from its own. Readonly properties and values the field doesn't
     * accept are left alone: the store only lets valid edits through, so they can only be stale.
     *
     * @returns Whether anything changed
     */
    private applyValues(selectable: Placeable, values: SerializedPropertyRecord): boolean {
        let changed = false;
        for (const field of ORDERED_PROPERTY_FIELDS) {
            const serialized = values[field];
            const property = selectable.properties.get(field);
            if (!serialized || !property || property.isReadonly) continue;
            const value = fromSerializedValue(field, serialized.value);
            if (value === null || value === property.value || !validatePropertyValue(field, value)) continue;
            selectable.updateProperty(field, value);
            changed = true;
        }
        return changed;
    }

    /** Removes the ghost, if there is one, because nothing is waiting to be placed anymore. */
    private discardGhost() {
        const ghost = this.ghost;
        this.ghost = null;
        if (ghost) this.view?.hidePreview(ghost);
    }

    /**
     * A button went down on the workspace. A pan button starts a pan: from here to its release, dragging moves the
     * diagram and moving the mouse doesn't move the ghost. Other buttons leave the ghost following the mouse. The left button
     * selects what is under the pointer when nothing is waiting to be placed, and dragging it from there moves what is
     * selected or draws a selection box.
     *
     * Only the first button of a press counts: the browser reports further buttons pressed while one is held as moves,
     * not as new presses.
     */
    private onMouseDown(event: MouseEvent) {
        this.buttonHeld = true;
        this.setHoveredNode(null);
        this.panPressed = PAN_BUTTONS.includes(event.button);
        this.press = null;
        if (event.button !== MouseButton.Left || this.paletteComponent || !this.isActive()) return;

        this.press = { x: event.clientX, y: event.clientY };
        // Ctrl+click is a right click on a Mac, so Cmd does the same
        this.boxAdds = event.ctrlKey || event.metaKey;
        this.selectAt(this.press, this.boxAdds);
    }

    /**
     * The ghost follows the pointer, snapped to the grid, unless a pan button is held on the workspace. Following the
     * mouse then would move the ghost over the diagram before a drag starts moving the diagram with the mouse, leaving
     * it a grid cell off the pointer. It stays where it is on the diagram instead, so a pan carries it along and it is
     * still under the pointer on release.
     */
    private onMouseMove(event: MouseEvent) {
        if (!this.isActive()) return;
        this.lastPointer = { x: event.clientX, y: event.clientY };
        this.hover(event);
        if (this.panPressed) return;
        if (this.ensureGhost()) this.moveGhostTo(this.lastPointer);
    }

    /** Highlights the node under the pointer, if any. None is while a button is held or a component is being placed. */
    private hover(event: MouseEvent) {
        const point = event.buttons === 0 && !this.paletteComponent
            ? this.view!.clientToDiagram({ x: event.clientX, y: event.clientY })
            : null;
        this.setHoveredNode(point && this.view!.nodeAt(point));
    }

    /** Moves the highlight to a node, or removes it. The view only has something to redraw when the node changes. */
    private setHoveredNode(node: Node | null) {
        if (node === this.hoveredNode) return;
        this.hoveredNode = node;
        if (node) this.view!.showNodeHighlight(node);
        else this.view!.hideNodeHighlight();
    }

    /** A left click places the previewed component, or finishes selecting what was pressed: see selectAt. */
    private onMouseClick(event: MouseEvent) {
        if (event.button !== MouseButton.Left || !this.isActive()) return;
        if (this.ensureGhost()) this.placeGhostAt({ x: event.clientX, y: event.clientY });
        else if (this.press && this.clickSelection) this.select(this.clickSelection);
    }

    /**
     * Places the previewed component where it is previewed: it becomes a regular component of the diagram. The palette
     * component stays selected, so a new ghost takes its place.
     * @param pointer Pointer position in client coordinates
     */
    private placeGhostAt(pointer: Point) {
        // a click without a preceding move (touch, for example) still needs to land where it was clicked
        this.moveGhostTo(pointer);

        const placed = this.ghost!;
        this.ghost = null;
        placed.isGhost = false;
        this.view!.hidePreview(placed);
        this.view!.place(placed);
        this.lastPlaced = placed;

        if (this.ensureGhost()) this.moveGhostTo(pointer);
    }

    /**
     * Changes the selection for a press on the diagram.
     *
     * A regular press selects only the placed component or decoration under the pointer, or clears the selection, in this
     * workspace or another, when there is none. With toggle, it adds what is under the pointer to the ones selected in
     * this workspace, and changes nothing when there is none.
     *
     * A node is above its component, so pressing on one doesn't select the component: it is like pressing where there is
     * none, except that dragging from a node does nothing.
     *
     * Pressing on a component that is already selected changes nothing yet, so that everything selected can be dragged. If the
     * press turns out to be a click, only that one stays selected, or with toggle it is taken out.
     * @param pointer Pointer position in client coordinates
     * @param toggle Whether Ctrl or Cmd was held
     */
    private selectAt(pointer: Point, toggle: boolean) {
        this.selectedBeforePress = this.selected;
        this.pressed = null;
        this.clickSelection = null;
        const point = this.view!.clientToDiagram(pointer);
        if (!point) return;
        const pressed = this.view!.selectableAt(point);
        // a drag from a node will draw a wire, once there are wires: until then it does nothing
        if (pressed instanceof Node) this.press = null;
        if (!isPlaceable(pressed)) {
            if (!toggle && this.selectedSelectables.length > 0) this.selectionCleared$.next();
            return;
        }

        this.pressed = pressed;
        if (!this.selected.includes(pressed)) {
            this.select(toggle ? [...this.selected, pressed] : [pressed]);
        } else if (toggle) {
            this.clickSelection = this.selected.filter(placed => placed !== pressed);
        } else if (this.selected.length > 1) {
            this.clickSelection = [pressed];
        }
    }

    /** Makes these the selected components, which moves them to the active layer, and reports it. */
    private select(selected: Placeable[]) {
        this.selected = selected;
        this.view!.setActive(selected);
        this.selectionChanged$.next({
            selectables: selected.map(({ id, type }) => ({ workspaceId: this.workspaceId, id, type })),
            properties: selected.length === 1 ? selected[0].properties.serialize() : undefined,
        });
    }

    /** Dragging with a pan button (right or middle) pans the diagram. A left drag moves components or draws a selection box. */
    private onMouseDrag(event: MouseEvent) {
        if (!this.isActive()) return;
        if (this.panPressed) this.pan(event);
        else this.dragFromPress(event);
    }

    /**
     * Moves the selected components if the left button went down on one, or draws a selection box from there if not. It
     * starts once the pointer has moved too far for a click, and the press can't start another drag after that, even if
     * this one is canceled.
     */
    private dragFromPress(event: MouseEvent) {
        // releasing the left button while another one is held is reported as a move, not as a release
        if (!(event.buttons & HeldButton.Left)) {
            this.press = null;
            this.endLeftDrag();
            return;
        }
        const pointer = { x: event.clientX, y: event.clientY };
        const press = this.press;
        if (press && Math.hypot(pointer.x - press.x, pointer.y - press.y) > DEFAULT_CLICK_TOLERANCE) {
            const start = this.view!.clientToDiagram(press);
            if (!start) return;
            this.press = null;
            if (this.pressed) {
                this.move = { start, from: this.selected.map(placed => ({ placed, position: placed.position })), by: { x: 0, y: 0 } };
                this.view!.setCursor('move');
            } else {
                this.selectionBox = new SelectionBox(start, start);
            }
        }
        this.continueLeftDrag(pointer);
    }

    /** Brings the move or the selection box in progress, if any, to the pointer (client coordinates). */
    private continueLeftDrag(pointer: Point) {
        this.moveSelectedTo(pointer);
        this.moveSelectionBoxTo(pointer);
    }

    /** Ends the move or the selection box in progress, if any. What was moved or selected stays that way. */
    private endLeftDrag() {
        this.endMove();
        this.discardSelectionBox();
    }

    /**
     * Moves the components being dragged as far as the pointer has moved, in whole grid cells: they were placed on grid
     * points, so they stay on them.
     * @param pointer Pointer position in client coordinates
     */
    private moveSelectedTo(pointer: Point) {
        const move = this.move;
        const at = move && this.view!.clientToDiagram(pointer);
        if (!at) return;
        const by = snapToGrid({ x: at.x - move.start.x, y: at.y - move.start.y });
        if (by.x === move.by.x && by.y === move.by.y) return;
        move.by = by;
        for (const { placed, position } of move.from) placed.position = { x: position.x + by.x, y: position.y + by.y };
        this.view!.setActive(this.selected);
    }

    /** Puts the components being dragged back where they were, if any are. They stay selected. */
    private cancelMove() {
        if (!this.move) return;
        for (const { placed, position } of this.move.from) placed.position = position;
        this.endMove();
        this.view!.setActive(this.selected);
    }

    private endMove() {
        if (!this.move) return;
        this.move = null;
        this.view!.setCursor('default');
    }

    /**
     * Moves the corner of the selection box that follows the mouse, if a box is being drawn, and selects what is fully
     * inside it now. A box that adds to the selection keeps what was selected before it too.
     * @param pointer Pointer position in client coordinates
     */
    private moveSelectionBoxTo(pointer: Point) {
        const box = this.selectionBox;
        const end = box && this.view!.clientToDiagram(pointer);
        if (!end) return;
        box.end = end;
        this.view!.showSelectionBox(box);

        const kept = this.boxAdds ? this.selectedBeforePress : [];
        this.selectForBox([...kept, ...this.view!.selectablesInside(box.bounds).filter(isPlaceable)]);
    }

    /** Makes these the selected components, if they aren't already. The ones that stay selected keep their order. */
    private selectForBox(placed: Placeable[]) {
        const wanted = new Set(placed);
        const staying = this.selected.filter(p => wanted.has(p));
        const arriving = [...wanted].filter(p => !this.selected.includes(p));
        if (arriving.length === 0 && staying.length === this.selected.length) return;
        this.select([...staying, ...arriving]);
    }

    /** Removes the selection box, if one is being drawn, and puts back the selection from before the press it started with. */
    private cancelSelectionBox() {
        if (!this.selectionBox) return;
        this.discardSelectionBox();
        this.selectForBox(this.selectedBeforePress);
    }

    /** Removes the selection box, if one is being drawn. What it selected stays selected. */
    private discardSelectionBox() {
        const box = this.selectionBox;
        this.selectionBox = null;
        if (box) this.view!.hideSelectionBox(box);
    }

    private pan(event: MouseEvent) {
        const element = this.view!.element;
        this.renderService.panActiveDiagram(event.movementX, event.movementY, element.clientWidth, element.clientHeight);
        if (this.panning) return;
        // eventually link mouse mode to a cursor style using the store
        this.panning = true;
        this.view!.setCursor('grabbing');
    }

    private endPan() {
        this.panPressed = false;
        if (!this.panning) return;
        this.panning = false;
        this.view?.setCursor('default');
    }

    /** Takes the keyboard focus from non-editable targets when the pointer comes over the diagram. */
    private onPointerEnter() {
        if (!this.isActive()) return;
        if (isEditableTarget(document.activeElement)) return;
        this.view?.focus();
    }

    /**
     * Scrolling over the diagram zooms it around the pointer: the point under the pointer stays under it. It never
     * scrolls the page, even at the zoom limits. Scrolling anywhere else isn't seen here, so it scrolls as usual.
     *
     * The ghost stays where it is on the screen too, snapped to the grid at the new zoom. A selection box being drawn
     * keeps its start on the diagram and its other corner under the pointer.
     */
    private onWheel(event: WheelEvent) {
        event.preventDefault();
        if (!this.isActive()) return;
        const view = this.view!;
        const transform = this.renderService.activeViewTransform;
        const pointer = { x: event.clientX, y: event.clientY };
        const at = view.clientToCanvas(pointer);
        if (!transform || !at) return;

        const zoom = zoomAfterScroll(transform.zoom, event, this.zoomSettings, view.element.clientHeight);
        this.renderService.zoomActiveDiagram(zoom, at);

        this.lastPointer = pointer;
        if (this.ghost) this.moveGhostTo(pointer);
        this.continueLeftDrag(pointer);
        this.hover(event);
    }

    /** The browser took the pointer away: like a release, but a selection box or a move is canceled. */
    private onPointerCancel() {
        this.cancelSelectionBox();
        this.cancelMove();
        this.buttonHeld = false;
        this.endPan();
    }

    /**
     * Lets the ghost follow the mouse again, and ends a selection box, a move or a pan. A node that is under the pointer
     * now is highlighted without waiting for the mouse to move, if it was released over the workspace.
     */
    private onMouseUp(event: MouseEvent) {
        this.endLeftDrag();
        this.buttonHeld = false;
        this.endPan();
        if (this.isActive() && event.composedPath().includes(this.view!.element)) this.hover(event);
    }

    /**
     * Moves the ghost so that the pointer is at the middle of its bounding box, snapped to the grid.
     * The ghost is shown the first time it is positioned.
     * @param pointer Pointer position in client coordinates
     */
    private moveGhostTo(pointer: Point) {
        const ghost = this.ghost;
        const view = this.view;
        const cursor = view?.clientToDiagram(pointer);
        if (!ghost || !view || !cursor) return;

        const box = ghost.getBoundingBox();
        // the box can start above or left of the ghost's position, when the ghost draws there
        const position = snapToGrid({
            x: cursor.x - box.left - box.width / 2,
            y: cursor.y - box.top - box.height / 2
        });

        if (view.isPreviewing(ghost) && position.x === ghost.position.x && position.y === ghost.position.y) return;
        ghost.position = position;
        view.showPreview(ghost);
    }
}
