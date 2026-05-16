<div align="center">
  <img src="cropped_logo.png" alt="Magnify AI Logo" width="300">


  Magnify AI is a full-stack content generation workspace for creating, improving, refining, and saving marketing content. The app uses a Next.js frontend, a FastAPI backend, PostgreSQL persistence, and a LangGraph workflow backed by Google Gemini models.
</div>

## Tech Stack

- Frontend: Next.js 16, React 19, TypeScript, Tailwind CSS, Base UI, lucide-react
- Backend: FastAPI, SQLAlchemy async ORM, Alembic, Pydantic, LangGraph
- AI: Google Gemini via `google-genai`
- Database: PostgreSQL 15
- Runtime: Docker Compose

## Setup

1. Copy the environment template:

   ```bash
   cp .env.example .env
   ```

2. Fill in `.env`:

   ```bash
   GEMINI_API_KEY=your-gemini-api-key
   AUTH_SECRET_KEY=replace-with-a-long-random-secret
   ```

3. Start the stack:

   ```bash
   docker compose up --build
   ```

4. Apply database migrations:

   ```bash
   docker compose exec backend alembic upgrade head
   ```

5. Seed the default templates:

   ```bash
   docker compose exec backend python app/seed.py
   ```

6. Open the app:

   - App: <https://magnify-ai.site>
   - Backend health check: <https://magnify-ai.site/health>
   - FastAPI docs: <https://magnify-ai.site/docs>

## Environment Variables

| Name | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Google Gemini API key used for content, rubric, template, and image generation. |
| `AUTH_SECRET_KEY` | Yes | Secret key used to sign authentication tokens. |
| `DATABASE_URL` | No | Backend database URL. Docker Compose sets this to the `db` service automatically. |
| `NEXT_PUBLIC_API_URL` | No | Frontend API base URL. Docker Compose sets this to `/api` for the Nginx reverse proxy. |

## API Overview

Most `/api/*` routes require a bearer token from `POST /api/auth/login` or `POST /api/auth/register`.

### Auth

| Method | Path | Body | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | `{ "email": string, "password": string }` | Create an account and return a bearer token. |
| `POST` | `/api/auth/login` | `{ "email": string, "password": string }` | Authenticate and return a bearer token. |
| `GET` | `/api/auth/me` | None | Return the current authenticated user. |

### Content

Streaming endpoints return Server-Sent Events where each `data:` line is a JSON event. Completion events include `{ "type": "done", "content_id": string }`.

| Method | Path | Body / Query | Description |
| --- | --- | --- | --- |
| `POST` | `/api/content/generate` | `{ "topic": string, "template_ids": object, "image_enabled": boolean }` | Generate new content through the LangGraph workflow. |
| `POST` | `/api/content/improve` | `{ "input_content": string, "template_ids": object, "improvement_goals": uuid or uuid[] }` | Improve existing content. |
| `POST` | `/api/content/refine/{content_id}` | `{ "instruction": string, "image_enabled": boolean }` | Refine a saved content entry and create a child entry. |
| `POST` | `/api/content/image/{content_id}` | `{ "visual_guidelines_template_id": uuid }` | Regenerate an image for a saved generated entry. |
| `GET` | `/api/content?page=1&limit=10` | Query params | List saved content, pinned entries first. |
| `GET` | `/api/content/{content_id}` | None | Fetch one content entry. |
| `PATCH` | `/api/content/{content_id}/pin` | None | Toggle the pinned state. |
| `POST` | `/api/content/{content_id}/copy` | None | Duplicate a content entry. |
| `GET` | `/api/content/{content_id}/download` | None | Download content and images as a zip file. |
| `DELETE` | `/api/content/{content_id}` | None | Delete a content entry. |

### Templates

Template `kind` values include `content_type`, `tone`, `target_audience`, `brand_voice`, `visual_guidelines`, and `improvement_goals`.

| Method | Path | Body / Query | Description |
| --- | --- | --- | --- |
| `GET` | `/api/templates?kind=<kind>` | Query param | List templates by kind. |
| `GET` | `/api/templates/{template_id}` | None | Fetch one template. |
| `POST` | `/api/templates` | `{ "kind": string, "name": string, "template": string, "evaluation_rubrics": string[], "excerpts": string[] }` | Create a template. |
| `PUT` | `/api/templates/{template_id}` | Partial template fields | Update a template. |
| `DELETE` | `/api/templates/{template_id}` | None | Delete a template. |
| `POST` | `/api/templates/generate-ai` | `{ "template": string, "kind": string }` | Generate rubrics and examples for a template. |

### Settings

| Method | Path | Body | Description |
| --- | --- | --- | --- |
| `GET` | `/api/settings` | None | Get the current user's generation settings. |
| `PUT` | `/api/settings` | `{ "max_eval_iterations": number, "content_model": string, "rubric_model": string, "image_model": string }` | Update generation settings. |

### Health

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Backend liveness check. |

## Architecture Notes

- The frontend talks to the backend through REST and SSE. Long-running AI workflows stream progress to the UI instead of blocking on one final response.
- The backend keeps application logic behind service modules and exposes a small FastAPI router layer for auth, content, templates, and settings.
- LangGraph coordinates generation as a state machine: draft content, evaluate against rubrics, refine failed drafts, finalize, and optionally generate an image.
- Templates are stored in the database so users can combine reusable content type, tone, audience, brand voice, visual, and improvement instructions without changing code.
- Generated images are stored under `backend/uploads/` and served by FastAPI from `/uploads`; the directory is ignored because it is runtime output.
- Alembic migrations are committed so schema changes are reproducible across local and deployed environments.