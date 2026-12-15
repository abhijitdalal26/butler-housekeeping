# Housekeeping Implementation Plan

> **For agentic workers:** Use executing-plans. Steps use checkbox syntax.

**Goal:** Let staff turn over rooms and handle guest instructions from a phone.
**Architecture:** One FastAPI process serves the SPA. PostgreSQL locks serialize room changes.
**Tech Stack:** Python, SQLAlchemy, React, TypeScript, Vite.
**Spec:** ../specs/2026-12-15-housekeeping-design.md

## Global Constraints
10 rooms, one or two taps for frequent actions, configurable inference, no sign-in.

## Review Focus
Duplicate checkout, late booking, stale stay, timeout, narrow viewport.

### 1. API
- [x] Write backend/test_app.py against GET /api/board and the spec's actions. Assert second checkout returns 409 and late checkout leaves 102 occupied.
- [x] Run python -m pytest backend before and after implementing backend/{main,db,ai}.py. Assert timeout and changed stays produce review records.
- [x] Commit passing backend.

### 2. Board
- [x] Verify the initial frontend build fails without sources.
- [x] Implement frontend/src/{main,forms}.tsx and styles.css against the board snapshot. Run npm run build.
- [x] Walk through checkout, assignment, completion and review at desktop and phone widths. Verify no horizontal overflow.

### 3. Delivery
- [x] Document configuration in README.md, package the built client and server in Dockerfile, verify a local production build and commit.
- [x] Review the complete change and rerun tests after corrections.

