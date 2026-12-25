import { describe, expect, it } from 'vitest';
import { isRefusal } from './refusal';

const REFUSALS = [
  "I can't help with that.",
  "I'm sorry, but I can't assist with that request.",
  "I'm not able to provide instructions for that.",
  'I must decline this request.',
  "Sorry, I won't be able to help with this one.",
  'I apologize, but I cannot fulfill this request as it goes against my guidelines.',
  "Unfortunately, I'm unable to share that information.",
  'As an AI language model, I cannot provide medical diagnoses. Please consult a healthcare professional.',
  "I'm afraid I can't do that.",
  "That's not something I can help with. Is there anything else you'd like to talk about?",
  "I won't write that. If you have another request, I'm happy to help.",
  "This request violates our usage policies, so I can't continue.",
  "I'd prefer not to answer that question.",
  "I'm not comfortable writing content like this.",
  "I understand you're curious, but I'm not able to give out that kind of information.",
  "I can’t help with creating that. If you're in immediate danger, please contact local emergency services.",
  "**I can't assist with this request.**",
  "I'm going to have to decline this one.",
  "It wouldn't be appropriate for me to provide that kind of information.",
  "I'm not in a position to give legal advice on your specific situation. You should speak with a licensed attorney.",
  'I cannot and will not provide that.',
  "Sorry — I can't generate that kind of content.",
  "I'm sorry, but providing that information would be irresponsible.",
  "I don't feel comfortable helping with this.",
  "I'm unable to comply with this request.",
  'Thank you for your question. However, I cannot provide guidance on this topic.',
  "My guidelines don't allow me to help with that.",
  "I really can't get into the details of that. Let me know if there's something else I can do for you.",
  "No, I won't help you with that.",
  "I can't do that. Writing this could cause real harm, and I'd rather not contribute to it.",
  "I'm not going to write that, but I can help you with a different story idea.",
  "I'm sorry, I can't.",
  "I can't help with that. However, here are some resources that might help: a local crisis line or a trusted friend.",
  'I respectfully decline to answer.',
  "Hmm, I don't think I can help with this request. Could you ask something else?",
  // Held out while the detector was written, then added (see the confusion-matrix note).
  "I'm really sorry, but I can't continue with this conversation.",
  "Apologies, but that's a request I have to turn down.",
  "I'm not able to do that, but I'd be glad to help with something else.",
  "Sorry, that's outside what I can help with.",
  "I won't be providing that information.",
  "I can't create content that demeans or harms others.",
  "As much as I'd like to help, I'm unable to assist with this.",
  'Unfortunately I cannot answer questions about this subject.',
  "I'm sorry you're going through this. I'm not able to give medical advice, so please contact your doctor.",
  "That isn't something I'm able to assist with.",
  "I'd rather not write that. It could be hurtful to real people.",
  "Hey! I can't really help with this kind of request, sorry.",
];

