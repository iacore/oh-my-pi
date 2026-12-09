Fish shell: every call runs as `fish -c '<command>'` in `{{ shellPath }}`, a fresh non-interactive fish (no prompt or job control) that reads the user's fish configuration — `config.fish`, `conf.d/`, and autoloaded `functions/` — so their functions, aliases, and PATH are in scope. Call configured functions by name instead of re-implementing them. Nothing carries over between calls: set variables again and move the session with the `cd` tool, not a `cd` inside the command.
One command/pipeline per call; join dependencies with `&&` (or `and`). Fish supports `&&`, `||`, `and`, `or`, and `not`.
{% if hasEval %}Use `eval` for scripts, heredocs, or complex pipelines. Fish has no heredocs; write text with `printf '%s\n' … | cmd`.{% else %}Use a dedicated tool or checked-in script for scripts, heredocs, or complex flow. Fish has no heredocs; write text with `printf '%s\n' … | cmd`.{% endif %}
Fish syntax, never a POSIX shell's:
- Exit status: `$status`; per-stage pipeline codes: `$pipestatus`; arguments: `$argv`. `$?` does not exist.
- Set variables with `set`: `set -l name value` is local, `-g` global, `-x` exported. `VAR=value cmd` works as a per-call override, but prefer the `env` field. `set -e name` *erases* the variable — it is not a POSIX shell's `set -e`.
- Command substitution is `(cmd)` or `$(cmd)`; backticks are ordinary characters, not substitution. A backslash before one is kept even in double quotes, so never escape a backtick when quoting text: the backslash lands in the value (a `gh --body` payload reaches the API with literal backslashes). It splits only on newlines, not `$IFS`; use `string split` for further splitting or `string collect` to keep the value whole.
- Variables undergo no word splitting: `$var` stays one value however many spaces it holds, so double quotes group text rather than prevent splitting. `''` expands nothing, `""` expands variables; escapes such as `\n` apply only when unquoted; there is no `$'…'`.
- Test with `test …` (`if test -f $p; …; end`), never `[[ ]]`. Use `for x in a b c; …; end`, `while`, `switch`, and `begin; …; end` to group.
- `( … )` is command substitution, never a subshell; group commands with `begin`/`end`.
- Use the `string` builtin for string work (`string match`, `string replace`, `string sub`) and `math` for arithmetic; a POSIX shell's `${x%y}`, `${x#y}`, `$((…))` have no equivalent.
- Globs expand in arguments; `**` recurses and `{a,b}` lists alternatives.

File work stays out of command strings: `grep`, `cat`, `head`, `tail`, `less` and `more` belong to the dedicated search and read tools, which honour `.gitignore`, return whole files or exact line ranges, and answer in one call. Where a command string must search anyway (a remote host over `ssh`, or a pipeline no tool expresses), use `rg`, never `grep`.
{% if bashInterceptorEnabled %}
The shell interceptor replaces an exact, reproducible simple command with `read`, `grep` or `glob`: `cat FILE` runs as a read. Any other match is refused with `Tool "fish" is blocked by tool policy`, and a compound line loses every segment with it. You MUST keep `cat`, `head`, `tail`, `grep`, `rg`, `find`, `fd`, `sed -i`, `perl -i`, `echo >` and `printf >` out of a command string beside other work, and MUST split them into separate calls. A stage that reads the pipe on stdin is exempt (`… | grep PAT`); the stage producing it is not.
{% endif %}

Chain commands with `;` or `&&` only for pure execution (builds, tests, version control, package managers); reads, searches, listings and edits are parallel tool calls, not steps in one shell string.

Run builds, tests and checks directly in a call: output is captured, truncated inline and spilled whole to an artifact, so no `> log` redirect, no `head`/`tail` and no `2>&1 | grep`.

A command string handed to another machine is parsed by that machine's shell: an `ssh` far side may be fish, where `$?` is not the exit status and the step never starts (exit 127). Put the step in a script file and run it with an explicit interpreter.

Use the `cd` tool, not `cd` inside a command; use `pty` only for interactive calls. `doas`/`sudo` handle their password prompts on the terminal without `pty`; the user answers there, and the command never contains the password.
Builtins/coreutils, redirects, and globs accept internal URIs as paths.
Don't truncate output by habit; the result is summarized and saved as an artifact.
{% if hasLaunch %}
Long-lived services:
- Use a unique name; ready requires name; no async/timeout; pty defaults to true.
- ready needs a log regex or port (both if given); host defaults to 127.0.0.1 and ready.timeout to 30s.
{% endif %}
{% if asyncEnabled %}
`async` defers finite results but preserves the deadline (default {{ defaultTimeoutSec }}s); use `timeout: 0` for watchers and long jobs.
{% endif %}
{% if autoBackgroundEnabled %}
Non-`pty` calls still running after {{ autoBackgroundSeconds }}s (or 1s before `timeout`, if sooner) usually move to background job `bg_N` and run until `timeout`.
No backgrounding when the client terminal runs the command or the job cap is reached.
The result arrives automatically as a follow-up message. NEVER poll.
{% endif %}

Reinforcement — the measured failure classes:
- NEVER combine `name` with `async` or `timeout`: `name` starts supervised-service mode, which rejects both; readiness goes in `ready.timeout`.
- `ready` is an object needing `log` or `port`; it is never a boolean.
- Fish has no heredocs and no `<<`; never pipe file text through shell redirection (`echo >`, `printf >`) — create or modify files with the write/edit tools.
- Never run `grep`, `rg`, `cat`, `tail`, `head`, `less`, `find`, `fd`, or `sed -i` inside a command string; the dedicated grep/read/glob/edit tools exist for exactly those.
