# AI-Powered Examination Generator

A standalone AI-powered online examination application for converting question papers (PDF, PNG, JPG, JPEG) into structured digital examinations.

## Features

- **Admin Panel (`/admin`)**:
  - Role-based administrator authentication
  - Upload question papers (PDF, PNG, JPG, JPEG)
  - Automatic text extraction via **PyMuPDF** (digital PDFs) and **RapidOCR / PaddleOCR ONNX** (scanned PDFs and images)
  - Structured question extraction via LLM (**Gemini** or **OpenAI / OpenAI-compatible**) with Pydantic JSON validation
  - Supports **MCQ**, **Fill in the Blanks**, **Match the Following**, **True/False**, **Short Answer**, and **Long Answer**
  - Answer key mapping with confidence indicators (`high`, `medium`, `low`, `missing`, `manual`)
  - Editable question review, manual question creation, approve-then-publish workflow
  - Student submission retrieval and detailed answer review
- **Student Portal (`/`)**:
  - Role-based student authentication with unique Student IDs (`STU-001`, etc.)
  - View published examinations only
  - Distraction-free one-question-at-a-time examination interface with progress indicator and auto-saved navigation
  - Duplicate submission prevention and post-submission answer locking

## Prerequisites

- Python 3.11+
- Node.js 20+
- PostgreSQL 15+ (or SQLite for quick local evaluation)
- A Gemini API key (`GEMINI_API_KEY`) or OpenAI API key (`OPENAI_API_KEY`)

## 1. Environment Configuration

Copy `.env.example` to `.env` in the project root and configure your database and AI credentials:

```bash
cp .env.example .env
```

Update `.env`:
- `DATABASE_URL`: PostgreSQL connection string (e.g. `postgresql://postgres:yourpassword@localhost:5433/exam_db`)
- `SECRET_KEY`: Strong random string for JWT signing
- `LLM_PROVIDER`: `gemini` or `openai`
- `GEMINI_API_KEY` (or `OPENAI_API_KEY`): Your LLM API key

## 2. Database Initialization & Migrations

Create the PostgreSQL database (e.g. `exam_db`), then run Alembic migrations and seed sample accounts:

```bash
cd backend
# Create and activate virtual environment
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt

# Run database migrations
alembic upgrade head

# Seed sample Admin & Student accounts
python init_db.py
```

### Sample Accounts (seeded by `init_db.py`)
- **Admin**: `admin@exam.edu` / `admin123` (`ADM-001`)
- **Student 1**: `student1@exam.edu` or `STU-001` / `student123`
- **Student 2**: `student2@exam.edu` or `STU-002` / `student123`

## 3. Running the Application Locally

### Start the Backend (FastAPI)
```bash
cd backend
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```
API docs available at `http://localhost:8000/docs`.

### Start the Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open:
- Student Portal: `http://localhost:5173/`
- Admin Panel: `http://localhost:5173/admin`

## 4. Running Tests

```bash
cd backend
.\.venv\Scripts\pytest -v
```
