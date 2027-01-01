import test from 'node:test';
import assert from 'node:assert/strict';
import { pointInPicture } from '../js/focus.js';

test('finds the tapped point in a picture that is cut at the sides', () => {
  // A 1000 x 1000 picture in a 500 x 250 element: only the middle half of its height shows.
  const video = { clientWidth: 500, clientHeight: 250, videoWidth: 1000, videoHeight: 1000 };
  assert.deepEqual(pointInPicture(video, 250, 125), { x: 0.5, y: 0.5 });
  assert.deepEqual(pointInPicture(video, 0, 0), { x: 0, y: 0.25 });
  assert.deepEqual(pointInPicture(video, 500, 250), { x: 1, y: 0.75 });
});
