import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CHOICE,
  modelChoicesFor,
  choiceByKey,
  buildGenerationPayload,
} from '../src/components/altcld/generate/models.js';
import {
  normalizeModelBaseId,
  resolutionBucket,
  summarizeCostSamples,
  lookupObservedCost,
  buildCostSampleFromRun,
} from '../src/lib/generationCosts.js';
import {
  normalizeObservedCostRow,
  listObservedGenerationCosts,
} from '../server/routes/generations.js';

test('models.js exposes Auto, family slots, and ID-only models with correct edit filtering', () => {
  const t2i = modelChoicesFor(0);
  const autoKeys = t2i.filter((c) => c.kind === 'auto').map((c) => c.key);
  assert.deepEqual(autoKeys, ['auto:economy', 'auto:balanced', 'auto:quality']);

  // Verify updated official slot mappings (including ideogram swap and gpt-image 2.6).
  assert.equal(choiceByKey('nano-banana:premium', 0).id, 'nano-banana-2.1');
  assert.equal(choiceByKey('gpt-image:standard', 0).id, 'gpt-image-2.6-flare');
  assert.equal(choiceByKey('gpt-image:premium', 0).id, 'gpt-image-2.6-sunburst');
  assert.equal(choiceByKey('ideogram:standard', 0).id, 'ideogram-v4-turbo');
  assert.equal(choiceByKey('ideogram:premium', 0).id, 'ideogram-v4-base');
  assert.equal(choiceByKey('mai-image:standard', 0).id, 'mai-image-2.7-flash');
  assert.equal(choiceByKey('mai-image:premium', 0).id, 'mai-image-2.7');
  assert.equal(choiceByKey('id:nano-banana-2-lite', 0).id, 'nano-banana-2-lite');
  assert.equal(choiceByKey('id:seedream-5-lite', 0).formats, null);

  // Legacy history keys map cleanly.
  assert.equal(choiceByKey('nano-banana-2', 0).key, DEFAULT_CHOICE);
  assert.equal(choiceByKey('gpt-image-1-mini', 0).key, 'gpt-image:standard');

  // With 1 reference: text-only models drop out; recraft-v3 remains; edit suffix appended.
  const oneRef = modelChoicesFor(1);
  assert.ok(oneRef.some((c) => c.key === 'auto:balanced'));
  assert.ok(oneRef.some((c) => c.key === 'recraft:standard' && c.resolvedId === 'recraft-v3-edit'));
  assert.ok(!oneRef.some((c) => c.key === 'recraft:premium'));
  assert.ok(!oneRef.some((c) => c.key === 'ideogram:standard'));
  assert.equal(choiceByKey('id:nano-banana-2-lite', 1).resolvedId, 'nano-banana-2-lite-edit');

  // With 4 references: recraft-v3 (maxRefs 1) and grok/qwen (maxRefs 3) drop out.
  const fourRefs = modelChoicesFor(4);
  assert.ok(!fourRefs.some((c) => c.key === 'recraft:standard'));
  assert.ok(!fourRefs.some((c) => c.key === 'id:grok-imagine-image'));
  assert.ok(!fourRefs.some((c) => c.key === 'id:qwen-image-3'));
  assert.ok(fourRefs.some((c) => c.key === 'auto:economy'));
  assert.ok(fourRefs.some((c) => c.key === 'nano-banana:premium' && c.resolvedId === 'nano-banana-2.1-edit'));
});

