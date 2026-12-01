Set the session's working directory.

The change is the session's, not a shell's: relative paths in later `read`, `write`, `edit`, `glob`, `grep`, `find`, `bash`, and subagent calls resolve against it, and the session file, project settings, memory scope, and skills follow it. `path` is resolved against the current working directory; `~` is expanded. The directory must exist.

A call that ran outside the session cwd — through a `cwd` argument or a path outside it — does not move the session. MUST `cd` there before the next call there, so later calls inherit it. A user may also type `/cd <path>`, the alias of `/move`, to relocate the session mid-turn; NEVER `cd PATH &&` inside a shell command.
