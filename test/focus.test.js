import test from 'node:test';
import assert from 'node:assert/strict';
import { pointInPicture, pointOnSensor, zoomSteps } from '../js/focus.js';

test('finds the tapped point in a picture that is cut at the sides', () => {
  // A 1000 x 1000 picture in a 500 x 250 element: only the middle half of its height shows.
  const video = { clientWidth: 500, clientHeight: 250, videoWidth: 1000, videoHeight: 1000 };
  assert.deepEqual(pointInPicture(video, 250, 125), { x: 0.5, y: 0.5 });
  assert.deepEqual(pointInPicture(video, 0, 0), { x: 0, y: 0.25 });
  assert.deepEqual(pointInPicture(video, 500, 250), { x: 1, y: 0.75 });
});

test('turns the point to the way the camera sits in an upright phone', () => {
  // The top right corner of the screen is the top left corner of the sensor.
  assert.deepEqual(pointOnSensor({ x: 1, y: 0 }, 0), { x: 0, y: 0 });
  assert.deepEqual(pointOnSensor({ x: 0, y: 0 }, 0), { x: 0, y: 1 });
  assert.deepEqual(pointOnSensor({ x: 0.5, y: 0.5 }, 0), { x: 0.5, y: 0.5 });
  assert.deepEqual(pointOnSensor({ x: 0.2, y: 0.3 }, 90), { x: 0.2, y: 0.3 });
});

test('offers only the zoom steps that the camera has', () => {
  assert.deepEqual(zoomSteps({ min: 1, max: 8 }, 1).map(s => s.value), [1, 2, 3]);
  assert.deepEqual(zoomSteps({ min: 0.6, max: 2.5 }, 1).map(s => s.label), ['1×', '2×']);
  assert.deepEqual(zoomSteps({ min: 1, max: 1 }, 1), []);
  assert.deepEqual(zoomSteps(undefined, undefined), []);
});
