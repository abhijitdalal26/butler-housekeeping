# Butler Housekeeping

[Open the live dashboard](https://butler-housekeeping-lake.vercel.app/) · [Walk through a hotel stay](#a-stay-from-check-in-to-checkout)

Butler Housekeeping is a mobile-friendly dashboard for ten fictional hotel rooms. Staff coordinate cleaning and guest service on one shared board. Guests can request service and follow its progress from their phones.

**Public demo.** Anyone can select a staff role, including manager, and change shared data. Use fictional requests only.

## Technical overview

![Five role-specific views share a React frontend and FastAPI backend on Vercel. FastAPI connects to Groq and Neon PostgreSQL.](docs/butler-architecture.png)

React and TypeScript render the five views. They all use the same Python FastAPI service and PostgreSQL database. The live deployment runs on Vercel with Neon PostgreSQL and Groq. Only the server calls the model.

| Where to look | Responsibility |
| --- | --- |
| [Board](frontend/src/main.tsx) and [forms](frontend/src/forms.tsx) | Room cards, search, checkout, assignments, reviews and decisions |
| [Workspaces](frontend/src/workspaces.tsx) | Role selector, cleaner task list and guest request history |
| [Guest sharing](frontend/src/sharing.tsx) | Personalized welcome messages, guest links and downloadable QR codes for managers and reception |
| [API](backend/main.py) | Workspace permissions, room transitions, requests and approvals |
| [Database](backend/db.py) | Tables, demo rooms, daily arrivals and workload balancing |
| [Request interpretation](backend/ai.py) | English routing rules, model calls and result validation |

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

## API access and booking updates

FastAPI checks the workspace token on staff actions. The public demo issues tokens through `GET /api/demo/{role}`. Use `GET /api/demo/cleaner` to list profiles and `GET /api/demo/cleaner?cleaner=1` to select one. The client sends the token in `X-Workspace`. Guest links carry a stay identifier in the URL fragment. The guest page sends it in `X-Stay` to `GET /api/guest` and `POST /api/guest`.

To replay the [assignment’s sample booking updates](https://heybutler.io/join/intern-exercise), use the isolated tests or send each event to `POST /api/booking-events` on a development database with a manager token. The duplicate checkout leaves room 101 dirty with one cleaning task. Room 102 stays occupied because the late checkout occurred before its check-in.

## Tests and deployment

Run `.venv/Scripts/python -m pytest backend -q` with permission to create temporary schemas on a development database. Provider calls are simulated. Test a real message after setting credentials.

To deploy, build the root Dockerfile on a Docker host such as Render. Supply DATABASE_URL for persistent PostgreSQL, the AI settings above and HOTEL_TIMEZONE. Use /api/demo/cleaner for a read-only health check. The image reads PORT and serves the frontend and API together. Check the public URL without signing in and keep it live for at least two weeks.

For Vercel, deploy from the repository root with the same server-side environment variables. The static client is built from frontend/ and /api/* runs the FastAPI app via api/index.py. Configure DATABASE_URL for a separate PostgreSQL database with permission to create tables. The first staff board read initializes arrival priorities for the new hotel day. Keep the production domain, database and AI credentials active throughout the review period.

## Decisions and trade-offs

- PostgreSQL row locks and a unique index protect turnover. Guest work cannot change room readiness. Stay identifiers prevent stale instructions crossing into another visit.
- One snapshot every 15 seconds keeps the client small. At larger properties, paginate history and consider push updates.
- The first board read each hotel day simulates incoming bookings for up to two dirty rooms and one ready room. It leaves existing assignments, tasks and stays untouched. Check-in consumes that arrival. The demo never auto-resets.
- Common supply lists can be split into separate tasks. English checks flag conflicting alternatives, room references and negative instructions treated as tasks for review. These conservative checks can route legitimate messages to staff, particularly in other languages.
- Inference runs outside transactions. The model proposes exact quotes from the guest’s message. The server validates them before writing tasks or notes. Quote validation reduces fabrication but cannot guarantee complete interpretation. Staff can inspect the original. English “today” notes expire after the request date. Other notes last through checkout.
- Booking events use IDs and occurrence time instead of rebuilding a full booking ledger. The sample assumes a single reservation stream per room. Future work includes booking identifiers, migrations, staff authentication and live PMS integration.
- Codex assisted with design, implementation, tests and browser checks. The role illustrations were AI-generated. The AI integration in the app is separately configurable.

## How the dashboard is laid out

The [manager dashboard](https://butler-housekeeping-lake.vercel.app/) is the starting point. Four illustrated cards open the supervisor, cleaner, reception and guest experiences. The manager can also work directly on the housekeeping board below them. **Guest** previews the guest experience for a selected stay. **Log Guest Request** lets staff record a message on a guest’s behalf.

The board is organized around the decisions staff make during a shift.

- **Find work.** Search by room number, room type or cleaner. The review and manager decision banners appear when something needs attention.
- **See priorities.** On desktop, Dirty, Occupied and Ready appear side by side. On a phone, they stack vertically. Tap a status and its count to jump to that group. Rooms marked **Arrival today** appear first within their group.
- **Act on a room.** A dirty room shows its cleaner and a **Mark cleaned** action. Occupied rooms show guest tasks and instructions. Ready rooms are available for check-in. Tap a room number for the details available to that role.
- **Stay in sync.** Visible boards refresh every 15 seconds. If a colleague changes a room while a form is open, check the latest version before trying again.

### Who uses each view

| Workspace | What needs attention | Everyday actions |
| --- | --- | --- |
| [Manager](https://butler-housekeeping-lake.vercel.app/) | The full property and decisions awaiting approval | Oversee work, preview each role, approve or decline exceptions with a note |
| [Supervisor](https://butler-housekeeping-lake.vercel.app/supervisor) | Assignments, workloads, complaints and unclear requests | Reassign a job, turn a message into tasks or instructions, or escalate it |
| [Cleaner](https://butler-housekeeping-lake.vercel.app/cleaner) | Only jobs assigned to the selected profile, with relevant room instructions | Deliver items, mark rooms cleaned and see when the list is clear |
| [Reception](https://butler-housekeeping-lake.vercel.app/reception) | Arrivals, departures, cleaning progress and room availability | Check guests in or out, share a guest link and record a request by phone |
| Guest | Requests submitted through the current stay’s link | Ask for service, leave instructions and check **My requests** |

### Completed job history

Cleaners can switch between **Pending**, **In progress** and **Completed**. Completed shows jobs assigned to that profile, including jobs a supervisor or manager marked done on its behalf. Choose a completion date in hotel time. Managers and supervisors can expand **Completed job history** above the board to filter by both date and assigned cleaner.

Each entry shows the room, task, start time and duration when available, finish time and who marked the job done. Shared staff accounts identify the role only. Reassignment clears the old start time. Checkout can close unfinished work, so only explicit completions recorded since this feature was introduced count. The log persists across stays. The API excludes guest contact fields and stay links. Use fictional data throughout this public demo.

### A stay from check-in to checkout

1. **Reception checks in a guest.** Choose a ready room, review or enter fictional guest details and confirm check-in. The welcome panel opens automatically. Arrival names are simulated. Contact details are available to reception and management and removed at checkout. For an already occupied room, start with **Guest link**.
2. **Reception shares access.** Select **Share & QR** to show a QR code or send a welcome message. Use **Copy link** for just the guest URL. The guest opens their own room directly without choosing a room, creating an account or visiting the manager dashboard.
3. **The guest asks for help.** Select **Extra towels** and **Skip cleaning today**, then send. The towel delivery becomes a task. Skipping cleaning becomes a dated instruction that staff can read alongside the task.
4. **Housekeeping delivers.** The system assigns a cleaner automatically. Open Supervisor to see who received the job, then choose that profile in Cleaner. Tap **Start task**, then **Done** after delivery. The room stays occupied.
5. **The guest checks progress.** Reopen the same link or tap **Refresh** under **My requests**. A delivery moves from **Assigned** through **In progress** to **Completed**. Staff names, escalation reasons and internal decision notes stay off this page.
6. **Reception checks the guest out.** The link expires, unfinished guest work goes to review and the room moves to Dirty with one assigned cleaning task. After the cleaner taps **Start cleaning** and then **Mark cleaned**, reception sees Ready. The next check-in creates a fresh link and an empty guest history.

### Sharing a welcome message at check-in

In **Manager**, open the **Guest** card and find an occupied room. In **Reception**, select **Guest link** on the room. Both views offer **Share & QR**.

Check the room number, optionally enter a fictional first name and open **Preview welcome message**. Leaving the name blank gives a general greeting. The name stays in the open panel and is never saved to the hotel database.

| Option | What happens |
| --- | --- |
| **WhatsApp** | Opens WhatsApp with the greeting and stay link filled in. Choose the recipient and confirm sending there. |
| **Share** | Opens the device’s share menu with the same message. If sharing is unavailable, the message opens for manual copying. |
| **Copy message** | Copies the full greeting and link for pasting into an email or chat. If clipboard access is blocked, select and copy the preview. |
| **Download QR** | Saves a room-labelled PNG for printing or sharing. The code contains only the stay link. Guests can also scan it directly on screen. |

For example, entering **Asha** for room **101** produces this message with the current stay link in place of the placeholder.

> Hello Asha! Welcome to The Grand Hotel.
>
> For room 101, use this link to request towels or amenities, arrange or skip cleaning, and track your requests.
>
> [Guest link for this stay]
>
> Your link expires at checkout. Enjoy your stay!<br>
> The Grand Hotel team

The dashboard never sends a message automatically. Share privately with the intended guest. At checkout, the link and any downloaded copies of its QR code expire. Generate a fresh code for the next stay.

### How automatic assignment works

Every new delivery or cleaning task goes to the cleaner with the fewest open tasks. For example, if Maya has three jobs, Noah has one, Elena has two and Sam has four, Noah receives the next job. The system counts each new assignment before allocating the next task.

When workloads match, the cleaner whose most recent task has the oldest ID goes first. Cleaner ID breaks any remaining tie. PostgreSQL serializes simultaneous allocations. Supervisors can select the assigned name to compare open counts and reassign a job. New assignments leave existing work in place.

### What the AI, supervisor and manager decide

The model extracts routine tasks and instructions from guest text. Backend rules handle workload balancing, room status and routing of recognized exceptions. Staff confirm that physical work is complete.

Try this message from a guest link.

> My room was not cleaned yesterday. I want a refund and fresh towels.

| Part of the request | Who handles it | What happens |
| --- | --- | --- |
| Fresh towels | Cleaner | The server separates the clear supply request, validates the model’s result and assigns the delivery. |
| Missed cleaning | Supervisor | The complaint enters review for follow-up. The supervisor can see work already dispatched. |
| Refund | Manager | The manager records an approval or decline with a required note. The delivery can proceed while the decision is pending. |

To try **manual escalation**, choose **Guest request → Unclear** on the manager board and send the example. In Supervisor, open the review banner, choose **Escalate to manager**, explain why and select **Send to manager**. Return to Manager, open the decision banner, enter a note and choose **Approve** or **Decline**. The decision is an internal record. It does not issue a refund, change a reservation or contact the guest.

### What would change in a real hotel

The role picker makes the assignment easy to explore without a login. A real hotel would authenticate employees, restrict access to their assigned roles and verify guest identity. Anyone holding a valid stay link can see requests sent through it, so reception should share it privately and issue a new QR code for each stay.

The demo assumes all four cleaners are on duty and every task takes equal effort. A production scheduler would also consider shifts, breaks, floor assignments and expected cleaning time. The English routing rules cover common examples and can miss unusual phrasing. Staff review remains important for ambiguous requests and provider failures.
