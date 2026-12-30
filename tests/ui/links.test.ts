import { expect, test } from 'vite-plus/test';
import { toAddress } from '#ui/src/data/links.ts';

test.each([
  ['example.com', 'https://example.com/'],
  ['//example.com/a', 'https://example.com/a'],
  ['http://localhost:3000/a', 'http://localhost:3000/a'],
  ['localhost:3000', 'https://localhost:3000/'],
  ['me@example.com', 'mailto:me@example.com'],
  ['mailto:me@example.com', 'mailto:me@example.com'],
])('%s is a link', (text, address) => expect(toAddress(text)).toBe(address));

test.each([
  '',
  ' ',
  'two words',
  'javascript:alert(1)',
  'JavaScript:alert(1)',
  'java\nscript:alert(1)',
  'data:text/html,a',
  'file:///etc/passwd',
])('%j is not', text => expect(toAddress(text)).toBeUndefined());
