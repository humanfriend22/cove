import { expect, test } from 'vite-plus/test';
import { changeRoot, readRoot } from '../../src/ui/src/data/rootCss.ts';

test('the first option makes a rule, and removing it takes the rule away', () => {
  const css = changeRoot('', { '--radius': '8px' });
  expect(css).toBe(':root {\n  --radius: 8px;\n}\n');
  expect(changeRoot(css, { '--radius': null })).toBe('');
});

test('what the user typed stays as it was', () => {
  const typed = '/* mine: } */\na::after { content: "}"; }\n\n:root { --card: red }\n.x{}';
  const css = changeRoot(typed, { '--radius': '0px' });
  expect(css).toBe(
    '/* mine: } */\na::after { content: "}"; }\n\n:root { --card: red;\n  --radius: 0px;\n}\n.x{}',
  );
  expect(changeRoot(css, { '--card': 'blue' })).toContain('--card: blue;\n  --radius: 0px;');
});

test('the rule goes after the CSS that is there, so an @import stays first', () => {
  const css = changeRoot("@import 'x.css';", { '--radius': '0px' });
  expect(css).toBe("@import 'x.css';\n\n:root {\n  --radius: 0px;\n}\n");
});

test('the last value counts, and removing takes them all', () => {
  const css = ':root {\n  --a: 1;\n  --b: 2;\n}\n:root {\n  --a: 3;\n}\n';
  expect(readRoot(css)).toEqual({ '--a': '3', '--b': '2' });
  expect(readRoot(changeRoot(css, { '--a': '4' }))['--a']).toBe('4');
  expect(changeRoot(css, { '--a': null })).toBe(':root {\n  --b: 2;\n}\n');
});

test('only :root by itself, and not in comments', () => {
  const css =
    '@media print { :root { --a: 1 } }\n:root.x { --a: 2 }\n/* :root { --a: 3 } */\n:root { /* --a: 4; */ --font: \'A;B\', "C" }';
  expect(readRoot(css)).toEqual({ '--font': '\'A;B\', "C"' });
});
