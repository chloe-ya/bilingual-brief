# Bilingual Brief

A Forge app for teams that work across English and Chinese. It turns mixed-language Jira issue threads and Confluence pages into a one-page brief — **Summary / Decisions / Blockers / Next Actions** — with an EN/ZH toggle.

- **Jira issue panel:** extracts the four sections from the issue description and comments; one click posts the brief back as a comment.
- **Confluence macro:** insert it at the top of a page and it renders the same brief from the page body.
- **No configuration, no API keys, no paid plan, no external calls.** Extraction is dependency-free and rule-based, so results are deterministic and data stays inside Atlassian. See [PRIVACY.md](PRIVACY.md).

Built for Codegeist 2026 (Apps for Business Teams).

## How it works

- `src/lib/brief.js` — rule-based extraction of decision / blocker / next-action sentences in English and Chinese, language detection, and ADF text walking (extension/macro nodes are skipped so macro metadata never pollutes the brief).
- `src/resolvers/index.js` — fetches the current Jira issue or Confluence page via Forge APIs; falls back to bundled bilingual sample data when context is unavailable.
- `src/frontend/index.jsx` / `src/frontend/confluence.jsx` — UI Kit surfaces with the EN/ZH toggle.
- `tests/brief.test.js` — 13 tests, including regressions for macro-metadata pollution.

## Local checks

```bash
npm test        # node --test — brief engine tests (13/13)
npm run check   # syntax checks
```

## Deploy

```bash
npm install
forge deploy
forge install   # choose a Jira + Confluence site
```

Scopes: `read:jira-work`, `write:jira-work` (only for the post-back comment), `read:page:confluence`, `read:confluence-content.all`.
