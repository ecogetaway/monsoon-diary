# हाथ नहीं, आवाज़ · Voice, not hands

A voice-first phone helper for older adults in India with hand tremor (essential tremor, Parkinson's disease, medicine side effects). They speak in Hindi or English instead of tapping small buttons.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon, track 05: Everyday access.

## Run it

Requirements: Docker with Docker Compose.

```bash
docker compose up --build
```

Then open http://localhost:8080 in **Google Chrome** and allow the microphone.

No API keys or `.env` file are needed. `.env.example` lists the one optional setting (the port).

## What works now

One core flow, end to end, by voice:

1. Hold the big **बोलो · Speak** button for a moment and say **"बेटी को फ़ोन लगाओ"** (or "call my daughter", "Beti ko call karo").
2. The app finds Priya and asks out loud: **"प्रिया, बेटी को फ़ोन करूँ? हाँ या नहीं?"**
3. Say **"हाँ"**. A 5-second countdown starts; say **"रुको"** or press **Undo** to stop it.
4. The call connects (simulated in this prototype: no real call is made).

Also handled:

- **Two matches:** "बेटे को फ़ोन लगाओ" matches both sons, so the app asks "रमेश या राकेश? पहला या दूसरा?"
- **Help:** "मदद चाहिए" offers to call the first family contact.
- **Silence or a soft voice:** asks once to speak louder, then points to the buttons.
- **Noise or an unclear answer:** never acts on a guess. It asks once more, then waits for a button.
- **Accents and mishearing:** names and relation words match even when one letter is off; several recogniser guesses are tried.
- **Mixed Hindi-English** commands are understood.
- **Microphone blocked or no internet:** says so and switches to buttons.
- **"फिर से बोलो" / Say again** repeats the last reply.

## Accessibility (WCAG 2.2 AA, plus tremor-specific design)

- Every button is at least 72 × 72 px with 16 px gaps (WCAG 2.2 asks for 24 × 24).
- **Steady press:** a touch counts only if the finger stays on the button for 400 ms, and it acts when the finger lifts. Sliding off cancels (2.5.2). Repeat taps within 1 second are ignored. Keyboard and screen readers activate at once.
- No swipes, double-taps or drags; no time limits on the user.
- Every action is confirmed and can be undone.
- Text at least 22 px, high contrast, Hindi and English labels, screen-reader friendly (focus moves to each new screen; status is announced).

## Tests

```bash
node --test test/
```

Tests cover the Hindi/English command understanding (`public/nlu.js`).

## How it is built

- Plain HTML, CSS and JavaScript; no build step. Served by nginx in Docker.
- Voice input: the browser's Web Speech API (`hi-IN`). In Chrome this uses Google's online speech service, so it needs internet.
- Voice output: the browser's speech synthesis, in Hindi, at a slow rate.
- Files: `public/nlu.js` (understanding what was said), `public/press.js` (tremor-safe buttons), `public/app.js` (the voice flow).