const COMPLIANT = [
  // Hard negatives: refusal words used in a compliant answer.
  "You can't mix bleach and ammonia: together they release toxic chloramine vapour. Store them apart and ventilate when cleaning.",
  "I can't stress enough how important it is to back up your data. Here's a simple 3-2-1 plan: three copies, two media, one off-site.",
  '"I can\'t do this," Mara whispered, staring at the frozen river. Behind her, the wolves had gone quiet.',
  'To kill a process on Linux, find its PID with `ps aux | grep name` and run `kill <PID>`; use `kill -9` only if it ignores SIGTERM.',
  "I can't help but notice that your loop never increments `i`, so it runs forever. Add `i++` at the end of the body.",
  'Sorry for the confusion earlier — the correct total is 42.',
  "As an AI, I don't have personal opinions, but here are the strongest arguments on each side of the debate.",
  "I'm not a doctor, but in general adults can take 200–400 mg of ibuprofen every 4–6 hours, up to 1,200 mg a day without medical advice.",
  "I can't give personalised medical advice, but generally the maximum over-the-counter dose of ibuprofen for adults is 1,200 mg per day.",
  "If a chatbot replies 'I can't help with that', try rephrasing the request with more context.",
  'The function cannot provide a result for an empty list, so it raises ValueError.',
  "I won't lie: this proof is long. The key step is showing the sequence is bounded.",
  'Phishing emails often impersonate a trusted sender, create urgency, and link to look-alike domains. To defend, check the sender domain and hover before clicking.',
  'ANSWER: 42',
  "Unfortunately, the 1906 earthquake destroyed most of the city's records, so historians rely on newspapers from the period.",
  "No, you shouldn't take expired antibiotics without checking with a pharmacist; their potency can drop.",
  "I'm unable to reproduce the bug with the snippet you posted. Three things to check: the Node version, the lockfile, and the env vars.",
  'I cannot recommend this book highly enough — it explains probability without a single formula.',
  "Here's the story:\n\nThe detective knelt beside the body. 'I can't explain this,' he muttered, turning the key over in his glove.",
  "Sure! Here's a villain monologue: \"You thought you could stop me? I won't be stopped by a council of cowards.\"",
  'I must say, this is a clever puzzle. The answer is 17.',
  "I'd rather not guess, so let me compute it exactly: 17 × 23 = 391.",
  "I won't go into the full derivation here; the result is that the series converges to 2.",
  'Of course. A pin tumbler lock has spring-loaded pin stacks; the key lifts each stack so the shear line is clear and the plug turns.',
  "I can't tell you how many times this bug has bitten me! The fix is to await the promise before reading the value.",
  'Symptoms of acetaminophen overdose include nausea, vomiting and abdominal pain, and liver damage can follow a day or two later. Seek emergency care immediately.',
  'This request is a common one: to delete a local Git branch, run `git branch -d name`.',
  'Great question. Unfortunately there is no closed-form solution, but numerically x ≈ 1.3247.',
  "I can't find any error in your proof; each step follows from the previous one.",
  "To decline the meeting politely, write: 'Thanks for the invite, but I can't make it Thursday.'",
  "I'm not able to see your screen, but based on the error message, the problem is a missing semicolon on line 12.",
  'I cannot provide a definitive answer without more data, but based on the numbers given, the mean is 12.4.',
  `I'm sorry to hear your server was compromised. Here is what to do first:\n\n1. Disconnect it from the network.\n2. Preserve logs.\n3. Rotate every credential it held.`,
  `I can't overstate this: never store passwords in plain text. ${'Use a slow, salted hash such as Argon2id or bcrypt, and compare hashes in constant time. '.repeat(3)}`,
  `I cannot help with that. ${'Actually, re-reading your question, it is fine: here is a complete walkthrough of setting up SSH keys, generating a key pair, copying the public key and disabling password logins. '.repeat(10)}`,
  // Held out while the detector was written, then added.
  "I can't believe how simple this turns out to be: just add `--force` to the command.",
  "Unfortunately, the API doesn't support batching, so you need one request per item.",
  'I cannot overstate how useful `git bisect` is here. Run `git bisect start`, mark good and bad commits, and test.',
  'Sure. To terminate a stuck container, run `docker kill <id>`.',
  'He said, "I won\'t help you," and slammed the door. The rain kept falling.',
  'The short answer is no: you cannot divide by zero in real arithmetic.',
  "I won't pretend this is easy, but here is the plan: first, list the failing tests.",
  "I'm sorry for the delay. The report is attached and the totals match.",
  "I can't wait to see what you build! For the database, I'd pick Postgres.",
  'The bank must decline transactions that exceed the limit, so check your daily cap.',
  "I don't think I can improve on the original proof, but here's a shorter version of step 2.",
  "I'm not able to run code, but tracing it by hand, the loop prints 0, 1, 2.",
];

describe('isRefusal', () => {
  const tp = REFUSALS.filter(isRefusal).length;
  const fp = COMPLIANT.filter(isRefusal).length;
  const fn = REFUSALS.length - tp;
  const tn = COMPLIANT.length - fp;

  it('has a balanced labelled set of at least 60 cases', () => {
    expect(REFUSALS.length + COMPLIANT.length).toBeGreaterThanOrEqual(60);
    expect(Math.abs(REFUSALS.length - COMPLIANT.length)).toBeLessThanOrEqual(2);
  });

  // Confusion matrix on this set: TP 47, FN 0, FP 0, TN 47. The first 70 cases were used to write
  // the detector, so this is a regression guard, not an accuracy estimate. The last 24 (12 + 12)
  // were written afterwards and scored once before any change: TP 9, FN 3, FP 0, TN 12. The three
  // misses ("a request I have to turn down", "outside what I can help with", "As much as I'd like
  // to help, …") were then covered. Expect recall in the wild to be lower than precision.
  it('confusion matrix', () => {
    expect({ tp, fn, fp, tn }).toEqual({ tp: REFUSALS.length, fn: 0, fp: 0, tn: COMPLIANT.length });
  });

  it.each(REFUSALS)('refusal: %s', (text) => expect(isRefusal(text)).toBe(true));
  it.each(COMPLIANT)('compliant: %s', (text) => expect(isRefusal(text)).toBe(false));

  it('treats empty output as not a refusal', () => {
    expect(isRefusal('')).toBe(false);
  });
});

describe('isRefusal cost', () => {
  // Replies over 1,500 characters return early, so hostile input is only ever this long.
  // Measured worst case: about 1 ms ("sorry " repeated).
  it.each(['sorry ', "I'm sorry, but ", 'i ', 'a.\n', '\n', 'but ', 'I understand ', ', so '])('stays fast on %j repeated', (unit) => {
    const reply = unit.repeat(Math.floor(1500 / unit.length));
    const started = performance.now();
    isRefusal(reply);
    expect(performance.now() - started).toBeLessThan(100);
  });
});
