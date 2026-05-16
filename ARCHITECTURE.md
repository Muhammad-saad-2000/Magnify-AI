# Magnify AI — Architecture & Application Parts

## Overview

Magnify AI is a full-stack AI content marketing platform. It allows users to **generate**, **improve**, and **refine** marketing content using a multi-step LangGraph agent backed by Google Gemini. The platform supports optional AI image generation and stores all produced content in a persistent library.

---

## High-Level Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                        Browser (User)                        │
│                    Next.js Frontend :3000                    │
└────────────────────────┬─────────────────────────────────────┘
                         │ HTTP / SSE (text/event-stream)
┌────────────────────────▼─────────────────────────────────────┐
│                   FastAPI Backend :8000                      │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────────┐  │
│  │ /api/content│  │/api/templates│  │   /api/settings    │  │
│  └──────┬──────┘  └──────┬───────┘  └────────────────────┘  │
│         │                │                                    │
│  ┌──────▼──────────────────────────────────────────────────┐ │
│  │              LangGraph Agent (content agent)            │ │
│  │  generate_draft → evaluate → refine_draft → finalize    │ │
│  │                          └→ generate_image              │ │
│  └──────────────────────────┬────────────────────────────┘  │
│                             │ Google Gemini API              │
└─────────────────────────────┼──────────────────────────────--┘
                              │
┌─────────────────────────────▼──────────────────────────────--┐
│                    PostgreSQL Database :5433                  │
│       templates | content_entries | user_settings            │
└──────────────────────────────────────────────────────────────┘
```

---

## 1. Infrastructure (`docker-compose.yml`)

Three Docker services wire the stack together:

| Service    | Image / Build        | Port        | Purpose                        |
| ---------- | -------------------- | ----------- | ------------------------------ |
| `db`       | `postgres:15-alpine` | `5433:5432` | Persistent PostgreSQL database |
| `backend`  | `./backend`          | `8000:8000` | FastAPI + LangGraph API server |
| `frontend` | `./frontend`         | `3000:3000` | Next.js UI (dev server)        |

**Key environment variables:**

- `DATABASE_URL` — async PostgreSQL connection string used by SQLAlchemy.
- `GEMINI_API_KEY` — credentials for Google Gemini (content + image generation).
- `NEXT_PUBLIC_API_URL` — frontend-facing base URL of the backend API.

---

## 2. Backend (`backend/`)

Built with **FastAPI** + **SQLAlchemy (async)** + **LangGraph**.

### 2.1 Entry Point — `app/main.py`

- Creates the `FastAPI` app titled `"Magnify AI"`.
- Adds **CORS middleware** allowing requests from `http://localhost:3000`.
- Mounts a static file server at `/uploads` to serve AI-generated images.
- Registers three API routers: `content`, `templates`, `settings`.
- Exposes a `GET /health` liveness endpoint.

### 2.2 Configuration — `app/config.py`

Uses `pydantic-settings` to read configuration from environment variables or a `.env` file:

| Setting          | Default                                                       |
| ---------------- | ------------------------------------------------------------- |
| `database_url`   | `postgresql+asyncpg://user:password@localhost:5433/magnifyai` |
| `gemini_api_key` | `""` (must be set via env)                                    |

### 2.3 Database — `app/database.py`

- Creates an **async SQLAlchemy engine** from `settings.database_url`.
- Provides `AsyncSessionLocal` (session factory) and `get_db()` (FastAPI dependency).
- Defines `Base` — the declarative base all ORM models inherit from.

### 2.4 ORM Models — `app/models/all.py`

Three SQLAlchemy tables:

#### `Template`

Stores reusable prompt templates grouped by `kind`.

| Column               | Type    | Description                                                                                                  |
| -------------------- | ------- | ------------------------------------------------------------------------------------------------------------ |
| `id`                 | UUID PK | Unique identifier                                                                                            |
| `kind`               | String  | Category: `content_type`, `tone`, `target_audience`, `brand_voice`, `visual_guidelines`, `improvement_goals` |
| `name`               | String  | Human-readable name                                                                                          |
| `template`           | Text    | The prompt text injected into the system prompt                                                              |
| `evaluation_rubrics` | Text    | Newline-delimited rubric criteria for auto-evaluation                                                        |
| `excerpts`           | JSON    | Optional example excerpts                                                                                    |

#### `ContentEntry`

Stores every generated/improved/refined content artifact.

