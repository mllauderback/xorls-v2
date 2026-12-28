import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckboxModule } from 'primeng/checkbox';
import { DividerModule } from 'primeng/divider';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { ScrollPanelModule } from 'primeng/scrollpanel';
import { SelectModule } from 'primeng/select';
import { fitsSignalField, fitTypedValue, formatSignalValue, fromSerializedValue, IOFormat, maxSignalValue, signalPrefix, type PropertyField, type PropertyListItem, type SerializedPropertyValue } from '../../../models/Property';

const SIGNAL_FORMAT_FIELDS: Partial<Record<PropertyField, PropertyField>> = {
    'Output Value': 'Output Format',
    'Input Value': 'Input Format',
};
/** An edit made in the panel, with the value in the form the store holds (a bigint as its decimal string). */
export interface PropertyChange {
    field: PropertyField;
    value: SerializedPropertyValue;
}

/**
 * Lists the properties of the previewed or selected component, each with an editor that fits its kind: a checkbox
 * for a boolean, a text field for a string, a number field with buttons for a number or a bigint, and a dropdown for
 * one of a list of options. Readonly properties are shown disabled.
 *
 * It keeps no values of its own: an edit goes out as propertyChange, and the new value comes back in through
 * properties. A text field reports its value as it is typed in, so the diagram shows the text being typed.
 */
@Component({
    selector: 'app-selectable-properties-presenter',
    // fill the panel, so a dropdown near the last property has room to open instead of being cut off
    host: { class: 'block w-full h-full' },
    imports: [
        FormsModule,
        CheckboxModule,
        DividerModule,
        InputNumberModule,
        InputTextModule,
        ScrollPanelModule,
        SelectModule
    ],
    templateUrl: './selectable-properties.presenter.component.html',
    styleUrl: './selectable-properties.presenter.component.scss'
})
export class SelectablePropertiesPresenterComponent {
    /** The kind of component the properties belong to, or null when nothing is previewed or selected, or several are. */
    @Input() type: string | null = null;
    /** The properties to list, in the order to list them in. */
    @Input() properties: PropertyListItem[] = [];
    /** How many placed components are selected, to show instead of properties when it is more than one. */
    @Input() selectedCount = 0;

    @Output() propertyChange = new EventEmitter<PropertyChange>();

    /** The signal value field being typed in, and the text it shows, until it loses focus. */
    private typing: { field: PropertyField, text: string } | null = null;

    /** The id of a property's editor, for its label: the field in lower case with dashes, e.g. property-number-of-inputs. */
    protected inputId(field: PropertyField): string {
        return `property-${field.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    }

    protected min(property: PropertyListItem): number | undefined {
        return property.definition.kind === 'integer' ? property.definition.min : undefined;
    }

    protected max(property: PropertyListItem): number | undefined {
        return property.definition.kind === 'integer' ? property.definition.max : undefined;
    }

    private signalFormat(property: PropertyListItem): IOFormat {
        const formatField = SIGNAL_FORMAT_FIELDS[property.field];
        const format = this.properties.find(p => p.field === formatField)?.value;
        return Object.values(IOFormat).includes(format as IOFormat) ? format as IOFormat : IOFormat.decimal;
    }

    private signalMax(): bigint | null {
        const busWidth = this.properties.find(p => p.field === 'Bus Width')?.value;
        return typeof busWidth === 'number' ? maxSignalValue(busWidth) : null;
    }

    /**
     * A signal value as its field shows it: with the prefix of its format, which changes when the format does, and
     * padded to the Bus Width. While the field is typed in, it shows what was typed instead, as onSignalInput kept it,
     * so storing the value doesn't pad or redraw the field under the caret.
     */
    protected signalText(property: PropertyListItem): string {
        if (this.typing?.field === property.field) return this.typing.text;
        const value = fromSerializedValue(property.field, property.value);
        return typeof value === 'bigint' ? formatSignalValue(value, this.signalFormat(property), this.signalMax()) : String(property.value);
    }

    /**
     * Keeps the field to its format's prefix and the digits the format has, dropping anything else typed, and reports
     * the value. An edit that would leave more digits than the Bus Width takes, or a value it has no room for, is
     * ignored: the field goes back to what it was, with the caret where it was.
     */
    protected onSignalInput(property: PropertyListItem, input: HTMLInputElement) {
        const format = this.signalFormat(property);
        const prefix = signalPrefix(format);
        const before = this.typing?.field === property.field ? this.typing.text : this.signalText(property);
        const caretAt = input.selectionStart ?? input.value.length;
        const fit = fitTypedValue(input.value, format);
        if (fit && !fitsSignalField(fit, format, this.signalMax())) {
            const caret = Math.max(0, caretAt - (input.value.length - before.length));
            input.value = before;
            input.setSelectionRange(caret, caret);
            return;
        }
        const text = fit?.text ?? prefix;
        if (text !== input.value) {
            const typedAfterCaret = input.value.slice(caretAt);
            const keptAfterCaret = (fitTypedValue(typedAfterCaret, format)?.text.length ?? prefix.length) - prefix.length;
            const caret = Math.max(prefix.length, text.length - keptAfterCaret);
            input.value = text;
            input.setSelectionRange(caret, caret);
        }
        this.typing = { field: property.field, text };
        if (!fit) return;
        // the store holds the value, and blur shows what it holds: without this, blur puts back the old value
        this.emit(property, fit.value.toString());
    }

    /** Shows the value the field holds, padded to the Bus Width, now that it isn't typed in. */
    protected onSignalBlur(property: PropertyListItem, input: HTMLInputElement) {
        this.typing = null;
        input.value = this.signalText(property);
    }

    protected options(property: PropertyListItem): string[] {
        return property.definition.kind === 'enum' ? property.definition.options : [];
    }

    /** A number field holds a bigint as a number, so the buttons can step it. */
    protected numberValue(property: PropertyListItem): number | null {
        const value = Number(property.value);
        return Number.isFinite(value) ? value : null;
    }

    /** A number field, for a number or a bigint, changed. A cleared field changes nothing. */
    protected onNumberChange(property: PropertyListItem, value: number | null) {
        if (value === null || !Number.isFinite(value)) return;
        this.emit(property, value);
    }

    /** A text field was typed in, pasted into or cleared. */
    protected onTextInput(property: PropertyListItem, value: string) {
        this.emit(property, value);
    }

    protected onValueChange(property: PropertyListItem, value: SerializedPropertyValue) {
        this.emit(property, value);
    }

    /**
     * Only edits to editable properties go out. An edit back to the value shown goes out too: keys typed quickly can
     * come in before the panel shows the last one's value, so property.value can be old. The store ignores a value
     * it already has.
     */
    private emit(property: PropertyListItem, value: SerializedPropertyValue) {
        if (property.readonly) return;
        this.propertyChange.emit({ field: property.field, value });
    }
}
