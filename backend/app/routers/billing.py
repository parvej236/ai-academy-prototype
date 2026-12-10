"""Plans, subscriptions and payments.

Checkout is a demo: the payment is recorded as paid straight away. The real
flow redirects to bKash / Nagad / SSLCommerz and activates the subscription
from the gateway's confirmation webhook, never from the browser.
"""

import secrets
from datetime import timedelta

from fastapi import APIRouter, Query, Request
from sqlalchemy import func, select

from app.core.errors import ApiError
from app.core.security import now
from app.deps import DB, CurrentUser, Perm
from app.models import Payment, Plan, Subscription
from app.schemas import Message, Page, PaymentOut, PlanOut, SubscribeIn, SubscriptionOut, UserOut
from app.services.notify import notify
from app.services.auth import active_subscription, audit
from app.services.users import user_out

router = APIRouter(tags=["billing"])


@router.get("/plans", response_model=list[PlanOut])
async def plans(db: DB) -> list[PlanOut]:
    return [PlanOut.model_validate(p) for p in (await db.scalars(select(Plan).where(Plan.active).order_by(Plan.position))).all()]


@router.get("/me/subscription", response_model=SubscriptionOut | None)
async def my_subscription(user: CurrentUser, db: DB) -> SubscriptionOut | None:
    sub = await active_subscription(db, user.id)
    return SubscriptionOut.model_validate(sub) if sub else None


@router.post("/me/subscription", response_model=UserOut, status_code=201)
async def subscribe(body: SubscribeIn, request: Request, user: CurrentUser, db: DB) -> UserOut:
    plan = await db.get(Plan, body.plan_id)
    if not plan or not plan.active:
        raise ApiError(400, "bad_plan", "That plan isn't available.")
    seats = max(body.seats, plan.min_seats) if plan.id == "firm" else 1
    current = await active_subscription(db, user.id)
    if current and current.plan_id == plan.id and current.status == "active":
        raise ApiError(409, "already_subscribed", f"You're already on {plan.name}.")
    # switching plans ends the old one now (proration comes with the real gateway)
    if current:
        current.status = "expired"
        current.current_period_end = now()
    sub = Subscription(user_id=user.id, plan_id=plan.id, seats=seats, status="active", current_period_end=now() + timedelta(days=30 * plan.months))
    db.add(sub)
    await db.flush()
    amount = plan.price * seats
    db.add(Payment(user_id=user.id, subscription_id=sub.id, amount=amount, method=body.method, status="paid", reference=f"DEMO-{secrets.token_hex(5).upper()}"))
    await audit(db, "billing.subscribed", user, "subscription", sub.id, {"plan": plan.id, "seats": seats, "amount": amount, "method": body.method}, request)
    await notify(db, user, "subscription_started", f"{plan.name} plan started", f"Your {plan.name} plan is active until {sub.current_period_end:%d %b %Y}. Everything it includes is open now.", "/app")
    await db.commit()
    return await user_out(db, user)


@router.post("/me/subscription/cancel", response_model=Message)
async def cancel(request: Request, user: CurrentUser, db: DB) -> Message:
    sub = await active_subscription(db, user.id)
    if not sub or sub.status != "active":
        raise ApiError(400, "no_subscription", "You don't have an active plan.")
    sub.status = "cancelled"
    sub.cancel_at_period_end = True
    await audit(db, "billing.cancelled", user, "subscription", sub.id, request=request)
    await notify(db, user, "subscription_cancelled", "Plan cancelled", f"Your plan won't renew. You keep access until {sub.current_period_end:%d %b %Y}.", "/app/settings")
    await db.commit()
    return Message(message=f"Your plan stays active until {sub.current_period_end:%d %b %Y}.")
