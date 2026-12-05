import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The stylesheets are mobile-first: phone styles are the defaults, and larger screens are added
// with min-width media queries. A max-width-only query would style phones as an exception to a
// desktop default, so none are allowed. (A range that starts at a min-width is fine.)
const DIR = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(DIR).filter((f) => f.endsWith('.css'));
const css = (f) => readFileSync(join(DIR, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('mobile-first stylesheets', () => {
  it('has no max-width-only media queries', () => {
    const offenders = [];
    for (const f of files) {
      for (const [, cond] of css(f).matchAll(/@media([^{]*)\{/g)) {
        if (/max-width/.test(cond) && !/min-width/.test(cond))
          offenders.push(`${f}: @media${cond}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('adds larger-screen styles with min-width queries', () => {
    const minWidth = files.flatMap((f) => [...css(f).matchAll(/@media[^{]*min-width/g)]);
    expect(minWidth.length).toBeGreaterThan(50);
  });

  it('loads every stylesheet from index.css', () => {
    const imported = [...css('index.css').matchAll(/@import '\.\/(.+?)'/g)].map((m) => m[1]);
    expect(imported.sort()).toEqual(files.filter((f) => f !== 'index.css').sort());
  });
});
