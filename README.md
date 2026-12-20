# GramaSevai

**GramaSevai** is a mobile-first Progressive Web App (PWA) and REST API platform built for village-level digital governance and civic issue tracking, piloted for **Thiruchitrambalam Village Panchayat, Villupuram District, Tamil Nadu**.

---

## Key Features

- **Multi-Organization Architecture:** Designed around village/panchayat organizations (`organizations`) so the platform scales beyond a single village.
- **Resident & Staff Workflows:**
  - Phone-number + password JWT authentication (`resident`, `staff`, `admin` roles).
  - Residents can register, submit complaints with department selection, ward/landmark details, and photo evidence (up to 5 JPEG/PNG/WebP images, max 5 MB each).
  - Transparent complaint lifecycle tracking (`submitted` → `verified` → `assigned` → `in_progress` → `completed`) with an immutable `complaint_status_history` audit trail.
  - Field staff can update complaint status and upload ongoing-work or post-completion photos linked to status updates.
- **Panchayat Admin Dashboard (`/admin`):**
  - Aggregated complaint metrics by status and department.
  - Triage queue for unverified/unassigned issues and staff assignment (`POST /api/v1/complaints/{id}/assign`).
  - Staff/admin account creation (`POST /api/v1/users`).
  - Admin-assisted password resets (generate 6-digit one-time reset code or set temporary password) alongside an OTP-ready self-service `/forgot-password` flow.
- **PWA Support:** Standalone Web App Manifest (`/manifest.webmanifest`), app icons, and production service worker registration.

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend:** FastAPI, SQLAlchemy 2.0, Alembic, Pydantic Settings, PyJWT, Argon2id (`pwdlib`)
- **Database:** PostgreSQL (`18.x`) with `psycopg`

---

## Project Structure

```text
Gramasevai/
├── backend/
│   ├── alembic/                 # Database migrations
│   ├── app/
│   │   ├── api/v1/              # Auth, organizations, complaints, and users routes
│   │   ├── core/                # Settings (.env) and JWT/password/reset security
│   │   ├── db/                  # SQLAlchemy Base, session, and pilot seed script
│   │   ├── models/              # Organization, Department, User, Complaint, Attachments, Reset Tokens
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   ├── services/            # Upload validation and password-reset helpers
│   │   └── main.py              # FastAPI app, CORS, /uploads static mount, health routes
│   ├── tests/                   # Pytest API integration tests
│   ├── .env.example
│   └── main.py                  # Re-exports app from app.main
├── frontend/
│   ├── public/                  # PWA icons and service worker (sw.js)
│   ├── src/
│   │   ├── app/                 # App Router pages (/, /login, /register, /forgot-password, /complaints, /admin)
│   │   ├── components/          # AuthProvider, AppShell, StatusBadge, PwaRegister
│   │   └── lib/                 # Typed API client and TypeScript interfaces
│   └── .env.example
└── docs/
```

---

## Local Setup

### Prerequisites

- Python `3.12+`
- Node.js `20+` and `npm`
- PostgreSQL running locally on port `5432` with a database named `gramasevai`

### 1. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1

pip install fastapi uvicorn sqlalchemy alembic "psycopg[binary]" pydantic-settings python-dotenv pyjwt "pwdlib[argon2]" python-multipart httpx pytest
```

Create `backend/.env` from `backend/.env.example`:

```env
DATABASE_URL=postgresql+psycopg://postgres:your_password@localhost:5432/gramasevai
SECRET_KEY=change-this-to-a-secure-random-string
ACCESS_TOKEN_EXPIRE_MINUTES=1440
```

Apply database migrations and seed the Thiruchitrambalam pilot data:

```powershell
python -m alembic upgrade head
python -m app.db.seed
```

Start the FastAPI server (`http://localhost:8000`):

```powershell
python -m uvicorn app.main:app --reload
```

Interactive API documentation is available at `http://localhost:8000/docs`.

### 2. Frontend Setup

```powershell
cd frontend
npm install
```

Create `frontend/.env.local` from `frontend/.env.example`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

Start the Next.js development server (`http://localhost:3000`):

```powershell
npm run dev
```

---

## Seeded Pilot Accounts (Local Development)

Running `python -m app.db.seed` creates `Thiruchitrambalam Village Panchayat`, 6 default departments (`Water Supply`, `Streetlights`, `Sanitation & Waste`, `Roads & Drainage`, `Public Health`, `General Administration`), and the following development accounts:

| Role     | Mobile Number | Default Password |
| -------- | ------------- | ---------------- |
| Admin    | `9000000001`  | `admin123`       |
| Staff    | `9000000002`  | `staff123`       |
| Resident | `9000000003`  | `resident123`    |

---

## Verification

### Backend Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Lint & Build

```powershell
cd frontend
npm run lint
npm run build
```
