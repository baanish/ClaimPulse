# ClaimPulse

ClaimPulse is a local hackathon demo for push-to-verify meeting claims. It presents a Zoom-adjacent product standup, plays recorded meeting audio, captures the recent transcript window, and verifies the spoken claim against local evidence.

Arbor Labs is a realistic-ish fictional company used for the demo. The included evidence, Slack-style messages, run reports, and replay traces are synthetic.

## Demo Video

[Watch the 60-second ClaimPulse demo](media/claimpulse-demo.mp4)

The demo has two recording lanes:

- `hero`: Cerebras
- `foil`: Google AI Studio

The route names are internal; the UI shows the provider name for the recording window.

## Run

```bash
npm install
npm run dev
```

The Vite app runs at `http://localhost:5173/` and the Express API runs at `http://localhost:8787/`.

Useful URLs:

- Full dashboard: `http://localhost:5173/`
- Cerebras recording window: `http://localhost:5173/?recording=hero&replay=1&auto=1`
- Google recording window: `http://localhost:5173/?recording=foil&replay=1&auto=1`

## Environment

Copy `.env.example` to `.env` and set provider keys there. `.env` is ignored by git.

Required for live provider runs:

- `CEREBRAS_API_KEY`
- `GOOGLE_API_KEY` when `FOIL_PROVIDER=google`, or `TOGETHER_API_KEY` when `FOIL_PROVIDER=together`

Required for live ASR:

- `GROQ_API_KEY`

ExaSearch was planned but dropped for this hackathon demo. The environment file keeps the `EXA_*` placeholders disabled so the limitation is explicit.

Replay mode works without provider keys:

```bash
REPLAY_RUN=1 ASR_MODE=replay VERIFY_MODE=replay npm run dev
```

## Scripts

```bash
npm run typecheck
npm run lint
npm run build
npm run generate:evidence
npm run smoke
npm run live:smoke
```

`npm run smoke` validates the deterministic replay fixture. `npm run live:smoke` exercises the live provider path and skips Groq ASR unless `GROQ_API_KEY` is configured or `REQUIRE_GROQ=1` is set.

## Demo Notes

For manual video capture, use an 800x900 browser window:

1. Open the Cerebras recording URL.
2. Press Play.
3. The app waits 10 seconds before the first voice clip so screen recording can start cleanly.
4. Audio then plays automatically and the two verification events fire automatically in replay mode.
5. Repeat with the Google recording URL for the second take.

Each recording view includes its own live timer. Any side-by-side speed adjustment should happen in video editing after capture.

The four WAV files under `assets/audio/demo-current/` are intentionally committed because replay mode needs the recorded demo voice clips.

## Prototype Scope

This repo is a hackathon prototype, not a usable production product. The demo shows a workflow enabled by Cerebras speed: a meeting participant makes a claim, ClaimPulse checks recent audio against internal evidence, and the correction lands while the conversation is still active.

Known trade-offs:

- Slack evidence is mocked with realistic-ish fictional company, workspace data.
- ExaSearch integration was planned but dropped.
- The provider comparison is optimized for a 60-second recording, not for a full evaluation harness.
- This is not a production security, reliability, or accessibility implementation.

## Public Repo Safety

`.env` is ignored by git and should contain local provider keys only. Do not commit screen recordings, generated video exports, provider responses with prompts, or provider secrets.

Ignored local-only paths include:

- `.env` and `.env.*`
- `artifacts/`
- `.impeccable/`
- screen recording formats such as `.mp4`, `.mov`, `.m4a`, and `.webm`
