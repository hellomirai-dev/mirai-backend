# Mirai admin backend

This repository contains the Mirai admin panel and its API. Admin sign-in sends and verifies one-time codes through MSG91. The content and media modules are still source-controlled placeholders; they do not save website edits.

## Requirements

- Node.js 22.9 or newer
- An MSG91 account with an approved OTP template for India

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
| `ADMIN_PHONES` | Comma-separated admin phone numbers in E.164 format, such as `+15555550100`. |
| `MSG91_AUTH_KEY` | Auth Key from MSG91. Keep it private. |
| `MSG91_OTP_TEMPLATE_ID` | OTP template ID from MSG91. The approved template must include `##OTP##`. |
| `SESSION_SECRET` | A unique random value with at least 32 characters. |
| `ADMIN_ORIGIN` | Exact origin serving the admin panel. Use `http://localhost:4174` locally. |

Generate a session secret in PowerShell with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The panel's `VITE_API_URL` should point to the API origin. The example uses `http://localhost:8787` for local development. For hosting, set both `ADMIN_ORIGIN` and `VITE_API_URL` to the deployed origins in the hosting provider's environment settings. Never commit `.env` files, MSG91 credentials, or real admin phone numbers.

## API

- `GET /health` — service health
- `POST /api/v1/auth/request-otp` — send a code to an allowlisted number
- `POST /api/v1/auth/verify-otp` — verify a code and create a session
- `POST /api/v1/auth/logout` — clear the session
- `GET /api/v1/auth/me` — return the signed-in admin
- `GET /api/v1/dashboard` — dashboard summary
- `GET /api/v1/admins` — configured admin numbers
- `GET /api/v1/activity-logs` — in-memory login/logout activity
