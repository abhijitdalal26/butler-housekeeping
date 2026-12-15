# Butler Housekeeping

A phone-friendly board for ten fictional hotel rooms. Anyone with access can see all demo messages and modify the same data. Use fictional inputs only.

## [Open the public demo](https://butler-housekeeping.abhijitdalal26.workers.dev/)

The live deployment serves the React client and API from one Cloudflare Worker. A SQLite-backed Durable Object represents one hotel. It stores the ten rooms and their open tasks together, with separate tables for original requests and booking events. Synchronous transactions serialize room changes. The Worker commits the original message before calling Groq and checks the stay again before saving results. Hotel dates use Asia/Kolkata. The board refreshes every 15 seconds in a visible tab.

To work on the deployed version, use Node 22.17+ and run these commands from the project root.

```sh
npm --prefix frontend ci
node --test worker/board.test.mjs
npx wrangler dev
```

For local AI, put AI_API_KEY in an ignored .dev.vars file. Set AI_BASE_URL and AI_MODEL in wrangler.jsonc for a compatible chat completions endpoint with JSON mode. The Worker limits submissions to 20 per minute and sends requests beyond the first 100 per hotel day to manual review. The public deployment uses a Worker secret. For a new deployment run `npx wrangler deploy` and `npx wrangler secret put AI_API_KEY`. The build bundles the client with the Worker. No external database or scheduled task is required.

The live Worker accepts JSON at POST /api/booking-events. Run the Node tests for the exact four events on an isolated database so the shared demo remains usable. The tests also cover an unavailable provider, stale assignment, checkout handover and AI validation.

## Alternative Python and PostgreSQL server

The original FastAPI implementation is available for local use or Docker. It shares the frontend and API contract. Changes to Python alone do not change the live Worker. The following setup and configuration refer to this alternative.

Use Python 3.13, Node 22.17+ and a dedicated empty PostgreSQL database. Copy .env.example to .env on first setup only. Set DATABASE_URL to the connection string. The application creates tables and seeds one property on first startup.

From the repository root on Windows, using uv:

```powershell
uv venv
uv pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.venv/Scripts/python -m uvicorn backend.main:app --port 8011
```

Open http://127.0.0.1:8011/ or /docs for the API. For Vite hot reload, run the API on port 8000 and run npm --prefix frontend run dev separately.

On the original Windows workspace, use `./start-local.ps1` after a reboot. It starts the isolated PostgreSQL 18 cluster on port 55481 if needed. Restart the server after changing .env.

To **erase all demo data** and seed fresh arrivals for today, stop the app and run `.venv/Scripts/python -m backend.reset` against a dedicated demo database. The command asks for confirmation and has no HTTP route.

## AI settings

Keep AI_API_KEY in the root .env or hosting environment. Restart FastAPI after changes. No browser setting or client rebuild is required. The defaults use OpenAI Responses with JSON schema. For an OpenAI-compatible Chat Completions endpoint set AI_PROVIDER=compatible, AI_BASE_URL to the provider's API prefix ending in /v1 or equivalent, and AI_MODEL to a model supporting JSON mode. Only send a key to its intended provider.

For the tested [Groq configuration](https://console.groq.com/docs/openai), set these three values alongside your private AI_API_KEY.

```dotenv
AI_PROVIDER=compatible
AI_BASE_URL=https://api.groq.com/openai/v1
AI_MODEL=openai/gpt-oss-20b
```

A missing key, ambiguous output, timeout or failed validation sends the saved message to staff. Processing records older than a minute can be recovered from review. A property-wide limit of 20 submissions per minute rejects excess traffic. After AI_DAILY_LIMIT submissions in the hotel day, new requests go to review. Use provider spending controls too.

## Walkthrough

1. Open the review banner and inspect the ambiguous request from room 110.
2. Select Guest request and choose the Task + note example for 101. Without a key, review the message and enter one task and one note. With a key, check both extracted items against the original. Two items and Unclear exercise separate deliveries and staff review.
3. Complete the towel delivery in room details. The guest stays checked in. Check out, assign a cleaner, mark cleaned and refresh. Open the ready room to check in another fictional guest.
4. Use POST /api/booking-events in /docs with one event at a time from the [brief](https://heybutler.io/join/intern-exercise). The tests use a fresh schema for the sample sequence.

## Tests and deployment

Run `.venv/Scripts/python -m pytest backend -q` with permission to create temporary schemas on a development database. Provider calls are simulated. Test a real message after setting credentials.

To deploy, build the root Dockerfile on a Docker host such as Render. Supply DATABASE_URL for persistent PostgreSQL, the AI settings above and HOTEL_TIMEZONE. Use /api/board for health checks. The image reads PORT and serves the frontend and API together. Check the public URL without signing in and keep it live for at least two weeks.

## Decisions and trade-offs

- PostgreSQL row locks and a unique index protect turnover. Guest work cannot change room readiness. Stay identifiers prevent stale instructions crossing into another visit.
- One snapshot every 15 seconds keeps the client small. At larger properties, paginate history and consider push updates.
- The first board read each hotel day simulates incoming bookings for up to two dirty rooms and one ready room. It leaves existing assignments, tasks and stays untouched. Check-in consumes that arrival. The demo never auto-resets.
- Common supply lists can be split into separate tasks. English checks flag conflicting alternatives, room references and negative instructions treated as tasks for review. These conservative checks can route legitimate messages to staff, particularly in other languages.
- Inference runs outside transactions. The model returns quotes, not database commands. Quote validation reduces fabrication but cannot guarantee complete interpretation. Staff can inspect the original. English “today” notes expire after the request date. Other notes last through checkout.
- Booking events use IDs and occurrence time instead of rebuilding a full booking ledger. The sample assumes a single reservation stream per room. Future work includes booking identifiers, migrations, authorization and live PMS integration.
- Codex assisted with design, implementation, tests and browser checks. The AI integration in the app is separately configurable.
