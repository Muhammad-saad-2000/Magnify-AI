from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os

from app.api.templates import router as templates_router
from app.api.settings import router as settings_router
from app.api.content import router as content_router
from app.api.auth import router as auth_router

app = FastAPI(title="Magnify AI")

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure uploads directory exists
os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

app.include_router(auth_router)
app.include_router(templates_router)
app.include_router(settings_router)
app.include_router(content_router)

@app.get("/health")
def health_check():
    return {"status": "ok"}
