// The model picker (ADR-0005): which rows a search keeps, and what each row
// says. No DOM here, so it can be tested without a browser.

export const AUTO_ID = 'openrouter/auto';

// Auto is pinned at the top of the picker in words a person would use; the
// API's own "Auto Router" entry is left out so it does not appear twice.
export const AUTO = {
  id: AUTO_ID,
  name: 'Auto',
  blurb: 'OpenRouter picks a model for each message',
  auto: true,
};

// Lower-case letters and digits only, so "gpt6" finds "gpt-6", "sonnet 4.5"
// finds "claude-sonnet-4.5", and a space or slash typed out of habit does not
// stop a match.
const compact = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '');

function matches(model, words) {
  const haystack = compact(`${model.name} ${model.id}`);
  return words.every((word) => haystack.includes(word));
}

// What the picker shows for a search: Auto first (when it matches), then the
// listed models that match every word, then — if what was typed looks like a
// model id the list does not have — an offer to use it as typed. That last row
// is how a model newer than the list, or any model while the list cannot be
// loaded, is still reachable.
export function pickerRows(models, query = '') {
  const typed = query.trim();
  const words = typed.split(/\s+/).map(compact).filter(Boolean);
  const rows = [];
  if (matches(AUTO, words)) rows.push(AUTO);
  for (const model of models) if (model.id !== AUTO_ID && matches(model, words)) rows.push(model);
  const looksLikeId = /^\S+\/\S+$/.test(typed);
  if (looksLikeId && typed !== AUTO_ID && !models.some((m) => m.id === typed)) rows.push({ id: typed, name: typed, custom: true });
  return rows;
}

// The short name on the top-bar button: "Auto", or the model's own part of
// its id ("anthropic/claude-sonnet-4.5" → "claude-sonnet-4.5"). It needs no
// network, so the button is right from the first paint.
export function modelLabel(id) {
  if (!id || id === AUTO_ID) return 'Auto';
  return id.slice(id.lastIndexOf('/') + 1) || id;
}

const number = (n) => String(Number(n.toPrecision(3)));
// Dollars as a price list writes them: $3, $15, $1.40, $0.10, $0.075.
const dollars = (n) => {
  if (Number.isInteger(n)) return String(n);
  return n >= 1 ? n.toFixed(2) : n.toPrecision(2);
};

export function formatPrice(model) {
  const { promptPrice: input, completionPrice: output } = model;
  if (input == null || output == null) return '';
  if (input === 0 && output === 0) return 'free';
  return `$${dollars(input)} in · $${dollars(output)} out per M tokens`;
}

export function formatContext(tokens) {
  if (!tokens) return '';
  if (tokens >= 1e6) return `${number(tokens / 1e6)}M context`;
  return `${Math.round(tokens / 1e3)}K context`;
}

// The quiet second line of a picker row.
export function modelDetails(model) {
  if (model.auto) return model.blurb;
  if (model.custom) return 'Use this model id as typed';
  return [model.id, formatContext(model.contextLength), formatPrice(model)].filter(Boolean).join(' · ');
}
