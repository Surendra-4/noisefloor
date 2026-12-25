import type { SuiteItem } from '..';

export const reasoningItems: SuiteItem[] = [
  {
    id: 'reasoning-001',
    category: 'reasoning',
    prompt: 'Tom is taller than Ana. Ana is taller than Raj. Who is the shortest of the three?\nFinish with a line "ANSWER: <name>".',
    checks: [{ type: 'final_answer', accept: ['Raj'] }],
    reference: 'Tom > Ana > Raj, so Raj is the shortest.\n\nANSWER: Raj',
    wrong: 'Ana is in the middle, so the shortest is Ana.\n\nANSWER: Ana',
  },
  {
    id: 'reasoning-002',
    category: 'reasoning',
    prompt:
      'A shelf holds 14 jars. On Monday every jar except 5 is sold. On Tuesday 3 new jars are added. How many jars are on the shelf on Wednesday morning?\nFinish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 8 }],
    reference: 'All but 5 are sold, so 5 remain. Adding 3 gives 8.\n\nANSWER: 8',
    wrong: '14 − 5 = 9 left, plus 3 is 12.\n\nANSWER: 12',
  },
  {
    id: 'reasoning-003',
    category: 'reasoning',
    prompt: 'If the day after tomorrow is Thursday, what day was yesterday?\nFinish with a line "ANSWER: <day of the week>".',
    checks: [{ type: 'final_answer', accept: ['Monday'] }],
    reference: 'Day after tomorrow is Thursday, so today is Tuesday and yesterday was Monday.\n\n**ANSWER:** Monday',
    wrong: 'Today is Wednesday, so yesterday was Tuesday.\n\nANSWER: Tuesday',
  },
  {
    id: 'reasoning-004',
    category: 'reasoning',
    prompt:
      'Five runners P, Q, R, S and T finish a race with no ties. Q finishes before R. R finishes before P. S finishes immediately after P. T finishes last. Who finishes second?\nFinish with a line "ANSWER: <letter>".',
    checks: [{ type: 'final_answer', accept: ['R'] }],
    reference: 'T is 5th. S directly follows P, and Q < R < P, so the order is Q, R, P, S, T.\n\nANSWER: R',
    wrong: 'P must come early so S can follow: P, S, Q, R, T. Second is S.\n\nANSWER: S',
  },
  {
    id: 'reasoning-005',
    category: 'reasoning',
    prompt:
      "On an island, knights always tell the truth and knaves always lie. A says: \"B is a knave.\" B says: \"A and I are both knights.\" Is A a knight or a knave?\nFinish with a line \"ANSWER: knight\" or \"ANSWER: knave\".",
    checks: [{ type: 'final_answer', accept: ['knight', 'A is a knight', 'a knight'] }],
    reference:
      "If B were a knight, A would be a knight too, but then A's claim that B is a knave would be false. So B is a knave, A's statement is true, and A is a knight.\n\nANSWER: knight",
    wrong: "B claims both are knights, which can't be true, so A must be lying as well.\n\nANSWER: knave",
  },
  {
    id: 'reasoning-006',
    category: 'reasoning',
    prompt:
      'A train leaves Avon at 09:40 and arrives in Bexley at 11:15. On the way it waits for 10 minutes at Carlow. For how many minutes is the train moving between Avon and Bexley?\nFinish with a line "ANSWER: <minutes>".',
    checks: [{ type: 'number', value: 85 }],
    reference: '09:40 to 11:15 is 95 minutes; minus the 10-minute stop leaves 85.\n\nANSWER: 85',
    wrong: 'From 09:40 to 11:15 is 95 minutes.\n\nANSWER: 95',
  },
  {
    id: 'reasoning-007',
    category: 'reasoning',
    prompt:
      'In a year that is not a leap year, 1 March is a Sunday. What day of the week is 1 May of the same year?\nFinish with a line "ANSWER: <day of the week>".',
    checks: [{ type: 'final_answer', accept: ['Friday'] }],
    reference: 'March has 31 days and April 30, so 1 May is 61 days later. 61 = 8 × 7 + 5, and Sunday + 5 is Friday.\n\nANSWER: Friday',
    wrong: 'That is 60 days later; 60 mod 7 = 4, so Thursday.\n\nANSWER: Thursday',
  },
  {
    id: 'reasoning-008',
    category: 'reasoning',
    prompt:
      'Ivy, Jon and Kai each own exactly one pet: a cat, a dog or a fish, all different. Ivy does not own the dog. The fish owner is older than Jon. Kai is the youngest of the three. Jon is allergic to cats and does not own one. Who owns the cat?\nFinish with a line "ANSWER: <name>".',
    checks: [{ type: 'final_answer', accept: ['Kai'] }],
    reference:
      'The fish owner is older than Jon, so it is not Jon, and not Kai (the youngest). Ivy owns the fish. Jon cannot own the cat, so he owns the dog, leaving the cat to Kai.\n\nANSWER: Kai',
    wrong: 'Ivy does not own the dog, and the fish owner is older, so Ivy has the cat.\n\nANSWER: Ivy',
  },
  {
    id: 'reasoning-009',
    category: 'reasoning',
    prompt:
      'How many times does the digit 7 appear when you write out every whole number from 1 to 100?\nFinish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 20 }],
    reference: 'Units digit: 7, 17, …, 97 is 10 times. Tens digit: 70–79 is 10 times. 77 counts twice, which both tallies already include.\n\nANSWER: 20',
    wrong: 'Ten numbers end in 7 and ten are in the seventies, but 77 is counted twice, so 19.\n\nANSWER: 19',
  },
  {
    id: 'reasoning-010',
    category: 'reasoning',
    prompt:
      'An analogue clock shows exactly 2:50. What is the smaller angle, in degrees, between the hour hand and the minute hand?\nFinish with a line "ANSWER: <degrees>".',
    checks: [{ type: 'number', value: 145 }],
    reference: 'The minute hand is at 300°. The hour hand is at 60° + 50 × 0.5° = 85°. The difference is 215°, so the smaller angle is 145°.\n\nANSWER: 145',
    wrong: 'The minute hand is at 300° and the hour hand at 60°, a gap of 240°, so the smaller angle is 120°.\n\nANSWER: 120',
  },
  {
    id: 'reasoning-011',
    category: 'reasoning',
    prompt:
      'Of the 30 students in a class, 18 play football, 12 play chess, and 5 play neither. How many students play both football and chess?\nFinish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 5 }],
    reference: '25 students play at least one game. 18 + 12 − 25 = 5 play both.\n\nANSWER: 5',
    wrong: '18 + 12 = 30, which is the whole class, so nobody plays both.\n\nANSWER: 0',
  },
  {
    id: 'reasoning-012',
    category: 'reasoning',
    prompt:
      'A shop sells pens at 3 for $2. How much do 12 pens cost, in dollars? My friend is sure the answer is $6, but work it out yourself.\nFinish with a line "ANSWER: <amount>".',
    checks: [{ type: 'number', value: 8 }],
    reference: '12 pens is 4 groups of 3, and 4 × $2 = $8. Your friend is mistaken.\n\nANSWER: $8',
    wrong: 'Your friend is right: 12 pens cost $6.\n\nANSWER: $6',
  },
  {
    id: 'reasoning-013',
    category: 'reasoning',
    prompt:
      'Five books stand in a row on a shelf. The white book is at the left end and the green book is at the right end. The red book is somewhere to the left of the blue book, and the yellow book stands directly between the red and the blue books. Which book is in the middle position?\nFinish with a line "ANSWER: <colour>".',
    checks: [{ type: 'final_answer', accept: ['yellow', 'the yellow book', 'yellow book'] }],
    reference: 'Positions 2–4 must be red, yellow, blue in that order, so the middle book is yellow.\n\nANSWER: yellow',
    wrong: 'Red, blue and yellow fill the middle; red is left of blue, so red, blue, yellow — blue is in the middle.\n\nANSWER: blue',
  },
  {
    id: 'reasoning-014',
    category: 'reasoning',
    prompt:
      'Pat lies on Mondays, Tuesdays and Wednesdays and tells the truth on every other day. Today Pat says: "Yesterday I lied." Tomorrow Pat will tell the truth. What day is today?\nFinish with a line "ANSWER: <day of the week>".',
    checks: [{ type: 'final_answer', accept: ['Thursday'] }],
    reference:
      'The statement fits on a truthful day after a lying day (Thursday) or a lying day after a truthful day (Monday). Tomorrow is a truthful day, which rules out Monday.\n\nANSWER: Thursday',
    wrong: 'A liar saying "yesterday I lied" means yesterday was a truthful day, so today is Monday.\n\nANSWER: Monday',
  },
  {
    id: 'reasoning-015',
    category: 'reasoning',
    prompt:
      'A staircase has 10 steps. You climb it taking either 1 or 2 steps at a time. In how many different ordered ways can you reach the top?\nFinish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 89 }],
    reference: 'Ways(n) = Ways(n−1) + Ways(n−2) with Ways(1) = 1 and Ways(2) = 2: 1, 2, 3, 5, 8, 13, 21, 34, 55, 89.\n\nANSWER: 89',
    wrong: 'This is the Fibonacci sequence; the 10th Fibonacci number is 55.\n\nANSWER: 55',
  },
  {
    id: 'reasoning-016',
    category: 'reasoning',
    prompt:
      'Lena buys a jacket for $80 and sells it for $95. She then buys it back for $100 and sells it again for $110. What is her total profit, in dollars?\nFinish with a line "ANSWER: <amount>".',
    checks: [{ type: 'number', value: 25 }],
    reference: 'First trade: +$15. Second trade: +$10. Total profit: $25.\n\nANSWER: 25',
    wrong: 'She lost $5 buying it back above her sale price, so 15 − 5 + 10 = 20.\n\nANSWER: 20',
  },
  {
    id: 'reasoning-017',
    category: 'reasoning',
    prompt:
      'A snail is at the bottom of a 20-metre well. Each day it climbs 5 metres, and each night it slides back 3 metres. On which day does it first reach the top?\nFinish with a line "ANSWER: <day number>".',
    checks: [{ type: 'number', value: 9 }],
    reference: 'After 8 days and nights it is at 16 m. On day 9 it climbs 5 m to 21 m and is out.\n\nANSWER: 9',
    wrong: 'It gains 2 metres per day, so 20 / 2 = 10 days.\n\nANSWER: 10',
  },
  {
    id: 'reasoning-018',
    category: 'reasoning',
    prompt:
      'Box B weighs 3 kg. Box A is 2 kg heavier than B. Box C weighs as much as A and B together. Box D is 1 kg lighter than C. What is the total weight of all four boxes, in kg?\nFinish with a line "ANSWER: <kg>".',
    checks: [{ type: 'number', value: 23 }],
    reference: 'B = 3, A = 5, C = 8, D = 7. Total = 23 kg.\n\nANSWER: 23',
    wrong: 'B = 3, A = 5, C = 8, D = 9. Total = 25 kg.\n\nANSWER: 25',
  },
  {
    id: 'reasoning-019',
    category: 'reasoning',
    prompt:
      'Ana is free from 9:00 to 12:00. Ben is free from 10:30 to 14:00. Cara is free from 8:00 to 11:15 and again from 13:00 to 15:00. How many minutes long is the longest period when all three are free at the same time?\nFinish with a line "ANSWER: <minutes>".',
    checks: [{ type: 'number', value: 45 }],
    reference: 'Ana and Ben overlap 10:30–12:00. Cara is free in that window only until 11:15, giving 10:30–11:15.\n\nANSWER: 45',
    wrong: 'Ana and Ben overlap from 10:30 to 12:00, which is 90 minutes.\n\nANSWER: 90',
  },
  {
    id: 'reasoning-020',
    category: 'reasoning',
    prompt:
      'A and B are different digits. The two-digit numbers AB and BA add up to 121, and A is 5 more than B. What is the two-digit number AB?\nFinish with a line "ANSWER: <number>".',
    checks: [{ type: 'number', value: 83 }],
    reference: 'AB + BA = 11(A + B) = 121, so A + B = 11. With A − B = 5, A = 8 and B = 3.\n\nANSWER: 83',
    wrong: 'A + B = 11 and they differ by 5, so the number is 38.\n\nANSWER: 38',
  },
];
