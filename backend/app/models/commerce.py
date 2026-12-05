"""Plans, subscriptions and payments; the book stall and its orders."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, Timestamps


class Plan(Base):
    __tablename__ = "plans"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)  # monthly | professional | firm
    name: Mapped[str] = mapped_column(String(60))
    price: Mapped[int] = mapped_column(Integer)  # BDT, per period (per seat for firm)
    period: Mapped[str] = mapped_column(String(30))
    months: Mapped[int] = mapped_column(Integer)
    for_who: Mapped[str] = mapped_column(String(200), default="")
    features: Mapped[list[str]] = mapped_column(JSONB, default=list)
    min_seats: Mapped[int] = mapped_column(Integer, default=1)
    active: Mapped[bool] = mapped_column(default=True)
    position: Mapped[int] = mapped_column(Integer, default=0)


class Subscription(Timestamps, Base):
    __tablename__ = "subscriptions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    plan_id: Mapped[str] = mapped_column(ForeignKey("plans.id"))
    status: Mapped[str] = mapped_column(String(20), default="active", index=True)  # active | cancelled | expired
    seats: Mapped[int] = mapped_column(Integer, default=1)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    current_period_end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(default=False)

    plan: Mapped[Plan] = relationship()


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    subscription_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("subscriptions.id", ondelete="SET NULL"))
    order_id: Mapped[str | None] = mapped_column(ForeignKey("book_orders.id", ondelete="SET NULL"))
    amount: Mapped[int] = mapped_column(Integer)
    method: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(20), default="paid")  # pending | paid | failed | refunded
    reference: Mapped[str] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Book(Timestamps, Base):
    __tablename__ = "books"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)  # slug, also in the QR code
    sku: Mapped[str] = mapped_column(String(20), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    title_bn: Mapped[str] = mapped_column(String(200))
    author: Mapped[str] = mapped_column(String(120))
    department_id: Mapped[str] = mapped_column(ForeignKey("departments.id"), index=True)
    category: Mapped[str] = mapped_column(String(80))
    format: Mapped[str] = mapped_column(String(30))
    language: Mapped[str] = mapped_column(String(20))
    edition: Mapped[str] = mapped_column(String(40))
    year: Mapped[int] = mapped_column(Integer)
    pages: Mapped[int] = mapped_column(Integer)
    isbn: Mapped[str] = mapped_column(String(20))
    publisher: Mapped[str] = mapped_column(String(80))
    price: Mapped[int] = mapped_column(Integer)
    mrp: Mapped[int] = mapped_column(Integer)
    stock: Mapped[int] = mapped_column(Integer, default=0)
    shelf: Mapped[str] = mapped_column(String(60), default="")
    hue: Mapped[int] = mapped_column(Integer, default=200)
    rating: Mapped[float] = mapped_column(default=0)
    sold: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)  # draft | published
    featured: Mapped[bool] = mapped_column(default=False)
    summary: Mapped[str] = mapped_column(Text, default="")
    contents: Mapped[list[str]] = mapped_column(JSONB, default=list)
    course_slug: Mapped[str | None] = mapped_column(String(80))

    @property
    def is_digital(self) -> bool:
        return self.format == "eBook (PDF)"


class BookOrder(Timestamps, Base):
    __tablename__ = "book_orders"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)  # BK-XXXXXXXX, random so it can't be guessed
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    customer: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(20))
    delivery: Mapped[str] = mapped_column(String(20))  # pickup | courier
    address: Mapped[str | None] = mapped_column(String(300))
    payment: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    subtotal: Mapped[int] = mapped_column(Integer)
    delivery_fee: Mapped[int] = mapped_column(Integer, default=0)
    total: Mapped[int] = mapped_column(Integer)

    items: Mapped[list["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "book_order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("book_orders.id", ondelete="CASCADE"), index=True)
    book_id: Mapped[str] = mapped_column(ForeignKey("books.id"))
    title: Mapped[str] = mapped_column(String(200))  # as it was when ordered
    qty: Mapped[int] = mapped_column(Integer)
    price: Mapped[int] = mapped_column(Integer)

    order: Mapped[BookOrder] = relationship(back_populates="items")
