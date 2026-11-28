---
"@pinux/accounts": patch
---

Mask secrets in the CLI message a cool-down keeps. `AccountPool.reportLimit` masks the message before it cuts it to 300 characters and stores it in `state/accounts/pool.json`, and `status()` and `resume()` mask it again on the way out, so a message an earlier version stored raw is not handed out either.
