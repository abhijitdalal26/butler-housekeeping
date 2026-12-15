# Housekeeping board

15 December 2026 · Proposed design for the [Butler AI internship exercise](https://heybutler.io/join/intern-exercise)

The brief sets the deliverables. The technical, interaction and hosting choices below are recommendations for approval. The goal is a working public demo that one engineer can explain and change during a live interview. Budget 4–6 hours for the build.

## What a good shift looks like

A supervisor can spot an unassigned room with an arrival today. A housekeeper can see the room, instructions and next action on a phone. A guest can ask for multiple things in one message. The next shift can tell what happened even if AI processing failed.

## One application

- React with TypeScript and Vite, plain responsive CSS, Lucide icons and native fetch. One board snapshot, local form state and no global state library.
- FastAPI with Pydantic, synchronous SQLAlchemy and PostgreSQL. Keep HTTP validation, room transitions and guest message processing in separate modules in one process. A small explicit schema and idempotent seed suffice for this exercise.
- One Docker image builds the frontend and serves the compiled assets and /api from FastAPI. Target Render with managed PostgreSQL on Neon. Verify account availability, cost, persistent storage and uptime before deployment. Keep the database URL and model key server-side.
- Use the OpenAI Responses API with structured output behind a small replaceable function. Model selection is configurable and depends on available credentials. Test with a fake provider, then verify a real call before submission.
- No accounts, hotel integration, background workers, chat history product, analytics dashboard or drag-and-drop. Use a shared fictional property with a clearly labelled demo notice. Seed once, never reset on refresh. Provide an operator-only reseed command for rehearsal.

## Board and interactions

Open directly on Housekeeping. Header shows the demo property, today's date and Guest request. A Needs review row with a count appears when relevant. Tap it to see unresolved messages. Show counts in group headings, avoiding duplicate metric cards.

Desktop uses three columns in work order, Dirty, Occupied, Ready. Mobile uses one vertical list with the same headings and compact sticky jump links with counts. Show all ten rooms without horizontal scrolling. Cards lead with room number, arrival indicator, housekeeper or Unassigned, open work and important instructions. Show one primary action based on room status. Tapping the body opens details in a mobile bottom sheet or desktop side panel. Keep the focused room visible after a move and announce the change.

Use warm off-white, white cards, fine borders, near-black actions and a restrained serif title. Use system sans-serif for all controls and room numbers. Pair amber, blue and green with explicit Dirty, Occupied and Ready labels. Give review items a distinct icon and text. Aim for 44 px touch targets, visible keyboard focus, sufficient contrast, escape to close and focus return. Use [Butler's mobile examples](https://heybutler.io/hotel-mobile-app) for hierarchy.

| Starting point | Interaction | Result |
|---|---|---|
| Dirty room | Assign, then tap a seeded housekeeper | Show the housekeeper immediately after save. Allow reassignment. |
| Assigned dirty room | Mark cleaned | Complete the turnover task and move to Ready. Show confirmation. |
| Occupied room | Check out, then confirm room number | Move to Dirty and create one unassigned turnover task. |
| Ready room details | Check in demo guest | Start a fresh fictional stay, clear the upcoming arrival and return to Occupied. This keeps the public demo repeatable without a global reset. |
| Guest request | Choose occupied room, type message, send | Show a receipt with room number. Allow return to the board to inspect results. |
| Room details | Complete a guest task | Close only that task. Keep notes visible for the stay. |
| Needs review | Open original text, enter tasks or notes, save | Store the staff decision and resolve once. Allow an explicit no-action reason. |

On first load show skeletons. Empty groups state what is clear. Failed loads offer retry. Preserve the last good board on refresh failure and display a stale warning. Retain draft text if submission fails. Disable actions in flight, surface errors inline and refresh on conflict. Refresh after changes, on tab focus and every 15 seconds while visible. Ignore stale fetch responses.

## Data and rules

Seed 101–110 across all statuses with fictional housekeepers, an occupied 101, a ready 102, a dirty 103 and at least one arrival today. Use one configurable hotel timezone, default Asia/Kolkata. Store timestamps in UTC.

| Record | Essential information |
|---|---|
| Room | Number, status, current stay identifier, next arrival date, version |
| Housekeeper | ID and display name |
| Task | Room, stay if applicable, kind (turnover or guest), description, optional housekeeper, completion time, source request |
| Request | Submission ID, room, stay, original text, processing status, reason, timestamps |
| Note | Request, room, stay, text and optional local expiry date |
| Booking event (stretch) | Unique event ID, room, type and occurrence time |

The API owns room state. Lock the room and validate expected version before a transition. Checkout and task creation commit together. Enforce at most one open turnover per room with a partial unique index. Only finishing its turnover can make a dirty room ready. Allow cleaning completion even if unassigned via details. Assignment persists on the task for history. Leaving a stay archives its notes and flags unfinished guest work for staff review. Never carry guest instructions into a new stay.

API outline under /api

- GET /board returns rooms, housekeepers, work, notes and review items for this small demo.
- POST /rooms/{number}/checkout, PATCH /tasks/{id}/assignee and POST /tasks/{id}/complete implement staff actions.
- POST /rooms/{number}/demo-checkin accepts only Ready rooms and creates a fresh stay identifier.
- POST /requests accepts an occupied room, submission UUID and message. POST /requests/{id}/resolve records staff corrections atomically.
- Use 404 for missing records, 409 for invalid transitions or stale versions and 422 for invalid input. Return short actionable messages.

## AI and recovery

Save the original request before calling the model. Reuse the submission UUID on retries. Limit message length, rate-limit public submissions and cap daily model calls. Ask for a list of tasks and notes with supporting text or a review reason. Room and stay come from the server. The model cannot choose another room, assign staff or change room status.

Validate the entire response, check supporting text and recheck the stay before committing. Unclear, unsupported, empty or invalid results, timeout, unavailable key and quota failures go to review with the original intact. Show processing records older than one minute in review so interrupted requests remain visible. Guard against late results overwriting staff decisions. Structured output helps with format but cannot guarantee accurate interpretation. Show original wording beside extracted items.

For “Extra towels and skip cleaning today”, create one delivery task and one dated note. Delivering towels leaves the room occupied. The note expires at the end of the hotel day or checkout and never suppresses turnover.

## Optional improvements

1. Sort today's incoming rooms first within each group, then room number. Use seeded dates and a hotel-local date comparison.
2. POST /booking-events accepts individual sample events. Deduplicate by event ID, lock the room and apply only newer events by occurred_at. Record stale events without changing current state. Check-in opens a new stay and supersedes outstanding turnover. Use the same event clock for manual checkout. Flag conflicting equal-time events for review. This supports the supplied examples without a full event replay system.

## Build order and verification

Check hosting and inference access before implementation. Assume no new paid commitments. If keys or hosting are unavailable, continue locally with the provider interface and test doubles, keeping live verification outstanding.

| Budget | Deliverable |
|---|---|
| 60 min | Database, seed, board endpoint, checkout, assignment and completion with transition tests |
| 90 min | Responsive board, details and all staff actions against the API |
| 75 min | Guest form, structured extraction, fallback review and manual resolution |
| 45 min | Error states, accessibility, phone and desktop walkthrough, pytest integration checks |
| 45 min | Deployment, live smoke test, README and submission notes |
| Remaining time | Arrival sorting first, event handling only after core acceptance |

Test double checkout, repeated completion, assignment persistence, guest task isolation, multiple intents, invalid output, provider timeout, retry deduplication and review resolution. If event handling ships, replay the four supplied events and assert one turnover for 101 and occupied 102. Check at 360 px and desktop widths and verify persistence after reload.

Public link must work without setup for at least two weeks. Record a separate demo of at most five minutes. Explain decisions, trade-offs, unfinished work and AI use. Reply to the email with all deliverables and include the deployed URL when booking the assessment. Target 17 December 2026 based on receipt on 12 December.
