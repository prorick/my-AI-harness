import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  DEFAULT_MODEL,
  createStore,
  createConversation,
  appendMessage,
  removeConversation,
  renameConversation,
  chooseModel,
  modelFor,
  recentFirst,
  titleFrom,
  TITLE_MAX,
} from '../src/js/store.js';

// A stand-in for window.localStorage: same three methods, same string-only
// values, and an optional byte budget so it can fill up the way a real one does.
class MemoryStorage {
  constructor({ quota = Infinity } = {}) {
    this.items = new Map();
    this.quota = quota;
  }
  getItem(key) {
    return this.items.has(key) ? this.items.get(key) : null;
  }
  setItem(key, value) {
    if (String(value).length > this.quota) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this.items.set(key, String(value));
  }
  removeItem(key) {
    this.items.delete(key);
  }
}

test('conversations, settings, the key and each reply’s thinking are still there after a reload', () => {
  const storage = new MemoryStorage();
  const { state } = createStore(storage).load();
  state.settings.apiKey = 'sk-or-test';
  state.settings.model = 'some/model';
  const conv = createConversation({ id: 'c1', now: 1000 });
  appendMessage(conv, { role: 'user', content: 'Why is the sky blue?' }, 2000);
  appendMessage(conv, { role: 'assistant', content: 'Rayleigh scattering.', model: 'some/model', reasoning: 'Short wavelengths scatter more.', thinkingMs: 2300 }, 3000);
  appendMessage(conv, { role: 'user', content: 'And at sunset?' }, 4000);
  appendMessage(conv, { role: 'assistant', content: 'A longer path through the air.', model: 'some/model', noThinking: true }, 5000);
  state.settings.thinking = false;
  state.conversations.push(conv);
  state.activeId = 'c1';
  assert.deepEqual(createStore(storage).save(state), { ok: true });

  // A new store over the same storage is what a page reload is.
  const reloaded = createStore(storage).load();
  assert.equal(reloaded.problem, null);
  assert.deepEqual(reloaded.state, state);
});

test('a first visit starts empty with the default model', () => {
  const { state, problem } = createStore(new MemoryStorage()).load();
  assert.equal(problem, null);
  assert.deepEqual(state.conversations, []);
  assert.equal(state.settings.model, DEFAULT_MODEL);
});

test('an unreadable entry is set aside, not overwritten, so its conversations can be recovered', () => {
  const storage = new MemoryStorage();
  const damaged = '{"version":1,"conversations":[{"id":"c1","title":"Thesis notes","mess';
  storage.setItem(STORAGE_KEY, damaged);

  const store = createStore(storage);
  const { state, problem, backupKey } = store.load();
  assert.equal(problem, 'unreadable');
  assert.deepEqual(state.conversations, []);

  // The page keeps working and saves over the main entry…
  store.save(state);
  // …but the damaged text is still there, byte for byte.
  assert.equal(storage.getItem(backupKey), damaged);
});

test('a full browser store is reported instead of thrown', () => {
  const storage = new MemoryStorage({ quota: 400 });
  const store = createStore(storage);
  const { state } = store.load();
  const conv = createConversation({ id: 'c1' });
  appendMessage(conv, { role: 'user', content: 'x'.repeat(1000) });
  state.conversations.push(conv);
  assert.deepEqual(store.save(state), { ok: false, reason: 'full' });
});

test('a browser that blocks storage still opens the page', () => {
  // Safari with "Block all cookies", and some embedded webviews, throw on any access.
  const blocked = {
    getItem() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    },
    setItem() {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    },
  };
  const store = createStore(blocked);
  const { state, problem } = store.load();
  assert.equal(problem, 'unavailable');
  assert.deepEqual(store.save(state), { ok: false, reason: 'unavailable' });
});

test('an entry with missing or damaged parts loads what is sound and drops the rest', () => {
  const storage = new MemoryStorage();
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      settings: { apiKey: 'sk-or-test' }, // no model, no system prompt
      activeId: 'gone',
      conversations: [
        { id: 'ok', title: 'Kept', createdAt: 1, updatedAt: 2, messages: [{ role: 'user', content: 'hi' }, { role: 'tool', content: 'x' }, null] },
        { title: 'no id', messages: [] },
        'not a conversation',
      ],
    }),
  );
  const { state, problem } = createStore(storage).load();
  assert.equal(problem, null);
  assert.equal(state.settings.apiKey, 'sk-or-test');
  assert.equal(state.settings.model, DEFAULT_MODEL);
  assert.equal(state.settings.thinking, true, 'an entry saved before the thinking switch existed gets it switched on');
  assert.equal(state.activeId, null, 'an active id that points nowhere is cleared');
  assert.deepEqual(state.conversations, [{ id: 'ok', title: 'Kept', createdAt: 1, updatedAt: 2, messages: [{ role: 'user', content: 'hi' }] }]);
});

