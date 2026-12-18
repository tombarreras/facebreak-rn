// Hair colour name tables (A.7.1, A.7.2), in native order. Generated once from
// HairColorClassifierProcessor at tombarreras/facebreak 21efe0f45afa878795f22548e16281d52fdecea7.

/** A.7.1: primary colour → prominent secondary colour → native string resource (ordered pair). */
export const PRIMARY_NAMES: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  [
    'Black',
    new Map([
      ['Blue', 'haircolor_blue_black'],
      ['Purple', 'haircolor_violet_black'],
      ['Brown', 'haircolor_deep_brown_black'],
    ]),
  ],
  [
    'Blond',
    new Map([
      ['White', 'haircolor_light_blond'],
      ['Brown', 'haircolor_medium_blond'],
      ['Red', 'haircolor_strawberry_blond'],
      ['Yellow', 'haircolor_light_yellow_blond'],
      ['Orange', 'haircolor_light_golden_blond'],
    ]),
  ],
  [
    'Yellow',
    new Map([
      ['White', 'haircolor_light_yellow'],
      ['Brown', 'haircolor_honey_yellow'],
      ['Blond', 'haircolor_yellow_blond'],
    ]),
  ],
  [
    'Brown',
    new Map([
      ['Black', 'haircolor_dark_brown'],
      ['Red', 'haircolor_red_brown'],
      ['Blond', 'haircolor_light_brown'],
      ['Purple', 'haircolor_plum_brown'],
      ['Yellow', 'haircolor_dark_honey_brown'],
      ['Orange', 'haircolor_dark_golden_brown'],
    ]),
  ],
  [
    'Red',
    new Map([
      ['Blond', 'haircolor_natural_red'],
      ['Black', 'haircolor_dark_red'],
      ['Brown', 'haircolor_auburn_red'],
      ['Pink', 'haircolor_raspberry_red'],
      ['Purple', 'haircolor_crimson_red'],
      ['Orange', 'haircolor_red_orange'],
      ['Neon Red', 'haircolor_brilliant_red'],
    ]),
  ],
  [
    'Neon Red',
    new Map([
      ['Orange', 'haircolor_flaming_red'],
      ['Red', 'haircolor_brilliant_red'],
    ]),
  ],
  [
    'Orange',
    new Map([
      ['Neon Red', 'haircolor_brilliant_red_orange'],
      ['Red', 'haircolor_brilliant_strawberry_blond'],
      ['Blond', 'haircolor_bright_golden_blond'],
      ['Brown', 'haircolor_golden_brown'],
    ]),
  ],
  [
    'Grey',
    new Map([
      ['White', 'haircolor_light_grey'],
    ]),
  ],
]);

export interface PairGroup {
  /** The group applies when the pair contains this colour. */
  readonly colour: string;
  /** Checked left to right: the first entry whose partner colours include the other colour decides. */
  readonly partners: readonly { readonly colours: readonly string[]; readonly name: string }[];
}

/**
 * A.7.2: two dominant colours (unordered). The first group whose colour is in the pair decides; if
 * none of its partners match, the "and" form is used and later groups are not checked.
 */
export const PAIR_GROUPS: readonly PairGroup[] = [
  {
    colour: 'Black',
    partners: [
      { colours: ['Blue'], name: 'haircolor_midnight_blue' },
      { colours: ['Purple'], name: 'haircolor_dark_purple' },
      { colours: ['White', 'Grey'], name: 'haircolor_salt_and_pepper' },
      { colours: ['Brown'], name: 'haircolor_deep_brown' },
      { colours: ['Red'], name: 'haircolor_deep_red' },
      { colours: ['Orange'], name: 'haircolor_deep_orange' },
      { colours: ['Neon Red'], name: 'haircolor_dark_neon_red' },
    ],
  },
  {
    colour: 'Blond',
    partners: [
      { colours: ['White'], name: 'haircolor_platinum_blond' },
      { colours: ['Brown'], name: 'haircolor_dark_blond' },
      { colours: ['Red'], name: 'haircolor_light_red' },
      { colours: ['Yellow'], name: 'haircolor_bright_blond' },
      { colours: ['Orange'], name: 'haircolor_golden_blond' },
    ],
  },
  {
    colour: 'Brown',
    partners: [
      { colours: ['Red'], name: 'haircolor_cinnamon' },
    ],
  },
  {
    colour: 'Red',
    partners: [
      { colours: ['Pink'], name: 'haircolor_dark_pink' },
      { colours: ['Purple'], name: 'haircolor_maroon_red' },
      { colours: ['Neon Red'], name: 'haircolor_bright_red' },
      { colours: ['Orange'], name: 'haircolor_bright_red_orange' },
    ],
  },
  {
    colour: 'Grey',
    partners: [
      { colours: ['White'], name: 'haircolor_grayish_white' },
    ],
  },
];