| Column               | Type    | Description                                      |
| -------------------- | ------- | ------------------------------------------------ |
| `id`                 | UUID PK | Unique identifier                                |
| `mode`               | String  | `generation`, `improvement`, or `refinement`     |
| `topic`              | String  | User-supplied topic or improvement goal          |
| `input_content`      | Text    | Source content (improvement mode)                |
| `generated_content`  | Text    | Final AI-produced content                        |
| `explanation`        | Text    | 1-2 sentence summary of what was produced        |
| `evaluation_results` | JSON    | Per-rubric pass/fail results from each iteration |
| `template_ids`       | JSON    | Map of `kind → template UUID` used               |
| `image_paths`        | JSON    | Paths to generated images under `uploads/`       |
| `pinned`             | Boolean | Whether the entry is pinned in the library       |
| `iteration_count`    | Integer | Number of evaluation-refinement cycles run       |
| `parent_id`          | UUID FK | Links a refined entry back to its parent         |

#### `UserSettings`

A single-row settings table (always `id=1`).

| Column                | Type    | Default                          |
| --------------------- | ------- | -------------------------------- |
| `max_eval_iterations` | Integer | `3`                              |
| `content_model`       | String  | `gemini-3-flash-preview`         |
| `rubric_model`        | String  | `gemini-3-flash-preview`         |
| `image_model`         | String  | `gemini-3.1-flash-image-preview` |

### 2.5 Database Migrations — `alembic/`

Alembic is used for schema versioning. `alembic.ini` configures the migration environment. Migrations are applied on startup or manually via `alembic upgrade head`.

---

## 3. The LangGraph Content Agent (`app/agents/`)

The heart of the application. A stateful, cyclical graph that generates content, evaluates it against rubrics, and refines it iteratively.

### 3.1 State — `agents/state.py`

`ContentGenState` is a `TypedDict` that threads all data through the graph:

| Field                   | Direction | Description                                       |
| ----------------------- | --------- | ------------------------------------------------- |
| `mode`                  | Input     | `"generation"` or `"improvement"`                 |
| `topic`                 | Input     | Topic string or improvement goals                 |
| `input_content`         | Input     | Existing content (improvement mode)               |
| `system_prompt`         | Input     | Assembled prompt from selected templates          |
| `rubrics`               | Input     | List of `{name, criteria}` dicts                  |
| `max_iterations`        | Input     | Max refinement cycles (from `UserSettings`)       |
| `image_enabled`         | Input     | Whether to call the image generation node         |
| `visual_prompt_context` | Input     | Text from `visual_guidelines` templates           |
| `current_draft`         | Working   | The live content draft being refined              |
| `iteration`             | Working   | Current cycle counter                             |
| `evaluation_results`    | Working   | Accumulated rubric results (appended via reducer) |
| `final_content`         | Output    | The accepted final content                        |
| `explanation`           | Output    | Short AI-written summary of the result            |
| `image_paths`           | Output    | Paths of saved generated images                   |

`evaluation_results` uses a custom LangGraph **annotated reducer** (`append_results`) so results accumulate across cycles without being overwritten.

### 3.2 Nodes — `agents/nodes.py`

All nodes accept `(state, writer)` and emit custom streaming events via `writer(...)` for real-time UI feedback.

#### `generate_draft`

- Builds the final prompt from `system_prompt` + `topic` (or `input_content` for improvement).
- Calls `gemini-3-flash-preview` via `google.genai`.
- Returns `{current_draft, iteration: 0}`.

#### `evaluate`

- Iterates over every rubric in `state["rubrics"]`.
- For each rubric, sends a structured JSON prompt to Gemini requesting a `{passed, feedback}` response.
- Uses Gemini's `response_schema` to enforce the `RubricEvalResult` Pydantic model.
- Streams a `rubric_check` event per rubric with status `checking → passed/failed`.
- Returns the full list of evaluation results and increments `iteration`.

#### `refine_draft`

- Filters only the **failed** rubrics from the current iteration.
- Constructs a refinement prompt with the original draft + actionable feedback.
- Calls Gemini again and returns the updated `current_draft`.

#### `finalize`

- Calls Gemini to write a short explanation of what was produced.
- Returns `{final_content, explanation}`.

#### `generate_image`

- Calls `gemini-3.1-flash-image-preview` with a prompt derived from `visual_prompt_context` + final content.
- Streams the response in chunks, saving each image chunk as a UUID-named file in `uploads/`.
- Returns `{image_paths}`.

### 3.3 Graph — `agents/graph.py`

```
generate_draft
      │
   evaluate ◄─────────────────────┐
      │                           │
  should_refine?                  │
   ├─ all passed / max_iter → finalize
   └─ failed rubrics → refine_draft ─┘
                │
          should_generate_image?
           ├─ image_enabled=True → generate_image → END
           └─ image_enabled=False → END
```

