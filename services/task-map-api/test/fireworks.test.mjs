import test from 'node:test';
import assert from 'node:assert/strict';
import { createLaunchAllocator } from '../../../apps/web/lib/fireworks.ts';

// Existing launch sequence repeats the center four times and extends beyond
// narrow windows. Every scheduled rocket, including the text callback, needs a lane.
const offsets = [0, -200, 200, -350, 350, -150, 150, -300, 300, 0, -400, 400, 0,
  -180, 180, -320, 320, -100, 100, -450, 450, 0, -250, 250, -500, 500];

test('all 26 launches have distinct separated paths on phone and desktop windows', () => {
  for (const width of [320, 393, 768, 893, 1365, 2242]) {
    const reserve = createLaunchAllocator(width, offsets.length);
    const positions = offsets.map((offset) => reserve(width / 2 + offset));
    assert.equal(new Set(positions).size, offsets.length);
    assert.ok(positions.every((x) => x >= 4 && x <= width - 4));
    const sorted = [...positions].sort((a, b) => a - b);
    assert.ok(sorted.slice(1).every((x, i) => x - sorted[i] > 8));
  }
});

test('repeated preferred center positions use different lanes rather than stacking', () => {
  const reserve = createLaunchAllocator(1200, 26);
  const center = [reserve(600), reserve(600), reserve(600), reserve(600)];
  assert.equal(new Set(center).size, 4);
  assert.ok(center.every((x) => Math.abs(x - 600) < 100));
});
