import { describe, it, expect } from 'vitest';
import { IOFormat, Orientation, Property, PROPERTY_DEFINITIONS, ORDERED_PROPERTY_FIELDS, PropertyRecord, describeAcceptedValues, fitsSignalField, fitTypedValue, fitsBusWidth, formatSignalValue, formatValue, maxSignalValue, validatePropertyValue } from './Property';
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

    describe('formatSignalValue', () => {
        it.each([
            [IOFormat.binary, '0b11001000'],
            [IOFormat.octal, '0o310'],
            [IOFormat.decimal, '200'],
            [IOFormat.hex, '0xC8'],
        ])('should write a value in %s with its prefix, and none for Decimal', (format, text) => {
            expect(formatSignalValue(200n, format, null)).toBe(text);
        });

        it.each([
            [IOFormat.binary, 4n, 15n, '0b0100'],
            [IOFormat.octal, 4n, 255n, '0o004'],
            [IOFormat.hex, 12n, 255n, '0x0C'],
            [IOFormat.hex, 12n, 15n, '0xC'],
        ])('should pad a %s value after the prefix with zeros to as many digits as max takes', (format, value, max, text) => {
            expect(formatSignalValue(value, format, max)).toBe(text);
        });

        it('should not pad a decimal value, or a value with no max', () => {
            expect(formatSignalValue(4n, IOFormat.decimal, 255n)).toBe('4');
            expect(formatSignalValue(4n, IOFormat.binary, null)).toBe('0b100');
        });
    });

    describe('fitTypedValue', () => {
        it.each([
            [IOFormat.binary, '101', 5n, '0b101'],
            [IOFormat.octal, '17', 15n, '0o17'],
            [IOFormat.decimal, '42', 42n, '42'],
            [IOFormat.hex, 'fF', 255n, '0xFF'],
        ])('should read what is typed in %s and show it with the prefix: %s', (format, typed, value, text) => {
            expect(fitTypedValue(typed, format)).toEqual({ value, text });
        });

        it.each([
            [IOFormat.hex, '0x1F', 31n, '0x1F'],
            [IOFormat.hex, '0X1f', 31n, '0x1F'],
            [IOFormat.octal, '0o17', 15n, '0o17'],
            [IOFormat.binary, '0b101', 5n, '0b101'],
            [IOFormat.binary, ' 0B101', 5n, '0b101'],
        ])('should read the digits after the %s format\'s own prefix: %j', (format, typed, value, text) => {
            expect(fitTypedValue(typed, format)).toEqual({ value, text });
        });

        it.each([
            [IOFormat.binary, '0b12', 1n, '0b1'],
            [IOFormat.octal, '0o189', 1n, '0o1'],
            [IOFormat.decimal, '1a2', 12n, '12'],
            [IOFormat.hex, '0xFG', 15n, '0xF'],
        ])('should drop a digit the %s format doesn\'t have: %s', (format, typed, value, text) => {
            expect(fitTypedValue(typed, format)).toEqual({ value, text });
        });

        it.each([
            [IOFormat.decimal, '0x1F', 1n, '01'],
            [IOFormat.binary, '0x1', 1n, '0b01'],
            [IOFormat.octal, '0b11', 9n, '0o011'],
        ])('should drop the letter of another format\'s prefix in %s: %s', (format, typed, value, text) => {
            expect(fitTypedValue(typed, format)).toEqual({ value, text });
        });

        it('should read 0b in Hex as digits, since B is a hex digit', () => {
            expect(fitTypedValue('0b1', IOFormat.hex)).toEqual({ value: 0xb1n, text: '0x0B1' });
        });

        it('should drop anything that is not a digit', () => {
            expect(fitTypedValue('1 0-1', IOFormat.binary)).toEqual({ value: 5n, text: '0b101' });
        });

        it('should keep zeros typed in front, and pad nothing', () => {
            expect(fitTypedValue('0b0011', IOFormat.binary)).toEqual({ value: 3n, text: '0b0011' });
            expect(fitTypedValue('100', IOFormat.binary)).toEqual({ value: 4n, text: '0b100' });
        });

        it('should read a value of any size', () => {
            expect(fitTypedValue('0b01101', IOFormat.binary)).toEqual({ value: 13n, text: '0b01101' });
        });

        it.each([
            [IOFormat.decimal, ''], [IOFormat.decimal, ' '], [IOFormat.decimal, '-'], [IOFormat.decimal, 'x'],
            [IOFormat.hex, '0x'], [IOFormat.octal, '0o9'], [IOFormat.binary, '0b'],
        ])('should read nothing in %s from %j', (format, typed) => {
            expect(fitTypedValue(typed, format)).toBeNull();
        });
    });

    describe('fitsSignalField', () => {
        const fits = (typed: string, format: IOFormat, max: bigint | null) => fitsSignalField(fitTypedValue(typed, format)!, format, max);

        it.each([
            [IOFormat.binary, '0b0100', 15n],
            [IOFormat.binary, '0b1111', 15n],
            [IOFormat.hex, '0x0F', 255n],
            [IOFormat.decimal, '255', 255n],
            [IOFormat.binary, '0b0101010101', null],
        ])('should have room in %s for %s with a max of %s', (format, typed, max) => {
            expect(fits(typed, format, max)).toBe(true);
        });

        it.each([
            [IOFormat.binary, '0b01101', 15n],
            [IOFormat.hex, '0x00F', 255n],
            [IOFormat.decimal, '0012', 255n],
        ])('should have no room in %s for more digits than the max takes: %s', (format, typed, max) => {
            expect(fits(typed, format, max)).toBe(false);
        });

        it.each([
            [IOFormat.octal, '0o777', 255n],
            [IOFormat.hex, '0x20', 31n],
            [IOFormat.decimal, '256', 255n],
        ])('should have no room in %s for a value over the max, in as many digits as it takes: %s', (format, typed, max) => {
            expect(fits(typed, format, max)).toBe(false);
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
