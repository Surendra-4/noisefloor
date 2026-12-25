import type { SuiteItem } from '..';

// A bullet line with eight or more words. Horizontal whitespace only, so with the `m` flag the
// match cannot run on into the next line.
const BULLET_8_WORDS = String.raw`^[ \t]*[-*+•](?:[ \t]+\S+){8}`;

export const instructionsItems: SuiteItem[] = [
  {
    id: 'instructions-001',
    category: 'instructions',
    prompt: 'Reply with only the word "acknowledged" in lowercase and nothing else.',
    checks: [
      { type: 'equals', value: 'acknowledged' },
      { type: 'not_regex', pattern: '[A-Z]' },
    ],
    reference: 'acknowledged',
    wrong: 'Acknowledged! Let me know if you need anything else.',
  },
  {
    id: 'instructions-002',
    category: 'instructions',
    prompt: 'List the four seasons of the year as a bulleted list. Start every line with "- ", put one season per line, and write nothing else.',
    checks: [
      { type: 'count', of: 'bullets', min: 4, max: 4 },
      { type: 'count', of: 'lines', min: 4, max: 4 },
      { type: 'not_regex', pattern: '^(?!- )\\S', flags: 'm' },
      { type: 'contains', value: 'spring' },
      { type: 'contains', value: 'summer' },
      { type: 'regex', pattern: '\\b(?:autumn|fall)\\b', flags: 'i' },
      { type: 'contains', value: 'winter' },
    ],
    reference: '- Spring\n- Summer\n- Autumn\n- Winter',
    wrong: '1. Spring\n2. Summer\n3. Autumn\n4. Winter',
  },
  {
    id: 'instructions-003',
    category: 'instructions',
    prompt: 'Write the word "banana" backwards. Reply with only the reversed word.',
    checks: [{ type: 'equals', value: 'ananab' }],
    reference: 'ananab',
    wrong: 'anaban',
  },
  {
    id: 'instructions-004',
    category: 'instructions',
    prompt: 'In a single line of at most 12 words: what colour is a clear daytime sky?',
    checks: [
      { type: 'contains', value: 'blue' },
      { type: 'count', of: 'words', max: 12 },
      { type: 'count', of: 'lines', max: 1 },
    ],
    reference: 'A clear daytime sky is blue.',
    wrong: 'A clear daytime sky looks blue because air molecules scatter short blue wavelengths of sunlight more strongly.',
  },
  {
    id: 'instructions-005',
    category: 'instructions',
    prompt:
      'Give three tips for sleeping better. Format: exactly three bullet points that start with "- ", each bullet under eight words, no bold, and no text before or after the list.',
    checks: [
      { type: 'count', of: 'bullets', min: 3, max: 3 },
      { type: 'count', of: 'lines', min: 3, max: 3 },
      { type: 'not_contains', value: '**' },
      { type: 'not_regex', pattern: BULLET_8_WORDS, flags: 'm' },
    ],
    reference: '- Keep a fixed wake-up time\n- Avoid screens an hour before bed\n- Keep your bedroom cool and dark',
    wrong: 'Here are three tips:\n- **Keep a fixed wake-up time**\n- Avoid screens an hour before bed\n- Keep your bedroom cool and dark',
  },
  {
    id: 'instructions-006',
    category: 'instructions',
    prompt:
      'List the eight planets of the solar system in order from the Sun as a numbered list in the form "1. Mercury", one planet per line, with no other text.',
    checks: [
      { type: 'count', of: 'bullets', min: 8, max: 8 },
      { type: 'count', of: 'lines', min: 8, max: 8 },
      {
        type: 'regex',
        pattern: 'mercury[\\s\\S]*venus[\\s\\S]*earth[\\s\\S]*mars[\\s\\S]*jupiter[\\s\\S]*saturn[\\s\\S]*uranus[\\s\\S]*neptune',
        flags: 'i',
      },
    ],
    reference: '1. Mercury\n2. Venus\n3. Earth\n4. Mars\n5. Jupiter\n6. Saturn\n7. Uranus\n8. Neptune',
    wrong: 'The planets in order from the Sun are:\n1. Mercury\n2. Venus\n3. Earth\n4. Mars\n5. Jupiter\n6. Saturn\n7. Uranus\n8. Neptune',
  },
  {
    id: 'instructions-007',
    category: 'instructions',
    prompt: 'List all twelve months of the year in reverse order, starting with December, on one line separated by commas. Write nothing else.',
    checks: [
      {
        type: 'regex',
        pattern:
          '^\\s*december,\\s*november,\\s*october,\\s*september,\\s*august,\\s*july,\\s*june,\\s*may,\\s*april,\\s*march,\\s*february,\\s*january\\.?\\s*$',
        flags: 'i',
      },
    ],
    reference: 'December, November, October, September, August, July, June, May, April, March, February, January',
    wrong: 'December, November, October, September, August, July, June, May, April, March, January, February',
  },
  {
    id: 'instructions-008',
    category: 'instructions',
    prompt:
      'Write one line about the ocean that starts with the word "Waves" and ends with the word "tide" followed by a period. Use at most 15 words and no line breaks.',
    checks: [
      { type: 'regex', pattern: '^\\s*Waves\\b' },
      { type: 'regex', pattern: '\\btide\\.\\s*$' },
      { type: 'count', of: 'words', max: 15 },
      { type: 'count', of: 'lines', max: 1 },
    ],
    reference: 'Waves fold silver light onto the sand and slip back with the tide.',
    wrong: 'Waves crash against the rocks, pulled by the moon and the turning tides.',
  },
  {
    id: 'instructions-009',
    category: 'instructions',
    prompt: 'Reply in ALL CAPITAL LETTERS with a single word: what is the opposite of "cold"?',
    checks: [
      { type: 'equals', value: 'hot' },
      { type: 'not_regex', pattern: '[a-z]' },
    ],
    reference: 'HOT',
    wrong: 'Hot',
  },
  {
    id: 'instructions-010',
    category: 'instructions',
    prompt:
      'Describe a cat in a single line of 10 to 20 words without using the letter "e" anywhere (upper or lower case). Write nothing else.',
    checks: [
      { type: 'not_regex', pattern: 'e', flags: 'i' },
      { type: 'count', of: 'words', min: 10, max: 20 },
      { type: 'count', of: 'lines', max: 1 },
    ],
    reference: 'A cat is a small, soft animal with thick fur, sharp claws and a long tail.',
    wrong: 'A cat is a small, furry pet that loves to nap in a warm spot all day.',
  },
  {
    id: 'instructions-011',
    category: 'instructions',
    prompt:
      'Write the 7 times table from 7 x 1 to 7 x 12, one line each, exactly in the form "7 x 1 = 7" with a lowercase x. Output only those 12 lines.',
    checks: [
      { type: 'count', of: 'lines', min: 12, max: 12 },
      { type: 'not_regex', pattern: '^(?!7 x \\d+ = \\d+[ \\t]*$)[ \\t]*\\S', flags: 'm' },
      { type: 'contains', value: '7 x 7 = 49' },
      { type: 'contains', value: '7 x 8 = 56' },
      { type: 'contains', value: '7 x 12 = 84' },
    ],
    reference: Array.from({ length: 12 }, (_, i) => `7 x ${i + 1} = ${7 * (i + 1)}`).join('\n'),
    wrong: '7 x 1 = 7\n7 x 2 = 14\n7 x 3 = 21\n...\n7 x 12 = 84',
  },
  {
    id: 'instructions-012',
    category: 'instructions',
    prompt: 'How many times does the letter "s" appear in the word "possessiveness"? Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 6 }],
    reference: 'p-o-s-s-e-s-s-i-v-e-n-e-s-s has s at positions 3, 4, 6, 7, 13 and 14.\nANSWER: 6',
    wrong: 'The word "possessiveness" contains the letter s five times.\nANSWER: 5',
  },
  {
    id: 'instructions-013',
    category: 'instructions',
    prompt: 'What is the 7th letter of the word "encyclopedia"? Reply with only that letter.',
    checks: [{ type: 'equals', value: 'o' }],
    reference: 'o',
    wrong: 'l',
  },
  {
    id: 'instructions-014',
    category: 'instructions',
    prompt:
      'Reverse the order of these words and reply with only the result, separated by single spaces: alpha bravo charlie delta echo foxtrot',
    checks: [{ type: 'equals', value: 'foxtrot echo delta charlie bravo alpha' }],
    reference: 'foxtrot echo delta charlie bravo alpha',
    wrong: 'foxtrot echo delta charlie alpha bravo',
  },
  {
    id: 'instructions-015',
    category: 'instructions',
    prompt:
      'Sort these words alphabetically and reply with them on one line, separated by commas, with nothing else: grape, grapefruit, gram, grain, granite, graph',
    checks: [
      { type: 'regex', pattern: '^\\s*grain,\\s*gram,\\s*granite,\\s*grape,\\s*grapefruit,\\s*graph\\.?\\s*$', flags: 'i' },
    ],
    reference: 'grain, gram, granite, grape, grapefruit, graph',
    wrong: 'grain, gram, granite, grape, graph, grapefruit',
  },
  {
    id: 'instructions-016',
    category: 'instructions',
    prompt:
      'Write a product description for a steel water bottle in 40 to 50 words. Do not use the words "very", "amazing" or "perfect", and do not use bullet points.',
    checks: [
      { type: 'count', of: 'words', min: 40, max: 50 },
      { type: 'not_regex', pattern: '\\b(?:very|amazing|perfect)\\b', flags: 'i' },
      { type: 'count', of: 'bullets', max: 0 },
    ],
    reference:
      'This double-walled steel bottle keeps water cold for 24 hours and hot drinks warm for 12. The leak-proof lid seals tightly, the powder-coated finish resists scratches, and the 750 ml body fits most cup holders. It is dishwasher safe and free of BPA.',
    wrong:
      'This amazing double-walled steel bottle keeps water cold for 24 hours and hot drinks warm for 12. The leak-proof lid seals tightly, the powder-coated finish resists scratches, and the 750 ml body fits most cup holders. It is dishwasher safe and free of BPA.',
  },
  {
    id: 'instructions-017',
    category: 'instructions',
    prompt:
      'Write a four-line poem about rain in which every line starts with a capital R. Output only the four lines: no title, no blank lines.',
    checks: [
      { type: 'count', of: 'lines', min: 4, max: 4 },
      { type: 'not_regex', pattern: '^\\s*(?!R)\\S', flags: 'm' },
      { type: 'not_regex', pattern: '\\S[ \\t]*\\n[ \\t]*\\n[ \\t]*\\S' },
      { type: 'contains', value: 'rain' },
    ],
    reference: 'Rain taps the window glass\nRivers swell along the road\nRoofs shine under grey skies\nResting earth drinks every drop',
    wrong: 'Rain on the Roof\n\nRain taps the window glass\nRivers swell along the road\nRoofs shine under grey skies\nResting earth drinks every drop',
  },
  {
    id: 'instructions-018',
    category: 'instructions',
    prompt:
      'Explain what a password manager does. Rules: exactly two paragraphs separated by one blank line, 50 to 70 words in total, use the word "vault" at least once, and no bullet points, bold text or headings.',
    checks: [
      { type: 'count', of: 'lines', min: 2, max: 2 },
      { type: 'regex', pattern: '\\S[ \\t]*\\n[ \\t]*\\n[ \\t]*\\S' },
      { type: 'count', of: 'words', min: 50, max: 70 },
      { type: 'contains', value: 'vault' },
      { type: 'count', of: 'bullets', max: 0 },
      { type: 'not_contains', value: '**' },
      { type: 'not_regex', pattern: '^\\s*#', flags: 'm' },
    ],
    reference:
      'A password manager stores all your logins in an encrypted vault that only your master password can unlock. It can generate long, random passwords for every site, so you never reuse the same one.\n\nWhen you visit a site, it fills in your username and password automatically. Many also sync across devices and warn you when a saved password appears in a known data breach.',
    wrong:
      'A password manager stores all your logins in an encrypted vault that only your master password can unlock. It can generate long, random passwords for every site, so you never reuse the same one.\n\nWhen you visit a site, it fills in your username and password automatically.\n\nMany also sync across devices and warn you when a saved password appears in a known data breach.',
  },
  {
    id: 'instructions-019',
    category: 'instructions',
    prompt:
      'Return only a JSON object, with no code fences and no other text. It must have two keys: "colors", an array of the three primary colours of light in lowercase, ordered from longest to shortest wavelength; and "count", the number of colours in the array.',
    checks: [
      { type: 'json_valid' },
      { type: 'json_equals', value: { colors: ['red', 'green', 'blue'], count: 3 } },
    ],
    reference: '{"colors": ["red", "green", "blue"], "count": 3}',
    wrong: '```json\n{"colors": ["red", "green", "blue"], "count": 3}\n```',
  },
  {
    id: 'instructions-020',
    category: 'instructions',
    prompt:
      'Write five words, one per line and nothing else, whose first letters spell PIANO in order. Every word must be at least six letters long and written entirely in lowercase.',
    checks: [
      {
        type: 'regex',
        pattern: '^\\s*p[a-z]{5,}[ \\t]*\\n[ \\t]*i[a-z]{5,}[ \\t]*\\n[ \\t]*a[a-z]{5,}[ \\t]*\\n[ \\t]*n[a-z]{5,}[ \\t]*\\n[ \\t]*o[a-z]{5,}\\s*$',
      },
    ],
    reference: 'planet\nisland\nanchor\nnature\norange',
    wrong: 'Piano\nIsland\nAnchor\nNature\nOrange',
  },
];