test('a conversation is titled from the first message, on one line, cut at a word', () => {
  const conv = createConversation({ id: 'c1' });
  appendMessage(conv, { role: 'user', content: 'Explain\n  how   TCP slow start works and why it was needed in the first place' });
  assert.equal(conv.title, 'Explain how TCP slow start works and why it was…');

  appendMessage(conv, { role: 'user', content: 'And congestion avoidance?' });
  assert.equal(conv.title, 'Explain how TCP slow start works and why it was…', 'later messages do not rename it');

  assert.equal(titleFrom('Hi'), 'Hi');
  assert.equal(titleFrom('a'.repeat(80)), `${'a'.repeat(48)}…`, 'one long word is cut hard');
});

test('a renamed chat keeps its new name through more messages and a reload, and keeps its place in the list', () => {
  const storage = new MemoryStorage();
  const store = createStore(storage);
  const { state } = store.load();
  const older = createConversation({ id: 'older', now: 100 });
  const renamed = createConversation({ id: 'renamed', now: 200 });
  appendMessage(renamed, { role: 'user', content: 'help me plan the thing' }, 200);
  state.conversations.push(older, renamed);

  assert.equal(renameConversation(renamed, '  Trip\n to   Lisbon  '), true);
  assert.equal(renamed.title, 'Trip to Lisbon', 'one line, spaces tidied');
  assert.equal(renamed.updatedAt, 200, 'renaming is not using the chat, so it does not jump to the top');

  appendMessage(renamed, { role: 'assistant', content: 'Sure.' }, 300);
  appendMessage(renamed, { role: 'user', content: 'what about hotels' }, 400);
  store.save(state);
  const reloaded = createStore(storage).load().state;
  assert.equal(reloaded.conversations.find((c) => c.id === 'renamed').title, 'Trip to Lisbon');
});

test('clearing the name box does not leave a chat without a name; a pasted essay is cut short', () => {
  const conv = createConversation({ id: 'c1' });
  appendMessage(conv, { role: 'user', content: 'hello' });
  assert.equal(renameConversation(conv, '   \n '), false);
  assert.equal(conv.title, 'hello');

  renameConversation(conv, `${'word '.repeat(60)}`);
  assert.ok([...conv.title].length <= TITLE_MAX);
  assert.ok(!conv.title.endsWith(' '));
  // Cut by characters: an emoji at the limit is kept whole, never half a surrogate pair.
  renameConversation(conv, `${'a'.repeat(TITLE_MAX - 1)}🚀🚀`);
  assert.equal(conv.title, `${'a'.repeat(TITLE_MAX - 1)}🚀`);
});

// ADR-0005, QST-MODEL-SCOPE = B: each chat keeps its own model.
test('a model chosen in one chat stays with that chat; other chats keep theirs, and new chats start on it', () => {
  const storage = new MemoryStorage();
  const { state } = createStore(storage).load();
  const claudeChat = createConversation({ id: 'claude' });
  const gptChat = createConversation({ id: 'gpt' });
  state.conversations.push(claudeChat, gptChat);

  chooseModel(state, claudeChat, 'anthropic/claude-sonnet-4.5');
  chooseModel(state, gptChat, 'openai/gpt-6-luna');
  assert.equal(modelFor(state, claudeChat), 'anthropic/claude-sonnet-4.5', 'choosing in the GPT chat did not move the Claude chat');
  assert.equal(modelFor(state, gptChat), 'openai/gpt-6-luna');
  assert.equal(modelFor(state, null), 'openai/gpt-6-luna', 'a blank new chat starts on the last model chosen');

  // Picking with no chat open (a blank "New chat") only sets what the next chat starts on.
  chooseModel(state, null, 'openrouter/auto');
  assert.equal(modelFor(state, claudeChat), 'anthropic/claude-sonnet-4.5');
  assert.equal(modelFor(state, null), 'openrouter/auto');

  createStore(storage).save(state);
  const reloaded = createStore(storage).load().state;
  assert.equal(modelFor(reloaded, reloaded.conversations.find((c) => c.id === 'claude')), 'anthropic/claude-sonnet-4.5', 'and it survives a reload');
});

test('a chat saved before chats had their own model uses the current choice, not nothing', () => {
  const storage = new MemoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({
    settings: { apiKey: 'k', model: 'openai/gpt-6-luna' },
    conversations: [{ id: 'old', title: 'Old', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello', model: 'fake/served-1' }] }],
  }));
  const { state } = createStore(storage).load();
  const old = state.conversations[0];
  assert.equal(old.model, undefined);
  assert.equal(modelFor(state, old), 'openai/gpt-6-luna', 'the model that served a reply is not mistaken for the one the chat asked for');
});

test('deleting the open conversation opens the most recently used one that is left', () => {
  const { state } = createStore(new MemoryStorage()).load();
  const older = createConversation({ id: 'older', now: 100 });
  const newer = createConversation({ id: 'newer', now: 200 });
  const open = createConversation({ id: 'open', now: 300 });
  state.conversations.push(older, newer, open);
  state.activeId = 'open';

  removeConversation(state, 'open');
  assert.equal(state.activeId, 'newer');
  assert.deepEqual(recentFirst(state.conversations).map((c) => c.id), ['newer', 'older']);

  removeConversation(state, 'older');
  assert.equal(state.activeId, 'newer', 'deleting a different conversation leaves the open one alone');

  removeConversation(state, 'newer');
  assert.equal(state.activeId, null);
});
