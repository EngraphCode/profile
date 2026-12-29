import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { isEntryModule } from './entry-module.js';

// Resolved, so that each is a whole path in the form of the system the test runs on.
const TOOL = resolve('/checkout/tool.js');
const OTHER = resolve('/checkout/other.js');
const ABSENT = resolve('/checkout/absent.js');
const UNREADABLE = resolve('/checkout/unreadable.js');
const LINKED_TOOL = resolve('/link/tool.js');

const REAL_PATHS: Readonly<Record<string, string>> = {
  [TOOL]: TOOL,
  [OTHER]: OTHER,
  [LINKED_TOOL]: TOOL,
};

/** The paths that are there: those with a real path, and one whose real path cannot be read. */
const PRESENT: ReadonlySet<string> = new Set([...Object.keys(REAL_PATHS), UNREADABLE]);

function exists(path: string): boolean {
  return PRESENT.has(path);
}

/** A pure stand-in for `realpathSync`, which also throws for a path that it cannot read. */
function realpath(path: string): string {
  const real = REAL_PATHS[path];
  if (real === undefined) {
    throw new Error(`the real path of '${path}' cannot be read`);
  }
  return real;
}

function urlOf(path: string): string {
  return pathToFileURL(path).href;
}

describe('isEntryModule', () => {
  it('is true for the module that Node was started with', () => {
    expect(isEntryModule(urlOf(TOOL), TOOL, realpath, exists)).toBe(true);
  });

  it('is true when Node was started with a path through a link', () => {
    expect(isEntryModule(urlOf(TOOL), LINKED_TOOL, realpath, exists)).toBe(true);
  });

  it('is true when Node keeps the link in the module URL', () => {
    expect(isEntryModule(urlOf(LINKED_TOOL), TOOL, realpath, exists)).toBe(true);
  });

  it('is false for a module that another program imports', () => {
    expect(isEntryModule(urlOf(TOOL), OTHER, realpath, exists)).toBe(false);
  });

  it('is false when Node was started with no script', () => {
    expect(isEntryModule(urlOf(TOOL), undefined, realpath, exists)).toBe(false);
  });

  it('is false when the script path names no file, as when Node reads the program from stdin', () => {
    expect(isEntryModule(urlOf(TOOL), ABSENT, realpath, exists)).toBe(false);
  });

  it('throws when the script is there and its real path cannot be read', () => {
    expect(() => isEntryModule(urlOf(TOOL), UNREADABLE, realpath, exists)).toThrow(
      /unreadable\.js/u,
    );
  });

  it('throws when the real path of the module cannot be read', () => {
    expect(() => isEntryModule(urlOf(ABSENT), TOOL, realpath, exists)).toThrow(/absent\.js/u);
  });
});
