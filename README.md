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

## Status

Work in progress. Current: one press of the large "Bolo" button listens in Hindi and shows what was heard.
