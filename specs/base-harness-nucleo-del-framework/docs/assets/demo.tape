# GIF of `pinux chat` with a relay caused by a pause. Record it with VHS (https://github.com/charmbracelet/vhs):
#   vhs specs/base-harness-nucleo-del-framework/docs/assets/demo.tape
# Needs two Claude Code accounts signed in. Emails are masked by the CLI by default; check the GIF before publishing:
# no paths, no names of private accounts. Change the two --dir values to your own folders.
Output docs/assets/pinux-relay.gif
Set Shell "bash"
Set FontSize 16
Set Width 1000
Set Height 620
Set Padding 20
Set TypingSpeed 40ms

Hide
Type "export PINUX_HOME=$(mktemp -d) PS1='$ ' && clear" Enter
Type "pinux accounts add claude-code uno --dir ~/.claude-ONE >/dev/null && pinux accounts add claude-code dos --dir ~/.claude-TWO >/dev/null && clear" Enter
Show

Type "pinux accounts" Enter
Sleep 3s
Type "pinux chat --model haiku" Enter
Sleep 1s
Type "Remember this word: PINEAPPLE. Reply only with: ok" Enter
Sleep 8s
Type "/exit" Enter
Sleep 1s
Type "pinux accounts pause claude-code-uno" Enter
Sleep 2s
Type "pinux chat --model haiku --resume $(pinux sessions --json | jq -r '.[0].sessionId')" Enter
Sleep 1s
Type "Which word did I ask you to remember? Reply only with that word." Enter
Sleep 10s
Type "/exit" Enter
Sleep 3s
