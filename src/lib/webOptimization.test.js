import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WEB_OPTIMIZATION, optimizationTransform, optimizedPipeline, joinTransforms } from './webOptimization.js';
import { buildPipeline } from './pipeline.js';

const settings = (patch = {}) => ({ ...DEFAULT_WEB_OPTIMIZATION, enabled: true, ...patch });

test('disabled optimization leaves edits untouched', () => {
  assert.equal(optimizationTransform(DEFAULT_WEB_OPTIMIZATION), '');
});

test('delivery negotiates alpha-safe formats while saves use concrete WebP', () => {
  assert.equal(optimizationTransform(settings()), 'q_auto/f_auto,fl_preserve_transparency');
  assert.equal(optimizationTransform(settings(), 'save'), 'q_auto/f_webp');
});

test('lossless and PNG output avoid automatic lossy quality', () => {
  assert.equal(optimizationTransform(settings({ quality: 'lossless' })), 'q_100/f_webp');
  assert.equal(optimizationTransform(settings({ format: 'png' }), 'save'), 'f_png');
});

test('size limits constrain both dimensions without upscaling', () => {
  assert.match(optimizationTransform(settings({ maxSize: '1600' })), /^c_limit,w_1600,h_1600\//);
  assert.doesNotMatch(optimizationTransform(settings({ maxSize: 'custom' })), /w_/);
});

test('flattening uses a dimension-preserving pad and selected color before encoding', () => {
  assert.equal(optimizationTransform(settings({ preserveTransparency: false, background: '#12aB34', quality: 'small' }), 'save'), 'b_rgb:12aB34,c_pad,w_1.0/q_auto:eco/f_webp');
});

test('transparent padding changes only optimized pipelines without mutating editor state', () => {
  const ops = [{ type: 'crop', params: { mode: 'pad', width: 800, height: 600 } }];
  assert.match(buildPipeline(optimizedPipeline(ops, settings())), /b_transparent/);
  assert.match(buildPipeline(ops), /b_auto/);
  assert.match(buildPipeline(optimizedPipeline(ops, settings({ preserveTransparency: false }))), /b_auto/);
});

test('optimization follows edits and works without editing operations', () => {
  assert.equal(joinTransforms('e_background_removal', optimizationTransform(settings())), 'e_background_removal/q_auto/f_auto,fl_preserve_transparency');
  assert.ok(joinTransforms('', optimizationTransform(settings(), 'save')));
});
