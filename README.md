# Mirai admin backend

This repository contains the Mirai admin panel and its API. Admin sign-in uses an email and password with an HTTP-only session cookie. Website content and uploaded media are stored by the backend and loaded by the Mirai Website frontend.

## Requirements

- Node.js 22.9 or newer

## Local setup

1. In `backend`, copy `.env.example` to `.env` and fill in the values below.
2. In `admin-panel`, copy `.env.example` to `.env`.
3. Run `npm install` in each folder.
4. Start the API with `npm start` in `backend`.
5. Start the admin panel with `npm run dev` in `admin-panel`.

PowerShell copy commands:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item admin-panel/.env.example admin-panel/.env
```

Set these backend variables in `backend/.env`:

| Variable | Value |
| --- | --- |
| `ADMIN_EMAIL` | The admin sign-in email address. |
| `ADMIN_PASSWORD` | The admin sign-in password. Keep it private. |
| `SESSION_SECRET` | A unique random value with at least 32 characters. |
| `ADMIN_ORIGIN` | Exact origin serving the admin panel. Use `http://localhost:4176` locally. |
| `DATA_DIR` | Persistent directory for the CMS JSON data and uploaded media. Defaults to `backend/data`. |
| `PUBLIC_API_ORIGIN` | Public origin used to build uploaded-media URLs. Use `http://localhost:8788` locally. |
| `PUBLIC_ORIGINS` | Comma-separated website origins allowed to read CMS data. Use `http://localhost:5173` locally. |

Generate a session secret in PowerShell with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The panel's `VITE_API_URL` and the website's `VITE_CMS_API_URL` should point to the API origin. The examples use `http://localhost:8788` for local development. For hosting, set `ADMIN_ORIGIN`, `PUBLIC_ORIGINS`, `PUBLIC_API_ORIGIN`, `VITE_API_URL`, and `VITE_CMS_API_URL` to the deployed origins in the hosting provider's environment settings. Mount a persistent disk at `DATA_DIR` so content and uploads survive deployments. Never commit `.env` files or admin credentials.

The first API start copies the existing website configuration into `DATA_DIR/content.json`. Later edits from the admin panel are saved there. Uploaded files and their index are stored under `DATA_DIR/media` and `DATA_DIR/media.json`.

## API

- `GET /health` — service health
- `POST /api/v1/auth/login` — verify the configured email and password and create a session
- `POST /api/v1/auth/logout` — clear the session
- `GET /api/v1/auth/me` — return the signed-in admin
- `GET /api/v1/admin/content` / `PUT /api/v1/admin/content` — read and save website content (session required)
- `GET /api/v1/public/content` — public content read by the website
- `GET /api/v1/media` / `POST /api/v1/media` / `DELETE /api/v1/media/:id` — manage uploaded assets (session required)
- `GET /media/:filename` — serve an uploaded image or video
- `GET /api/v1/dashboard` — dashboard summary
- `GET /api/v1/admins` — configured admin account
- `GET /api/v1/activity-logs` — in-memory login/logout activity
