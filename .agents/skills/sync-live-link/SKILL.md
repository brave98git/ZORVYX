---
name: sync-live-link
description: Run /sync-live-link or publish the latest committed GitHub main to the existing ZORVYX ChatGPT Site. Use only for explicit deployment requests.
---

Use the installed Sites skill and its source helper. Target project `appgprj_6b2d2d6c25408191811c8d120772900a` at https://project-zorvyx-2189.coymimosa16.chatgpt.site/ . Preserve its audience, URL and bindings. If Sites access is missing, explain which access is required. Never request a token in chat.

1. Read the current site, active version and source. Open the existing hosted source via the Sites helper in a fresh empty directory under ignored `outputs/`. Keep the complete opening result. Use the returned absolute checkout_path as SITE. Keep credentials in memory and pass them via hidden stdin only.
2. From the developer repo root run `node scripts/sync.mjs prepare "<SITE>"`. Record the printed GitHub SHA and tree. The script fetches origin/main directly and applies its binary diff to the clean Sites checkout. It excludes local work. If the previous tree is unknown, check for shallow history or hosted-only changes and stop before overwriting anything.
3. In SITE install dependencies with `npm ci` if needed. Set the environment variable ZORVYX_REVISION to the printed full SHA for the build and tests. Run `npm run typecheck` and `npm test` (includes build). From the developer repo run `node scripts/sync.mjs verify "<SITE>" <SHA>`. Stop on failure. Do not rebuild without the revision.
4. Use the Sites helper with the opening result, commands [] and a unique absolute archivePath outside SITE. Confirm the returned commit matches SITE HEAD and its tree matches the printed tree. Use only the helper's exact project_id, commit_sha and archive for save_site_version. Verify the saved source SHA matches the helper commit. If that exact release is already active, report it. Never deploy an older version on a mismatch.
5. Deploy the verified version using the Sites skill for the existing audience. Wait for terminal success. Report GitHub SHA, Sites version and URL. Where authenticated access exists, compare /api/health assetRevision with the GitHub SHA. Clearly distinguish deployment success from browser verification.
