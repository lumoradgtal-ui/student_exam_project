from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import admin, auth, ceo, homework, media, student, syllabus

settings = get_settings()

app = FastAPI(
    title="AI-Powered Examination Generator",
    description="Standalone AI-powered online examination application",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(student.router)
app.include_router(syllabus.router)
app.include_router(media.router)
app.include_router(homework.router)
app.include_router(ceo.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok"}
