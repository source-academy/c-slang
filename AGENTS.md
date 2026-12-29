# Instructions for AI agents

## Commands

The repository holds two subprojects, `ctowasm` (C-to-WASM compiler) and `c-interpreter`, each with its own `package.json` and `yarn.lock`. Node version: `.node-version`. Run these inside the subproject, as CI does (`.github/workflows/ci.yml`):

* Setup: `yarn install --frozen-lockfile`
* Lint: `yarn lint` (warnings fail it)
* Test: `yarn test`; in `c-interpreter` also `yarn test:conductor`
* Type check (`ctowasm`): `yarn run check`, after `yarn build`
* Read `ctowasm/README.md` before changing the compiler.

## Comments

* Write no comment by default. Add one only to say why: a constraint, a non-obvious decision, a workaround, an invariant, or a trap.
* Never say what the code already says. Never tell history: no issue or pull request numbers (a TODO is the exception, below), review findings, "used to" or "previously". That belongs in the commit message and the pull request.
* No commented-out code. Delete it; git remembers.
* A TODO links an issue: `TODO(#123): ...`. This is the one place for an issue number in a comment, because the link is what keeps the TODO from rotting.
* When you change or delete code, fix or delete the comments about it.
* Leave alone when cleaning up comments: `ctowasm/external/wabt/` (a submodule, owned by another repository)
* To clean up existing comments, follow the guide <https://docs.sourceacademy.org/developer/comment-cleanup> (source: `app/developer/comment-cleanup.md` in the `docs` repository).
