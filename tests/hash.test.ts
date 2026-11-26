import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/utils/sha256';

describe('content fingerprints', () => {
  it('matches the standard vectors for empty input and abc', async () => {
    await expect(sha256(new Uint8Array())).resolves.toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    await expect(sha256(new TextEncoder().encode('abc'))).resolves.toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('hashes only the supplied view and distinguishes binary changes', async () => {
    const bytes = Uint8Array.of(99, 97, 98, 99, 42);
    expect(await sha256(bytes.subarray(1, 4))).toBe(await sha256(Uint8Array.of(97, 98, 99)));
    expect(await sha256(bytes)).not.toBe(await sha256(Uint8Array.of(99, 97, 98, 99, 43)));
  });
});
