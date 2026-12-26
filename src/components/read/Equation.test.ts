import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * The site serves a subset of STIX Two Math that holds only the characters listed in
 * equation-characters.txt. A character outside it is drawn in some other font on Windows, Android and
 * Linux, and looks right on a Mac, so nobody would notice. These tests fail instead.
 */

const ROOT = process.cwd();
const HERE = join(ROOT, 'src/components/read');
const LIST = 'src/components/read/equation-characters.txt';
const REBUILD = `Add the character to ${LIST}, then rebuild the font: scripts/fonts/build-maths-font.py says how.`;

const name = (code: number) => `U+${code.toString(16).toUpperCase().padStart(4, '0')} ${String.fromCodePoint(code)}`;

/** The committed list, in the format fontTools reads: U+XXXX or U+XXXX-YYYY, # starts a comment. */
function listedCharacters(): Set<number> {
  const entries = readFileSync(join(ROOT, LIST), 'utf8').replace(/#.*/g, '').split(/\s+/).filter(Boolean);
  const codes = new Set<number>();
  for (const entry of entries) {
    const [, from, to] = /^U\+([0-9A-F]+)(?:-([0-9A-F]+))?$/.exec(entry) ?? [];
    if (!from) throw new Error(`${LIST}: cannot read "${entry}"`);
    for (let code = parseInt(from, 16); code <= parseInt(to ?? from, 16); code += 1) codes.add(code);
  }
  return codes;
}

/*
 * What the browser asks the font for (MathML Core): a one-letter <mi> is drawn with the mathematical
 * italic character, a hyphen in <mo> with the minus sign, and a root with the radical sign. The italic
 * alphabets are contiguous, except that italic h is the older Planck constant sign.
 */
const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const GREEK = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡϴΣΤΥΦΧΨΩ∇αβγδεζηθικλμνξοπρςστυφχψω∂ϵϑϰϕϱϖ';

function mathItalic(char: string): number {
  if (char === 'h') return 0x210e;
  if (LATIN.includes(char)) return 0x1d434 + LATIN.indexOf(char);
  if (GREEK.includes(char)) return 0x1d6e2 + GREEK.indexOf(char);
  return char === 'ı' ? 0x1d6a4 : char === 'ȷ' ? 0x1d6a5 : char.codePointAt(0)!;
}

function drawnCharacters(tag: string, text: string, upright: boolean): number[] {
  if (tag === 'mi' && [...text].length === 1 && !upright) return [mathItalic(text)];
  if (tag === 'mo' && text === '-') return [0x2212];
  return [...text].map((char) => char.codePointAt(0)!);
}

/**
 * The characters the equations in a TSX source draw. TypeScript compiles the JSX first, so entities and
 * white space arrive as React would get them. The text of a token must be a literal, or a prop that the
 * same file passes as a literal (`<mi>{base}</mi>` with `<Sub base="k" />`); anything else is returned in
 * `unreadable`, because this scan cannot know what it draws.
 */
function scan(source: string): { drawn: { code: number; where: string }[]; unreadable: string[] } {
  const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
  }).outputText;
  const literalProps = new Map<string, string[]>();
  const tokens: { tag: string; content: ts.Expression; upright: boolean }[] = [];
  const drawn: { code: number; where: string }[] = [];
  const unreadable: string[] = [];

  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    if (!ts.isCallExpression(node) || !/^_jsxs?$/.test(node.expression.getText())) return;
    const [type, given] = node.arguments;
    if (!type || !given || !ts.isObjectLiteralExpression(given)) return;
    const props = new Map(given.properties.filter(ts.isPropertyAssignment).map((p) => [p.name.getText(), p.initializer]));
    if (!ts.isStringLiteral(type)) {
      for (const [prop, value] of props)
        if (ts.isStringLiteralLike(value)) literalProps.set(prop, [...(literalProps.get(prop) ?? []), value.text]);
    } else if (/^(mi|mo|mn|mtext|ms)$/.test(type.text)) {
      const content = props.get('children');
      if (content) tokens.push({ tag: type.text, content, upright: props.has('mathvariant') });
    } else if (/^(msqrt|mroot)$/.test(type.text)) {
      drawn.push({ code: 0x221a, where: `<${type.text}>` });
    }
  };
  visit(ts.createSourceFile('compiled.js', compiled, ts.ScriptTarget.ESNext, true));

  for (const { tag, content, upright } of tokens) {
    const texts = ts.isStringLiteralLike(content) ? [content.text] : ts.isIdentifier(content) ? literalProps.get(content.text) : undefined;
    if (!texts) unreadable.push(`<${tag}>{${content.getText()}}</${tag}>`);
    for (const text of texts ?? [])
      for (const code of drawnCharacters(tag, text, upright)) drawn.push({ code, where: `<${tag}>${text}</${tag}>` });
  }
  return { drawn, unreadable };
}

