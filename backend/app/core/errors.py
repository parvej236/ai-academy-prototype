"""API errors with a stable machine-readable code and a human message."""

from fastapi import HTTPException


class ApiError(HTTPException):
    def __init__(self, status: int, code: str, message: str, **extra: object) -> None:
        super().__init__(status_code=status, detail={"code": code, "message": message, **extra})


def not_found(what: str = "Not found") -> ApiError:
    return ApiError(404, "not_found", what)


def forbidden(message: str = "You don't have access to this.") -> ApiError:
    return ApiError(403, "forbidden", message)
