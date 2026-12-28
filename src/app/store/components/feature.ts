import { createFeature, createReducer, createSelector, on } from "@ngrx/store";
import type { PaletteComponentsState } from "./state";
import { PaletteComponentCategories } from "./state";
import * as actions from './actions';
import { closeWorkspace } from '../workspace/actions';
import * as functions from './reducer-functions';
import { ComponentType } from "../../models/components/Component";
import { toOrderedList } from "../../models/Property";

export const initialComponentsState: PaletteComponentsState = {
    paletteComponents: {
        [PaletteComponentCategories.gates]: [
            { type: ComponentType.AndGate, selected: false },
            { type: ComponentType.OrGate, selected: false },
            { type: ComponentType.XorGate, selected: false },
            { type: ComponentType.NotGate, selected: false },
            { type: ComponentType.Buffer, selected: false },
            { type: ComponentType.NandGate, selected: false },
            { type: ComponentType.NorGate, selected: false },
            { type: ComponentType.XnorGate, selected: false }
        ],
        [PaletteComponentCategories.io]: [
            { type: ComponentType.Input, selected: false },
            { type: ComponentType.Output, selected: false },
            { type: ComponentType.SevenSeg, selected: false },
            { type: ComponentType.Clock, selected: false }
        ],
        [PaletteComponentCategories.decorations]: [
            { type: ComponentType.Text, selected: false }
        ]
    },
    selectedPaletteComponent: null,
    selectedSelectables: [],
    selectableProperties: null
};

export const componentsReducer = createReducer(
    initialComponentsState,

    on(
        actions.setPaletteComponents,
        (state, { paletteComponents }): PaletteComponentsState =>
            functions.setSelectedPaletteComponentList(state, paletteComponents)
    ),
    on(
        actions.selectPaletteComponent,
        (state, { paletteComponent }): PaletteComponentsState =>
            functions.setSelectedPaletteComponent(state, paletteComponent)
    ),
    on(
        actions.selectSelectables,
        (state, { selectables, properties }): PaletteComponentsState =>
            functions.setSelectedSelectables(state, selectables, properties)
    ),
    on(
        actions.clearSelectedPaletteComponent,
        (state): PaletteComponentsState =>
            functions.clearSelectedPaletteComponent(state)
    ),
    on(
        actions.clearSelection,
        (state): PaletteComponentsState =>
            functions.clearSelection(state)
    ),
    on(
        actions.loadSelectableProperties,
        (state, { properties }): PaletteComponentsState =>
            functions.setSelectableProperties(state, properties)
    ),
    on(
        actions.updateSelectableProperty,
        (state, { field, value }): PaletteComponentsState =>
            functions.updateSelectableProperty(state, field, value)
    ),
    on(
        closeWorkspace,
        (state, { workspaceId }): PaletteComponentsState =>
            functions.clearSelectionIn(state, workspaceId)
    ),
);

export const componentsFeature = createFeature({
    name: 'componentsFeature',
    reducer: componentsReducer,
    extraSelectors: ({ selectSelectableProperties, selectSelectedSelectables }) => ({
        /**
         * The shown properties as a list, always in the order PROPERTY_DEFINITIONS declares them in. Empty when nothing
         * is shown.
         */
        selectOrderedSelectableProperties: createSelector(
            selectSelectableProperties,
            properties => properties ? toOrderedList(properties.values) : []
        ),

        selectSelectableType: createSelector(
            selectSelectableProperties,
            properties => properties?.target.type ?? null
        ),

        /**
         * The number of selected selectables
         */
        selectSelectedCount: createSelector(
            selectSelectedSelectables,
            selectables => selectables.length
        ),


    }),
});

export const {
    name,
    reducer,
    selectPaletteComponents,
    selectSelectedPaletteComponent,
    selectSelectedSelectables,
    selectSelectableProperties,
    selectOrderedSelectableProperties,
    selectSelectableType,
    selectSelectedCount
} = componentsFeature