from pydantic import BaseModel, ConfigDict, Field
from uuid import UUID


class AuthRequest(BaseModel):
    email: str = Field(min_length=3)
    password: str = Field(min_length=8)


class UserResponse(BaseModel):
    id: UUID
    email: str

    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
