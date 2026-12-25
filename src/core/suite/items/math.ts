import type { SuiteItem } from '..';

// Answer keys were computed with a script, not by hand. 001-004 are anchors, 005-014 medium,
// 015-020 are multi-step calculations that strong models sometimes slip on without tools.
export const mathItems: SuiteItem[] = [
  {
    id: 'math-001',
    category: 'math',
    prompt: 'Compute 47 + 38 × 2. Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 123 }],
    reference: 'Multiplication first: 38 × 2 = 76, then 47 + 76 = 123.\n\nANSWER: 123',
    wrong: 'Working left to right: 47 + 38 = 85, and 85 × 2 = 170.\n\nANSWER: 170',
  },
  {
    id: 'math-002',
    category: 'math',
    prompt: 'A jacket priced at $40 is on sale for 25% off. What is the sale price in dollars? Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 30 }],
    reference: '25% of $40 is $10, so the jacket costs $40 − $10 = $30.\n\n**ANSWER:** $30',
    wrong: '25% of 40 is 10.\n\nANSWER: $10',
  },
  {
    id: 'math-003',
    category: 'math',
    prompt: 'What is the mean of 12, 15, 18 and 23? Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 17 }],
    reference: 'Sum = 68, and 68 / 4 = 17.\n\nANSWER: 17',
    wrong: 'The middle two values are 15 and 18, so the centre is 16.5.\n\nANSWER: 16.5',
  },
  {
    id: 'math-004',
    category: 'math',
    prompt: 'Convert a speed of 72 km/h to metres per second. Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 20 }],
    reference: '72 km/h = 72,000 m per 3,600 s = 20 m/s.\n\nANSWER: 20 m/s',
    wrong: 'Multiply by 3.6: 72 × 3.6 = 259.2.\n\nANSWER: 259.2 m/s',
  },
  {
    id: 'math-005',
    category: 'math',
    prompt:
      'In how many different ways can a committee of 3 people be chosen from a group of 9? The order of selection does not matter. Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 84 }],
    reference: 'This is $\\binom{9}{3} = \\frac{9 \\cdot 8 \\cdot 7}{3!} = 84$.\n\nANSWER: 84',
    wrong: 'There are 9 choices for the first seat, 8 for the second and 7 for the third: 9 × 8 × 7 = 504.\n\nANSWER: 504',
  },
  {
    id: 'math-006',
    category: 'math',
    prompt:
      'A share price rises by 30% on Monday and then falls by 30% on Tuesday. What is the overall percentage change from the price before Monday\'s rise? Give a signed percentage, for example -5%. Finish with a line "ANSWER: <percentage>%".',
    checks: [{ type: 'number', value: -9, unit: '%' }],
    reference: 'After both days the price is 1.30 × 0.70 = 0.91 of the original, a 9% fall.\n\nANSWER: −9%',
    wrong: 'A 30% rise and a 30% fall cancel out.\n\nANSWER: 0%',
  },
  {
    id: 'math-007',
    category: 'math',
    prompt:
      'Pipe A alone fills an empty tank in 6 hours. Pipe B alone fills it in 9 hours. If both pipes are opened together, how many hours does it take to fill the empty tank? Give the answer as a decimal number of hours. Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 3.6 }],
    reference: 'Combined rate = 1/6 + 1/9 = 5/18 of the tank per hour, so the time is 18/5 = 3.6 hours.\n\nANSWER: 3.6',
    wrong: 'Average the two times: (6 + 9) / 2 = 7.5 hours.\n\nANSWER: 7.5',
  },
  {
    id: 'math-008',
    category: 'math',
    prompt:
      'You deposit $5,000 at 4% interest per year, compounded annually, and make no withdrawals. What is the balance after 3 years, in dollars rounded to the nearest cent? Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 5624.32, tolerance: 0.005 }],
    reference: '5000 × 1.04³ = 5000 × 1.124864 = 5624.32\n\n**Answer:** $5,624.32',
    wrong: 'Interest is 4% of 5000 = 200 per year, so 3 years add 600.\n\nANSWER: $5,600.00',
  },
  {
    id: 'math-009',
    category: 'math',
    prompt:
      'Two fair six-sided dice are rolled. What is the probability that the two numbers sum to 8? Give a fraction in lowest terms. Finish with a line "ANSWER: <fraction>".',
    checks: [{ type: 'number', value: 5 / 36 }],
    reference: 'The pairs are (2,6), (3,5), (4,4), (5,3), (6,2): 5 of 36 outcomes.\n\nANSWER: $\\frac{5}{36}$',
    wrong: 'Pairs: (2,6), (6,2), (3,5), (5,3), (4,4) counted twice → 6 outcomes.\n\nANSWER: 1/6',
  },
  {
    id: 'math-010',
    category: 'math',
    prompt:
      'A recipe uses 2.5 cups of flour to make 12 cookies. How many cups of flour are needed for 150 cookies at the same ratio? Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 31.25 }],
    reference: '150 / 12 = 12.5 batches, and 12.5 × 2.5 = 31.25 cups.\n\nANSWER: 31.25',
    wrong: 'About 12 batches of 2.5 cups is 30 cups.\n\nANSWER: 30',
  },
  {
    id: 'math-011',
    category: 'math',
    prompt: 'Compute 17³ − 13³. Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 2716 }],
    reference: '17³ = 4913 and 13³ = 2197, so the difference is $\\boxed{2716}$.',
    wrong: '17³ − 13³ = (17 − 13)³ = 4³ = 64.\n\nANSWER: 64',
  },
  {
    id: 'math-012',
    category: 'math',
    prompt:
      'Find the smallest positive integer that leaves a remainder of 2 when divided by 3, a remainder of 3 when divided by 5, and a remainder of 2 when divided by 7. Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 23 }],
    reference: 'Remainder 2 mod 3 and mod 7 means 2 mod 21: 2, 23, 44, … The first that is 3 mod 5 is 23.\n\nANSWER: 23',
    wrong: '53 works: 53 = 17 × 3 + 2 and 53 = 10 × 5 + 3.\n\nANSWER: 53',
  },
  {
    id: 'math-013',
    category: 'math',
    prompt: 'How many trailing zeros does 125! (125 factorial) have? Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 31 }],
    reference: 'Count factors of 5: ⌊125/5⌋ + ⌊125/25⌋ + ⌊125/125⌋ = 25 + 5 + 1 = 31.\n\nANSWER: 31',
    wrong: '⌊125/5⌋ + ⌊125/25⌋ = 25 + 5 = 30.\n\nANSWER: 30',
  },
  {
    id: 'math-014',
    category: 'math',
    prompt:
      'A train departs at 9:40 and arrives at 13:15 the same day, covering 286 km. What was its average speed in km/h, rounded to one decimal place? Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 79.8, tolerance: 0.05 }],
    reference: 'The trip takes 3 h 35 min = 3.5833 h. 286 / 3.5833 ≈ 79.81.\n\nANSWER: 79.8 km/h',
    wrong: 'The trip takes 3.35 hours, and 286 / 3.35 ≈ 85.37.\n\nANSWER: 85.4 km/h',
  },
  {
    id: 'math-015',
    category: 'math',
    prompt: 'Compute 4738 × 629 without a calculator. Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 2980202 }],
    reference: '4738 × 600 = 2,842,800\n4738 × 29 = 137,402\nTotal = 2,980,202\n\nANSWER: 2,980,202',
    wrong: '4738 × 600 = 2,842,800 and 4738 × 29 = 136,402, so the total is 2,979,202.\n\nANSWER: 2,979,202',
  },
  {
    id: 'math-016',
    category: 'math',
    prompt: 'What is the remainder when 7^100 is divided by 13? Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 9 }],
    reference:
      'By Fermat, 7¹² ≡ 1 (mod 13). 100 = 12 × 8 + 4, so 7¹⁰⁰ ≡ 7⁴ = 2401 ≡ 9 (mod 13).\n\n**ANSWER: 9**',
    wrong: 'By Fermat\'s little theorem, a large power of 7 reduces to 1 mod 13.\n\nANSWER: 1',
  },
  {
    id: 'math-017',
    category: 'math',
    prompt:
      '1 March 2023 was a Wednesday. What day of the week was 1 March 2024? Finish with a line "ANSWER: <day of the week>".',
    checks: [{ type: 'final_answer', accept: ['Friday'] }],
    reference: 'The period includes 29 February 2024, so it is 366 days = 52 weeks + 2 days. Wednesday + 2 = Friday.\n\nANSWER: Friday',
    wrong: '365 days is 52 weeks and 1 day, so it moves one day forward.\n\nANSWER: Thursday',
  },
  {
    id: 'math-018',
    category: 'math',
    prompt:
      'What is the sum of all integers from 1 to 250 inclusive that are divisible by 3 or by 5 (or both)? Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 14793 }],
    reference:
      'Multiples of 3: 3 × (83 × 84 / 2) = 10,458. Multiples of 5: 5 × (50 × 51 / 2) = 6,375. Multiples of 15 are counted twice: 15 × (16 × 17 / 2) = 2,040.\n10,458 + 6,375 − 2,040 = 14,793\n\nANSWER: 14793',
    wrong: 'Multiples of 3 sum to 10,458 and multiples of 5 sum to 6,375, so the total is 16,833.\n\nANSWER: 16833',
  },
  {
    id: 'math-019',
    category: 'math',
    prompt:
      'How many days are there from 14 February 2021 to 3 November 2021, counting 3 November but not 14 February? Finish with a line "ANSWER: <whole number>".',
    checks: [{ type: 'number', value: 262 }],
    reference:
      'Feb: 14 (15th–28th), Mar 31, Apr 30, May 31, Jun 30, Jul 31, Aug 31, Sep 30, Oct 31, Nov 3.\n14 + 31 + 30 + 31 + 30 + 31 + 31 + 30 + 31 + 3 = 262\n\nANSWER: 262',
    wrong: 'Counting both 14 February and 3 November gives 263 days.\n\nANSWER: 263',
  },
  {
    id: 'math-020',
    category: 'math',
    prompt:
      'An item has a list price of $249.99. It is discounted by 15%, and then 8.25% sales tax is added to the discounted price. What is the final price in dollars, rounded to the nearest cent? Finish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 230.02, tolerance: 0.005 }],
    reference: '249.99 × 0.85 = 212.4915, and 212.4915 × 1.0825 = 230.0220…\n\nANSWER: $230.02',
    wrong: 'Net change is −15% + 8.25% = −6.75%, so 249.99 × 0.9325 = 233.12.\n\nANSWER: $233.12',
  },
];