/** The characters a WOFF2 font maps: just enough of the container to find `cmap` and read its format 12 subtable. */
function fontCharacters(font: Buffer): Set<number> {
  let at = 48; // the table directory follows the fixed header
  let offset = 0;
  let cmap = -1;
  for (let left = font.readUInt16BE(12); left > 0; left -= 1) {
    const flags = font.readUInt8(at++);
    if (flags > 63) throw new Error('A transformed table: this reader only handles fonts with CFF outlines.');
    if (flags === 63) at += 4; // a table WOFF2 has no number for: its tag is spelled out
    if (flags === 0) cmap = offset;
    let length = 0;
    let byte: number;
    do {
      byte = font.readUInt8(at++);
      length = length * 128 + (byte & 127);
    } while (byte & 128);
    offset += length;
  }
  const table = brotliDecompressSync(font.subarray(at, at + font.readUInt32BE(20))).subarray(cmap);
  const codes = new Set<number>();
  for (let i = 0; i < table.readUInt16BE(2); i += 1) {
    const subtable = table.subarray(table.readUInt32BE(8 + i * 8));
    if (subtable.readUInt16BE(0) !== 12) continue;
    for (let group = 0; group < subtable.readUInt32BE(12); group += 1)
      for (let code = subtable.readUInt32BE(16 + group * 12); code <= subtable.readUInt32BE(20 + group * 12); code += 1) codes.add(code);
  }
  return codes;
}

describe('the maths font', () => {
  const listed = listedCharacters();

  it('has every character the equations draw', () => {
    const missing = new Set<string>();
    const unreadable: string[] = [];
    let drawnInAll = 0;
    for (const path of readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })) {
      if (!path.endsWith('.tsx')) continue;
      const source = readFileSync(join(ROOT, 'src', path), 'utf8');
      if (!/<(mi|mo|mn|mtext|ms|msqrt|mroot)\b/.test(source)) continue;
      const found = scan(source);
      drawnInAll += found.drawn.length;
      for (const { code, where } of found.drawn) if (!listed.has(code)) missing.add(`${name(code)} for ${where} in src/${path}`);
      unreadable.push(...found.unreadable.map((token) => `${token} in src/${path}`));
    }
    expect(drawnInAll).toBeGreaterThan(0);
    expect(unreadable, 'Write the text of these as a literal, or teach scan() to read them.').toEqual([]);
    expect([...missing], REBUILD).toEqual([]);
  });

  it('was rebuilt after the last addition to the list', () => {
    const url = /url\('(\/fonts\/[^']+\.woff2)'\)/.exec(readFileSync(join(HERE, 'Equation.module.css'), 'utf8'))?.[1];
    expect(url).toBeDefined();
    const served = fontCharacters(readFileSync(join(ROOT, 'public', url!)));
    expect([...listed].filter((code) => !served.has(code)).map(name), REBUILD).toEqual([]);
  });

  it('is asked for the characters the browser draws, not the ones in the source', () => {
    const { drawn, unreadable } = scan(`
      function Sub({ base, sub }) { return <msub><mi>{base}</mi><mi>{sub}</mi></msub>; }
      const a = <mrow><Sub base="h" sub="eff" /><mo>&minus;</mo><mo>-</mo><mi>&phi;</mi><mi mathvariant="normal">d</mi></mrow>;
      const b = <msqrt><mn>1.5</mn></msqrt>;
      const c = <mn>{count + 1}</mn>;
    `);
    expect(new Set(drawn.map(({ code }) => String.fromCodePoint(code)))).toEqual(new Set('ℎef−𝜑d√1.5'));
    expect(unreadable).toEqual(['<mn>{count + 1}</mn>']);
  });
});
