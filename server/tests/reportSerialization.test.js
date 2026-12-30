import test from 'node:test';
import assert from 'node:assert/strict';
import {
  serializeDailyHours,
  deserializeDailyHours,
} from '../services/hourCalculator.js';

test('serializeDailyHours stores the exact 10-entry daily breakdown', () => {
  const hours = [8, 8, 7.5, 8, 8, 8, 8, 8, 4, 8];
  const json = serializeDailyHours(hours);
  assert.equal(typeof json, 'string');
  assert.deepEqual(JSON.parse(json), hours);
});

test('serializeDailyHours normalizes values and rejects malformed arrays', () => {
  const json = serializeDailyHours([8, 8, 8, 8, 8, 4, 4, 4, 4, 4]);
  assert.deepEqual(JSON.parse(json), [8, 8, 8, 8, 8, 4, 4, 4, 4, 4]);

  assert.equal(serializeDailyHours([8, 8, 8]), null);
  assert.equal(serializeDailyHours(null), null);
  assert.equal(serializeDailyHours('8,8,8'), null);
});

test('deserializeDailyHours round-trips a saved snapshot exactly', () => {
  const hours = [8, 8, 7.5, 8, 6, 4, 4, 4, 2, 4];
  const json = serializeDailyHours(hours);
  assert.deepEqual(deserializeDailyHours(json, 37.5, 18), hours);
});

test('deserializeDailyHours falls back to an even week split for legacy rows', () => {
  const fallback = deserializeDailyHours(null, 40, 40);
  assert.equal(fallback.length, 10);
  assert.equal(fallback.slice(0, 5).reduce((a, b) => a + b, 0), 40);
  assert.equal(fallback.slice(5).reduce((a, b) => a + b, 0), 40);

  // The client's BiWeeklyReportForm distribute() fallback uses the same
  // per-day remainder-on-last-day split, so week sums always match H1/H2.
  const uneven = deserializeDailyHours(undefined, 37, 21);
  assert.equal(uneven.slice(0, 5).reduce((a, b) => a + b, 0), 37);
  assert.equal(uneven.slice(5).reduce((a, b) => a + b, 0), 21);

  // Corrupt JSON also degrades to the fallback instead of throwing.
  const corrupt = deserializeDailyHours('{oops', 40, 40);
  assert.equal(corrupt.length, 10);
});
