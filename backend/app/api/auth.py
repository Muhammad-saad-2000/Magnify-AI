from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.auth import create_access_token, get_current_user, hash_password, normalize_email, verify_password
from app.database import get_db
from app.models.all import User
from app.schemas.auth import AuthRequest, AuthResponse, UserResponse

router = APIRouter(prefix="/api/auth", tags=["Auth"])


def auth_response(user: User) -> AuthResponse:
    return AuthResponse(access_token=create_access_token(user), user=UserResponse(id=user.id, email=user.email))


@router.post("/register", response_model=AuthResponse)
async def register(req: AuthRequest, db: AsyncSession = Depends(get_db)):
    email = normalize_email(req.email)
    result = await db.execute(select(User).where(User.email == email))
    if result.scalars().first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    user = User(email=email, password_hash=hash_password(req.password))
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return auth_response(user)


@router.post("/login", response_model=AuthResponse)
async def login(req: AuthRequest, db: AsyncSession = Depends(get_db)):
    email = normalize_email(req.email)
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalars().first()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    return auth_response(user)


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    return current_user
