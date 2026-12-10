"""Admin → Subscriptions and billing: figures, payments, subscriptions and
plans. Needs the "billing" permission.

Checkout itself is still the demo described in billing.py; everything an
admin does here (refunds, marking a bank transfer received, giving or
extending a plan, changing prices) is real and logged.
"""

import secrets
import uuid
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_, select

from app.core.errors import ApiError, not_found
from app.core.security import now
from app.deps import DB, Perm
from app.models import Payment, Plan, Subscription, User, UserStatus
from app.schemas import Page, PlanOut
from app.services.auth import active_subscription, audit
from app.services.notify import notify

router = APIRouter(prefix="/admin", tags=["admin: billing"])
Admin = Perm("billing")


# ---------- figures ----------
class MonthAmount(BaseModel):
    month: str  # 2026-12
    amount: int


class PlanCount(BaseModel):
    plan_id: str
    name: str
    active: int


class BillingStats(BaseModel):
    active_subscriptions: int
    revenue_month: int
    revenue_last_month: int
    pending_payments: int
    refunded_month: int
    cancelled_30d: int
    churn_percent: float
    revenue_by_month: list[MonthAmount]
    by_plan: list[PlanCount]


def _month_start(d: datetime, back: int = 0) -> datetime:
    y, m = d.year, d.month - back
    while m <= 0:
        m += 12
        y -= 1
    return d.replace(year=y, month=m, day=1, hour=0, minute=0, second=0, microsecond=0)


def _live():  # noqa: ANN202 - a subscription that still gives access
    return (Subscription.status.in_(("active", "cancelled"))) & (Subscription.current_period_end > now())


@router.get("/billing/stats", response_model=BillingStats)
async def stats(db: DB, _: Admin) -> BillingStats:
    t = now()
    active = await db.scalar(select(func.count()).select_from(Subscription).where(_live())) or 0

    async def paid_between(a: datetime, b: datetime, status: str = "paid") -> int:
        return await db.scalar(select(func.coalesce(func.sum(Payment.amount), 0)).where(Payment.status == status, Payment.created_at >= a, Payment.created_at < b)) or 0

    this_m, last_m = _month_start(t), _month_start(t, 1)
    months = []
    for back in range(5, -1, -1):
        a, b = _month_start(t, back), _month_start(t, back - 1) if back else t + timedelta(seconds=1)
        months.append(MonthAmount(month=a.strftime("%Y-%m"), amount=await paid_between(a, b)))
    cancelled = await db.scalar(select(func.count()).select_from(Subscription).where(Subscription.status == "cancelled", Subscription.updated_at >= t - timedelta(days=30))) or 0
    by_plan = (await db.execute(select(Plan.id, Plan.name, func.count(Subscription.id)).outerjoin(Subscription, (Subscription.plan_id == Plan.id) & _live()).group_by(Plan.id, Plan.name, Plan.position).order_by(Plan.position))).all()
    return BillingStats(
        active_subscriptions=active,
        revenue_month=await paid_between(this_m, t + timedelta(seconds=1)),
        revenue_last_month=await paid_between(last_m, this_m),
        pending_payments=await db.scalar(select(func.count()).select_from(Payment).where(Payment.status == "pending")) or 0,
        refunded_month=await paid_between(this_m, t + timedelta(seconds=1), "refunded"),
        cancelled_30d=cancelled,
        churn_percent=round(100 * cancelled / (active + cancelled), 1) if active + cancelled else 0.0,
        revenue_by_month=months,
        by_plan=[PlanCount(plan_id=i, name=n, active=c) for i, n, c in by_plan],
    )


# ---------- payments ----------
class AdminPaymentOut(BaseModel):
    id: uuid.UUID
    reference: str
    amount: int
    method: str
    status: str
    kind: Literal["subscription", "book", "other"]
    what: str  # plan name or order number
    user_id: uuid.UUID | None
    customer: str
    email: str | None
    created_at: datetime


async def _payment_rows(db: DB, stmt) -> list[AdminPaymentOut]:  # noqa: ANN001
    rows = (await db.execute(stmt)).all()
    out = []
    for p, uname, email, plan_name in rows:
        kind = "subscription" if p.subscription_id else "book" if p.order_id else "other"
        out.append(
            AdminPaymentOut(
                id=p.id, reference=p.reference, amount=p.amount, method=p.method, status=p.status, kind=kind,
                what=plan_name or (f"Order {p.order_id}" if p.order_id else "—"), user_id=p.user_id, customer=uname or "Guest", email=email, created_at=p.created_at,
            )
        )
    return out


