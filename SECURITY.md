# Security Notes

ClaimPulse is a hackathon prototype and should not be deployed as a production service.

## Secrets

- Put provider keys in `.env`; that file is ignored by git.
- Do not commit screen recordings, provider logs, prompts, transcripts from real meetings, or generated exports that may contain secrets.
- `.env.example` contains placeholders only.

## Data

The public demo data is synthetic. Arbor Labs, the Slack-style workspace, and the benchmark reports are fictional fixtures for the recorded demo.

## Known Limitations

- Authentication is not implemented.
- Replay fixtures and mocked evidence are part of the demo path.
- ExaSearch integration was planned but dropped for the hackathon submission.
