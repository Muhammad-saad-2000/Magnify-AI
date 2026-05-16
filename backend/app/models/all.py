from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, JSON
from sqlalchemy.dialects.postgresql import UUID
import uuid
from datetime import datetime
from app.database import Base

class Template(Base):
    __tablename__ = "templates"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True)
    source_template_id = Column(UUID(as_uuid=True), ForeignKey("templates.id"), nullable=True, index=True)
    kind = Column(String, nullable=False)
    name = Column(String, nullable=False)
    template = Column(Text, nullable=False)
    evaluation_rubrics = Column(JSON, nullable=True)
    excerpts = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ContentEntry(Base):
    __tablename__ = "content_entries"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True)
    mode = Column(String, nullable=False) # generation or improvement
    topic = Column(String, nullable=True)
    input_content = Column(Text, nullable=True)
    generated_content = Column(Text, nullable=True)
    explanation = Column(Text, nullable=True)
    evaluation_results = Column(JSON, nullable=True)
    template_ids = Column(JSON, nullable=True)
    image_paths = Column(JSON, nullable=True)
    pinned = Column(Boolean, default=False)
    iteration_count = Column(Integer, default=0)
    parent_id = Column(UUID(as_uuid=True), ForeignKey("content_entries.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class UserSettings(Base):
    __tablename__ = "user_settings"

    id = Column(Integer, primary_key=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, unique=True, index=True)
    max_eval_iterations = Column(Integer, default=3)
    content_model = Column(String, default="gemini-flash-latest")
    rubric_model = Column(String, default="gemini-flash-latest")
    image_model = Column(String, default="gemini-3.1-flash-image-preview")

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, nullable=False, unique=True, index=True)
    password_hash = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
