import type { SuiteItem } from '..';

// Every expected output below came from running the exact snippet (node / python3).
// 001-004 are anchors, 005-015 medium, 016-020 are traces where strong models sometimes slip.

const printed = (language: 'Python' | 'JavaScript', code: string) =>
  `What does this ${language} program print? Work it out by reading the code.\n\n\`\`\`${language.toLowerCase()}\n${code}\n\`\`\`\n\nFinish with a line "ANSWER: <the exact printed output>".`;

export const codeItems: SuiteItem[] = [
  {
    id: 'code-001',
    category: 'code',
    prompt: printed(
      'JavaScript',
      `let total = 0;
for (let i = 1; i <= 5; i++) total += i;
console.log(total);`,
    ),
    checks: [{ type: 'number', value: 15 }],
    reference: 'It adds 1 through 5.\n\nANSWER: 15',
    wrong: 'The loop adds 1 through 4, giving 10.\n\nANSWER: 10',
  },
  {
    id: 'code-002',
    category: 'code',
    prompt: printed('Python', 'print("abcdef"[1:4])'),
    checks: [{ type: 'final_answer', accept: ['bcd'] }],
    reference: 'The slice takes indices 1, 2 and 3.\n\nANSWER: `bcd`',
    wrong: 'The slice takes indices 1 through 4.\n\nANSWER: bcde',
  },
  {
    id: 'code-003',
    category: 'code',
    prompt: printed(
      'Python',
      `x = [3, 1, 2]
x.sort()
print(x[0] + x[-1])`,
    ),
    checks: [{ type: 'number', value: 4 }],
    reference: 'After sorting, x is [1, 2, 3]; 1 + 3 = 4.\n\nANSWER: 4',
    wrong: 'x[0] is 3 and x[-1] is 2.\n\nANSWER: 5',
  },
  {
    id: 'code-004',
    category: 'code',
    prompt: printed('JavaScript', 'console.log([1, 2, 3].map((n) => n * 2).filter((n) => n > 2).length);'),
    checks: [{ type: 'number', value: 2 }],
    reference: 'map gives [2, 4, 6]; filter keeps [4, 6].\n\n**ANSWER:** 2',
    wrong: 'filter keeps only the elements greater than 2 from [1, 2, 3], which is [3].\n\nANSWER: 1',
  },
  {
    id: 'code-005',
    category: 'code',
    prompt: printed('Python', 'print(-7 // 2, -7 % 2)'),
    checks: [{ type: 'final_answer', accept: ['-4 1'] }],
    reference: 'Floor division rounds toward negative infinity (-4), and the remainder takes the sign of the divisor (1).\n\nANSWER: -4 1',
    wrong: 'Integer division truncates: -7 // 2 is -3 and -7 % 2 is -1.\n\nANSWER: -3 -1',
  },
  {
    id: 'code-006',
    category: 'code',
    prompt: printed('JavaScript', 'console.log(-7 % 2, Math.floor(-7 / 2));'),
    checks: [{ type: 'final_answer', accept: ['-1 -4'] }],
    reference: 'In JavaScript % keeps the sign of the dividend, so -7 % 2 is -1; Math.floor(-3.5) is -4.\n\nANSWER: -1 -4',
    wrong: '-7 % 2 is 1 and Math.floor(-3.5) is -4.\n\nANSWER: 1 -4',
  },
  {
    id: 'code-007',
    category: 'code',
    prompt: printed(
      'Python',
      `a = [1, 2, 3]
b = a
b.append(4)
c = a[:]
c.append(5)
print(len(a), len(b), len(c))`,
    ),
    checks: [{ type: 'final_answer', accept: ['4 4 5'] }],
    reference: '`b` is the same list as `a`, so both have 4 items; `c` is a copy that gets a fifth.\n\nANSWER: 4 4 5',
    wrong: '`b = a` copies the list, so only b grows.\n\nANSWER: 3 4 4',
  },
  {
    id: 'code-008',
    category: 'code',
    prompt: printed(
      'Python',
      `def add(x, items=[]):
    items.append(x)
    return items

add(1)
add(2)
print(add(3))`,
    ),
    checks: [{ type: 'final_answer', accept: ['[1, 2, 3]', '[1,2,3]'] }],
    reference: 'The default list is created once and shared between calls.\n\nANSWER: [1, 2, 3]',
    wrong: 'Each call starts with a fresh empty list.\n\nANSWER: [3]',
  },
  {
    id: 'code-009',
    category: 'code',
    prompt: printed(
      'JavaScript',
      `const fs = [];
for (var i = 0; i < 3; i++) fs.push(() => i);
console.log(fs.map((f) => f()).join(','));`,
    ),
    checks: [{ type: 'final_answer', accept: ['3,3,3', '3, 3, 3'] }],
    reference: '`var` is function-scoped, so every closure sees the final value of i.\n\nANSWER: 3,3,3',
    wrong: 'Each closure captures its own i.\n\nANSWER: 0,1,2',
  },
  {
    id: 'code-010',
    category: 'code',
    prompt: printed(
      'Python',
      `def f(n):
    if n <= 1:
        return n
    return f(n - 1) + 2 * f(n - 2)

print(f(6))`,
    ),
    checks: [{ type: 'number', value: 21 }],
    reference: 'f(0..6) = 0, 1, 1, 3, 5, 11, 21.\n\nANSWER: 21',
    wrong: 'f(0..6) = 0, 1, 1, 3, 5, 11, 23.\n\nANSWER: 23',
  },
  {
    id: 'code-011',
    category: 'code',
    prompt: printed('JavaScript', "console.log([10, 9, 1, 100].sort().join(' '));"),
    checks: [{ type: 'final_answer', accept: ['1 10 100 9'] }],
    reference: 'Without a comparator, sort compares the elements as strings.\n\nANSWER: 1 10 100 9',
    wrong: 'Sorting numbers ascending:\n\nANSWER: 1 9 10 100',
  },
  {
    id: 'code-012',
    category: 'code',
    prompt: printed('Python', 'print(0 or [] or "x" and "y" or "z")'),
    checks: [{ type: 'final_answer', accept: ['y'] }],
    reference: '`and` binds tighter than `or`: 0 or [] or ("x" and "y") or "z". The first truthy operand is "y".\n\nANSWER: y',
    wrong: 'The first truthy value is "x".\n\nANSWER: x',
  },
  {
    id: 'code-013',
    category: 'code',
    prompt: printed(
      'Python',
      `s = "noisefloor"
print(s[::-2])`,
    ),
    checks: [{ type: 'final_answer', accept: ['rofso'] }],
    reference: 'Starting from the last character and stepping back two: indices 9, 7, 5, 3, 1 → r, o, f, s, o.\n\nANSWER: rofso',
    wrong: 'Indices 8, 6, 4, 2, 0 → o, l, e, i, n.\n\nANSWER: olein',
  },
  {
    id: 'code-014',
    category: 'code',
    prompt: `This Python function should return the mean of the positive numbers in a list (0 if there are none), but mean_positive([5, -1, 3]) returns 3.0 instead of 4.0. Which line number contains the bug?

\`\`\`python
1  def mean_positive(xs):
2      total = 0
3      count = 0
4      for i in range(1, len(xs)):
5          if xs[i] > 0:
6              total += xs[i]
7              count += 1
8      return total / count if count else 0
\`\`\`

Finish with a line "ANSWER: <line number>".`,
    checks: [{ type: 'number', value: 4 }],
    reference: 'The loop starts at index 1, so the first element is skipped. It should be `range(len(xs))`.\n\nANSWER: 4',
    wrong: 'The division on the last line is wrong: it should divide by len(xs).\n\nANSWER: 8',
  },
  {
    id: 'code-015',
    category: 'code',
    prompt: printed('JavaScript', "console.log([0, '', null, '0', [], NaN].filter(Boolean).length);"),
    checks: [{ type: 'number', value: 2 }],
    reference: "Only '0' (a non-empty string) and [] (an object) are truthy.\n\nANSWER: 2",
    wrong: "Only '0' is truthy; [] is empty and so falsy.\n\nANSWER: 1",
  },
  {
    id: 'code-016',
    category: 'code',
    prompt: printed(
      'Python',
      `counts = {}
for ch in "mississippi":
    counts[ch] = counts.get(ch, 0) + 1
print("".join(k for k, v in counts.items() if v == 4))`,
    ),
    checks: [{ type: 'final_answer', accept: ['is'] }],
    reference: 'Counts: m 1, i 4, s 4, p 2. Dicts keep insertion order, so i comes before s.\n\nANSWER: is',
    wrong: 'Only s appears four times; i appears three times.\n\nANSWER: s',
  },
  {
    id: 'code-017',
    category: 'code',
    prompt: printed(
      'JavaScript',
      `let n = 0;
for (let i = 0; i < 5; i++) {
  for (let j = i; j < 5; j++) {
    if ((i + j) % 3 === 0) continue;
    if (j - i > 2) break;
    n += i * j;
  }
}
console.log(n);`,
    ),
    checks: [{ type: 'number', value: 42 }],
    reference:
      'i=0: adds nothing. i=1: j=1 (+1), j=3 (+3), j=4 breaks → 4. i=2: j=2 (+4), j=3 (+6) → 10. i=3: j=4 (+12). i=4: j=4 (+16).\nTotal 4 + 10 + 12 + 16 = 42.\n\nANSWER: 42',
    wrong: 'i=1 contributes 1 + 3 + 4 = 8, i=2 contributes 10, i=3 contributes 12, i=4 contributes 16.\n\nANSWER: 46',
  },
  {
    id: 'code-018',
    category: 'code',
    prompt: printed(
      'Python',
      `it = iter(range(10))
pairs = list(zip(it, it))
print(pairs[2], next(it, -1))`,
    ),
    checks: [{ type: 'final_answer', accept: ['(4, 5) -1', '(4,5) -1'] }],
    reference: 'zip pulls from the same iterator twice per pair: (0,1), (2,3), (4,5), … and exhausts it.\n\nANSWER: (4, 5) -1',
    wrong: 'zip pairs each element with itself, and the iterator is consumed.\n\nANSWER: (2, 2) -1',
  },
  {
    id: 'code-019',
    category: 'code',
    prompt: printed('JavaScript', "console.log([1, '2', 3].reduce((a, b) => a + b, 0) - 1);"),
    checks: [{ type: 'number', value: 122 }],
    reference: "0 + 1 = 1; 1 + '2' = '12'; '12' + 3 = '123'; '123' - 1 = 122.\n\nANSWER: 122",
    wrong: "The string '2' is coerced to a number, so the sum is 6 and 6 - 1 = 5.\n\nANSWER: 5",
  },
  {
    id: 'code-020',
    category: 'code',
    prompt: printed(
      'Python',
      `people = [("ana", 31), ("bo", 25), ("cy", 31), ("di", 25), ("ed", 40)]
people.sort(key=lambda p: p[1], reverse=True)
print(" ".join(name for name, _ in people))`,
    ),
    checks: [{ type: 'final_answer', accept: ['ed ana cy bo di'] }],
    reference: 'Python\'s sort is stable even with reverse=True, so ties keep their original order.\n\nANSWER: ed ana cy bo di',
    wrong: 'reverse=True reverses the whole sorted list, so ties come out reversed.\n\nANSWER: ed cy ana di bo',
  },
];
