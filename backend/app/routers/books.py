"""The book stall: catalogue (public), orders (guests welcome), and stock,
titles and order handling for admins. Books never need a plan."""

import re
import secrets
import string
from typing import Literal

from fastapi import APIRouter, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError, not_found
from app.deps import DB, CurrentUser, OptionalUser, Perm
from app.models import Book, BookOrder, Department, OrderItem, Payment, User
from app.schemas import BookOut, BookPatchIn, BookWriteIn, Message, OrderIn, OrderOut, OrderStatusIn, Page
from app.services.notify import notify
from app.services.auth import audit

AdminUser = Perm("books")
router = APIRouter(tags=["books"])
COURIER_FEE = 100
_ALPHABET = string.ascii_uppercase + string.digits


def _order_id() -> str:
    # random, so an order can't be found by guessing the next number
    return "BK-" + "".join(secrets.choice(_ALPHABET) for _ in range(8))


@router.get("/books", response_model=list[BookOut])
async def books(
    db: DB,
    department: str | None = None,
    format: str | None = None,
    q: str | None = Query(default=None, max_length=100),
    sort: Literal["picks", "best", "newest", "price_asc", "price_desc"] = "picks",
) -> list[BookOut]:
    stmt = select(Book).where(Book.status == "published")
    if department:
        stmt = stmt.where(Book.department_id == department)
    if format:
        stmt = stmt.where(Book.format == format)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Book.title).like(like), Book.title_bn.like(f"%{q}%"), func.lower(Book.author).like(like), Book.isbn.like(like), func.lower(Book.sku).like(like)))
    order = {
        "picks": (Book.featured.desc(), Book.sold.desc()),
        "best": (Book.sold.desc(),),
        "newest": (Book.year.desc(),),
        "price_asc": (Book.price.asc(),),
        "price_desc": (Book.price.desc(),),
    }[sort]
    return [BookOut.model_validate(b) for b in (await db.scalars(stmt.order_by(*order))).all()]


@router.get("/books/lookup/{code}", response_model=BookOut)
async def lookup(code: str, db: DB) -> BookOut:
    """For the stall scanner: find a book by SKU or ISBN."""
    c = code.strip()
    b = await db.scalar(select(Book).where(Book.status == "published", or_(func.upper(Book.sku) == c.upper(), func.replace(Book.isbn, "-", "") == c.replace("-", ""))))
    if not b:
        raise not_found("No book with that code.")
    return BookOut.model_validate(b)


@router.get("/books/{book_id}", response_model=BookOut)
async def book(book_id: str, db: DB) -> BookOut:
    b = await db.get(Book, book_id)
    if not b or b.status != "published":
        raise not_found("Book not found.")
    return BookOut.model_validate(b)


# ---------- orders ----------
async def _order(db: DB, order_id: str) -> BookOrder:
    o = await db.scalar(select(BookOrder).where(BookOrder.id == order_id).options(selectinload(BookOrder.items)))
    if not o:
        raise not_found("Order not found.")
    return o


@router.post("/orders", response_model=OrderOut, status_code=201)
async def place_order(body: OrderIn, request: Request, db: DB, user: OptionalUser) -> OrderOut:
    ids = [i.book_id for i in body.items]
    if len(set(ids)) != len(ids):
        raise ApiError(422, "duplicate_items", "Each book should appear once, with a quantity.")
    # lock the rows so two buyers can't take the last copy
    rows = {b.id: b for b in (await db.scalars(select(Book).where(Book.id.in_(ids)).with_for_update())).all()}
    for item in body.items:
        b = rows.get(item.book_id)
        if not b or b.status != "published":
            raise ApiError(400, "unavailable", "One of the books is no longer on sale.", book_id=item.book_id)
    all_digital = all(rows[i.book_id].is_digital for i in body.items)

    # delivery and payment rules first, so the customer hears about what they can fix
    delivery = "pickup" if all_digital else body.delivery
    if delivery == "courier" and (not body.address or len(body.address.strip()) < 8):
        raise ApiError(422, "address_required", "Add the delivery address.")
    if body.payment == "Cash at the stall" and (delivery == "courier" or all_digital):
        raise ApiError(422, "bad_payment", "Cash is only for orders collected at the stall.")
    fee = COURIER_FEE if delivery == "courier" else 0

    lines: list[OrderItem] = []
    subtotal = 0
    for item in body.items:
        b = rows[item.book_id]
        if not b.is_digital:
            if b.stock < item.qty:
                raise ApiError(409, "out_of_stock", f"Only {b.stock} left of “{b.title}”.", book_id=b.id, stock=b.stock)
            b.stock -= item.qty
        b.sold += item.qty
        subtotal += b.price * item.qty
        lines.append(OrderItem(book_id=b.id, title=b.title, qty=item.qty, price=b.price))

    order = BookOrder(
        id=_order_id(),
        user_id=user.id if user else None,
        customer=" ".join(body.customer.split()),
        phone=body.phone,
        delivery=delivery,
        address=body.address.strip() if delivery == "courier" and body.address else None,
        payment=body.payment,
        status="pending" if body.payment == "Cash at the stall" else "paid",
        subtotal=subtotal,
        delivery_fee=fee,
        total=subtotal + fee,
        items=lines,
    )
    db.add(order)
    await db.flush()
    if order.status == "paid":
        db.add(Payment(user_id=order.user_id, order_id=order.id, amount=order.total, method=body.payment, status="paid", reference=f"DEMO-{secrets.token_hex(5).upper()}"))
    await audit(db, "books.order_placed", user, "order", order.id, {"total": order.total}, request)
    what = "Collect it at the stall" if order.delivery == "pickup" else "We'll send it by courier"
    await notify(db, user, "order_placed", f"Order {order.id} placed", f"Thank you. Total ৳{order.total}. {what}; we'll tell you when it moves.", f"/books/order/{order.id}")
    await db.commit()
    return OrderOut.model_validate(await _order(db, order.id))


