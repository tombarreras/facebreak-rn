// A.8.1 Hair style compounds (ordered: first style → second style → native string resource),
// in native order. Generated once from HairStyleClassifierProcessor.getTwoHairStylesDescription at
// tombarreras/facebreak 21efe0f45afa878795f22548e16281d52fdecea7. The model label "Bald" is
// "Hairless" here, as native renames it before the lookup.

export const COMPOUNDS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  [
    'Afro',
    new Map([
      ['Hairless', 'hairstyle_thin_afro'],
      ['Bob', 'hairstyle_afro_bob'],
      ['Buzz Cut', 'hairstyle_short_afro'],
      ['Curly', 'hairstyle_loosely_curled_afro'],
      ["Men's Medium", 'hairstyle_medium_length_afro'],
      ['Mohawk', 'hairstyle_afro_mohawk'],
      ['Long', 'hairstyle_long_afro'],
      ['Pixie', 'hairstyle_afro_pixie'],
    ]),
  ],
  [
    'Hairless',
    new Map([
      ['Afro', 'hairstyle_thin_afro'],
      ['Buzz Cut', 'hairstyle_shaved_or_balding'],
      ['Curly', 'hairstyle_thin_curly_hair'],
      ["Men's Medium", 'hairstyle_thin_medium_length_hair'],
      ['Long', 'hairstyle_long_thin_hair'],
      ["Women's Medium", 'hairstyle_thin_medium_length_hair'],
      ["Women's Short", 'hairstyle_short_thin_hair'],
    ]),
  ],
  [
    'Bob',
    new Map([
      ['Afro', 'hairstyle_afro_bob'],
      ['Curly', 'hairstyle_bob_with_curl'],
      ['Long', 'hairstyle_long_bob'],
      ["Men's Medium", 'hairstyle_tousled_bob'],
      ['Pixie', 'hairstyle_pixie_bob'],
      ["Women's Medium", 'hairstyle_medium_bob'],
      ["Women's Short", 'hairstyle_short_bob'],
    ]),
  ],
  [
    'Braids',
    new Map([
      ['Curly', 'hairstyle_thick_braids'],
    ]),
  ],
  [
    'Buzz Cut',
    new Map([
      ['Afro', 'hairstyle_short_afro'],
      ['Hairless', 'hairstyle_very_short_hair'],
      ["Men's Medium", 'hairstyle_short_hair'],
    ]),
  ],
  [
    'Curly',
    new Map([
      ['Afro', 'hairstyle_tightly_curled'],
      ['Hairless', 'hairstyle_thin_curly_hair'],
      ['Bob', 'hairstyle_curly_bob'],
      ['Braids', 'hairstyle_thick_braids'],
      ['Long', 'hairstyle_long_curly_hair'],
      ["Men's Medium", 'hairstyle_medium_length_curly_hair'],
      ['Mohawk', 'hairstyle_curly_mohawk'],
      ['Mullet', 'hairstyle_curly_mullet'],
      ['Pig Tails', 'hairstyle_loosely_curled_hair'],
      ['Pixie', 'hairstyle_curly_pixie'],
      ["Women's Medium", 'hairstyle_medium_length_curly_hair'],
      ["Women's Short", 'hairstyle_short_curly_hair'],
    ]),
  ],
  [
    'Long',
    new Map([
      ['Hairless', 'hairstyle_long_thin_hair'],
      ['Bob', 'hairstyle_long_bob'],
      ['Curly', 'hairstyle_long_hair_with_curl'],
      ['Mullet', 'hairstyle_long_mullet'],
      ["Women's Medium", 'hairstyle_medium_long_hair'],
      ["Men's Medium", 'hairstyle_medium_long_hair'],
    ]),
  ],
  [
    "Men's Medium",
    new Map([
      ['Afro', 'hairstyle_medium_length_afro'],
      ['Hairless', 'hairstyle_thin_medium_length_hair'],
      ['Bob', 'hairstyle_medium_bob'],
      ['Buzz Cut', 'hairstyle_short_hair'],
      ['Curly', 'hairstyle_medium_length_curly_hair'],
      ['Long', 'hairstyle_medium_long_hair'],
      ['Mullet', 'hairstyle_medium_length_mullet'],
      ['Pixie', 'hairstyle_tousled_pixie'],
      ["Women's Short", 'hairstyle_short_hair'],
    ]),
  ],
  [
    'Mohawk',
    new Map([
      ['Afro', 'hairstyle_afro_mohawk'],
      ['Curly', 'hairstyle_curly_mohawk'],
      ['Pixie', 'hairstyle_pixie_mohawk'],
    ]),
  ],
  [
    'Mullet',
    new Map([
      ['Curly', 'hairstyle_curly_mullet'],
      ['Long', 'hairstyle_long_mullet'],
      ["Men's Medium", 'hairstyle_medium_length_mullet'],
      ['Pixie', 'hairstyle_pixie_mullet'],
      ["Women's Medium", 'hairstyle_medium_length_mullet'],
      ["Women's Short", 'hairstyle_short_mullet'],
    ]),
  ],
  [
    'Pixie',
    new Map([
      ['Afro', 'hairstyle_afro_pixie'],
      ['Bob', 'hairstyle_bob_pixie'],
      ['Curly', 'hairstyle_curly_pixie'],
      ["Men's Medium", 'hairstyle_tousled_pixie'],
      ['Mohawk', 'hairstyle_pixie_mohawk'],
      ['Mullet', 'hairstyle_pixie_mullet'],
    ]),
  ],
  [
    "Women's Medium",
    new Map([
      ['Hairless', 'hairstyle_thin_medium_length_hair'],
      ['Bob', 'hairstyle_medium_bob'],
      ['Curly', 'hairstyle_medium_length_curly_hair'],
      ['Long', 'hairstyle_medium_long_hair'],
      ['Mullet', 'hairstyle_medium_length_mullet'],
    ]),
  ],
  [
    "Women's Short",
    new Map([
      ['Hairless', 'hairstyle_thin_short_hair'],
      ['Bob', 'hairstyle_short_bob'],
      ['Curly', 'hairstyle_short_curly_hair'],
      ["Men's Medium", 'hairstyle_short_hair'],
      ['Mullet', 'hairstyle_short_mullet'],
    ]),
  ],
]);
