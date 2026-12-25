import { ProseTable } from '@/components/read/ReadPage';
import { fmt } from '@/content/numbers';
import { EXAMPLES, P, pts } from '@/content/sample-size';

/**
 * What a before-and-after comparison can see at pass rate `P`: one table, shown by the three guides that
 * discuss sample size, so it reads the same everywhere.
 */
export function SampleSizeTable() {
  return (
    <ProseTable caption={`What a before-and-after comparison can see, at an ${fmt(P * 100)}% pass rate`}>
      <thead>
        <tr>
          <th scope="col">Sample on each side</th>
          <th scope="col" data-num>
            Answers
          </th>
          <th scope="col" data-num>
            95% margin
          </th>
          <th scope="col" data-num>
            Drop caught 4 times in 5
          </th>
        </tr>
      </thead>
      <tbody>
        {EXAMPLES.map((e) => (
          <tr key={e.n}>
            <th scope="row">{e.label}</th>
            <td data-num>{fmt(e.n)}</td>
            <td data-num>&plusmn;{pts(e.margin)}</td>
            <td data-num>{pts(e.detectable)}</td>
          </tr>
        ))}
      </tbody>
    </ProseTable>
  );
}
