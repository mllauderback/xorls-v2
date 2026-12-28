import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { By } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { CheckboxModule } from 'primeng/checkbox';
import { DividerModule } from 'primeng/divider';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { describe, beforeEach, it, expect } from 'vitest';

import type { PropertyChange } from './selectable-properties.presenter.component';
import { SelectablePropertiesPresenterComponent } from './selectable-properties.presenter.component';
import { ComponentType } from '../../../models/components/Component';
import { AndGate } from '../../../models/components/gates';
import { Clock, Input, Output, SevenSegmentDisplay } from '../../../models/components/io';
import { PROPERTY_DEFINITIONS, toOrderedList } from '../../../models/Property';
import type { PropertyField, PropertyListItem, SerializedPropertyValue } from '../../../models/Property';

/** PrimeNG's scroll panel measures its content to size its scroll bars, which the test DOM can't do (calc(NaN%)). */
// eslint-disable-next-line @angular-eslint/component-selector -- it has to match the selector of the component it replaces
@Component({ selector: 'p-scrollpanel', template: '<ng-content />' })
class StubScrollPanelComponent { }

describe('SelectablePropertiesComponent', () => {
    let component: SelectablePropertiesPresenterComponent;
    let fixture: ComponentFixture<SelectablePropertiesPresenterComponent>;
    let changes: PropertyChange[];

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [SelectablePropertiesPresenterComponent]
        })
            .overrideComponent(SelectablePropertiesPresenterComponent, {
                set: { imports: [FormsModule, CheckboxModule, DividerModule, InputNumberModule, InputTextModule, SelectModule, StubScrollPanelComponent] }
            })
            .compileComponents();

        fixture = TestBed.createComponent(SelectablePropertiesPresenterComponent);
        component = fixture.componentInstance;
        changes = [];
        component.propertyChange.subscribe(change => changes.push(change));
        fixture.detectChanges();
    });

    function show(type: string | null, properties: PropertyListItem[]) {
        fixture.componentRef.setInput('type', type);
        fixture.componentRef.setInput('properties', properties);
        fixture.detectChanges();
    }
    function row(id: string) {
        return fixture.debugElement.query(By.css(`[data-testid="${id}"]`));
    }
    const label: PropertyListItem = { field: 'Label', value: 'clk', readonly: false, definition: PROPERTY_DEFINITIONS['Label'] };

    /** An Input's properties, with some values changed. */
    function inputProperties(values: Partial<Record<PropertyField, SerializedPropertyValue>> = {}): PropertyListItem[] {
        return toOrderedList(new Input({ x: 0, y: 0 }).properties.serialize())
            .map(p => Object.hasOwn(values, p.field) ? { ...p, value: values[p.field]! } : p);
    }

    it('should say nothing is selected when no properties are shown', () => {
        show(null, []);

        expect(fixture.nativeElement.textContent).toContain('Nothing is selected.');
    });

    it('should say how many components are selected when it is more than one', () => {
        fixture.componentRef.setInput('selectedCount', 3);
        fixture.detectChanges();

        expect(fixture.nativeElement.textContent.trim()).toBe('3 components selected.');
    });

    it('should show the kind of component the properties belong to', () => {
        show(ComponentType.AndGate, []);

        expect(fixture.nativeElement.textContent).toContain('AndGate Properties');
        expect(fixture.nativeElement.textContent).not.toContain('Nothing is selected.');
    });

    it('should list the properties in the order it is given them, each with its label', () => {
        show(ComponentType.Input, toOrderedList(new Input({ x: 0, y: 0 }).properties.serialize()));

        const labels = fixture.debugElement.queryAll(By.css('.property label')).map(l => l.nativeElement.textContent.trim());
        expect(labels).toEqual(['Orientation', 'Output Value', 'Output Format', 'Bus Width', 'Label']);
    });

    it('should list the properties of an Output, a seven-segment display and a clock', () => {
        show(ComponentType.Output, toOrderedList(new Output({ x: 0, y: 0 }).properties.serialize()));
        let labels = fixture.debugElement.queryAll(By.css('.property label')).map(l => l.nativeElement.textContent.trim());
        expect(labels).toEqual(['Orientation', 'Input Value', 'Input Format', 'Bus Width', 'Label']);

        show(ComponentType.SevenSeg, toOrderedList(new SevenSegmentDisplay({ x: 0, y: 0 }).properties.serialize()));
        labels = fixture.debugElement.queryAll(By.css('.property label')).map(l => l.nativeElement.textContent.trim());
        expect(labels).toEqual(['Digits', 'Enable', 'Orientation', 'Input Value', 'Input Format', 'Bus Width', 'Label']);

        show(ComponentType.Clock, toOrderedList(new Clock({ x: 0, y: 0 }).properties.serialize()));
        labels = fixture.debugElement.queryAll(By.css('.property label')).map(l => l.nativeElement.textContent.trim());
        expect(labels).toEqual(['Clock Speed', 'Orientation', 'Bus Width', 'Label']);
    });

    it('should pick the editor that fits each kind of property', () => {
        show(ComponentType.Input, [
            ...toOrderedList(new Input({ x: 0, y: 0 }).properties.serialize()),
            { field: 'Number of Inputs', value: true, readonly: false, definition: { kind: 'boolean' } },
        ]);

        expect(row('property-orientation').query(By.css('p-select'))).toBeTruthy();
        expect(row('property-output-value').query(By.css('input[pInputText]'))).toBeTruthy();
        expect(row('property-bus-width').query(By.css('p-inputnumber'))).toBeTruthy();
        expect(row('property-label').query(By.css('input[pInputText]'))).toBeTruthy();
        expect(row('property-number-of-inputs').query(By.css('p-checkbox'))).toBeTruthy();
    });

    it('should show the buttons of a number field and its range', () => {
        show(ComponentType.AndGate, toOrderedList(new AndGate({ x: 0, y: 0 }, 2).properties.serialize()));

        const field = row('property-number-of-inputs').query(By.css('p-inputnumber'));
        expect(field.queryAll(By.css('button')).length).toBe(2);
        expect(field.query(By.css('input')).nativeElement.getAttribute('aria-valuemin')).toBe('2');
        expect(field.query(By.css('input')).nativeElement.getAttribute('aria-valuemax')).toBe('32');
    });

    it('should disable the editor of a readonly property', async () => {
        show(ComponentType.AndGate, toOrderedList(new AndGate({ x: 0, y: 0 }, 2).properties.serialize()));
        await fixture.whenStable();
        fixture.detectChanges();

        expect(row('property-output-value').query(By.css('input')).nativeElement.disabled).toBe(true);
        expect(row('property-number-of-inputs').query(By.css('input')).nativeElement.disabled).toBe(false);
    });

    describe('edits', () => {
        it('should report a text field each time it is typed in, and when it is cleared', () => {
            show(ComponentType.Input, [label]);
            const input: HTMLInputElement = row('property-label').query(By.css('input')).nativeElement;

            for (const typed of ['r', 're', '']) {
                input.value = typed;
                input.dispatchEvent(new Event('input'));
            }

            expect(changes).toEqual([{ field: 'Label', value: 'r' }, { field: 'Label', value: 're' }, { field: 'Label', value: '' }]);
        });

        it('should not report a text field again when it loses focus or Enter is pressed', () => {
            show(ComponentType.Input, [label]);
            const input: HTMLInputElement = row('property-label').query(By.css('input')).nativeElement;

            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            input.dispatchEvent(new Event('blur'));

            expect(changes).toEqual([]);
        });

        it('should report a number as a number', () => {
            show(ComponentType.AndGate, toOrderedList(new AndGate({ x: 0, y: 0 }, 2).properties.serialize()));

            row('property-number-of-inputs').query(By.css('p-inputnumber')).triggerEventHandler('ngModelChange', 3);

            expect(changes).toEqual([{ field: 'Number of Inputs', value: 3 }]);
        });

        it('should report a bigint as its decimal string', () => {
            const properties = toOrderedList(new Input({ x: 0, y: 0 }).properties.serialize());
            show(ComponentType.Input, properties.map(p => p.field === 'Bus Width' ? { ...p, value: 8 } : p));
            const input = row('property-output-value').query(By.css('input')).nativeElement as HTMLInputElement;

            input.value = '11111111';
            input.dispatchEvent(new Event('input'));

            expect(changes).toEqual([{ field: 'Output Value', value: '255' }]);
        });

        describe('signal value field', () => {
            function valueInput(): HTMLInputElement {
                return row('property-output-value').query(By.css('input')).nativeElement;
            }
            function type(text: string) {
                const input = valueInput();
                input.value = text;
                input.dispatchEvent(new Event('input'));
            }

            it.each([
                ['Binary', '0b11001000'],
                ['Octal', '0o310'],
                ['Decimal', '200'],
                ['Hex', '0xC8'],
            ])('should show the value in the %s format, with its prefix', (format, text) => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 8, 'Output Value': '200', 'Output Format': format }));

                expect(valueInput().value).toBe(text);
            });

            it('should read what is typed in the format', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 8, 'Output Format': 'Hex' }));

                type('c8');

                expect(valueInput().value).toBe('0xC8');
                expect(changes).toEqual([{ field: 'Output Value', value: '200' }]);
            });

            it('should ignore a value the bus width has no room for, in as many digits as it takes', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 2, 'Output Format': 'Octal' }));

                // 9 isn't an octal digit, so it is dropped, and 7 is more than 2 bits have room for: see fitsSignalField
                type('0o97');

                expect(valueInput().value).toBe('0o0');
                expect(changes).toEqual([]);
            });

            it('should leave out what the format doesn\'t have, and keep the caret after what was typed', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 8, 'Output Format': 'Binary' }));
                const input = valueInput();

                input.value = '0b1021';
                input.setSelectionRange(5, 5);
                input.dispatchEvent(new Event('input'));

                expect(input.value).toBe('0b101');
                expect(input.selectionStart).toBe(4);
                expect(changes).toEqual([{ field: 'Output Value', value: '5' }]);
            });

            it('should keep the prefix when every digit is deleted, and report nothing', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 8, 'Output Value': '5', 'Output Format': 'Hex' }));

                type('');

                expect(valueInput().value).toBe('0x');
                expect(changes).toEqual([]);
            });

            it('should change the prefix when the format changes', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 8, 'Output Value': '200', 'Output Format': 'Hex' }));
                expect(valueInput().value).toBe('0xC8');

                show(ComponentType.Input, inputProperties({ 'Bus Width': 8, 'Output Value': '200', 'Output Format': 'Octal' }));

                expect(valueInput().value).toBe('0o310');
            });

            it('should read and show a value in decimal, with no largest value, when there is no format or bus width', () => {
                show(ComponentType.Input, [{ field: 'Output Value', value: '12', readonly: false, definition: PROPERTY_DEFINITIONS['Output Value'] }]);
                expect(valueInput().value).toBe('12');

                type('123456789012345678901234567890');

                expect(changes).toEqual([{ field: 'Output Value', value: '123456789012345678901234567890' }]);
            });

            it('should show a value it can\'t read as a bigint as it is', () => {
                show(ComponentType.Input, inputProperties({ 'Output Value': 'oops' }));

                expect(valueInput().value).toBe('oops');
            });

            it('should report nothing when nothing that can be read is typed', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 8, 'Output Format': 'Decimal' }));

                type('');

                expect(changes).toEqual([]);
            });

            it('should show the value it is given back when it loses focus', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 4, 'Output Value': '5' }));
                const input = valueInput();

                input.value = '';
                input.dispatchEvent(new Event('blur'));

                expect(input.value).toBe('0b0101');
            });

            it('should keep zeros typed in front, and ignore digits past the bus width', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 4, 'Output Format': 'Binary' }));
                const input = valueInput();

                // the whole field selected and 01101 typed over it, a key at a time at the end
                const shown = [];
                for (const [i, key] of [...'01101'].entries()) {
                    input.value = i === 0 ? key : input.value + key;
                    input.dispatchEvent(new Event('input'));
                    shown.push(input.value);
                }

                expect(shown).toEqual(['0b0', '0b01', '0b011', '0b0110', '0b0110']);
                expect(input.selectionStart).toBe(6);
                expect(changes.at(-1)).toEqual({ field: 'Output Value', value: '6' });
                expect(changes.map(c => c.value)).not.toContain('13');
            });

            it('should report every value typed before the panel shows the first, the one it shows included', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 4, 'Output Value': '4' }));
                const input = row('property-output-value').query(By.css('input')).nativeElement as HTMLInputElement;

                for (const typed of ['0b0', '0b01', '0b010', '0b0100']) {
                    input.value = typed;
                    input.dispatchEvent(new Event('input'));
                }

                expect(changes.map(change => change.value)).toEqual(['0', '1', '2', '4']);
            });

            it('should pad what was typed to the bus width once it loses focus', () => {
                show(ComponentType.Input, inputProperties({ 'Bus Width': 4, 'Output Format': 'Binary' }));

                type('100');
                expect(valueInput().value).toBe('0b100');
                show(ComponentType.Input, inputProperties({ 'Bus Width': 4, 'Output Value': '4', 'Output Format': 'Binary' }));
                expect(valueInput().value).toBe('0b100');

                valueInput().dispatchEvent(new Event('blur'));

                expect(valueInput().value).toBe('0b0100');
            });
        });

        it('should not report a cleared number field', () => {
            show(ComponentType.AndGate, toOrderedList(new AndGate({ x: 0, y: 0 }, 2).properties.serialize()));

            row('property-number-of-inputs').query(By.css('p-inputnumber')).triggerEventHandler('ngModelChange', null);

            expect(changes).toEqual([]);
        });

        it('should report the option picked in a dropdown', () => {
            show(ComponentType.AndGate, toOrderedList(new AndGate({ x: 0, y: 0 }, 2).properties.serialize()));

            row('property-orientation').query(By.css('p-select')).triggerEventHandler('ngModelChange', 'South');

            expect(changes).toEqual([{ field: 'Orientation', value: 'South' }]);
        });

        it('should report a checkbox', () => {
            show(ComponentType.Input, [{ field: 'Label', value: false, readonly: false, definition: { kind: 'boolean' } }]);

            row('property-label').query(By.css('p-checkbox')).triggerEventHandler('ngModelChange', true);

            expect(changes).toEqual([{ field: 'Label', value: true }]);
        });

        it('should never report a readonly property', () => {
            show(ComponentType.AndGate, toOrderedList(new AndGate({ x: 0, y: 0 }, 2).properties.serialize()));

            const input = row('property-output-value').query(By.css('input')).nativeElement as HTMLInputElement;
            input.value = '1';
            input.dispatchEvent(new Event('input'));

            expect(changes).toEqual([]);
        });
    });
});
