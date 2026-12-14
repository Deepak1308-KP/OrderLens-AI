# OrderLens AI — Intelligent Handwritten Order Processing Platform

OrderLens AI converts handwritten retail and grocery shop orders into structured digital orders using **Gemini Vision AI**, **OpenCV/Pillow handwriting preprocessing**, **fuzzy & abbreviation-aware product matching**, **human-in-the-loop verification**, **MySQL persistence**, and **real-time WebSocket updates** powered by **Django, Django REST Framework, and Django Channels**.

---

## Project Structure

```text
orderlens-ai/
├── frontend/                  # React + Vite + Tailwind CSS + Framer Motion + Recharts
│   └── vercel.json            # Vercel SPA rewrite configuration
├── backend/                   # Django 5 + DRF + SimpleJWT + Channels + MySQL
│   ├── manage.py
│   ├── pytest.ini
│   ├── orderlens/             # Django project settings, ASGI/WSGI, URLs, exception handler
│   ├── accounts/              # Custom User model, EmailVerification OTP, Auth APIs
│   ├── catalogue/             # Product & ProductVariant models, CRUD API, seed_products command
│   ├── orders/                # AI processing, Matching engine, Orders, Dashboard, Channels WebSockets
│   └── tests/                 # Pytest + pytest-django unit & integration suite
├── uploads/                   # Stored uploaded & enhanced order images
├── sample_orders/             # 8 generated handwritten sample order PNGs
├── .env.example
└── render.yaml                # Render backend deployment blueprint (Daphne ASGI)
```

---

## Local Setup

### 1. Configure Environment Variables

Copy `.env.example` to `.env` in `orderlens-ai/` and set your MySQL credentials, `GEMINI_API_KEY`, and Brevo SMTP credentials:

```bash
cp .env.example .env
```

Key settings:
- `DATABASE_URL=mysql+pymysql://root:YOUR_PASSWORD@localhost:3306/orderlens_ai`
- `GEMINI_API_KEY=...` (from Google AI Studio)
- `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_USER`, `SMTP_PASSWORD` (or leave `SMTP_CONSOLE_FALLBACK=true` in development to view OTP codes in server logs)

### 2. Create the MySQL Database & Run Migrations

Create the database in MySQL:

```sql
CREATE DATABASE IF NOT EXISTS orderlens_ai CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Run Django migrations, seed 64 Indian retail products, and generate the 8 handwritten sample orders:

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_products
.\.venv\Scripts\python.exe manage.py generate_sample_orders
```

### 3. Run the Backend API (ASGI + WebSockets)

```powershell
cd backend
.\.venv\Scripts\daphne.exe -b 0.0.0.0 -p 8000 orderlens.asgi:application
```

Interactive OpenAPI docs are available at `http://localhost:8000/api/docs/`.

### 4. Run the Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Running Tests

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

---

## API Endpoints Overview

- **Auth**: `POST /api/auth/register`, `POST /api/auth/verify-email`, `POST /api/auth/resend-otp`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET/PUT /api/auth/me`
- **Products**: `GET/POST /api/products`, `GET/PUT/DELETE /api/products/{id}`
- **AI Processing**: `GET /api/ai/samples`, `POST /api/ai/process-order`, `GET /api/ai/jobs/{id}`
- **Orders**: `GET/POST /api/orders`, `GET/PUT/DELETE /api/orders/{id}`, `PATCH /api/orders/{id}/status`
- **Dashboard & Notifications**: `GET /api/dashboard/stats`, `GET /api/dashboard/recent-orders`, `GET /api/dashboard/notifications`, `WebSocket /ws/notifications?token=<jwt>`

---

## Deployment

### Backend (Render)
1. Push the repository to GitHub and connect it to Render using `render.yaml` (runs `daphne orderlens.asgi:application` for HTTP + WebSockets).
2. Set `DATABASE_URL` to your managed MySQL connection string (`mysql+pymysql://user:pass@host:3306/orderlens_ai`).
3. Add `GEMINI_API_KEY`, `CORS_ORIGINS` (your Vercel URL), `FRONTEND_URL`, and Brevo SMTP variables.

### Frontend (Vercel)
1. Import `frontend/` in Vercel (`npm run build`, output directory `dist`).
2. Set `VITE_API_BASE_URL` and `VITE_WS_BASE_URL` to your Render backend URL.
3. `frontend/vercel.json` handles client-side React Router rewrites automatically.
