---
name: sync-main
description: Run /sync-main or update the local ZORVYX main branch from origin/main. Use for a local fast-forward only. Publishing uses sync-live-link.
---

Run `npm run sync-main` from the repository root. This switches to main, leaving any clean feature branch intact. Report the resulting SHA and branch. On failure explain the blocking state. Do not automatically stash, reset, force-push, merge divergent work or publish.
