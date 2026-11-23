export enum Orientation {
    north = 'North',
    east = 'East',
    south = 'South',
    west = 'West'
}

export enum IOFormat {
    binary = 'Binary',
    octal = 'Octal',
    decimal = 'Decimal',
    hex = 'Hex'
}

export enum Enable {
    high = 'High',
    low = 'Low'
}

export type PropertyType = number | string | boolean | bigint;

/** How a property's value is edited, and which values it accepts. */
export type PropertyDefinition =
    /** A whole number between min and max, inclusive. */
    | { kind: 'integer', min: number, max: number }
    /** A signal value: a bus can be wider than a number holds exactly, so it is a bigint. */
    | { kind: 'bigint' }
    /** One of a fixed list of strings. */
    | { kind: 'enum', options: string[] }
    | { kind: 'text' }
    /** On or off. */
    | { kind: 'boolean' };

/**
 * What each property field accepts, and the fields themselves: every property a selectable can have is a key here.
 * The keys are also the order the properties panel lists them in, whatever order a selectable declares its own
 * properties in, so a property is always in the same place relative to the others. Every selectable that has a field
 * shares its definition.
 *
 * The order is the order the keys are written in, because Object.keys keeps insertion order for string keys.
 */
const DEFINITIONS = {
    'Number of Inputs': { kind: 'integer', min: 2, max: 32 },
    // a seven-segment display's handles are spread along a side 8 cells long, which has room for 8 on grid points
    'Digits': { kind: 'integer', min: 1, max: 8 },
    'Enable': { kind: 'enum', options: Object.values(Enable) },
    'Clock Speed': { kind: 'integer', min: 1, max: 500 },
    'Orientation': { kind: 'enum', options: Object.values(Orientation) },
    'Input Value': { kind: 'bigint' },
    'Input Format': { kind: 'enum', options: Object.values(IOFormat) },
    'Output Value': { kind: 'bigint' },
    'Output Format': { kind: 'enum', options: Object.values(IOFormat) },
    'Bus Width': { kind: 'integer', min: 1, max: 64 },
    'Label': { kind: 'text' },
    'Font Size': { kind: 'integer', min: 6, max: 72 },
} satisfies Record<string, PropertyDefinition>;

export type PropertyField = keyof typeof DEFINITIONS;

export const PROPERTY_DEFINITIONS: Readonly<Record<PropertyField, PropertyDefinition>> = DEFINITIONS;

/** Every property field, in the order the properties panel lists them: the order PROPERTY_DEFINITIONS declares them in. */
export const ORDERED_PROPERTY_FIELDS: readonly PropertyField[] = Object.keys(DEFINITIONS) as PropertyField[];

/** Whether a field accepts a value, going by the field's definition. */
export function validatePropertyValue(field: PropertyField, value: PropertyType): boolean {
    const definition = PROPERTY_DEFINITIONS[field];
    switch (definition.kind) {
        case 'integer':
            return typeof value === 'number' && Number.isInteger(value) && value >= definition.min && value <= definition.max;
        case 'bigint':
            return typeof value === 'bigint';
        case 'enum':
            return typeof value === 'string' && definition.options.includes(value);
        case 'text':
            return typeof value === 'string';
        case 'boolean':
            return typeof value === 'boolean';
    }
}

export function maxSignalValue(busWidth: number): bigint {
    return (1n << BigInt(busWidth)) - 1n;
}

export function fitsBusWidth(value: bigint, busWidth: number): boolean {
    return value >= 0n && value <= maxSignalValue(busWidth);
}

const RADIX: Readonly<Record<IOFormat, number>> = {
    [IOFormat.binary]: 2,
    [IOFormat.octal]: 8,
    [IOFormat.decimal]: 10,
    [IOFormat.hex]: 16,
};

/** Writes a value in a format, without a prefix or padding: 200 in Hex is C8. */
export function formatValue(value: bigint, format: IOFormat): string {
    return value.toString(RADIX[format] ?? 10).toUpperCase();
}

/** The prefix a signal field shows in front of a value in the format: 0x for Hex, 0o for Octal, 0b for Binary, none for Decimal. */
export function signalPrefix(format: IOFormat): string {
    const prefix = {
        [IOFormat.binary]: '0b',
        [IOFormat.octal]: '0o',
        [IOFormat.decimal]: '',
        [IOFormat.hex]: '0x',
    };
    return prefix[format] ?? '';
}

/**
 * Writes a value as a signal field shows it: with its format's prefix, then padded with zeros to as many digits as max
 * takes, so it shows every bit: 4 with a max of 15 is 0b0100 in binary, and 12 with a max of 255 is 0x0C in hex.
 * Decimal digits don't line up with bits, so a decimal value isn't padded, and nothing is padded without a max.
 */
export function formatSignalValue(value: bigint, format: IOFormat, max: bigint | null): string {
    const text = formatValue(value, format);
    const padded = max === null || format === IOFormat.decimal ? text : text.padStart(formatValue(max, format).length, '0');
    return signalPrefix(format) + padded;
}

/**
 * Reads what is typed into a signal field in its format, and the text the field should show for it while it is typed
 * in: the format's prefix, then only the digits the format has, as they were typed. Anything else typed, a digit the
 * format doesn't have or another format's prefix, is dropped.
 * @returns null if no digits are left, like an empty field or the prefix on its own
 */
