# Mirai admin backend

This repository contains the Mirai admin panel and its API. Admin sign-in uses an email and password with an HTTP-only session cookie. The content and media modules are still source-controlled placeholders; they do not save website edits.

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
| `ADMIN_ORIGIN` | Exact origin serving the admin panel. Use `http://localhost:4174` locally. |

Generate a session secret in PowerShell with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The panel's `VITE_API_URL` should point to the API origin. The example uses `http://localhost:8787` for local development. For hosting, set both `ADMIN_ORIGIN` and `VITE_API_URL` to the deployed origins in the hosting provider's environment settings. Never commit `.env` files or admin credentials.

## API

- `GET /health` — service health
- `POST /api/v1/auth/login` — verify the configured email and password and create a session
- `POST /api/v1/auth/logout` — clear the session
- `GET /api/v1/auth/me` — return the signed-in admin
- `GET /api/v1/dashboard` — dashboard summary
- `GET /api/v1/admins` — configured admin account
- `GET /api/v1/activity-logs` — in-memory login/logout activity
