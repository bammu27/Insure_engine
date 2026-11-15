# backend/app/main.py
"""FastAPI entry point for the Insurance Assistant.

Runs the API, includes all routers, and starts the APScheduler jobs.
The application is deliberately minimal – it only wires the modules that
have been scaffolded so far.  Business logic will be added later.
"""

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.api.routers import auth, users, products, policies, claims, payments, chat, recommendations, notifications, admin, voice
from app.scheduler.jobs import start_scheduler

app = FastAPI(title="Insurance Assistant", version="0.1.0")

# CORS – allow localhost dev front‑end
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # adjust in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(users.router, prefix="/users", tags=["users"])
app.include_router(products.router, prefix="/products", tags=["products"])
app.include_router(policies.router, prefix="/policies", tags=["policies"])
app.include_router(claims.router, prefix="/claims", tags=["claims"])
app.include_router(payments.router, prefix="/payments", tags=["payments"])
app.include_router(chat.router, prefix="/chat", tags=["chat"])
app.include_router(recommendations.router, prefix="/recommendations", tags=["recommendations"])
app.include_router(notifications.router, prefix="/notifications", tags=["notifications"])
app.include_router(admin.router, prefix="/admin", tags=["admin"])
app.include_router(voice.router, prefix="/voice", tags=["voice"])  # real‑time voice endpoint

# Startup / shutdown events
@app.on_event("startup")
async def on_startup():
    start_scheduler()

@app.on_event("shutdown")
async def on_shutdown():
    # APScheduler shutdown handled internally
    pass

if __name__ == "__main__":
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=True)

