import { describe, it, expect } from 'vitest';
import { IOFormat, Orientation, Property, PROPERTY_DEFINITIONS, ORDERED_PROPERTY_FIELDS, PropertyRecord, describeAcceptedValues, fitTypedValue, fitsBusWidth, formatValue, maxSignalValue, validatePropertyValue } from './Property';
import { Node } from './components/Component';
import { Text } from './components/decorations';

describe('Property', () => {
    it('should change its value', () => {
        const property = new Property(2);

        property.value = 3;

        expect(property.value).toBe(3);
    });

    it('should keep a copy of the record it is made from', () => {
        const fields = { 'Label': new Property('a') };
        const record = new PropertyRecord(fields);

        Object.assign(fields, { 'Font Size': new Property(10) });

        expect(record.get('Font Size')).toBeUndefined();
        expect(record.get('Label')?.value).toBe('a');
    });

    it('should refuse any change when it is readonly', () => {
        const property = new Property(0n, true);

        expect(property.isReadonly).toBe(true);
        expect(() => property.value = 1n).toThrow('Property is readonly');
        expect(property.value).toBe(0n);
    });

    it('should not be readonly unless it is made so', () => {
        expect(new Property('').isReadonly).toBe(false);
    });
});

describe('PROPERTY_DEFINITIONS', () => {
    it('should list the fields in the order the properties panel shows them', () => {
        // the panel follows this order: change it on purpose, not by moving a definition
        expect(ORDERED_PROPERTY_FIELDS).toEqual([
            'Number of Inputs',
            'Digits',
            'Enable',
            'Clock Speed',
            'Orientation',
            'Input Value',
            'Input Format',
            'Output Value',
            'Output Format',
            'Bus Width',
            'Label',
            'Font Size',
        ]);
        expect(ORDERED_PROPERTY_FIELDS).toEqual(Object.keys(PROPERTY_DEFINITIONS));
    });

    it('should offer every orientation', () => {
        expect(PROPERTY_DEFINITIONS['Orientation']).toEqual({ kind: 'enum', options: ['North', 'East', 'South', 'West'] });
    });

    it('should offer every format for a signal value', () => {
        const formats = { kind: 'enum', options: ['Binary', 'Octal', 'Decimal', 'Hex'] };
        expect(PROPERTY_DEFINITIONS['Input Format']).toEqual(formats);
        expect(PROPERTY_DEFINITIONS['Output Format']).toEqual(formats);
    });

    it('should offer High and Low for Enable', () => {
        expect(PROPERTY_DEFINITIONS['Enable']).toEqual({ kind: 'enum', options: ['High', 'Low'] });
    });

    it('should allow 1 to 8 digits', () => {
        expect(PROPERTY_DEFINITIONS['Digits']).toEqual({ kind: 'integer', min: 1, max: 8 });
    });

    it('should allow a clock speed of 1 to 500 Hz', () => {
        expect(PROPERTY_DEFINITIONS['Clock Speed']).toEqual({ kind: 'integer', min: 1, max: 500 });
    });
});

describe('validatePropertyValue', () => {
    it.each([2, 16, 32])('should accept %s inputs', count => {
        expect(validatePropertyValue('Number of Inputs', count)).toBe(true);
    });

    it.each([1, 33, 2.5, Number.NaN, '4'])('should refuse %s inputs', count => {
        expect(validatePropertyValue('Number of Inputs', count)).toBe(false);
    });

    it('should accept only a bigint for a signal value', () => {
        expect(validatePropertyValue('Output Value', 5n)).toBe(true);
        expect(validatePropertyValue('Output Value', 5)).toBe(false);
        expect(validatePropertyValue('Input Value', '5')).toBe(false);
    });

    it('should accept only an orientation for Orientation', () => {
        for (const orientation of Object.values(Orientation)) {
            expect(validatePropertyValue('Orientation', orientation)).toBe(true);
        }
        expect(validatePropertyValue('Orientation', 'north')).toBe(false);
    });

    it('should accept any string for a label', () => {
        expect(validatePropertyValue('Label', '')).toBe(true);
        expect(validatePropertyValue('Label', 'clk')).toBe(true);
        expect(validatePropertyValue('Label', 1)).toBe(false);
    });

    it('should keep the bus width and font size in range', () => {
        expect(validatePropertyValue('Bus Width', 0)).toBe(false);
        expect(validatePropertyValue('Bus Width', 8)).toBe(true);
        expect(validatePropertyValue('Font Size', 14)).toBe(true);
        expect(validatePropertyValue('Font Size', 0)).toBe(false);
    });
});

