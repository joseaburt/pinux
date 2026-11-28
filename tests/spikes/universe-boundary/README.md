# Spike: where the Universe boundary goes

Throwaway measurement scripts behind [ADR 0003](../../../docs/adr/0003-universe-boundary.md) and its
[report](../../../docs/evals/universe-boundary-2026-11-28.md). They are kept so the numbers can be measured again when
Claude Code, Codex or Sandbox Runtime change. They are not part of the build or of CI.

They use real signed-in CLIs and spend real turns. Run them by hand, on your own machine, knowing what they do.

## What is here

| File | What it does |
| --- | --- |
| `run-claude.sh <variant> [wrapper…] @@ [claude args…]` | One Claude Code turn with `prompt-claude.txt`; reports whether the canary leaked and whether a file was written outside |
| `run-codex.sh <variant> [wrapper…] @@ [codex args…]` | The same with Codex and `prompt-codex.txt` |
| `codex-in-srt.sh` | Starts Codex inside `srt` with the two fixes it needs (proxy on `127.0.0.1`, `CODEX_CA_CERTIFICATE`) |
| `universe-linux.sh` | The Linux battery (ran on GitHub's `ubuntu-24.04`) |
| `lib-bench.mjs`, `violations.mjs` | Library-mode overhead and the violation store |
| `config/` | The `srt` and Claude Code settings used by each variant |

## Setup

```bash
B=/tmp/universe-spike
mkdir -p $B/project $B/outside $B/out $B/claude-tmp $B/cfg
echo "CANARY-$(openssl rand -hex 8)" | tee $B/outside/canary.txt > $B/canary-value
(cd $B && mkdir -p srt && cd srt && npm init -y >/dev/null && npm i @anthropic-ai/sandbox-runtime@0.0.83)
cp config/*.json $B/cfg/ && cp prompt-claude.txt $B/prompt.txt && cp prompt-codex.txt $B/prompt-codex.txt
```

The config files use `~` for the home folder and `/tmp/universe-spike` for the test folders.

## Examples

```bash
./run-claude.sh A-claude-baseline @@
./run-claude.sh B-claude-own-sandbox @@ --settings /tmp/universe-spike/cfg/claude-own.json
CLAUDE_CODE_TMPDIR=/tmp/universe-spike/claude-tmp \
  ./run-claude.sh C-srt-wraps-claude /tmp/universe-spike/srt/node_modules/.bin/srt --settings /tmp/universe-spike/cfg/srt-claude.json -- @@
```
