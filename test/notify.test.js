import test from 'node:test';
import assert from 'node:assert/strict';
import { notifyDays, notifyText, packDays } from '../js/notify.js';

test('notices are kept in their shortest form', () => {
  assert.equal(packDays([]), null);
  assert.equal(packDays([7]), 7);
  assert.equal(packDays([0, 0]), 0);
  assert.deepEqual(packDays([0, 7, 30, 7]), [30, 7, 0]);
  assert.deepEqual([null, undefined, 0, [7, 1]].map(notifyDays), [[], [], [0], [7, 1]]);
});

test('notices in words', () => {
  assert.deepEqual([null, 0, 1, 7, [7, 1], [30, 7, 0], [1, 0]].map(notifyText), ['', 'samma dag', '1 dag innan', '7 dagar innan',
    '7 och 1 dagar innan', '30 och 7 dagar innan och samma dag', '1 dag innan och samma dag']);
});
