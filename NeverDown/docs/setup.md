# NeverDown Setup Guide

This is the fastest reliable way to run NeverDown locally and deploy it without a Docker-managed database.

It uses:
- Supabase for PostgreSQL
- Python locally for the backend
- Node.js locally for the frontend

## 1. Prerequisites

Make sure these are installed:

- `git`
- `python3.11`
- `node` 20+
- `npm`
- Docker only if you want sandbox verification features that depend on local containers

## 2. Clone the Project

```bash
git clone https://github.com/manik3160/NeverDown.git
cd NeverDown
```

## 3. Create a Supabase Database

1. Create a Supabase project.
2. Open `Project Settings -> Database`.
3. Copy the Postgres connection string.
4. Convert it to the async SQLAlchemy format used by NeverDown:

```env
DATABASE_URL=postgresql+asyncpg://postgres:<SUPABASE_DB_PASSWORD>@db.<SUPABASE_PROJECT_REF>.supabase.co:5432/postgres?ssl=require
```

Notes:
- Keep `?ssl=require` in hosted environments.
- Use the direct or pooled connection string from Supabase, but keep the `postgresql+asyncpg://` scheme for this app.

## 4. Create the Backend Environment File

```bash
cp .env.example .env
```

Recommended minimum local `.env` values:

```env
API_HOST=0.0.0.0
API_PORT=8000
FRONTEND_URL=http://localhost:3000
BACKEND_PUBLIC_URL=http://localhost:8000
DEBUG=true
API_KEY=local-dev-api-key
DATABASE_URL=postgresql+asyncpg://postgres:<SUPABASE_DB_PASSWORD>@db.<SUPABASE_PROJECT_REF>.supabase.co:5432/postgres?ssl=require
LLM_PROVIDER=anthropic
LLM_API_KEY=
GITHUB_TOKEN=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_WEBHOOK_SECRET=local-webhook-secret
```

Notes:
- `GITHUB_TOKEN` and `LLM_API_KEY` are optional for basic local startup.
- Add real values only if you want GitHub or LLM-powered flows to work locally.
- GitHub webhook creation requires `BACKEND_PUBLIC_URL` to be a publicly reachable HTTPS URL. If you are running locally, use a tunnel URL such as `https://xxxx.ngrok-free.app` instead of `localhost`.
- For GitHub OAuth, configure your GitHub OAuth app callback URL to exactly match `GITHUB_OAUTH_REDIRECT_URI`, or if that variable is unset, `BACKEND_PUBLIC_URL + /api/v1/auth/github/callback`.
- Example local callback URL: `http://localhost:8000/api/v1/auth/github/callback`

## 5. Create the Frontend Environment File

```bash
cp web/.env.example web/.env.local
```

The default value is already correct for local development:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

## 6. Create and Activate a Python Virtual Environment

### macOS / Linux

```bash
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
```

## 7. Install Frontend Dependencies

```bash
cd web
npm install
cd ..
```

## 8. Run the Backend

```bash
source .venv/bin/activate
uvicorn api.main:app --reload --host 0.0.0.0 --port 8000
```

Backend URLs:

- API base: `http://localhost:8000/api/v1`
- Health check: `http://localhost:8000/api/v1/health`
- Ready check: `http://localhost:8000/api/v1/health/ready`
- Docs: `http://localhost:8000/docs` if `DEBUG=true`

## 9. Run the Frontend

Open a second terminal in the project root and run:

```bash
cd web
npm run dev
```

Frontend URL:

- `http://localhost:3000`

## 10. Copy-Paste Quick Start

```bash
git clone https://github.com/manik3160/NeverDown.git
cd NeverDown
cp .env.example .env
cp web/.env.example web/.env.local
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
cd web
npm install
cd ..
```

Then update `.env` with your Supabase `DATABASE_URL` and run the app in two terminals:

Terminal 1:

```bash
cd NeverDown
source .venv/bin/activate
uvicorn api.main:app --reload --host 0.0.0.0 --port 8000
```

Terminal 2:

```bash
cd NeverDown/web
npm run dev
```

## 11. Deploying with Supabase

For Render:

1. Create a Supabase project and copy the database URL.
2. Set `DATABASE_URL` in Render to the Supabase connection string.
3. Set `FRONTEND_URL`, `BACKEND_PUBLIC_URL`, and GitHub OAuth env vars.
4. Deploy using the included `render.yaml`.

## 12. Useful Dev Commands

Run backend tests:

```bash
source .venv/bin/activate
pytest
```

## 13. Important Notes

- NeverDown now expects a hosted Postgres connection string such as Supabase instead of a repo-managed local Docker database.
- The backend entrypoint in this repo is:

```bash
uvicorn api.main:app --reload --host 0.0.0.0 --port 8000
```
