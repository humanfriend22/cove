// Reads and changes what the user's CSS sets on :root, and leaves the rest of it as it was typed

interface Declaration {
  name: string;
  value: string;
  start: number;
  end: number;
}

interface Rule {
  start: number;
  // Of its closing bracket
  end: number;
  declarations: Declaration[];
}

// Same length, with nothing in comments and strings that looks like CSS
const mask = (css: string) =>
  css.replace(/\/\*[^]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, part =>
    (part.startsWith('/*') ? ' ' : 'x').repeat(part.length),
  );

function readDeclarations(css: string, masked: string, from: number, to: number) {
  const found = masked.slice(from, to).matchAll(/(?<=^|[;{}])(\s*)([\w-]+)(\s*:)([^;{}]*)(?:;|$)/g);
  return Array.from(found, (match): Declaration => {
    const [all, space, name, colon, value] = match as unknown as string[];
    const start = from + match.index + space!.length;
    const valueStart = start + name!.length + colon!.length;
    return {
      name: name!,
      value: css.slice(valueStart, valueStart + value!.length).trim(),
      start,
      end: from + match.index + all!.length,
    };
  });
}

// Not those inside @media and the like, which count only sometimes
function findRootRules(css: string) {
  const masked = mask(css);
  const rules: Rule[] = [];
  let depth = 0;
  let start = 0;
  let open = 0;
  for (let index = 0; index < masked.length; index++) {
    const letter = masked[index];
    if (letter === ';' && !depth) start = index + 1;
    else if (letter === '{' && !depth++) open = index;
    else if (letter === '}' && depth && !--depth) {
      if (masked.slice(start, open).trim() === ':root') {
        const declarations = readDeclarations(css, masked, open + 1, index);
        rules.push({
          start: start + masked.slice(start).search(/\S/),
          end: index,
          declarations,
        });
      }
      start = index + 1;
    }
  }
  return rules;
}

const replace = (css: string, start: number, end: number, text: string) =>
  css.slice(0, start) + text + css.slice(end);

export const readRoot = (css: string): Record<string, string> =>
  Object.fromEntries(
    findRootRules(css).flatMap(({ declarations }) =>
      declarations.map(({ name, value }) => [name, value]),
    ),
  );

function set(css: string, name: string, value: string) {
  const rules = findRootRules(css);
  // The last one is the one that counts
  const old = rules.flatMap(rule => rule.declarations).findLast(entry => entry.name === name);
  const text = `${name}: ${value};`;
  if (old) return replace(css, old.start, old.end, text);

  const [rule] = rules;
  if (!rule) return `${css.trimEnd()}${css.trim() ? '\n\n' : ''}:root {\n  ${text}\n}\n`;
  const before = css.slice(0, rule.end).trimEnd();
  const isOpen = !/[;{}]$/.test(mask(before).trimEnd());
  return `${before}${isOpen ? ';' : ''}\n  ${text}\n${css.slice(rule.end)}`;
}

function remove(css: string, name: string) {
  for (const rule of findRootRules(css).toReversed()) {
    const own = rule.declarations.filter(entry => entry.name === name);
    for (const { start, end } of own.toReversed()) {
      // With its line, when nothing else is on it
      const lineStart = css.lastIndexOf('\n', start - 1);
      const isAlone = lineStart >= 0 && !css.slice(lineStart, start).trim() && css[end] === '\n';
      css = replace(css, isAlone ? lineStart : start, end, '');
    }
  }
  return css;
}

// Null removes one
export function changeRoot(css: string, changes: Record<string, string | null>) {
  for (const [name, value] of Object.entries(changes)) {
    css = value === null ? remove(css, name) : set(css, name, value);
  }
  return css.replace(/^:root \{\s*\}\n*/, '').replace(/\n+:root \{\s*\}(?=\n|$)/g, '');
}
