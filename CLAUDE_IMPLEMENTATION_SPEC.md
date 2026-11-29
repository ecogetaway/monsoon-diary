# Voice-First Safety Enhancements - Implementation Spec

This document defines the next feature enhancements for the current voice-first prototype.

Scope is intentionally focused: improve trust, clarity, and multilingual usability without changing the core safety rule.

## Core Safety Rule (Must Remain True)

- The app must never place or simulate a call unless explicit, clear confirmation is received.
- Unclear speech must never trigger an action.
- Touch fallback remains available at every step.

## Target Files

- `public/app.js` (voice flow, UI state, prompts)
- `public/nlu.js` (intent parsing, language detection, ambiguity reasons)
- `README.md` (update behavior docs after implementation)

`public/press.js` should remain unchanged unless a bug fix is required.

---

## Feature 1 - Structured Ambiguity Reasons

### Objective

Replace generic "not understood" behavior with specific reason codes and targeted recovery prompts.

### Required Changes

1. Expand NLU outputs to include machine-readable reason codes when interpretation is uncertain.
2. Introduce a mapping in `app.js` from reason code -> specific bilingual prompt.
3. Reuse existing retry limits (ask once more, then fallback to buttons), but with reason-specific text.

### Reason Codes

- `NO_CONTACT_MATCH`
- `MULTIPLE_CONTACTS`
- `UNCLEAR_CONFIRMATION`
- `UNCLEAR_CHOICE`
- `NO_SPEECH`
- `NOISE_OR_OFFTOPIC`

### Behavior Expectations

- If contact name/relation is missing, ask for examples like "say daughter / बेटी".
- If yes/no is unclear, ask only for yes/no.
- If choice between two contacts is unclear, ask "first or second" again.
- If no speech, ask louder once, then offer button fallback.

---

## Feature 2 - Heard-Back Echo for Trust

### Objective

After each voice turn, explicitly reflect what the system heard before acting further.

### Required Changes

1. Centralize heard-back in a single helper in `app.js`.
2. Show heard text in UI (existing `setHeard` path can be extended).
3. Add optional short spoken heard-back in high-risk steps (`yes/no`, `choice`), keeping prompts concise.

### Behavior Expectations

- User should always see what was heard.
- If heard text is wrong, user can correct before action.
- Heard-back should not make the flow feel slow; keep phrasing short.

---

## Feature 3 - Mid-Conversation Language Switch

### Objective

Allow the user to switch response language at any point by voice.

### Required Changes

1. Add `parseLanguageSwitch(text)` in `public/nlu.js`.
2. Add `state.replyLang` in `app.js` (`'hi' | 'en' | 'both'`, default `'both'`).
3. Check language-switch command before normal intent handling in every mode:
   - command
   - yes/no
   - choice
   - undo
4. Update `say(hi, en, then)` to honor `state.replyLang`.
5. After switching language, acknowledge and repeat the current question/state prompt.

### Supported Commands (examples)

- Hindi output: "Hindi mein bolo", "हिंदी में बोलो"
- English output: "English mein bolo", "अंग्रेज़ी में बोलो"
- Bilingual output: "Dono mein bolo", "दोनों में बोलो"

### Behavior Expectations

- Language switch works from any screen.
- Switching language does not reset the current flow state.

---

## Feature 4 - Confidence-Tier Safety Gating

### Objective

Make confidence handling explicit and mode-aware.

### Required Changes

1. Add constants in `app.js` for thresholds:
   - `commandMin`
   - `confirmMin`
   - `choiceMin`
2. Apply threshold checks per mode before committing action:
   - low-confidence command -> reprompt once
   - low-confidence confirmation -> never proceed; ask yes/no again
   - low-confidence choice -> ask again, then button fallback
3. Keep "no confidence available" behavior safe (do not auto-trust zeros; preserve current conservative handling).

### Behavior Expectations

- Call initiation remains strictly gated by clear confirmation.
- Low-confidence transcripts produce clarification prompts, not actions.

---

## Feature 5 - Local Session Transcript (Audit Trail)

### Objective

Add a local-only event log to improve trust, debugging, and caregiver transparency.

### Required Changes

1. Add session log storage in `app.js`:
   - in-memory array
   - persisted to `localStorage`
2. Log key events:
   - transcript heard
   - interpreted intent
   - ambiguity reason
   - confirmation prompt shown
   - call started / undo / cancelled / connected
3. Add minimal UI affordances:
   - "View session log"
   - "Clear log"
4. Do not send logs to network.

### Log Shape (example)

```json
{
  "at": 1732900000000,
  "mode": "yesno",
  "heard": "haan",
  "result": "yes",
  "action": "start_call",
  "confidence": 0.78
}
```

---

## Implementation Order

1. Structured ambiguity reasons
2. Heard-back echo
3. Mid-conversation language switch
4. Confidence-tier gating
5. Local session transcript

This order minimizes regression risk and delivers visible UX improvements quickly.

---

## Acceptance Criteria

1. **Safety:** no call starts without explicit clear confirmation.
2. **Clarity:** unclear states map to explicit, targeted prompts.
3. **Language:** user can switch output language at any step without resetting flow.
4. **Trust:** user can always view what the system heard.
5. **Auditability:** transcript log is available locally and clearable.
6. **Fallback:** button flow remains fully usable when voice fails.

---

## Testing Requirements

### NLU Unit Tests (`node --test test/`)

- Add tests for `parseLanguageSwitch`.
- Add tests that uncertainty returns reason codes.
- Add tests for disambiguation prompts and yes/no edge phrases.

### Manual QA Checklist

- Happy path: call daughter -> confirm yes -> undo window -> connected.
- Wrong/unclear yes-no response: app never proceeds; reprompts then waits for button.
- Two-match path: first/second voice choice + button fallback.
- Language switch during each screen (`home`, `confirm`, `choose`, `calling`) works and preserves state.
- No internet / blocked mic path still degrades to buttons cleanly.

---

## Non-Goals (for this iteration)

- Real phone calling integration
- Backend or cloud logging
- New third-party APIs
- UI redesign outside of necessary log controls and prompt text

---

## Notes for Implementation Style

- Keep current code style and safety-first interaction model.
- Prefer small helpers over large rewrites.
- Use early returns for clarity.
- Keep prompts short and easy for older adults.
- Preserve bilingual accessibility and screen-reader friendliness.