def _payments_query(q: str, status: str, method: str, kind: str):  # noqa: ANN202
    stmt = (
        select(Payment, User.name, User.email, Plan.name)
        .outerjoin(User, User.id == Payment.user_id)
        .outerjoin(Subscription, Subscription.id == Payment.subscription_id)
        .outerjoin(Plan, Plan.id == Subscription.plan_id)
    )
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(like), User.email.ilike(like), Payment.reference.ilike(like), Payment.order_id.ilike(like)))
    if status:
        stmt = stmt.where(Payment.status == status)
    if method:
        stmt = stmt.where(Payment.method == method)
    if kind == "subscription":
        stmt = stmt.where(Payment.subscription_id.is_not(None))
    elif kind == "book":
        stmt = stmt.where(Payment.order_id.is_not(None))
    return stmt


@router.get("/payments", response_model=Page[AdminPaymentOut])
async def payments(
    db: DB,
    _: Admin,
    q: str = Query(default="", max_length=100),
    status: Literal["", "pending", "paid", "failed", "refunded"] = "",
    method: str = Query(default="", max_length=40),
    kind: Literal["", "subscription", "book"] = "",
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=200),
) -> Page[AdminPaymentOut]:
    stmt = _payments_query(q, status, method, kind)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = await _payment_rows(db, stmt.order_by(Payment.created_at.desc()).offset((page - 1) * size).limit(size))
    return Page(items=items, total=total, page=page, size=size)


@router.get("/payments/methods", response_model=list[str])
async def payment_methods(db: DB, _: Admin) -> list[str]:
    return list((await db.scalars(select(Payment.method).distinct().order_by(Payment.method))).all())


async def _one(db: DB, pid: uuid.UUID) -> AdminPaymentOut:
    rows = await _payment_rows(db, _payments_query("", "", "", "").where(Payment.id == pid))
    if not rows:
        raise not_found("Payment not found.")
    return rows[0]


class RefundIn(BaseModel):
    reason: str = Field(default="", max_length=300)


@router.post("/payments/{pid}/refund", response_model=AdminPaymentOut)
async def refund(pid: uuid.UUID, body: RefundIn, request: Request, db: DB, admin: Admin) -> AdminPaymentOut:
    p = await db.get(Payment, pid, with_for_update=True)
    if not p:
        raise not_found("Payment not found.")
    if p.status != "paid":
        raise ApiError(400, "not_refundable", "Only paid payments can be refunded.")
    p.status = "refunded"
    ended = False
    if p.subscription_id:
        sub = await db.get(Subscription, p.subscription_id)
        if sub and sub.current_period_end > now():
            # the money goes back, so the access it paid for ends now
            sub.status = "expired"
            sub.current_period_end = now()
            ended = True
    await audit(db, "admin.payment_refunded", admin, "payment", p.id, {"amount": p.amount, "reference": p.reference, "reason": body.reason, "plan_ended": ended}, request)
    user = await db.get(User, p.user_id) if p.user_id else None
    await notify(db, user, "payment_refunded", "Payment refunded", f"We've refunded ৳{p.amount} (ref. {p.reference}) the way you paid." + (" The plan it paid for has ended." if ended else ""), "/app/settings")
    await db.commit()
    return await _one(db, pid)


@router.post("/payments/{pid}/mark-paid", response_model=AdminPaymentOut)
async def mark_paid(pid: uuid.UUID, request: Request, db: DB, admin: Admin) -> AdminPaymentOut:
    p = await db.get(Payment, pid, with_for_update=True)
    if not p:
        raise not_found("Payment not found.")
    if p.status not in ("pending", "failed"):
        raise ApiError(400, "not_pending", "Only pending or failed payments can be marked as received.")
    p.status = "paid"
    await audit(db, "admin.payment_received", admin, "payment", p.id, {"amount": p.amount, "reference": p.reference}, request)
    await db.commit()
    return await _one(db, pid)


# ---------- subscriptions ----------
class AdminSubscriptionOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    customer: str
    email: str
    plan_id: str
    plan_name: str
    status: str  # active | cancelled (runs to the end) | expired
    seats: int
    started_at: datetime
    current_period_end: datetime
    live: bool