describe('signal values', () => {
    describe('maxSignalValue', () => {
        it.each([
            [1, 1n],
            [4, 15n],
            [8, 255n],
            [64, 18446744073709551615n],
        ])('should be the largest value %i bits hold', (busWidth, max) => {
            expect(maxSignalValue(busWidth)).toBe(max);
        });
    });

    describe('fitsBusWidth', () => {
        it('should accept 0 up to the largest value the bus width holds', () => {
            expect(fitsBusWidth(0n, 4)).toBe(true);
            expect(fitsBusWidth(15n, 4)).toBe(true);
            expect(fitsBusWidth(16n, 4)).toBe(false);
            expect(fitsBusWidth(-1n, 4)).toBe(false);
        });
    });

    describe('formatValue', () => {
        it.each([
            [IOFormat.binary, '11001000'],
            [IOFormat.octal, '310'],
            [IOFormat.decimal, '200'],
            [IOFormat.hex, 'C8'],
        ])('should write a value in %s, without a prefix or padding', (format, text) => {
            expect(formatValue(200n, format)).toBe(text);
        });

        it('should write 0 as a single digit', () => {
            for (const format of Object.values(IOFormat)) expect(formatValue(0n, format), format).toBe('0');
        });
    });

    describe('fitTypedValue', () => {
        it.each([
            [IOFormat.binary, '101', 5n, '101'],
            [IOFormat.octal, '17', 15n, '17'],
            [IOFormat.decimal, '42', 42n, '42'],
            [IOFormat.hex, 'fF', 255n, 'FF'],
        ])('should read what is typed in %s: %s', (format, typed, value, text) => {
            expect(fitTypedValue(typed, format, null)).toEqual({ value, text });
        });

        it.each([
            [IOFormat.binary, '12', 3n, '11'],
            [IOFormat.octal, '9', 7n, '7'],
            [IOFormat.decimal, '1a', 19n, '19'],
            [IOFormat.hex, 'G', 15n, 'F'],
        ])('should turn a digit the %s format doesn\'t have into its highest digit: %s', (format, typed, value, text) => {
            expect(fitTypedValue(typed, format, null)).toEqual({ value, text });
        });

        it('should drop anything that is not a digit or a letter', () => {
            expect(fitTypedValue('1 0-1', IOFormat.binary, null)).toEqual({ value: 5n, text: '101' });
        });

        it.each([
            [IOFormat.decimal, '5', 3n, '3'],
            [IOFormat.binary, '111', 3n, '11'],
            [IOFormat.hex, '100', 255n, 'FF'],
        ])('should hold a %s value to the largest the bus width holds: %s', (format, typed, max, text) => {
            expect(fitTypedValue(typed, format, max)).toEqual({ value: max, text });
        });

        it('should keep a value that fits the bus width as it is typed', () => {
            expect(fitTypedValue('0011', IOFormat.binary, 15n)).toEqual({ value: 3n, text: '0011' });
        });

        it.each(['', ' ', '-'])('should read nothing from %j', typed => {
            expect(fitTypedValue(typed, IOFormat.decimal, 15n)).toBeNull();
        });
    });
});

describe('describeAcceptedValues', () => {
    it.each([
        ['Number of Inputs', 'a whole number from 2 to 32'],
        ['Output Value', 'a bigint'],
        ['Orientation', 'one of North, East, South, West'],
        ['Digits', 'a whole number from 1 to 8'],
        ['Enable', 'one of High, Low'],
        ['Clock Speed', 'a whole number from 1 to 500'],
        ['Label', 'a string'],
    ] as const)('should describe what %s accepts', (field, description) => {
        expect(describeAcceptedValues(field)).toBe(description);
    });
});

describe('updateProperty on selectables that are not components', () => {
    it('should keep the bus width of a node fixed', () => {
        expect(() => new Node({ x: 0, y: 0 }).updateProperty('Bus Width', 2)).toThrow('Bus Width of Node is readonly');
    });

    it('should set the font size of a text decoration', () => {
        const text = new Text({ x: 0, y: 0 });

        text.updateProperty('Font Size', 20);

        expect(text.properties.get('Font Size')?.value).toBe(20);
        expect(text.fontSize).toBe(20);
        expect(() => text.updateProperty('Number of Inputs', 2)).toThrow('Text does not have property Number of Inputs');
    });
});