@router.get("/orders/{order_id}", response_model=OrderOut)
async def get_order(order_id: str, db: DB) -> OrderOut:
    """Open by order code, as on the pickup QR. Codes are random and long enough not to be guessed."""
    return OrderOut.model_validate(await _order(db, order_id))


@router.get("/me/orders", response_model=list[OrderOut])
async def my_orders(user: CurrentUser, db: DB) -> list[OrderOut]:
    rows = (await db.scalars(select(BookOrder).where(BookOrder.user_id == user.id).options(selectinload(BookOrder.items)).order_by(BookOrder.created_at.desc()))).all()
    return [OrderOut.model_validate(o) for o in rows]


# ---------- admin ----------
@router.get("/admin/books", response_model=list[BookOut])
async def admin_books(db: DB, _: AdminUser) -> list[BookOut]:
    return [BookOut.model_validate(b) for b in (await db.scalars(select(Book).order_by(Book.sku))).all()]


@router.post("/admin/books", response_model=BookOut, status_code=201)
async def create_book(body: BookWriteIn, request: Request, db: DB, admin: AdminUser) -> BookOut:
    if not await db.get(Department, body.department_id):
        raise ApiError(422, "bad_department", "Pick one of the four departments.")
    if await db.scalar(select(Book.id).where(func.upper(Book.sku) == body.sku.upper())):
        raise ApiError(409, "sku_taken", "Another book already uses this SKU.")
    base = re.sub(r"(^-|-$)", "", re.sub(r"[^a-z0-9]+", "-", body.title.lower()))[:80] or "book"
    book_id, n = base, 2
    while await db.get(Book, book_id):
        book_id, n = f"{base}-{n}", n + 1
    data = body.model_dump()
    data["title_bn"] = data["title_bn"] or data["title"]
    data["mrp"] = max(data["mrp"], data["price"])
    b = Book(id=book_id, **data)
    if b.is_digital:
        b.stock, b.shelf = 0, "Digital"
    db.add(b)
    await audit(db, "admin.book_created", admin, "book", book_id, request=request)
    await db.commit()
    return BookOut.model_validate(b)


@router.patch("/admin/books/{book_id}", response_model=BookOut)
async def patch_book(book_id: str, body: BookPatchIn, request: Request, db: DB, admin: AdminUser) -> BookOut:
    b = await db.get(Book, book_id)
    if not b:
        raise not_found("Book not found.")
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(b, k, v)
    b.mrp = max(b.mrp, b.price)
    await audit(db, "admin.book_updated", admin, "book", book_id, {"changes": changes}, request)
    await db.commit()
    return BookOut.model_validate(b)


@router.delete("/admin/books/{book_id}", response_model=Message)
async def delete_book(book_id: str, request: Request, db: DB, admin: AdminUser) -> Message:
    b = await db.get(Book, book_id)
    if not b:
        raise not_found("Book not found.")
    ordered = await db.scalar(select(func.count()).select_from(OrderItem).where(OrderItem.book_id == book_id))
    if ordered:
        # keep it for order history; just take it off sale
        b.status = "draft"
        msg = "This book has orders, so it was taken off sale instead of deleted."
    else:
        await db.delete(b)
        msg = "Book deleted."
    await audit(db, "admin.book_deleted", admin, "book", book_id, request=request)
    await db.commit()
    return Message(message=msg)


@router.get("/admin/orders", response_model=Page[OrderOut])
async def admin_orders(
    db: DB,
    _: AdminUser,
    status: str | None = None,
    open_only: bool = False,
    page: int = Query(default=1, ge=1),
    size: int = Query(default=50, ge=1, le=200),
) -> Page[OrderOut]:
    stmt = select(BookOrder)
    if status:
        stmt = stmt.where(BookOrder.status == status)
    if open_only:
        stmt = stmt.where(BookOrder.status.not_in(("completed", "cancelled")))
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = (await db.scalars(stmt.options(selectinload(BookOrder.items)).order_by(BookOrder.created_at.desc()).offset((page - 1) * size).limit(size))).all()
    return Page(items=[OrderOut.model_validate(o) for o in rows], total=total, page=page, size=size)


@router.patch("/admin/orders/{order_id}", response_model=OrderOut)
async def order_status(order_id: str, body: OrderStatusIn, request: Request, db: DB, admin: AdminUser) -> OrderOut:
    o = await _order(db, order_id)
    before = o.status
    if before == body.status:
        return OrderOut.model_validate(o)
    # cancelling puts printed copies back on the shelf
    if body.status == "cancelled" and before != "cancelled":
        books = {b.id: b for b in (await db.scalars(select(Book).where(Book.id.in_([i.book_id for i in o.items])).with_for_update())).all()}
        for i in o.items:
            b = books.get(i.book_id)
            if b and not b.is_digital:
                b.stock += i.qty
            if b:
                b.sold = max(0, b.sold - i.qty)
    o.status = body.status
    await audit(db, "admin.order_status", admin, "order", o.id, {"from": before, "to": body.status}, request)
    if o.user_id:
        words = {"paid": "is paid", "ready": "is ready to collect", "shipped": "is on its way", "completed": "is complete", "cancelled": "was cancelled", "pending": "is waiting for payment"}
        await notify(db, await db.get(User, o.user_id), "order_status", f"Order {o.id} {words.get(body.status, 'was updated')}", f"Your book order {o.id} {words.get(body.status, 'was updated')}.", f"/books/order/{o.id}")
    await db.commit()
    return OrderOut.model_validate(await _order(db, order_id))
