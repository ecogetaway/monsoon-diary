# हाथ नहीं, आवाज़ · Voice, not hands

A voice-first phone helper for older adults in India with hand tremor (essential tremor, Parkinson's disease, medicine side effects). They speak in Hindi or English instead of tapping small buttons.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon, track 05: Everyday access.

## Run it

Requirements: Docker with Docker Compose.

```bash
docker compose up --build
```

Then open http://localhost:8080 in **Google Chrome** and allow the microphone.

No API keys, environment variables or `.env` file are needed. `.env.example` is there only to say so. The app opens on port 8080, set in `docker-compose.yml`.

## What works now

One core flow, end to end, by voice:

1. Hold the big **बोलो · Speak** button for a moment and say **"बेटी को फ़ोन लगाओ"** (or "call my daughter", "Beti ko call karo").
2. The app finds Priya and asks out loud: **"प्रिया, बेटी को फ़ोन करूँ? हाँ या नहीं?"**
3. Say **"हाँ"**. A 5-second countdown starts; say **"रुको"** or press **Undo** to stop it.
4. The call connects (simulated in this prototype: no real call is made).

Also handled:

- **Two matches:** "बेटे को फ़ोन लगाओ" matches both sons, so the app asks "रमेश या राकेश? पहला या दूसरा?"
- **Help:** "मदद चाहिए" offers to call the first family contact.
- **Accents and mishearing:** names and relation words match even when one letter is off; several recogniser guesses are tried.
- **Mixed Hindi-English** commands are understood.
- **Microphone blocked or no internet:** says so and switches to buttons.
- **"फिर से बोलो" / Say again** repeats the last reply.

### When the app is not sure

The app never acts on a guess. Each kind of problem gets its own short prompt. It asks once more, and the second time it points to the buttons:

| What happened | What the app says |
|---|---|
| Wants to call, but no name was heard ("फ़ोन लगाओ") | "किसे फ़ोन करना है? नाम या रिश्ता बोलिए, जैसे 'बेटी'।" |
| Two people match | "रमेश या राकेश? पहला या दूसरा?" |
| Neither yes nor no (TV, mumbling, "हम्म") | "प्रिया को फ़ोन करूँ? सिर्फ़ हाँ या नहीं बोलिए।" |
| Not clear which of the two | "पहला, रमेश। दूसरा, राकेश। पहला या दूसरा?" |
| Silence or a soft voice | "मुझे सुनाई नहीं दिया। थोड़ा ज़ोर से बोलिए।" |
| Noise or another request | "माफ़ कीजिए, समझ नहीं आया। ऐसे बोलिए: बेटी को फ़ोन लगाओ।" |

Behind these prompts are reason codes in `public/nlu.js`: `NO_CONTACT_MATCH`, `MULTIPLE_CONTACTS`, `UNCLEAR_CONFIRMATION`, `UNCLEAR_CHOICE`, `NO_SPEECH`, `NOISE_OR_OFFTOPIC`, and `LOW_CONFIDENCE`.

**What I heard:** every voice turn shows the words the app heard. On the risky steps (yes/no and choosing between two people) it also says them back briefly, for example "सुना: 'हाँ'। प्रिया को फ़ोन लगा रहे हैं।" If the words are wrong, the person can say "रुको" or press Undo.

**Recogniser confidence:** when the recogniser reports that it is unsure, the app asks again instead of going on. An unsure "हाँ" never starts a call. Chrome often reports no confidence at all (0). The app does not treat that as sure, so every call still needs a clear "हाँ" on the confirm step. "रुको" and "नहीं" are obeyed at any confidence, because stopping is always safe.

### Reply language, at any step

Say **"हिंदी में बोलो"**, **"English mein bolo"** or **"दोनों में बोलो"** at any step: home, confirm, choose, or during the countdown. The app confirms the change and asks the current question again. The step does not change and nothing is cancelled. "Both" is the default: Hindi on screen and in the voice, with English on screen too. English mode speaks and shows English only; Hindi mode shows Hindi only. On the risky steps, "नहीं" or "रुको" in the same sentence wins: the app cancels.

### Session log (stays on this phone)

**सत्र लॉग देखें · View session log**, at the bottom of the screen, lists what the app heard, how it understood it, why it was unsure, and what it did (confirm shown, call started, undo, cancelled, connected). The log is kept in the browser's local storage on this device only and is never sent over the network. **लॉग मिटाएँ · Clear log** deletes it. A family member can use it to see what happened.

## Accessibility (WCAG 2.2 AA, plus tremor-specific design)

- Every button is at least 72 × 72 px with 16 px gaps (WCAG 2.2 asks for 24 × 24).
- **Steady press:** a touch counts only if the finger stays on the button for 400 ms, and it acts when the finger lifts. Sliding off cancels (2.5.2). Repeat taps within 1 second are ignored. Keyboard and screen readers activate at once.
- No swipes, double-taps or drags; no time limits on the user.
- Every action is confirmed and can be undone.
- Main text 22 px or larger (small labels 20 px), high contrast, Hindi and English labels, screen-reader friendly (focus moves to each new screen; status is announced).

## Tests

```bash
node --test test/
```

Tests cover the Hindi/English command understanding in `public/nlu.js`:

- the commands
- yes/no, including edge phrases
- choosing between two people
- the reason codes for unclear speech
- the language-switch commands

## How it is built

- Plain HTML, CSS and JavaScript; no build step. Served by nginx in Docker.
- Voice input: the browser's Web Speech API (`hi-IN`). In Chrome this uses Google's online speech service, so it needs internet.
- Voice output: the browser's speech synthesis, in Hindi (or English when asked), at a slow rate.
- Files: `public/nlu.js` (understanding what was said), `public/press.js` (tremor-safe buttons), `public/app.js` (the voice flow).
