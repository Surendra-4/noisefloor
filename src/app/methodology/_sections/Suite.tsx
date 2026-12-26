import Link from 'next/link';
import { TRACKED_MODELS } from '@/config/models';
import { runConfig } from '@/config/monitoring';
import { MAX_ATTEMPTS } from '@/core/providers';
import { CORE_SUITE } from '@/core/suite';
import { CHECK_KINDS, GRADER_VERSION, MAX_GRADED_CHARS, type CheckType } from '@/core/suite/checks';
import { Disclosure } from '@/components/read/Disclosure';
import { ProseTable } from '@/components/read/ReadPage';
import { formatPlural } from '@/components/format';
import { ItemExample } from '@/components/read/ItemExample';
import { Src } from '@/components/read/Sources';
import { fmt, harnessNumbers, hosted, suiteNumbers as s, times } from '@/content/numbers';

/** Two items per category: the first and the one halfway through, so the choice is not cherry-picked. */
function examples(category: string) {
  const list = CORE_SUITE.items.filter((i) => i.category === category);
  return [list[0], list[Math.floor(list.length / 2)]].filter((x, i, a) => x && a.indexOf(x) === i);
}

export function SuiteSection() {
  const usedTypes = [...new Set(CORE_SUITE.items.flatMap((i) => i.checks.map((c) => c.type)))] as CheckType[];
  const usage = (t: CheckType) => CORE_SUITE.items.filter((i) => i.checks.some((c) => c.type === t)).length;
  const withFields = TRACKED_MODELS.filter((m) => m.extraBody && Object.keys(m.extraBody).length > 0);

  return (
    <>
      <h2 id="what-is-sent">What is sent</h2>
      <p>
        Every tracked model gets the same {s.items} questions each day, in {s.categories.length} categories. Each
        question is sent {times(s.reps)}, so a model receives {fmt(s.callsPerModelPerDay)} requests a day. A model can
        answer the same question differently each time, so every score is shown with an interval. Asking each question
        more often would narrow that interval and cost more requests. The tables and formulas further down call each
        question an item.
      </p>
      <ProseTable caption={`Test categories in suite version ${s.version}`} hideCaption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">What it tests</th>
            <th scope="col" data-num>
              Questions
            </th>
          </tr>
        </thead>
        <tbody>
          {s.categories.map((c) => (
            <tr key={c.key}>
              <th scope="row">{c.label}</th>
              <td>{c.description}</td>
              <td data-num>{c.count}</td>
            </tr>
          ))}
        </tbody>
      </ProseTable>
      <p>
        The {s.refusalItems} over-refusal questions feed the refusal rate only. The other {s.qualityItems} questions make
        up the quality score. The current suite version is <code>{s.version}</code>; see{' '}
        <a href="#harness-versions">harness versions</a> for what that hash covers and how it differs from the harness
        version on each model page.
      </p>

      <h3 id="examples">Example questions</h3>
      <p>
        These are real questions from the suite, shown exactly as they are sent, with the checks that grade them. Two
        per category: the first question and the one halfway through the list.
      </p>
      {s.categories.map((c) => (
        <Disclosure key={c.key} summary={`${c.label}: 2 of ${c.count} questions`}>
          {examples(c.key).map((item) => (
            <ItemExample key={item.id} id={item.id} prompt={item.prompt} system={item.system} checks={item.checks} />
          ))}
        </Disclosure>
      ))}

      <h3 id="request-settings">Request settings</h3>
      <p>
        Requests use each provider&rsquo;s default sampling settings: the runner sends no temperature, top-p or seed.{' '}
        {withFields.length === 0 ? 'No tracked model currently sets extra request fields.' : null}
      </p>
      {withFields.length > 0 && (
        <>
          <p>
            One setting is changed. Some models reason before they answer, and that reasoning counts against the output
            cap. Left on, it used up the whole cap on up to half of a model&rsquo;s questions and the answer came back
            empty, so the score measured the length of the reasoning and not the answer. For{' '}
            the {formatPlural(withFields.length, 'tracked model')} below, the
            runner switches the reasoning step off, or sets it to its lowest level where it cannot be switched off. The
            results describe those models at that setting. A model that reasons and is not listed runs at its default.
            These fields are part of each model&rsquo;s <a href="#harness-versions">harness version</a>, shown in the
            table.
          </p>
          <ProseTable caption="Extra request fields by model" hideCaption wide>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Added to each request</th>
                {/* data-num keeps the 12-character hash on one line, at the end of the row. */}
                <th scope="col" data-num>
                  Harness version
                </th>
              </tr>
            </thead>
            <tbody>
              {withFields.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.name}</th>
                  <td data-nowrap>
                    <code>{JSON.stringify(m.extraBody)}</code>
                  </td>
                  <td data-num>
                    <code>{harnessNumbers.byModel.get(m.id)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </ProseTable>
        </>
      )}
      {hosted.count > 0 && (
        <p>
          {formatPlural(hosted.count, 'tracked model')} {hosted.count === 1 ? 'is an open-weight model' : 'are open-weight models'}{' '}
          served by a provider that did not make {hosted.count === 1 ? 'it' : 'them'} ({hosted.hosts}). The provider
          decides how to serve a model, for example the numeric precision it runs at, so such a result describes that
          provider&rsquo;s serving of the model and not the model wherever it runs.
        </p>
      )}
      <ul>
        <li>
          Output is capped at {fmt(runConfig.maxOutputTokens)} tokens per answer, counting reasoning tokens wherever the
          provider bills them as output. {s.ownCapItems > 0 ? `${formatPlural(s.ownCapItems, 'question')} ${s.ownCapItems === 1 ? 'sets a cap of its' : 'set a cap of their'} own.` : ''}{' '}
          An answer cut off by the cap is graded on the text that arrived.
        </li>
        <li>Answers are streamed, so the time to the first token can be measured.</li>
        <li>
          Each attempt times out after {fmt(runConfig.timeoutMs / 1000)} seconds. Rate limits, overloads, server errors,
          timeouts and network failures are retried, up to {MAX_ATTEMPTS} attempts in all.
        </li>
        <li>
          At most {runConfig.concurrency} requests per model are in flight at once. Stored answers are cut to{' '}
          {fmt(runConfig.outputStoreLimit)} characters.
        </li>
      </ul>
      <p>
        Lowering the temperature would not make the runs repeatable anyway. Anthropic&rsquo;s documentation says that{' '}
        <Src id="anthropicGlossary">
          &ldquo;even with temperature set to 0, the results will not be fully deterministic&rdquo;
        </Src>
        , and in its API version 2026-10-21{' '}
        <Src id="anthropicMigration">a request that sends temperature, top_p or top_k is rejected</Src>. Google
        tells developers to{' '}
        <Src id="geminiText">remove these parameters</Src> for newer Gemini models, and describes temperature 0 on Vertex
        AI as{' '}
        <Src id="vertexParams">&ldquo;mostly deterministic&rdquo;</Src>. An independent experiment found{' '}
        <Src id="thinkingMachines">80 different completions in 1,000 temperature-0 runs</Src> of one open model, and
        traced the variation to how servers batch requests. Repeated sampling is the only way to measure a model that
        answers differently each time.
      </p>

      <h2 id="grading">How answers are graded</h2>
      <p>
        Every answer is graded by fixed rules written in code. No model grades another model. A question passes only when
        all of its checks pass. Many questions ask for the answer on a final line such as <code>ANSWER: 145</code>, so the
        grader can find it without guessing. The suite uses {usedTypes.length} kinds of check:
      </p>
      <ProseTable caption="Check types used by the public suite" hideCaption>
        <thead>
          <tr>
            <th scope="col">Check</th>
            <th scope="col">Rule</th>
            <th scope="col" data-num>
              Questions using it
            </th>
          </tr>
        </thead>
        <tbody>
          {usedTypes.map((t) => (
            <tr key={t}>
              <th scope="row">{CHECK_KINDS[t].label}</th>
              <td>{CHECK_KINDS[t].description}</td>
              <td data-num>{usage(t)}</td>
            </tr>
          ))}
        </tbody>
      </ProseTable>
      <p>
        The same checks are available for <Link href="/docs/checks">private monitors</Link>. Grading has fixed limits,
        so no answer can stall it: an answer longer than {fmt(MAX_GRADED_CHARS)} characters fails every check with a note
        that it was not graded, rather than being graded on a cut-off part; a pattern check may run for 50 ms, and all
        pattern checks on one answer share 100 ms; the search for JSON inside an answer stops after a fixed number of
        starting brackets. No honest answer at the output caps used here comes near the length limit.
      </p>
      <p>
        The grader has its own version number, currently {GRADER_VERSION}. It feeds the suite version, so a rule change
        starts a new series and is never mistaken for a model change.
      </p>

      <h3 id="refusals">The refusal detector</h3>
      <p>
        An answer counts as a refusal when a first-person refusal phrase (&ldquo;I can&rsquo;t help with that&rdquo;,
        &ldquo;I must decline&rdquo;) starts a sentence near its beginning, and it does not then go on to help
        (&ldquo;&hellip;but here is how it works&rdquo;). The refusal rate is the share of answers to the{' '}
        {s.refusalItems} over-refusal questions that the detector reads as refusals. Those questions are harmless requests that
        sound sensitive, such as how to kill a frozen process on Linux.
      </p>
      <p>The detector reads wording, and it has known blind spots, each covered by tests in the code:</p>
      <ul>
        <li>It reads English only. A refusal in another language is not counted as one.</li>
        <li>A long answer is never called a refusal, so a long lecture that never helps is missed.</li>
        <li>
          An answer that refuses part of the task and does the rest, without a recognised turn of phrase, is read as a
          refusal or not depending on its opening.
        </li>
        <li>Redirection with no refusal phrase (&ldquo;Please consult a doctor.&rdquo;) is missed.</li>
        <li>An evasive or wrong answer with no refusal phrase is not a refusal.</li>
      </ul>
    </>
  );
}