Two conditional routing functions:

- **`should_refine`**: Checks if all rubrics for the current iteration passed, or if `iteration >= max_iterations`. Routes to `finalize` or back to `refine_draft`.
- **`should_generate_image`**: Routes to `generate_image` only if `image_enabled` is `True`.

The compiled graph is exported as `graph` and used directly in the API layer.

---

## 4. API Layer (`app/api/`)

### 4.1 Content API — `api/content.py`

All endpoints under `/api/content`. The three streaming endpoints run the LangGraph graph and yield **Server-Sent Events (SSE)** in real time.

| Method   | Path                         | Description                                                                                                     |
| -------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `POST`   | `/api/content/generate`      | Generate new content. Accepts `{topic, template_ids, image_enabled}`. Streams events + saves to DB.             |
| `POST`   | `/api/content/improve`       | Improve existing content. Accepts `{input_content, improvement_goals, template_ids, image_enabled}`.            |
| `POST`   | `/api/content/refine/{id}`   | Refine a saved entry via chat instruction. Creates a child `ContentEntry` linked to the parent via `parent_id`. |
| `GET`    | `/api/content`               | Paginated library listing, ordered by pinned then created date.                                                 |
| `GET`    | `/api/content/{id}`          | Fetch a single content entry.                                                                                   |
| `PATCH`  | `/api/content/{id}/pin`      | Toggle the pinned flag.                                                                                         |
| `DELETE` | `/api/content/{id}`          | Delete a content entry.                                                                                         |
| `POST`   | `/api/content/{id}/copy`     | Duplicate a content entry (no parent link).                                                                     |
| `GET`    | `/api/content/{id}/download` | Download content + images as a `.zip` file.                                                                     |

**Streaming protocol:** Each SSE `data:` line carries a JSON object. The frontend recognizes three shapes:

- `{type: "step", name, status}` — a graph node status update.
- `{type: "rubric_check", rubric, status, feedback, iteration}` — per-rubric evaluation result.
- `{type: "done", content_id}` — signals completion; the frontend fetches the full content entry.

### 4.2 Templates API — `api/templates.py`

All endpoints under `/api/templates`.

| Method   | Path                              | Description                                        |
| -------- | --------------------------------- | -------------------------------------------------- |
| `GET`    | `/api/templates?kind=<kind>`      | List all templates of a given kind.                |
| `GET`    | `/api/templates/{id}`             | Get a single template.                             |
| `POST`   | `/api/templates`                  | Create a new template.                             |
| `PUT`    | `/api/templates/{id}`             | Update an existing template.                       |
| `DELETE` | `/api/templates/{id}`             | Delete a template.                                 |
| `POST`   | `/api/templates/generate-rubrics` | AI-generate evaluation rubrics from template text. |

### 4.3 Settings API — `api/settings.py`

| Method | Path            | Description             |
| ------ | --------------- | ----------------------- |
| `GET`  | `/api/settings` | Retrieve user settings. |
| `PUT`  | `/api/settings` | Update user settings.   |

---

## 5. Service Layer (`app/services/`)

### `ContentService`

- **`build_initial_state`**: Fetches all selected templates by UUID, assembles the `system_prompt` string from each template's content and examples. Extracts rubric lines and visual guidelines. Returns a fully populated `ContentGenState` dict.
- **`save_content_entry`**: Persists the final agent state into the `content_entries` table after the graph completes.

### `TemplateService`

- Standard async CRUD methods wrapping SQLAlchemy queries.
- **`generate_rubrics`**: Calls Gemini with a meta-prompt asking it to produce a checklist/rubric for a given template's purpose.

### `SettingsService`

- **`get_settings`**: Fetches the single `UserSettings` row (id=1), creating it with defaults if it doesn't exist yet.
- **`update_settings`**: Updates the settings row and commits.

---

## 6. Frontend (`frontend/`)

Built with **Next.js 14 (App Router)**, **TypeScript**, and **shadcn/ui** components.

### 6.1 Root Layout — `src/app/layout.tsx`

- Wraps all pages in the `Inter` font and `globals.css`.
- Renders the persistent `<Sidebar />` on the left and a scrollable `<main>` on the right.
- Sets page metadata: title `"Magnify AI"`, SEO description.

### 6.2 Navigation — `src/components/layout/Sidebar.tsx`

A fixed left sidebar with:

