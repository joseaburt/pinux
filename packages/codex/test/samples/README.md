# Samples

Anonymized fragment of a real rollout written by **codex 0.169.0-alpha.11.1** (`session_meta.cli_version`, checked on
2026-11-28). Only the event types the reader looks at are kept; numbers and ids are made up. The `token_count`
events carry `rate_limits` with `primary` (300 minutes = 5 hours) and `secondary` (10 080 minutes = 7 days);
`resets_at` is in epoch seconds. The first `token_count` has `rate_limits: null` and must be skipped.
