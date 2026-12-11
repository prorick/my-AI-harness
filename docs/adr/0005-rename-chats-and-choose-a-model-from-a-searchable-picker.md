<!-- adr template version: "adr-madr 3.12.0" -->
<!-- kept in deliberate homage to MADR — Markdown Architectural Decision Records, the lineage this template family descends from. This is the simple-decisions form: use it when a decision needs recording, not discussion. The deliberation-native form is adr.md. Mint with `just adr "<title>" madr`. (Ruling: QST-MADR-FATE, 2026-08-13 — "keeping the template, acknowledging it, is good form.") -->

# Rename chats and choose a model from a searchable picker

- **Date**: 2026-12-11
- **Status**: Partially Implemented
- **Scope Remaining**: one real reply from a model chosen in the picker, on the deployed page with prorick's key. The picker was checked against OpenRouter's live model list and the request was checked to carry the chosen model; the reply itself came from a stand-in stream.
- **Deciders**: prorick (human — asked for both), Keel 5.2 (claude-fable-5-2 — chose the design)

**TL;DR**: Chats can be renamed from the chat title or a pencil in the sidebar, and the model is chosen from a searchable list of OpenRouter's models (with price, context size and whether it thinks), replacing a model box whose suggestions effectively never showed; each chat keeps its own model (QST-MODEL-SCOPE = B).

Technical Story: prorick, in conversation, 2026-12-11 — "Can you give me the ability on the harness to rename chats. Also give the ability to choose a specific model."

## Context and Problem Statement

Chats were titled automatically from the first message and could not be renamed. The model *could* be changed — the top bar had a text box with a browser suggestion list — but the request suggests it was not findable, and there is a concrete reason: a browser's suggestion list only shows entries that match what is already in the box, and the box always held the current model (`openrouter/auto`), so opening it showed one suggestion or none. With 464 models on OpenRouter, a person who does not already know an id had no way to browse.

## Decision Drivers

