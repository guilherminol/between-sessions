import { describe, expect, it } from 'vitest';

import { triageCounter, triageSummary } from './copy';

describe('triageSummary (session cards)', () => {
  it('joins the three decided counts with the PT-BR plurals', () => {
    expect(triageSummary({ citado: 3, rola: 1, nao_rolar: 2 })).toBe(
      '3 citados · 1 rola · 2 não rolar',
    );
    expect(triageSummary({ citado: 1, rola: 2, nao_rolar: 1 })).toBe(
      '1 citado · 2 rolam · 1 não rolar',
    );
  });

  it('"não rolar" never changes and the states without notes are omitted', () => {
    expect(triageSummary({ citado: 1, rola: 1, nao_rolar: 1 })).toBe(
      '1 citado · 1 rola · 1 não rolar',
    );
    expect(triageSummary({ citado: 0, rola: 2, nao_rolar: 0 })).toBe('2 rolam');
    expect(triageSummary({ citado: 0, rola: 0, nao_rolar: 0 })).toBe('');
  });
});

describe('triageCounter (live counter of the post-session flow)', () => {
  it('counts the undecided items in the plural when nothing was decided', () => {
    expect(triageCounter({ citado: 0, rola: 0, nao_rolar: 0, undecided: 3 })).toBe(
      '3 sem decidir (rolam sozinhos)',
    );
  });

  it('reads one decided item in the singular and keeps the undecided count', () => {
    expect(triageCounter({ citado: 1, rola: 0, nao_rolar: 0, undecided: 2 })).toBe(
      '1 citado · 2 sem decidir (rolam sozinhos)',
    );
    expect(triageCounter({ citado: 0, rola: 1, nao_rolar: 0, undecided: 0 })).toBe('1 rola');
    expect(triageCounter({ citado: 0, rola: 2, nao_rolar: 1, undecided: 0 })).toBe(
      '2 rolam · 1 não rolar',
    );
  });

  it('reads a single undecided item in the singular', () => {
    expect(triageCounter({ citado: 2, rola: 0, nao_rolar: 0, undecided: 1 })).toBe(
      '2 citados · 1 sem decidir (rola sozinho)',
    );
  });

  it('is empty without items', () => {
    expect(triageCounter({ citado: 0, rola: 0, nao_rolar: 0, undecided: 0 })).toBe('');
  });
});