test('buildGenerationPayload emits mutually exclusive auto / family+tier / exact-id shapes and respects format rules', () => {
  const target = { target_type: 'temporary' };

  // Auto mode (standard and _fast)
  const autoBalanced = choiceByKey('auto:balanced', 0);
  const pAuto = buildGenerationPayload({
    prompt: '  a red panda  ',
    choiceInfo: autoBalanced,
    autoFast: false,
    sizeMode: 'ratio',
    aspectRatio: '16:9',
    resolution: '1K',
    format: 'webp',
    refs: [],
    target,
  });
  assert.deepEqual(pAuto.model, { mode: 'auto', preference: 'balanced' });
  assert.equal(pAuto.prompt, 'a red panda');
  assert.equal(pAuto.format, 'webp');

  const pAutoFast = buildGenerationPayload({
    prompt: 'fast shot',
    choiceInfo: choiceByKey('auto:economy', 1),
    autoFast: true,
    sizeMode: 'ratio',
    aspectRatio: '1:1',
    resolution: '0.5K',
    format: 'png',
    refs: [{ kind: 'url', url: 'https://example.com/a.jpg' }],
    target,
  });
  assert.deepEqual(pAutoFast.model, { mode: 'auto', preference: 'economy_fast' });
  assert.deepEqual(pAutoFast.reference_images, [{ source_type: 'url', url: 'https://example.com/a.jpg' }]);

  // Slot model unpinned vs pinned
  const slotChoice = choiceByKey('nano-banana:premium', 0);
  const pSlot = buildGenerationPayload({
    prompt: 'mountain',
    choiceInfo: slotChoice,
    sizeMode: 'ratio',
    aspectRatio: '1:1',
    resolution: '1K',
    format: 'png',
    target,
  });
  assert.deepEqual(pSlot.model, { family: 'nano-banana', tier: 'premium' });

  const pPinned = buildGenerationPayload({
    prompt: 'mountain',
    choiceInfo: slotChoice,
    modelId: slotChoice.resolvedId,
    sizeMode: 'pixels',
    width: '1024',
    height: '768',
    format: 'jpeg',
    seed: '42',
    target,
  });
  assert.deepEqual(pPinned.model, { id: 'nano-banana-2.1' });
  assert.deepEqual(pPinned.image_size, { width: 1024, height: 768 });
  assert.equal(pPinned.seed, 42);

  // ID-only model always sends { id } (and -edit with refs)
  const idChoice = choiceByKey('id:seedream-5-lite', 1);
  const pId = buildGenerationPayload({
    prompt: 'edit ref [1]',
    choiceInfo: idChoice,
    sizeMode: 'ratio',
    aspectRatio: '1:1',
    resolution: '2K',
    format: 'png',
    refs: [{ kind: 'asset', asset_id: 'abc123' }],
    target,
  });
  assert.deepEqual(pId.model, { id: 'seedream-5-lite-edit' });
  assert.equal('format' in pId, false, 'seedream-5-lite omits format');

  // Recraft omits format even when unpinned
  const recraftChoice = choiceByKey('recraft:standard', 0);
  const pRecraft = buildGenerationPayload({
    prompt: 'flat logo',
    choiceInfo: recraftChoice,
    sizeMode: 'ratio',
    aspectRatio: '1:1',
    resolution: '1K',
    format: 'png',
    target,
  });
  assert.deepEqual(pRecraft.model, { family: 'recraft', tier: 'standard' });
  assert.equal('format' in pRecraft, false, 'recraft omits format');

  // FLUX.2 Pro drops unsupported webp format
  const fluxPro = choiceByKey('flux:premium', 0);
  const pFluxPro = buildGenerationPayload({
    prompt: 'portrait',
    choiceInfo: fluxPro,
    sizeMode: 'ratio',
    aspectRatio: '1:1',
    resolution: '1K',
    format: 'webp',
    target,
  });
  assert.equal('format' in pFluxPro, false);
});