* Choosing a model must not require knowing its id — but must still accept one (a model newer than the list, or the list failing to load).
* The facts that decide a pick — what it costs, how much it reads, whether it can think (ADR-0002's switch does nothing for a model that cannot) — should be visible where the pick is made.
* Renaming must survive what the page does while a reply streams (it re-renders the sidebar and title), and must not lose a chat's name to a blank box.
* The page's safety rules stand (ADR-0001): text nodes only, no new hosts. The model list comes from `openrouter.ai`, already allowed.

## Considered Options

* **Rename**: inline editing in the sidebar row / a small "Rename chat" dialog.
* **Model**: keep the suggestion box / a native `<select>` / a dialog with a search box over the list.

## Decision Outcome

**Rename — a dialog**, opened from the chat title in the top bar (it is a button that looks like a title until hovered) or from a pencil beside each chat in the sidebar. Inline editing was the tempting option, but the sidebar is rebuilt whenever a reply starts or ends, which would throw away a half-typed name; a dialog sits outside everything that re-renders, and works the same on a phone, where the sidebar is a drawer. Blank names cannot be saved; names are kept to one line and 100 characters (cut by character, so an emoji is never split). Renaming does not count as using the chat, so it does not jump to the top of the list.

**Model — a picker dialog** behind a button in the top bar that names the current model briefly ("Auto", or `claude-sonnet-4.5` from `anthropic/claude-sonnet-4.5` — no network needed for the label). The dialog has one search box over one list:

* **Auto** pinned first, in words ("OpenRouter picks a model for each message"); the API's own "Auto Router" entry is not listed twice.
* Each model shows its name, then its id, context size and price per million tokens ("free" when it is; a router's `-1` price is left out rather than shown as "$-1"), and a **thinks** tag when it accepts the `reasoning` parameter. The model in use is marked.
* Search matches every typed word against name and id, ignoring punctuation and case, so "gpt6" finds `gpt-6` and "sonnet 4.5" finds `claude-sonnet-4.5`.
* Typing something shaped like an id that the list does not have offers **"Use this model id as typed"** — the way to reach a model newer than the list, or any model while the list cannot load.
* Keyboard: arrows and Page Up/Down move, Enter chooses, Escape closes. The list is fetched the first time the picker opens, not on page load.

~~The choice stays a single page-wide setting, as it was.~~ **Updated 2026-12-11 after QST-MODEL-SCOPE = B: each chat keeps its own model.** A chat stores the model it is sent with (`conv.model`); the top-bar button shows the open chat's model and changes as you switch chats. Choosing a model while a chat is open changes that chat only, and also becomes what new chats start on (`settings.model`, now "the last model chosen"). A blank "New chat" shows that last choice. Chats saved before this have no model of their own: they use the last choice, and adopt it on their next message — the model recorded on old *replies* is not used, because under Auto it names the model OpenRouter picked, not the one the chat asked for. Switching a chat's model mid-conversation is still allowed (the picker works the same in an old chat); B was read as "a chat remembers", not "a chat is locked". Code: `modelFor` / `chooseModel` in `src/js/store.js`.

### Positive Consequences

* A model can be found by name, compared on price and context, and chosen with the keyboard or a click.
* The Think switch now has its context at the point of choice: a model without the **thinks** tag will answer "no thinking shared" (ADR-0002's follow-up — a non-reasoning model with Think on — is now easy to try deliberately).

### Negative Consequences

* OpenRouter lists `:batch` variants (e.g. `anthropic/claude-sonnet-5.5:batch`) alongside the normal ones. I have not checked whether they stream like ordinary chat; they are left in the list, unmarked.
* The picker re-renders the whole filtered list on each keystroke (up to ~460 rows). Measured as instant in Chrome on a laptop; not measured on a slow phone.

### Verification

* `just gate`: 56 tests, all passing — new: `tests/models.test.js` (search, Auto pinned once, typed ids, labels, how prices and context read), the model list's price/context/thinks fields in `tests/openrouter.test.js`, and rename in `tests/store.test.js` (survives later messages and a reload, keeps its place in the list, blank refused, long names cut by character).
* `scripts/ephemeral/2026-11-12-drive-chat-flow.mjs`, headless Chrome: 53/53. Rename from the title and from the sidebar pencil; the picker filled from OpenRouter's live list (464 models) under the page's CSP; "sonnet 4.5" found its model, arrow keys and Enter chose it, and the next request carried `model: "anthropic/claude-sonnet-4.5"`; a typed unknown id was offered and chosen; clicking Auto went back.
* After QST-MODEL-SCOPE = B: `just gate` 58 tests (new: a model chosen in one chat stays there while other chats keep theirs and new chats start on it, through a reload; an older chat without a model uses the last choice, not the model that served its replies). Driver 57/57 on five runs, adding: another chat kept Auto after Sonnet was chosen elsewhere, and its next request went to Auto; the first chat still showed Sonnet; a new chat started on Sonnet. One earlier run failed the sidebar-rename check once and never again; the one plausible cause found (the dialog's asynchronous `close` event clearing which chat was being renamed) was removed.

## Question

### QST-MODEL-SCOPE: Should a chosen model apply to every chat, or should each chat remember its own?
- Status: answered
- Why asking: today the model is one page-wide setting. Opening an older chat and continuing it uses whatever model is chosen now, not the one that chat was using. Both are reasonable; they differ the moment you keep several chats going with different models.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — one model for the page**: the picker sets the model for every chat from the next message on (what is built now). Simple; switching chats never surprises you by changing model.
- **B — each chat keeps its model**: a new chat starts on the last model you chose; an existing chat continues on the model it was last using, and the top-bar button changes as you switch chats. Fits keeping a "Claude chat" and a "GPT chat" side by side.
- **C — page-wide, with a nudge**: keep A, but when you open a chat whose last reply came from a different model, the button shows a small "this chat used X — switch?" offer.

**Recommendation**: (by Keel 5.2, claude-fable-5-2, 2026-12-11)
**A — one model for the page, for now.** *Rationale*: it is what was asked ("choose a specific model"), it is what is built, and every reply already shows the model that wrote it (`.msg-meta`), so nothing is hidden. *Confidence*: moderate — because it depends on how prorick uses the harness, which I cannot see. *If wrong*: if you find yourself re-picking a model every time you switch chats, that is B's signal; if you only occasionally notice a chat "changed model", C is the lighter fix.

**ANS:** (by prorick)
B

---

NOT: QST-MODEL-SCOPE = B, built the same day — see the update under Decision Outcome. Note on the record: prorick's "B" landed in this file seconds before the ADR's first commit (f732686), so that commit already carries his answer; the implementation followed in the next cycle.

## Links

* Builds on [ADR-0001](0001-mission-and-architecture-a-static-chat-harness-on-github-pages.md) — the static page, OpenRouter from the browser, the safety rules
* Relates to [ADR-0002](0002-show-the-models-thinking-a-collapsed-gist-that-expands-to-the-full-reasoning.md) — the **thinks** tag shows which models the Think switch can affect
* Code: `src/js/models.js` (search and row text), `src/js/openrouter.js` `fetchModels`, `src/js/store.js` `renameConversation`, `src/js/app.js` (picker and rename dialogs)
