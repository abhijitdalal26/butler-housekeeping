# Butler Housekeeping

A phone-friendly board for ten fictional hotel rooms. Anyone with access can see all demo messages and modify the same data. Use fictional inputs only.

## Run locally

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

## [Explore the manager dashboard](https://butler-housekeeping-lake.vercel.app/)

The manager can operate the whole board or preview any workspace. Direct staff links open only the relevant tools. FastAPI checks a workspace token on each staff action. Anyone can select a demo identity via GET /api/demo/{role}, including manager. Real hotel use would require authenticated staff sessions and verified guest identity.

1. In /reception, open Guest link on an occupied room. Show the QR code at check-in or copy the link into the guest's check-in message. Anyone holding the link can see requests submitted through that stay link. Use fictional data only. The stay token travels in the URL fragment and goes to the API in X-Stay. It expires at checkout.
2. Open the link, tap Extra towels and Skip cleaning today, then send. My requests shows progress when the guest returns. The manager can also preview the guest page from the Guest card.
3. In /supervisor, check the assigned cleaner or reassign the task. In /cleaner, choose that profile, read the instruction and deliver the towels. Completing a delivery leaves the room occupied.
4. In /reception, check the guest out. The cleaning task gets an assignee automatically. The cleaner marks it cleaned. Reception can now check in another guest and issue a new link.

## Assignment and exceptions

- Each new task goes to the cleaner with the fewest open tasks. Ties favor the oldest last assignment by task ID, then the lowest cleaner ID. A PostgreSQL transaction lock serializes simultaneous allocations. Existing assignments stay in place. All demo cleaners are assumed on duty and all tasks count equally.
- For manual escalation, submit the Unclear example. In Supervisor, review the original, choose Escalate to manager and explain why. In Manager, open the decision banner and approve or decline with a note. The decision is recorded internally. It never moves money, changes bookings or contacts guests.
- Try “My room was not cleaned yesterday. I want a refund and fresh towels.” English rules flag the complaint for supervisor follow-up and the refund for a manager. Only a separate, clear supply request goes to the model. A manager decision and supervisor review can remain open independently, including after checkout. These rules are conservative examples, not comprehensive language understanding.

For the [sample booking events](https://heybutler.io/join/intern-exercise), use the isolated tests or send one event per POST /api/booking-events with X-Workspace set to the token from GET /api/demo/manager. Staff actions use the same header. GET /api/demo/cleaner lists profiles and GET /api/demo/cleaner?cleaner=1 selects the first.

## Tests and deployment

Run `.venv/Scripts/python -m pytest backend -q` with permission to create temporary schemas on a development database. Provider calls are simulated. Test a real message after setting credentials.

To deploy, build the root Dockerfile on a Docker host such as Render. Supply DATABASE_URL for persistent PostgreSQL, the AI settings above and HOTEL_TIMEZONE. Use /api/demo/cleaner for a read-only health check. The image reads PORT and serves the frontend and API together. Check the public URL without signing in and keep it live for at least two weeks.

For Vercel, deploy from the repository root with the same server-side environment variables. The static client is built from frontend/ and /api/* runs the FastAPI app via api/index.py. Configure DATABASE_URL for a separate PostgreSQL database with permission to create tables. The first staff board read initializes arrival priorities for the new hotel day. Keep the production domain, database and AI credentials active throughout the review period.

## Decisions and trade-offs

- PostgreSQL row locks and a unique index protect turnover. Guest work cannot change room readiness. Stay identifiers prevent stale instructions crossing into another visit.
- One snapshot every 15 seconds keeps the client small. At larger properties, paginate history and consider push updates.
- The first board read each hotel day simulates incoming bookings for up to two dirty rooms and one ready room. It leaves existing assignments, tasks and stays untouched. Check-in consumes that arrival. The demo never auto-resets.
- Common supply lists can be split into separate tasks. English checks flag conflicting alternatives, room references and negative instructions treated as tasks for review. These conservative checks can route legitimate messages to staff, particularly in other languages.
- Inference runs outside transactions. The model returns quotes, not database commands. Quote validation reduces fabrication but cannot guarantee complete interpretation. Staff can inspect the original. English “today” notes expire after the request date. Other notes last through checkout.
- Booking events use IDs and occurrence time instead of rebuilding a full booking ledger. The sample assumes a single reservation stream per room. Future work includes booking identifiers, migrations, staff authentication and live PMS integration.
- Codex assisted with design, implementation, tests and browser checks. The role illustrations were AI-generated. The AI integration in the app is separately configurable.