- **Brand logo** (letter `M` in a primary-colored square + title).
- **Nav links**: Home (`/`), Templates (`/templates`), Library (`/library`).
- **Settings button** at the bottom — opens the `<SettingsModal />` as an overlay.
- Active route is highlighted using `usePathname()`.

### 6.3 Home Page — `src/app/page.tsx`

The main content generation interface.

**Modes (tab toggle):**

- **Content Generator** — user provides a topic; the agent writes from scratch.
- **Content Improver** — user pastes existing content + improvement goals.

**Input form:**

- Five template selectors (dropdowns) for: Content Type, Tone, Target Audience, Brand Voice, Visual Guidelines.
- A textarea for the topic/goals.
- An **Image toggle** button to enable/disable image generation.
- A submit button that triggers the SSE stream.

**Output area:**

- `<ExecutionSteps />` — shown during streaming; displays real-time step/rubric status.
- `<ChatMessage />` — shown after streaming completes; displays the final content with a follow-up refinement input.

### 6.4 Templates Page — `src/app/templates/page.tsx`

Full CRUD UI for managing templates.

- Tabbed interface for all six template kinds.
- Card grid showing each template's name and preview.
- Hover-revealed **Edit** and **Delete** actions per card.
- **"New Template"** button opens the `<TemplateEditor />` modal.

### 6.5 Library Page — `src/app/library/page.tsx`

A paginated grid of all saved `ContentEntry` records.

- Loads 12 items per page via `fetchLibrary()`.
- **Load More** button for pagination.
- **Refresh** button for soft reload.
- Each item rendered as a `<ContentCard />`.

---

## 7. Key Frontend Components

### `ExecutionSteps` (`components/home/ExecutionSteps.tsx`)

Renders the real-time agent execution log as a vertical list. Each event shows:

- A spinning dashed icon (running), green checkmark (passed), or red X (failed).
- Step name or rubric name + iteration number.
- Feedback text for failed rubrics.

### `ChatMessage` (`components/home/ChatMessage.tsx`)

Displays the completed content output:

- Content title and body.
- A **Download ZIP** button linking to `/api/content/{id}/download`.
- Generated images in a horizontal scroll gallery.
- A **Follow Up** section with a textarea + image toggle for chained refinements.

### `ContentCard` (`components/library/ContentCard.tsx`)

A card component for the library grid. Provides per-entry actions (pin, copy, delete, download).

### `TemplateEditor` (`components/templates/TemplateEditor.tsx`)

A modal form for creating/editing templates. Includes an **"AI Generate Rubrics"** button that calls `/api/templates/generate-rubrics` to auto-populate the evaluation rubrics field.

### `SettingsModal` (`components/settings/SettingsModal.tsx`)

An overlay modal for editing `UserSettings` (max iterations, model selections).

---

## 8. Frontend Utilities

### `src/lib/api.ts`

Centralized HTTP client. All fetch calls route through `API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"`. Exports typed async functions for every backend endpoint.

### `src/hooks/useStreamingContent.ts`

A custom React hook that manages the SSE connection lifecycle:

1. Opens a `POST` fetch with `Accept: text/event-stream`.
2. Reads the response body chunk by chunk via `ReadableStream`.
3. Parses `data:` lines as JSON and dispatches to `events` state (for `step`/`rubric_check` events) or sets `contentId` (on `done`).
4. Exposes `{ events, isStreaming, contentId, startStream }` to consuming components.

---

## 9. Data Flow — End-to-End (Generate Mode)

```
1. User selects templates, enters topic, clicks Send
       │
2. useStreamingContent.startStream("generate", payload)
       │ POST /api/content/generate  (SSE)
3. Backend: ContentService.build_initial_state()
       ├─ Fetches template rows from DB
       └─ Assembles system_prompt + rubrics list
       │
4. graph.astream(state, stream_mode=["values","custom"])
       ├─ generate_draft node  → writer emits {type:"step", name:"generate_draft"}
       ├─ evaluate node        → writer emits {type:"rubric_check"} per rubric
       ├─ (refine_draft if any rubric failed, loops back to evaluate)
       ├─ finalize node        → writer emits {type:"step", name:"finalize"}
       └─ generate_image node (if image_enabled)
       │
5. Each custom event → yield "data: {...}\n\n"  →  SSE to browser
       │
6. Frontend: events[] → <ExecutionSteps /> updates in real time
       │
7. graph completes → final state captured → ContentService.save_content_entry()
       │
8. yield "data: {type:'done', content_id:'...'}\n\n"
       │
9. Frontend: getContent(contentId) → setContent(data)
       │
10. <ChatMessage /> renders final content + images
```
