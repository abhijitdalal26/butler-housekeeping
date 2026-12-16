# Butler Housekeeping

[Open the live dashboard](https://butlerboard.vercel.app/) · [Explore the architecture](https://butlerboard.vercel.app/explanation) · [Walk through a hotel stay](#a-stay-from-check-in-to-checkout)

Butler Housekeeping is a mobile-friendly dashboard for 500 fictional hotel rooms across 10 floors with 40 housekeepers. Staff coordinate cleaning and guest service on one shared board. Guests can request service and follow its progress from their phones.

**Interview demo.** Each browser starts with its own four-hour sample shift. The staff tabs in that browser share it. Use fictional names and requests. **Restart sample shift** on the manager overview resets that browser’s hotel and invalidates its guest links. No background simulation creates requests or finishes work.

[Watch the walkthrough](https://butlerboard.vercel.app/housekeeping-walkthrough.mp4)

1. Open **Rooms** and select **Today**. Of 32 arrivals, 12 need cleaning. Open room 411 to prioritize its turnover.
2. Check Jordan into ready room 104. Open the guest link, choose **Water bottle**, and send.
3. Open room 104 as manager. Select the assigned housekeeper and choose Priya Roy (HK-025).
4. Switch to housekeeping, open Priya’s queue and select **Start**, then **Complete**. Check the guest conversation.
5. Check out room 104. The stay link expires and a new turnover appears. Mark it cleaned to make the room ready again.

## Technical overview

![Five role-specific views share a React frontend and FastAPI backend on Vercel. FastAPI connects to Groq and Neon PostgreSQL.](docs/butler-architecture.png)

React and TypeScript render the five views. They all use the same Python FastAPI service and PostgreSQL database. The live deployment runs on Vercel with Neon PostgreSQL and Groq. Only the server calls the model.

| Where to look | Responsibility |
| --- | --- |
| [Board](frontend/src/main.tsx) and [forms](frontend/src/forms.tsx) | Room cards, search, checkout, assignments, reviews and decisions |
| [Workspaces](frontend/src/workspaces.tsx) | Role selector, Housekeeping overview, individual assignments and guest chat |
| [Guest sharing](frontend/src/sharing.tsx) | Stay links and QR codes for managers and reception |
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

A missing key, timeout or failed validation sends the saved message to staff. Processing records older than a minute can be recovered from review. A property-wide limit of 20 submissions per minute rejects excess traffic. AI_DAILY_LIMIT caps daily interpretation attempts. Standard requests continue to work when this limit is reached. Use provider spending controls too.

## API access and booking updates

FastAPI checks the workspace token on staff actions. The public demo issues tokens through `GET /api/demo/{role}`. Use `GET /api/demo/cleaner` to list profiles, open work and today’s completions. Use `GET /api/demo/cleaner?cleaner=1` to select one. The client sends the token in `X-Workspace`. Guest links carry a stay identifier in the URL fragment. The browser moves it to the current history entry so the address bar shows the verified room path, for example `/guest/room-107`. The greeting displays the guest’s name on the page. Older links using `/guest` with a valid stay code still work. To share access use **Copy link** or scan the QR. Copying the visible room path alone gives no room access. The guest page sends it in `X-Stay` to `GET /api/guest` and `POST /api/guest`.

To replay the [assignment’s sample booking updates](https://heybutler.io/join/intern-exercise), use the isolated tests or send each event to `POST /api/booking-events` on a development database with a manager token. The duplicate checkout leaves room 101 dirty with one cleaning task. Room 102 stays occupied because the late checkout occurred before its check-in.

## Tests and deployment

Run `.venv/Scripts/python -m pytest backend -q` with permission to create temporary schemas on a development database. Provider calls are simulated. Test a real message after setting credentials.

To deploy, build the root Dockerfile on a Docker host such as Render. Supply DATABASE_URL for persistent PostgreSQL, the AI settings above and HOTEL_TIMEZONE. Use `GET /api/demo/cleaner` for a read-only health check. The image reads PORT and serves the frontend and API together. Check the public URL without signing in and keep it live for at least two weeks.

For Vercel, deploy from the repository root with the same server-side environment variables. The static client is built from frontend/ and /api/* runs the FastAPI app via api/index.py. Configure DATABASE_URL for a separate PostgreSQL database with permission to create schemas and tables. The first staff board read initializes arrival priorities for the new hotel day. Keep the production domain, database and AI credentials active throughout the review period.

## Decisions and trade-offs

- PostgreSQL row locks and a unique index protect turnover. Guest work cannot change room readiness. Stay identifiers prevent stale instructions crossing into another visit.
- One snapshot every five seconds keeps the client small. At larger properties, paginate history and consider push updates.
- [Sample shifts](backend/sample.py) use a bounded pool of 48 private PostgreSQL schemas. POST /api/sample creates a shift and can replace one with its private key. Staff clients send X-Sample. Guest links include a separate hotel reference for X-Guest-Hotel and still require X-Stay. AI usage budgets remain global. New shift creation and scheduled cleanup reclaim expired schemas. The original API without a sample header still addresses the default hotel.
- Managers and receptionists can set or clear one expected arrival per ready or dirty room. The next seven hotel dates are selectable in Rooms. The date stays with the room through cleaning and clears at check-in.
- Common supply lists can be split into separate tasks. English checks flag conflicting alternatives, room references and negative instructions treated as tasks for review. These conservative checks can route legitimate messages to staff, particularly in other languages.
- Inference runs outside transactions. The model proposes exact quotes from the guest’s message. The server validates them before writing tasks or notes. Quote validation reduces fabrication but cannot guarantee complete interpretation. Staff can inspect the original. English “today” notes expire after the request date. Other notes last through checkout.
- Booking events use IDs and occurrence time instead of rebuilding a full booking ledger. The sample assumes a single reservation stream per room. Future work includes booking identifiers, migrations, staff authentication and live PMS integration.
- Codex assisted with design, implementation, tests and browser checks. The role illustrations were AI-generated. The AI integration in the app is separately configurable.

## How the dashboard is laid out

The [manager dashboard](https://butlerboard.vercel.app/) is the starting point. The overview opens immediately. Choose **Switch role** in the header for Supervisor, Housekeeper, Reception or a Guest preview. **Log Guest Request** lets staff record a message on a guest’s behalf.

The board is organized around the decisions staff make during a shift.

- **Manager.** Start on Overview for arrivals, approvals, overdue work and coverage gaps. Open Staffing to see availability and inactivity, or Requests to follow a guest message.
- **Supervisor.** Choose **Switch role** and open **Supervisor**. Use Team to change duty status and Activity to assign or transfer tasks. The shift queue links to requests awaiting review.
- **See priorities.** Select an overview count to open matching work. Rooms has a searchable grid and list with floor, date and status filters.
- **Act on a room.** Supervisors can open a dirty room to see its housekeeper and select **Mark cleaned**. Occupied rooms show guest tasks and instructions. Ready rooms are available for check-in. Tap a room number for the details available to that role.
- **Stay in sync.** Visible boards and guest requests refresh every five seconds and when you return or reconnect. Last updated shows the most recent successful refresh. The Rooms filters work on mobile too. Choose Ready to check in a guest. If a colleague changes a room while a form is open, check the latest version before trying again.

### Ask Butler

On the manager board, open **Ask AI**. Try “Which rooms need cleaning?” followed by “Which of those have arrivals today?” You can also ask about open assignments, workloads, completed jobs today or yesterday, and review or approval queues. When a reply includes pending turnover work, **Clean 411 next** prioritizes one job and **Prioritize all** applies to the listed jobs. Each click updates the housekeepers’ queues directly. The server checks room versions and preserves existing assignments. The room stays Dirty until cleaning is marked complete. Buttons disappear for work already started or prioritized. Other changes use the board controls.

The four example reports use built-in rules. For other questions, the [chat window](frontend/src/ManagerChat.tsx) sends the question and up to two prior questions to the configured AI provider through `POST /api/manager/chat`. The [report code](backend/manager.py) validates the model’s choice of report and calculates the answer from hotel records. The model never receives a board dump or executes database queries. The conversation stays in the tab until cleared or refreshed. Only usage timestamps are persisted for chat limits. The public demo allows anyone to select the manager role, so use fictional questions only.

Chat has a separate shared limit of 10 questions per minute and 100 per hotel day by default. Set `CHAT_DAILY_LIMIT` on the backend to change the daily allowance. Provider quotas still apply across both AI features.

### Interview demo tabs

In Chrome on Windows, **Ctrl+click** each link to open it in a background tab.

- **Staff workspaces** | [Manager](https://butlerboard.vercel.app/) | [Supervisor](https://butlerboard.vercel.app/supervisor) | [Housekeeping team](https://butlerboard.vercel.app/housekeeping) | [Reception](https://butlerboard.vercel.app/reception)
- **Housekeeper profiles** | [Maya Patel](https://butlerboard.vercel.app/housekeeping/maya) | [Noah Davis](https://butlerboard.vercel.app/housekeeping/noah) | [Elena Rossi](https://butlerboard.vercel.app/housekeeping/elena) | [Sam Lee](https://butlerboard.vercel.app/housekeeping/sam)
- **Guest preview** | From Manager, choose **Roles**, then **Guest**, and open an occupied room's current stay link.

### Who uses each view

| Workspace | What needs attention | Everyday actions |
| --- | --- | --- |
| [Manager](https://butlerboard.vercel.app/) | The full property and decisions awaiting approval | Oversee work, preview each role, approve or decline exceptions with a note |
| [Supervisor](https://butlerboard.vercel.app/supervisor) | Assignments, workloads, complaints and unclear requests | Reassign a job, turn a message into tasks or instructions, or escalate it |
| [Housekeeper](https://butlerboard.vercel.app/housekeeping) | Open jobs, work in progress and today’s completions | Choose your profile to start or finish your own jobs and check your history |
| [Reception](https://butlerboard.vercel.app/reception) | Arrivals, departures, cleaning progress and room availability | Check guests in or out, share a guest link and record a request by phone |
| Guest | Requests submitted through the current stay’s link | Ask for service, leave instructions and follow progress in the same chat |

Each view has its own tab title. Choose a profile to open a readable path such as [Maya’s jobs](https://butlerboard.vercel.app/housekeeping/maya). Old numeric profile links still work. Staff can return to the board through the Manager link.

### Housekeeping

Open [Housekeeping](https://butlerboard.vercel.app/housekeeping) from **Roles → Housekeeper**. Each profile shows its open job count. The read-only **Team overview** below the profiles refreshes every five seconds while visible.

- **Assigned** shows jobs waiting to start. Priority jobs appear first.
- **In progress** shows which housekeeper has started each job.
- **Completed today** shows who marked each job done and when, using the hotel’s time zone. If a manager or supervisor finished a job, the card shows that role.

Desktop shows all three columns. On a phone, tap **Assigned**, **In progress** or **Completed** to switch lists. Unassigned jobs appear above the lists. The overview shows room numbers and task categories without exposing the guest’s original message.

Select your profile to work on your assignments. Open **Team** inside your profile to see open jobs grouped by housekeeper.

### Guest request history

On the manager board, select **Requests**. Filter by room, date received in hotel time, status and source. **Guest link** shows direct submissions, **Staff** shows messages entered on behalf of guests and **Demo** shows sample records. Clear filters to see all stays. Each entry shows the original message and whether that stay has ended. A room link identifies a stay, not an individual guest.

**Unresolved** includes processing, awaiting guest, review, pending approval and unfinished tasks. A message can have multiple statuses. **Resolved** means no action is pending, which can include a recorded instruction or a declined request. Use completed job history to confirm deliveries.

Try asking “What did the guest in room 104 originally request?”, “Show me all guest requests received today”, “Which guest requests are still unresolved?” or “What are guests requesting most frequently?” Chat counts all matching sources and shows the latest ten messages. Frequency reports count seven common English keyword groups once per message per group. These are approximate topic counts. Python reads the same records as the [history panel](frontend/src/RequestHistory.tsx) via the shared query behind `GET /api/manager/requests`. The chat classifier receives only the manager’s questions.

### Task badges

Managers and supervisors see two separate labels on room cards, in task details and in completed job history.

- **AI processed** means validated AI extraction created the task. **Staff reviewed** means a staff member added the task while resolving a review. A request typed by reception can still be AI processed.
- **Auto-assigned** means workload balancing selected the housekeeper. **Reassigned** means staff switched to a different housekeeper. Selecting the same person leaves the label unchanged. **Staff assigned** covers a first manual assignment to an unassigned job.

Turnover cleaning comes from checkout, so it only shows assignment information. Older tasks have no labels for events that were never recorded.

### Completed job history

Housekeepers can switch between **Assigned**, **In progress** and **Completed**. Completed shows jobs assigned to that profile, including jobs a supervisor or manager marked done on its behalf. Choose a completion date in hotel time. Managers and supervisors can expand **Completed job history** below the board to filter by both date and assigned housekeeper.

Each entry shows the room, task, start time and duration when available, finish time and who marked the job done. Shared staff accounts identify the role only. Reassignment clears the old start time. Checkout can close unfinished work, so only explicit completions recorded since this feature was introduced count. The log persists across stays. The API excludes guest contact fields and stay links. Use fictional data throughout this public demo.

### A stay from check-in to checkout

1. **Reception checks in a guest.** Choose a Ready room, select **Check in**, enter a fictional first name and confirm. The name appears on the welcome panel and guest page. The QR code contains only the stay link. The demo does not collect phone numbers or email addresses. For an existing stay, select **Guest link** in Reception.
2. **Reception shares access.** On supported phones, tap **Share QR + message** and choose WhatsApp. Check that the caption includes the private link. If the app drops it, use **Copy welcome message** and paste it into the chat. **WhatsApp · text + link** works without image sharing. Staff can also show the QR code or copy just the link. Choose the recipient, check the name and room, then send manually. The draft includes the private stay link. The guest opens their own room directly without choosing a room, creating an account or visiting the manager dashboard.
3. **The guest asks for help.** Select **Extra towels** and **Clean my room**, then send. Each service becomes a separate task. Guests can also type **Skip cleaning today** to record a dated instruction.
4. **Housekeeping delivers.** The system assigns a housekeeper automatically. Open the assigned housekeeper’s profile. Tap **Start**, then **Complete** after delivery. The room stays occupied.
5. **The guest checks progress.** Requests appear immediately in a single chat. Clarifications and progress appear inline. When the last task finishes, a dated event places the completion message in the chat alongside a quote of the original request. Reopen the stay link to see it again. Staff names, escalation reasons and internal decision notes stay off this page.
6. **Reception checks the guest out.** The link expires, unfinished guest work goes to review and the room moves to Dirty with one assigned cleaning task. After the housekeeper taps **Start** and then **Complete**, reception sees Ready. The next check-in creates a fresh link and an empty guest history.

### Trying the demo without a phone

Choose **Switch role → Guest** and select an occupied room. To try deterministic routing, choose **Log guest request → Task + note**, select the room and submit. If all rooms are empty, open a Ready room and check in a fictional guest. If all rooms are dirty, complete one turnover first. Restart your shift from Overview to repeat the walkthrough.

### Why the board comes first

Staff can inspect rooms, assign a housekeeper, mark cleaning complete and check out guests without switching views. Guest access needs only a stay link. The demo omits contact management and automatic outbound messaging. Reception and managers can see the active guest name. Checkout deletes it from the stay table. Anyone can select a staff role in the public demo, so use fictional names only. Staff-entered references like “the usual” go directly to review. Guests using a stay link get one chance to clarify. It also rejects vague hours and split deliveries whose timing could be lost. Staff can read the original text and resolve the request manually.

### How automatic assignment works

The dispatcher compares on-duty staff using estimated work minutes and floor distance. A turnover counts as 30 minutes and a delivery as five. Housekeepers select **Start** and **Complete**. After five minutes with pending work, no active task and no recent completion, dispatch looks for coverage for the idle queue. Guest service has a 15-minute target and cleaning has a 90-minute target. Set INACTIVE_MINUTES, GUEST_TARGET_MINUTES and TURNOVER_TARGET_MINUTES to adjust those defaults.

Unstarted work can move after inactivity, a duty change or a projected delay. The original service deadline travels with the task. A supervisor confirms handoffs for active work. Review the shift queue and recent handoffs in Supervisor under Activity. The local app checks every 30 seconds. On Vercel, dashboard reads trigger checks at most once every 45 seconds. The scheduled GitHub workflow requests a check every five minutes and can be delayed. Configure BUTLER_DISPATCH_SECRET on GitHub to match CRON_SECRET on Vercel.

### What the AI, supervisor and manager decide

A full-message parser handles standard supplies, quantities and skip-cleaning notes. Other free-text requests can use AI interpretation. Backend rules handle workload balancing, room status and routing of recognized exceptions. Staff confirm that physical work is complete.

Try this message from a guest link.

> My room was not cleaned yesterday. I want a refund and fresh towels.

| Part of the request | Who handles it | What happens |
| --- | --- | --- |
| Fresh towels | Housekeeper | The server separates the clear supply request, validates the model’s result and assigns the delivery. |
| Missed cleaning | Supervisor | The complaint enters review for follow-up. The supervisor can see work already dispatched. |
| Refund | Manager | The manager records an approval or decline with a required note. The delivery can proceed while the decision is pending. |

### Guest clarification

Try “Could I have the same as yesterday?” from an active guest link. The AI selects a question about the service, timing or choice. Python checks common ambiguous phrases and uses predefined wording. **Awaiting guest** stays out of the supervisor queue. Reloading the link restores the question.

- Reply **Two fresh towels** to create one delivery on the original request. Give the full request in the reply. For a single vague hour such as “Towels at 5”, replying “5 PM” can supply the missing time.
- Reply **Same as before** to send the original, question and reply to **Needs review**. No second clarification is sent.
- Complaints, approvals and provider failures keep their staff routes. An unanswered question goes to review on checkout. The old guest link expires.

Guest submissions and replies return HTTP 202 after saving. FastAPI processes them in the background, and the guest page refreshes every five seconds. If processing is interrupted, staff can review the saved message after one minute. Staff-entered requests still wait for a result.

The stay-scoped endpoint POST /api/guest/{source}/reply accepts one answer per request. Matching retries are safe. The guest page displays the exchange, and manager history preserves the original wording. Chat frequency counts use the clarified reply when available.

To try **manual escalation**, choose **Log Guest Request → Unclear** on the manager board and send the example. In Supervisor, open the review banner, choose **Escalate to manager**, explain why and select **Send to manager**. Return to Manager, open the decision banner, enter a note and choose **Approve** or **Decline**. The decision is an internal record. It does not issue a refund, change a reservation or contact the guest.

### What would change in a real hotel

The role picker makes the assignment easy to explore without a login. A real hotel would authenticate employees, restrict access to their assigned roles and verify guest identity. Anyone holding a valid stay link can see requests sent through it, so reception should share it privately and issue a new QR code for each stay.

Duty status is recorded manually and persists until changed. The English routing rules cover common examples and can miss unusual phrasing. Staff review remains important for ambiguous requests and provider failures.
