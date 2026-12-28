import { createAction, props } from "@ngrx/store";
import type { MouseMode } from "./state";
import type { Point } from "../../models/Point";

export const updateMouseMode = createAction('Update mouse mode', props<{ mode: MouseMode }>());
/** A workspace is being closed. Dispatched before it is taken off the page. A component selected in it is deselected. */
export const closeWorkspace = createAction('Close workspace', props<{ workspaceId: string }>());
export const updateMousePosition = createAction('Update mouse position', props<{ position: Point }>());