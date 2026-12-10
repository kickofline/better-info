import { describe, expect, it } from 'vitest';
import { assertReadOnlyUrl, ReadOnlyViolationError, sanitizeReadOnlyRoute } from '../src/lib/safety';

describe('Read-Only Safety Layer', () => {
  const origin = 'https://info.obu.edu';

  it('allows explicitly allowlisted read-only routes', () => {
    expect(assertReadOnlyUrl('/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED', origin).pathname).toBe(
      '/info/p3/STUSCHED.php'
    );
    expect(assertReadOnlyUrl('/info/p3/DPLAN.php?SMTRCK=20260915145047099001', origin).pathname).toBe(
      '/info/p3/DPLAN.php'
    );
    expect(assertReadOnlyUrl('/info/p3/CLASSSCHED.php?fromfile=&page=2', origin).pathname).toBe(
      '/info/p3/CLASSSCHED.php'
    );
  });

  it('blocks non-allowlisted form/action routes', () => {
    expect(() => assertReadOnlyUrl('/info/p3/DROPADDR.php?P3PROG=DROPADDR', origin)).toThrow(ReadOnlyViolationError);
    expect(() => assertReadOnlyUrl('/info/p3/dpWizard.php', origin)).toThrow(ReadOnlyViolationError);
    expect(() => assertReadOnlyUrl('/info/p3/SESTUVOTE.php', origin)).toThrow(ReadOnlyViolationError);
    expect(() => assertReadOnlyUrl('/info/p3/PREPREGISTER.php', origin)).toThrow(ReadOnlyViolationError);
  });

  it('blocks cross-origin URLs', () => {
    expect(() => assertReadOnlyUrl('https://evil.example/info/p3/STUSCHED.php', origin)).toThrow(
      ReadOnlyViolationError
    );
  });

  it('blocks mutating or Refresh task query params', () => {
    expect(() => assertReadOnlyUrl('/info/p3/DPLAN.php?SMTRCK=123&task=Refresh', origin)).toThrow(
      ReadOnlyViolationError
    );
    expect(() => assertReadOnlyUrl('/info/p3/DPLAN.php?SMTRCK=123&task=Delete', origin)).toThrow(
      ReadOnlyViolationError
    );
  });

  it('canonicalizes deep-link routes by stripping task=Refresh and rejecting non-allowlisted routes', () => {
    expect(sanitizeReadOnlyRoute('/info/p3/DPLAN.php?SMTRCK=123&task=Refresh&rnd=999', origin)).toBe(
      '/info/p3/DPLAN.php?SMTRCK=123'
    );
    expect(sanitizeReadOnlyRoute('/info/p3/DROPADDR.php?P3PROG=DROPADDR', origin)).toBeNull();
    expect(sanitizeReadOnlyRoute('https://evil.example/info/p3/DPLAN.php', origin)).toBeNull();
  });
});
