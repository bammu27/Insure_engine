# backend/app/scheduler/jobs.py
"""Scheduler jobs for reminders (premium due, claim status changes).
"""

from apscheduler.schedulers.asyncio import AsyncIOScheduler

scheduler = AsyncIOScheduler()


async def check_due_premiums():
    """Background job checking for policies with upcoming due dates."""
    pass


async def check_claim_updates():
    """Background job checking for claim status changes."""
    pass


def start_scheduler():
    """Start background scheduler if not already running."""
    if not scheduler.running:
        scheduler.add_job(check_due_premiums, "interval", hours=24, id="due_premiums")
        scheduler.add_job(check_claim_updates, "interval", hours=6, id="claim_updates")
        scheduler.start()

