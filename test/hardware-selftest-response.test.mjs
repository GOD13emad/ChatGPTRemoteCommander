import test from 'node:test';
import assert from 'node:assert/strict';
import { readBoundedHardwareResponse, MAX_HARDWARE_SELFTEST_RESPONSE_BYTES as LIMIT } from '../tools/hardware-selftest-response.mjs';

test('streamed UTF-8 character across chunk boundaries is reconstructed', async () => {
  const value = '{"status":"پایدار"}';
  const b = Buffer.from(value, 'utf8');
  const response = { body: (async function* () { yield b.subarray(0, 12); yield b.subarray(12, 16); yield b.subarray(16); })() };
  assert.equal(await readBoundedHardwareResponse(response), value);
});

test('exactly the allowed number of response bytes is accepted', async () => {
  const response = { body: (async function* () { yield Buffer.alloc(LIMIT, 0x61); })() };
  assert.equal(Buffer.byteLength(await readBoundedHardwareResponse(response)), LIMIT);
});

test('oversized response aborts before reading the next chunk and closes iterator', async () => {
  let emitted = 0, closed = false;
  const response = { body: (async function* () {
    try { emitted++; yield Buffer.alloc(LIMIT - 3); emitted++; yield Buffer.alloc(4); emitted++; yield Buffer.from('must-not-read'); }
    finally { closed = true; }
  })() };
  await assert.rejects(readBoundedHardwareResponse(response), { code: 'SELFTEST_RESPONSE_TOO_LARGE' });
  assert.equal(emitted, 2);
  assert.equal(closed, true);
});

test('missing body returns an empty result without calling text()', async () => {
  const response = { body: null, text: () => { throw new Error('unbounded-response-text'); } };
  assert.equal(await readBoundedHardwareResponse(response), '');
});

test('invalid chunk types fail closed', async () => {
  const response = { body: (async function* () { yield 'untrusted-string'; })() };
  await assert.rejects(readBoundedHardwareResponse(response), { code: 'SELFTEST_RESPONSE_CHUNK_INVALID' });
});
