# Instructions for AI agents

## Commands

The repository is a thin wrapper around two subprojects (`ctowasm` and `c-viz`); the root `package.json` has only two scripts. Node version: `.node-version`. These commands come from the README and were not run when this file was written.

* Setup: `git submodule update --init` (`c-viz` is a submodule; `ctowasm/external/wabt` is one too), then `yarn install` and `yarn install-all` (installs the subprojects).
* Build: `yarn build` (runs the build of each subproject).
* Each subproject has its own scripts and README: read `ctowasm/README.md` before changing the compiler.
* The submodules are other repositories: do not edit files inside them from here.

## Comments

* Write no comment by default. Add one only to say why: a constraint, a non-obvious decision, a workaround, an invariant, or a trap.
* Never say what the code already says. Never tell history: no issue or pull request numbers (a TODO is the exception, below), review findings, "used to" or "previously". That belongs in the commit message and the pull request.
* No commented-out code. Delete it; git remembers.
* A TODO links an issue: `TODO(#123): ...`. This is the one place for an issue number in a comment, because the link is what keeps the TODO from rotting.
* When you change or delete code, fix or delete the comments about it.
* Leave alone when cleaning up comments: `c-viz/` and `ctowasm/external/wabt/` (submodules, owned by other repositories)
* To clean up existing comments, follow the guide <https://docs.sourceacademy.org/developer/comment-cleanup> (source: `app/developer/comment-cleanup.md` in the `docs` repository).