test('generationCosts summarizes real samples and never fabricates unmeasured models', () => {
  assert.equal(normalizeModelBaseId('nano-banana-2.1-edit'), 'nano-banana-2.1');
  assert.equal(resolutionBucket({ sizeMode: 'ratio', resolution: '2K' }), '2K');
  assert.equal(resolutionBucket({ sizeMode: 'pixels', width: 512, height: 512 }), '0.5K');
  assert.equal(resolutionBucket({ sizeMode: 'pixels', width: 1376, height: 768 }), '1K');
  assert.equal(resolutionBucket({ sizeMode: 'pixels', width: 2048, height: 2048 }), '2K');
  assert.equal(resolutionBucket({ sizeMode: 'pixels', width: 4096, height: 4096 }), '4K');

  const samples = [
    buildCostSampleFromRun({
      modelId: 'nano-banana-2.1',
      choice: 'nano-banana:premium',
      sizeMode: 'ratio',
      resolution: '1K',
      isEdit: false,
      creditsUsed: 5,
      createdDate: '2026-12-19T08:00:00Z',
    }),
    buildCostSampleFromRun({
      modelId: 'flux-2-klein-9b',
      choice: 'auto:economy',
      autoFast: false,
      sizeMode: 'ratio',
      resolution: '1K',
      isEdit: false,
      creditsUsed: 1,
      createdDate: '2026-12-19T08:05:00Z',
    }),
    buildCostSampleFromRun({
      modelId: 'nano-banana-2.1',
      choice: 'auto:economy',
      autoFast: false,
      sizeMode: 'ratio',
      resolution: '1K',
      isEdit: false,
      creditsUsed: 5,
      createdDate: '2026-12-19T08:10:00Z',
    }),
  ];

  const index = summarizeCostSamples(samples);

  // Exact match for nano-banana:premium at 1K (combines direct + auto runs that used nano-banana-2.1)
  const nb1k = lookupObservedCost(index, {
    choiceInfo: choiceByKey('nano-banana:premium', 0),
    isEdit: false,
    sizeMode: 'ratio',
    resolution: '1K',
  });
  assert.equal(nb1k.exact, true);
  assert.equal(nb1k.shortLabel, '5 cr');
  assert.equal(nb1k.count, 2);

  // Another resolution returns approximate fallback normally, and null with exactResolutionOnly
  const nb2k = lookupObservedCost(index, {
    choiceInfo: choiceByKey('nano-banana:premium', 0),
    isEdit: false,
    sizeMode: 'ratio',
    resolution: '2K',
  });
  assert.equal(nb2k.exact, false);
  assert.equal(nb2k.shortLabel, '~5 cr');
  assert.equal(nb2k.matchedResolution, '1K');

  const nb2kExactOnly = lookupObservedCost(index, {
    choiceInfo: choiceByKey('nano-banana:premium', 0),
    isEdit: false,
    sizeMode: 'ratio',
    resolution: '2K',
    exactResolutionOnly: true,
  });
  assert.equal(nb2kExactOnly, null);

  // Cross-mode fallback (t2i observation informs edit estimate with tilde)
  const nbEdit = lookupObservedCost(index, {
    choiceInfo: choiceByKey('nano-banana:premium', 1),
    isEdit: true,
    sizeMode: 'ratio',
    resolution: '1K',
  });
  assert.equal(nbEdit.exact, false);
  assert.equal(nbEdit.shortLabel, '~5 cr');
  assert.equal(nbEdit.basis, 'other_mode');

  // Auto aggregates min-max range and tracks latest picked model
  const autoEcon = lookupObservedCost(index, {
    choiceInfo: choiceByKey('auto:economy', 0),
    autoFast: false,
    isEdit: false,
    sizeMode: 'ratio',
    resolution: '1K',
  });
  assert.equal(autoEcon.exact, true);
  assert.equal(autoEcon.shortLabel, '1–5 cr');
  assert.equal(autoEcon.last, 5);
  assert.equal(autoEcon.lastModelId, 'nano-banana-2.1');

  // Auto fast toggle falls back to non-fast observation with tilde
  const autoEconFast = lookupObservedCost(index, {
    choiceInfo: choiceByKey('auto:economy', 0),
    autoFast: true,
    isEdit: false,
    sizeMode: 'ratio',
    resolution: '1K',
  });
  assert.equal(autoEconFast.exact, false);
  assert.equal(autoEconFast.shortLabel, '~1–5 cr');

  // Pixels mode marks estimate as approximate
  const nbPixels = lookupObservedCost(index, {
    choiceInfo: choiceByKey('nano-banana:premium', 0),
    isEdit: false,
    sizeMode: 'pixels',
    width: 1024,
    height: 1024,
  });
  assert.equal(nbPixels.exact, false);
  assert.equal(nbPixels.shortLabel, '~5 cr');

  // Unmeasured model returns null (never guessed)
  const fluxPro = lookupObservedCost(index, {
    choiceInfo: choiceByKey('flux:premium', 0),
    isEdit: false,
    sizeMode: 'ratio',
    resolution: '1K',
  });
  assert.equal(fluxPro, null);
});

test('server generations cost query normalizes rows and filters invalid/zero costs', async () => {
  assert.equal(normalizeObservedCostRow({ credits_used: '0' }), null);
  assert.equal(normalizeObservedCostRow({ credits_used: 'nope' }), null);

  const mockDb = {
    query: async (sql) => {
      assert.match(sql, /FROM generation_history/i);
      return {
        rows: [
          {
            model_id: 'flux-2-klein-9b-edit',
            choice: 'flux:standard',
            auto_fast: false,
            size_mode: 'ratio',
            resolution: '1K',
            width: '1024',
            height: '1024',
            is_edit: false,
            credits_used: '1',
            created_date: '2026-12-19T09:00:00Z',
          },
          {
            model_id: 'nano-banana-2.1',
            choice: 'auto:balanced',
            auto_fast: true,
            size_mode: 'pixels',
            resolution: '1K',
            width: '1280',
            height: '720',
            is_edit: false,
            credits_used: '5',
            created_date: '2026-12-19T09:05:00Z',
          },
          {
            model_id: 'broken',
            credits_used: '0',
          },
        ],
      };
    },
  };

  const samples = await listObservedGenerationCosts(mockDb);
  assert.equal(samples.length, 2);
  assert.equal(samples[0].is_edit, true, '-edit model id marks is_edit true');
  assert.equal(samples[0].credits_used, 1);
  assert.equal(samples[1].auto_fast, true);
  assert.equal(samples[1].width, 1280);
  assert.equal(samples[1].credits_used, 5);
});