def _subs_query(q: str, status: str, plan: str):  # noqa: ANN202
    stmt = select(Subscription, User.name, User.email, Plan.name).join(User, User.id == Subscription.user_id).join(Plan, Plan.id == Subscription.plan_id)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(like), User.email.ilike(like), User.phone.ilike(like)))
    if status == "active":
        stmt = stmt.where(Subscription.status == "active", Subscription.current_period_end > now())
    elif status == "cancelled":
        stmt = stmt.where(Subscription.status == "cancelled", Subscription.current_period_end > now())
    elif status == "expired":
        stmt = stmt.where(or_(Subscription.status == "expired", Subscription.current_period_end <= now()))
    if plan:
        stmt = stmt.where(Subscription.plan_id == plan)
    return stmt


def _sub_out(s: Subscription, name: str, email: str, plan_name: str) -> AdminSubscriptionOut:
    live = s.status in ("active", "cancelled") and s.current_period_end > now()
    return AdminSubscriptionOut(
        id=s.id, user_id=s.user_id, customer=name, email=email, plan_id=s.plan_id, plan_name=plan_name, status=s.status if live else "expired",
        seats=s.seats, started_at=s.started_at, current_period_end=s.current_period_end, live=live,
    )


@router.get("/subscriptions", response_model=Page[AdminSubscriptionOut])
async def subscriptions(
    db: DB,
    _: Admin,
    q: str = Query(default="", max_length=100),
    status: Literal["", "active", "cancelled", "expired"] = "",
    plan: str = Query(default="", max_length=20),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=200),
) -> Page[AdminSubscriptionOut]:
    stmt = _subs_query(q, status, plan)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = (await db.execute(stmt.order_by(Subscription.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    return Page(items=[_sub_out(*r) for r in rows], total=total, page=page, size=size)


class GrantIn(BaseModel):
    email: EmailStr
    plan_id: str
    months: int = Field(ge=1, le=36)
    seats: int = Field(default=1, ge=1, le=500)
    payment: Literal["complimentary", "cash", "bank", "bkash", "nagad", "card"]
    amount: int = Field(default=0, ge=0, le=10_000_000)
    reference: str = Field(default="", max_length=80)
    note: str = Field(default="", max_length=300)


METHOD = {"complimentary": "Complimentary", "cash": "Cash", "bank": "Bank transfer", "bkash": "bKash", "nagad": "Nagad", "card": "Card"}


@router.post("/subscriptions", response_model=AdminSubscriptionOut, status_code=201)
async def grant(body: GrantIn, request: Request, db: DB, admin: Admin) -> AdminSubscriptionOut:
    """Give someone a plan: a payment taken at the office, or complimentary access."""
    user = await db.scalar(select(User).where(func.lower(User.email) == str(body.email).lower(), User.status != UserStatus.deleted))
    if not user:
        raise ApiError(404, "user_not_found", "No account uses this email. They need to sign up first.", fields={"email": "No account uses this email."})
    plan = await db.get(Plan, body.plan_id)
    if not plan:
        raise ApiError(422, "bad_plan", "Pick a plan.", fields={"plan_id": "Pick a plan."})
    if body.payment != "complimentary" and body.amount <= 0:
        raise ApiError(422, "validation_error", "Enter the amount received.", fields={"amount": "Enter the amount received."})
    current = await active_subscription(db, user.id)
    if current:
        current.status = "expired"
        current.current_period_end = now()
    sub = Subscription(user_id=user.id, plan_id=plan.id, seats=body.seats if plan.id == "firm" else 1, status="active", current_period_end=now() + timedelta(days=30 * body.months))
    db.add(sub)
    await db.flush()
    amount = 0 if body.payment == "complimentary" else body.amount
    db.add(Payment(user_id=user.id, subscription_id=sub.id, amount=amount, method=METHOD[body.payment], status="paid", reference=body.reference.strip() or f"ADM-{secrets.token_hex(4).upper()}"))
    await audit(db, "admin.subscription_given", admin, "subscription", sub.id, {"user": str(user.id), "plan": plan.id, "months": body.months, "payment": body.payment, "amount": amount, "note": body.note, "replaced": bool(current)}, request)
    await notify(db, user, "subscription_started", f"{plan.name} plan started", f"Your {plan.name} plan is active until {sub.current_period_end:%d %b %Y}. Everything it includes is open now.", "/app")
    await db.commit()
    return _sub_out(sub, user.name, user.email, plan.name)


class SubActionIn(BaseModel):
    action: Literal["extend", "cancel", "resume", "end_now"]
    days: int = Field(default=30, ge=1, le=1095)


@router.post("/subscriptions/{sid}", response_model=AdminSubscriptionOut)
async def change_subscription(sid: uuid.UUID, body: SubActionIn, request: Request, db: DB, admin: Admin) -> AdminSubscriptionOut:
    s = await db.get(Subscription, sid, with_for_update=True)
    if not s:
        raise not_found("Subscription not found.")
    user = await db.get(User, s.user_id)
    plan = await db.get(Plan, s.plan_id)
    assert user and plan
    live = s.status in ("active", "cancelled") and s.current_period_end > now()
    if body.action == "extend":
        if not live:
            raise ApiError(400, "not_live", "This plan has ended. Give a new plan instead.")
        s.current_period_end = s.current_period_end + timedelta(days=body.days)
    elif body.action == "cancel":
        if s.status != "active" or not live:
            raise ApiError(400, "not_active", "Only an active plan can be cancelled.")
        s.status = "cancelled"
        s.cancel_at_period_end = True
        await notify(db, user, "subscription_cancelled", "Plan cancelled", f"Your plan won't renew. You keep access until {s.current_period_end:%d %b %Y}.", "/app/settings")
    elif body.action == "resume":
        if s.status != "cancelled" or not live:
            raise ApiError(400, "not_cancelled", "Only a cancelled plan that hasn't ended can be resumed.")
        s.status = "active"
        s.cancel_at_period_end = False
    elif body.action == "end_now":
        if not live:
            raise ApiError(400, "not_live", "This plan has already ended.")
        s.status = "expired"
        s.current_period_end = now()
        await notify(db, user, "subscription_cancelled", "Plan ended", "Your plan was ended by the academy. Contact us if you think this is a mistake.", "/app/settings")
    await audit(db, f"admin.subscription_{body.action}", admin, "subscription", s.id, {"user": str(user.id), "days": body.days if body.action == "extend" else None}, request)
    await db.commit()
    return _sub_out(s, user.name, user.email, plan.name)


# ---------- plans ----------
class AdminPlanOut(PlanOut):
    active: bool
    position: int
    subscribers: int = 0


class PlanIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    price: int = Field(ge=0, le=10_000_000)
    for_who: str = Field(default="", max_length=200)
    features: list[str] = Field(default=[], max_length=20)
    min_seats: int = Field(default=1, ge=1, le=500)
    active: bool = True


async def _plans(db: DB) -> list[AdminPlanOut]:
    rows = (await db.execute(select(Plan, func.count(Subscription.id)).outerjoin(Subscription, (Subscription.plan_id == Plan.id) & _live()).group_by(Plan.id).order_by(Plan.position))).all()
    return [AdminPlanOut.model_validate(p).model_copy(update={"subscribers": n}) for p, n in rows]


@router.get("/plans", response_model=list[AdminPlanOut])
async def admin_plans(db: DB, _: Admin) -> list[AdminPlanOut]:
    return await _plans(db)


@router.put("/plans/{plan_id}", response_model=list[AdminPlanOut])
async def update_plan(plan_id: str, body: PlanIn, request: Request, db: DB, admin: Admin) -> list[AdminPlanOut]:
    p = await db.get(Plan, plan_id)
    if not p:
        raise not_found("Plan not found.")
    before = {"name": p.name, "price": p.price, "active": p.active}
    if not body.active and p.active:
        others = await db.scalar(select(func.count()).select_from(Plan).where(Plan.active, Plan.id != p.id)) or 0
        if not others:
            raise ApiError(400, "last_plan", "At least one plan has to stay on sale.")
    p.name = body.name.strip()
    p.price = body.price
    p.for_who = body.for_who.strip()
    p.features = [f.strip()[:200] for f in body.features if f.strip()]
    p.min_seats = body.min_seats
    p.active = body.active
    await audit(db, "admin.plan_updated", admin, "plan", p.id, {"before": before, "after": {"name": p.name, "price": p.price, "active": p.active}}, request)
    await db.commit()
    return await _plans(db)