export function fitTypedValue(typed: string, format: IOFormat): { value: bigint, text: string } | null {
    const prefix = signalPrefix(format);
    const trimmed = typed.trimStart();
    const afterPrefix = prefix !== '' && trimmed.toLowerCase().startsWith(prefix) ? trimmed.slice(prefix.length) : typed;
    const digits = '0123456789ABCDEF'.slice(0, RADIX[format] ?? 10);
    const text = [...afterPrefix.toUpperCase()].filter(c => digits.includes(c)).join('');
    return text === '' ? null : { value: BigInt(prefix + text), text: prefix + text };
}

/**
 * Says whether what fitTypedValue read has room in a signal field: no more digits than max takes in the format, and
 * no more than max. Zeros typed in front count as digits, so 01101 has no room with a max of 15. Anything has room
 * without a max.
 */
export function fitsSignalField(fit: { value: bigint, text: string }, format: IOFormat, max: bigint | null): boolean {
    if (max === null) return true;
    const digitCount = fit.text.length - signalPrefix(format).length;
    return digitCount <= formatValue(max, format).length && fit.value <= max;
}

/** Says which values a field accepts, for error messages, e.g. "a whole number from 2 to 32". */
export function describeAcceptedValues(field: PropertyField): string {
    const definition = PROPERTY_DEFINITIONS[field];
    switch (definition.kind) {
        case 'integer':
            return `a whole number from ${definition.min} to ${definition.max}`;
        case 'bigint':
            return 'a bigint';
        case 'enum':
            return `one of ${definition.options.join(', ')}`;
        case 'text':
            return 'a string';
        case 'boolean':
            return 'true or false';
    }
}

export class Property {

    /** A readonly property is shown but can't be changed, e.g. a value the simulation sets. */
    readonly isReadonly: boolean;
    private _value: PropertyType;

    constructor(value: PropertyType, readonly = false) {
        this.isReadonly = readonly;
        this._value = value;
    }

    public get value(): PropertyType {
        return this._value;
    }

    /**
     * Sets the value as it is: the selectable's setPropertyValue has already checked it against the field's definition.
     * @throws If the property is readonly
     */
    public set value(value: PropertyType) {
        if (this.isReadonly) throw new Error(`Property is readonly`);
        this._value = value;
    }

    /**
     * Sets the value even when the property is readonly, which only stops the user from changing it. Only the
     * selectable that owns the property calls it, through setOwnPropertyValue: outside code sees a ReadonlyProperty.
     */
    public setOwnValue(value: PropertyType): void {
        this._value = value;
    }

    /**
     * Converts property value to serializable type
     * @returns
     */
    public getSerializedValue(): SerializedPropertyValue {
        return typeof this._value === 'bigint' ? this._value.toString() : this._value;
    }
}

/** The properties of a selectable: only the fields it has. */
export class PropertyRecord {

    private _record: Partial<Record<PropertyField, Property>>;

    /** @param initialRecord The properties. The record keeps a copy, so changing this object later doesn't change it. */
    constructor(initialRecord: Partial<Record<PropertyField, Property>>) {
        this._record = { ...initialRecord };
    }

    public get(field: PropertyField): Property | undefined {
        if (!Object.hasOwn(this._record, field)) return undefined;
        return this._record[field];
    }

    public serialize(): SerializedPropertyRecord {
        const serialized: SerializedPropertyRecord = {};
        for (const field of ORDERED_PROPERTY_FIELDS) {
            const property = this._record[field];
            if (property) serialized[field] = { value: property.getSerializedValue(), readonly: property.isReadonly };
        }
        return serialized;
    }
}

/** A property as code outside its selectable sees it: it can read the value but not set it. */
export interface ReadonlyProperty {
    readonly value: PropertyType;
    readonly isReadonly: boolean;
    getSerializedValue(): SerializedPropertyValue;
}

/** A selectable's properties as code outside it sees them. Change a value with the selectable's updateProperty. */
export interface ReadonlyPropertyRecord {
    get(field: PropertyField): ReadonlyProperty | undefined;
    serialize(): SerializedPropertyRecord;
}

/**
 * A property value as the store holds it. A bigint is held as its decimal string, because the store has to stay
 * JSON-serializable (the devtools serialize it) and JSON can't hold a bigint. The field's definition says which
 * strings are bigints: see fromSerializedValue.
 */
export type SerializedPropertyValue = number | string | boolean;

/** A plain-data copy of one of a selectable's properties. */
export interface SerializedProperty {
    value: SerializedPropertyValue;
    readonly: boolean;
}

/** A plain-data copy of a selectable's properties: only the fields it has. */
export type SerializedPropertyRecord = Partial<Record<PropertyField, SerializedProperty>>;
/**
 * Converts a value the store holds back to the property's own type.
 * @returns The value, or null when a bigint field holds a string that isn't a whole number in decimal
 */
export function fromSerializedValue(field: PropertyField, value: SerializedPropertyValue): PropertyType | null {
    if (PROPERTY_DEFINITIONS[field].kind !== 'bigint' || typeof value !== 'string') return value;
    return /^-?\d+$/.test(value) ? BigInt(value) : null;
}

/** One row of the properties panel. */
export interface PropertyListItem extends SerializedProperty {
    field: PropertyField;
    definition: PropertyDefinition;
}

/**
 * Lists serialized properties in the order PROPERTY_DEFINITIONS declares them in, whatever order they were added in,
 * so a property is always in the same place relative to the others.
 */
export function toOrderedList(values: SerializedPropertyRecord): PropertyListItem[] {
    return ORDERED_PROPERTY_FIELDS
        .filter(field => values[field])
        .map(field => ({ field, definition: PROPERTY_DEFINITIONS[field], ...values[field]! }));
}