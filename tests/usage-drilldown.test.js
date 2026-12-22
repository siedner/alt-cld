import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearUsageCache,
  getStorageSummary,
  getUsageHistory,
} from '../server/cloudinary-usage.js';
import {
  extractAddons,
  extractTransformationBreakdown,
  formatDurationSeconds,
  formatMegapixels,
  formatUsageKeyLabel,
  summarizeHistory,
} from '../src/lib/usageDetails.js';

test('usageDetails extracts breakdown, add-ons, and formats labels/units', () => {
  const usage = {
    plan: 'Free',
    credits: { usage: 10, limit: 40 },
    objects: { usage: 100 },
    transformations: { usage: 500, breakdown: { transformation: 100, background_removal: 325, zero_op: 0 } },
    media_limits: { image_max_px: 25_000_000 },
    image_generation: { usage: 12, limit: 50 },
    adv_face: { usage: 0, limit: 50 },
    url2png: { usage: 3, limit: 25 },
  };
  assert.deepEqual(extractTransformationBreakdown(usage), [
    { key: 'background_removal', label: 'Background removal', count: 325 },
    { key: 'transformation', label: 'Standard transformations', count: 100 },
  ]);
  const addons = extractAddons(usage);
  assert.deepEqual(addons.map((a) => a.key), ['image_generation', 'url2png', 'adv_face']);
  assert.equal(formatUsageKeyLabel('custom_ai_op'), 'Custom AI Op');
  assert.equal(formatMegapixels(25_000_000), '25 MP');
  assert.equal(formatMegapixels(12_500_000), '12.5 MP');
  assert.equal(formatDurationSeconds(0), '0s');
  assert.equal(formatDurationSeconds(125), '2m 5s');
  assert.equal(formatDurationSeconds(7320), '2h 2m');
});

test('summarizeHistory computes completed totals and live today delta', () => {
  const days = Array.from({ length: 30 }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    credits: 0,
    transformations: 0,
    transformations_credits: 0,
    breakdown: {},
    bandwidth_bytes: 0,
    bandwidth_credits: 0,
    storage_bytes: 0,
    storage_credits: 0,
    impressions: 0,
    requests: 0,
    objects: 0,
    error: null,
  }));
  days[29] = {
    ...days[29],
    credits: 26.22,
    transformations: 25596,
    transformations_credits: 25.6,
    breakdown: { transformation: 1221, background_removal: 325 },
    bandwidth_bytes: 180_000_000,
    bandwidth_credits: 0.17,
    storage_bytes: 478_000_000,
    storage_credits: 0.45,
    impressions: 1782,
    requests: 2434,
    objects: 580,
  };
  const live = {
    credits: { usage: 68.76, limit: 40 },
    transformations: { usage: 66126 },
    bandwidth: { usage: 2_239_007_084 },
    storage: { usage: 584_491_174 },
    impressions: { usage: 12810 },
    requests: 13945,
    objects: { usage: 1040 },
  };
  const summary = summarizeHistory(days, live);
  assert.equal(summary.activeDays, 1);
  assert.equal(Number(summary.completed.credits.toFixed(2)), 26.22);
  assert.equal(Number(summary.todayDelta.credits.toFixed(2)), 42.54);
  assert.equal(summary.todayDelta.transformations, 40530);
  assert.equal(summary.todayDelta.objects, 460);
});

test('getUsageHistory caches archived days, refreshes only yesterday, and stops on 429', async () => {
  clearUsageCache();
  const seen = [];
  const cldFetch = async (url) => {
    seen.push(url);
    return {
      credits: { usage: 1.5 },
      transformations: { usage: 10, credits_usage: 0.01, breakdown: { transformation: 10 } },
      bandwidth: { usage: 1024, credits_usage: 0 },
      storage: { usage: 2048, credits_usage: 0.5 },
      objects: { usage: 4 },
    };
  };

  const first = await getUsageHistory('https://api.test/c1', 'Basic a', cldFetch, { days: 4 });
  assert.equal(first.days.length, 4);
  assert.equal(first.failed_days, 0);
  assert.equal(seen.length, 4);

  // Second call hits cache for all 4 days.
  await getUsageHistory('https://api.test/c1', 'Basic a', cldFetch, { days: 4 });
  assert.equal(seen.length, 4);

  // Refresh re-fetches only yesterday (1 call), keeping older 3 days cached.
  await getUsageHistory('https://api.test/c1', 'Basic a', cldFetch, { days: 4, refresh: true });
  assert.equal(seen.length, 5);

  // Stops early on rate limit (429).
  let rlCalls = 0;
  const rlFetch = async () => {
    rlCalls += 1;
    const err = new Error('Rate limit');
    err.status = 429;
    throw err;
  };
  const rl = await getUsageHistory('https://api.test/c2', 'Basic b', rlFetch, { days: 20 });
  assert.equal(rl.rate_limited, true);
  assert.equal(rl.failed_days, 20);
  assert.ok(rlCalls <= 5);
  clearUsageCache();
});

test('getStorageSummary aggregates media types, formats, and caps largest list', async () => {
  clearUsageCache();
  let calls = 0;
  const resources = [
    { public_id: 'song', resource_type: 'video', format: 'mp3', bytes: 5000 },
    { public_id: 'clip', resource_type: 'video', format: 'mp4', bytes: 4000 },
    ...Array.from({ length: 18 }, (_, i) => ({
      public_id: `img-${i}`, resource_type: 'image', format: 'webp', bytes: 1000 - i,
    })),
  ];
  const cldFetch = async () => {
    calls += 1;
    return { total_count: 20, resources };
  };
  const summary = await getStorageSummary('https://api.test/c3', 'Basic c', cldFetch);
  assert.equal(summary.is_complete, true);
  assert.equal(summary.largest.length, 15);
  assert.equal(summary.by_type.find((t) => t.type === 'audio').bytes, 5000);
  assert.equal(summary.by_type.find((t) => t.type === 'video').bytes, 4000);
  assert.equal(summary.by_type.find((t) => t.type === 'image').count, 18);
  await getStorageSummary('https://api.test/c3', 'Basic c', cldFetch);
  assert.equal(calls, 1);
  clearUsageCache();
});
