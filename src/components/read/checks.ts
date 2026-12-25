import { CHECK_KINDS, type Check } from '@/core/suite/checks';

const q = (s: string) => `“${s}”`;
const json = (v: unknown) => JSON.stringify(v);

/** One check in words, e.g. `Final answer is “Raj”`, using the labels the monitor form shows. */
export function describeCheck(check: Check): string {
  const label = CHECK_KINDS[check.type].label;
  switch (check.type) {
    case 'equals':
    case 'contains':
    case 'not_contains':
      return `${label} ${q(check.value)}`;
    case 'regex':
    case 'not_regex':
      return `${label} /${check.pattern}/${check.flags ?? ''}`;
    case 'final_answer':
      return `${label} ${check.accept.map(q).join(' or ')}`;
    case 'number':
      return `${label} ${check.value}${check.unit ? ` ${check.unit}` : ''}${check.tolerance ? ` (± ${check.tolerance})` : ''}`;
    case 'json_valid':
    case 'not_refusal':
      return label;
    case 'json_equals':
      return `${label} ${json(check.value)}`;
    case 'json_path':
      return `${label}: ${check.path} = ${json(check.value)}`;
    case 'count': {
      const range =
        check.min !== undefined && check.max !== undefined
          ? check.min === check.max
            ? `exactly ${check.min}`
            : `${check.min} to ${check.max}`
          : check.min !== undefined
            ? `at least ${check.min}`
            : `at most ${check.max}`;
      return `${label}: ${range} ${check.of}`;
    }
  }
}
