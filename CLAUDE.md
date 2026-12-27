# CLAUDE.md

What the project is and where things are: `README.md` and `CONTRIBUTING.md`.

## How agents work here: one task, one worktree, one branch, one PR

Several agents work on this repo at once. The main folder belongs to the owner: read there, but never edit, switch branch or commit there.

1. **Start.** Before the first edit, run `git fetch origin` and move into your own worktree: use the EnterWorktree tool, then rename its branch (`git branch -m <type>/<task>`); or run `git worktree add --no-track -b <type>/<task> .claude/worktrees/<task> origin/main`. Branch types: `feat/`, `fix/`, `docs/`, `chore/`. There is nothing to install or build. If you are already in a worktree made for this task, stay there.
2. **Check for overlap.** Run `gh pr list`, and for any open PR in your area `gh pr diff <n> --name-only`. If one changes the same code, tell the owner before you start.
3. **Stay small.** One task per PR. Change only what the task needs: no reformatting, renames or clean-up elsewhere.
4. **Finish with a PR, without asking.** Commit, push your branch and open the PR yourself: this is standing permission. First merge the latest `origin/main` into your branch, fix conflicts and do the checks under "Before you open a pull request" in `CONTRIBUTING.md`. The PR says what changed and how it was tested. Work that is not ready is a draft PR.
5. **Never** push to `main`, push a version tag (it publishes a release), merge a PR, force-push, or touch another agent's branch, worktree or uncommitted files. Only the owner merges and releases.
6. **Conflicts are the PR author's job.** If your PR falls behind, merge `origin/main` into it, test and push.
7. **One helper per computer.** `install.cmd` registers the helper by folder path, so running it in a worktree points the owner's browsers at that worktree. Ask the owner before you run it or `uninstall.cmd`.
8. **Clean up after the merge.** When `gh pr view` says MERGED and the worktree has nothing uncommitted or unpushed, remove it with `git worktree remove` (never `--force`) and delete the local branch.

End your work with the PR link and one line: ready to merge, or what it is waiting for.
