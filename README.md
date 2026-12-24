# TPP Invoice Portal

The Prospering Place's internal invoice portal: raise invoices to councils, track remittances,
payments and disputes, and chase overdue invoices.

| Folder | What's in it |
|---|---|
| `site/` | The website (published to Cloudflare Pages). `config.js` keeps `PASTE_` placeholders here. |
| `supabase/` | Database migrations (run in order, once each) and the `weekly-overdue` email function. |
| `tests/` | End-to-end tests against an in-memory stand-in for the database — never the live data. |
| `tools/` | Safety check (`check.ps1`) and the publish build (`make-config.js`). |

**How changes go live:** branch → pull request → tests pass → merge into `main` → published automatically.
Details and setup steps: [SETUP.md](SETUP.md), section 10.

**Never commit customer data.** Trackers, placement lists and exports (`.xlsx`, `.csv`) are blocked
by `.gitignore`; keep them out of this repository.
