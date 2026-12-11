// The model picker (ADR-0005): what a search finds, and what each row says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_ID, pickerRows, modelLabel, modelDetails } from '../src/js/models.js';

// The shape fetchModels() returns, with real ids and names from OpenRouter's
// list (November 2026), sorted by name as fetchModels sorts them.
const model = (id, name, extra = {}) => ({ id, name, contextLength: null, promptPrice: null, completionPrice: null, reasoning: false, ...extra });
const MODELS = [
  model('anthropic/claude-sonnet-4.5', 'Anthropic: Claude Sonnet 4.5', { contextLength: 1000000, promptPrice: 3, completionPrice: 15, reasoning: true }),
  model('anthropic/claude-sonnet-4.6', 'Anthropic: Claude Sonnet 4.6', { reasoning: true }),
  model('anthropic/claude-sonnet-5.5', 'Anthropic: Claude Sonnet 5.5', { reasoning: true }),
  model('openrouter/auto', 'Auto Router'),
  model('meta/muse-ember-1.1:free', 'Meta: Muse Ember 1.1 (free)', { contextLength: 131072, promptPrice: 0, completionPrice: 0 }),
  model('openai/gpt-6-luna', 'OpenAI: GPT-6 Luna', { contextLength: 1050000, promptPrice: 0.1, completionPrice: 0.5, reasoning: true }),
];
const ids = (rows) => rows.map((r) => r.id);

test('opened with no search, the picker shows Auto first and then every model, Auto only once', () => {
  const rows = pickerRows(MODELS, '');
  assert.equal(rows[0].id, AUTO_ID);
  assert.equal(rows[0].name, 'Auto');
  assert.equal(ids(rows).filter((id) => id === AUTO_ID).length, 1, 'the API’s own “Auto Router” entry is not listed again');
  assert.equal(rows.length, MODELS.length);
});

test('a search finds a model by the words a person would type, whatever the punctuation', () => {
  assert.deepEqual(ids(pickerRows(MODELS, 'sonnet 4.5')), ['anthropic/claude-sonnet-4.5']);
  assert.deepEqual(ids(pickerRows(MODELS, 'gpt6')), ['openai/gpt-6-luna'], '“gpt6” finds gpt-6');
  assert.deepEqual(ids(pickerRows(MODELS, 'Claude  SONNET')), ['anthropic/claude-sonnet-4.5', 'anthropic/claude-sonnet-4.6', 'anthropic/claude-sonnet-5.5']);
  assert.deepEqual(ids(pickerRows(MODELS, 'anthropic/claude-sonnet-5.5')), ['anthropic/claude-sonnet-5.5'], 'a pasted id finds its model');
  assert.deepEqual(ids(pickerRows(MODELS, 'free')), ['meta/muse-ember-1.1:free']);
  assert.deepEqual(ids(pickerRows(MODELS, 'auto')), [AUTO_ID]);
});

test('an id the list does not have can still be chosen as typed', () => {
  // A model released after the list was fetched, or any model while the list
  // cannot be loaded (offline, OpenRouter down): the list is then empty.
  const newer = pickerRows(MODELS, 'acme/brand-new-1 ');
  assert.equal(newer.at(-1).id, 'acme/brand-new-1');
  assert.equal(newer.at(-1).custom, true);
  assert.deepEqual(ids(pickerRows([], 'openai/gpt-6-luna')), ['openai/gpt-6-luna']);
  // …but plain search words are not offered as an id, and a listed id is not offered twice.
  assert.ok(!pickerRows(MODELS, 'nothing like this').some((r) => r.custom));
  assert.ok(!pickerRows(MODELS, 'openai/gpt-6-luna').some((r) => r.custom));
});

test('the top-bar button names the model briefly, before the list has loaded', () => {
  assert.equal(modelLabel('openrouter/auto'), 'Auto');
  assert.equal(modelLabel('anthropic/claude-sonnet-4.5'), 'claude-sonnet-4.5');
  assert.equal(modelLabel('meta/muse-ember-1.1:free'), 'muse-ember-1.1:free', 'the free variant stays distinguishable');
});

test('a row says the model’s id, how much it can read, and what it costs, in that order', () => {
  assert.equal(modelDetails(MODELS[0]), 'anthropic/claude-sonnet-4.5 · 1M context · $3 in · $15 out per M tokens');
  assert.equal(modelDetails(MODELS[5]), 'openai/gpt-6-luna · 1.05M context · $0.10 in · $0.50 out per M tokens');
  assert.equal(modelDetails(MODELS[4]), 'meta/muse-ember-1.1:free · 131K context · free');
  assert.match(modelDetails(model('aion-labs/aion-3.5-mini', 'AionLabs: Aion 3.5 Mini', { promptPrice: 0.7, completionPrice: 1.4 })), /\$0\.70 in · \$1\.40 out/, 'cents written out, as on a price list');
  assert.equal(modelDetails(MODELS[3]), 'openrouter/auto', 'an unknown price is left out, never shown as “$-1”');
  assert.match(modelDetails(pickerRows([], '')[0]), /picks a model/);
});
