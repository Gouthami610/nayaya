"""
SQLAlchemy 2.0 Database Schema for NyayaSahaya (SQLite Prototype + PostgreSQL Migration Target).
Includes Citizen Legal Assistance, Legal Service Marketplace, Booking & Safety Lifecycle,
Verified Legal & Emergency Corpus, and Isolated IMLJD ML Research tables.
"""
import os
from datetime import datetime, timezone
from sqlalchemy import (
    create_engine,
    Column,
    Integer,
    String,
    Text,
    Float,
    DateTime,
    ForeignKey,
    event,
)
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./data/nyayasahaya_prototype.db")

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _enable_sqlite_fk(dbapi_conn, _connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class UserRecord(Base):
    __tablename__ = "Users"
    user_id = Column(String(128), primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(256), nullable=False, unique=True, index=True)
    password_hash = Column(String(256), nullable=False, default="OAUTH_FEDERATED")
    role = Column(String(24), nullable=False, default="citizen")
    preferred_language = Column(String(8), nullable=False, default="en")
    district = Column(String(120), nullable=True)
    state = Column(String(120), nullable=True)
    is_demo = Column(Integer, nullable=False, default=0)
    created_at = Column(String(40), nullable=False, default=lambda: datetime.now(timezone.utc).isoformat())


class ServiceProviderRecord(Base):
    __tablename__ = "Service_Providers"
    provider_id = Column(String(128), primary_key=True, index=True)
    user_id = Column(String(128), ForeignKey("Users.user_id", ondelete="CASCADE"), nullable=False)
    full_name = Column(String(160), nullable=False)
    provider_type = Column(String(80), nullable=False)
    service_tier = Column(String(40), nullable=False)
    district = Column(String(120), nullable=False, index=True)
    state = Column(String(120), nullable=False)
    languages = Column(String(200), nullable=False)
    experience_years = Column(Integer, nullable=False, default=1)
    consultation_modes = Column(String(200), nullable=False)
    bio = Column(Text, nullable=False)
    verification_status = Column(String(24), nullable=False, default="Pending", index=True)
    verification_notes = Column(Text, nullable=True)
    rating_avg = Column(Float, nullable=False, default=0.0)
    is_demo = Column(Integer, nullable=False, default=1)
    created_at = Column(String(40), nullable=False, default=lambda: datetime.now(timezone.utc).isoformat())


class ProviderQualificationRecord(Base):
    __tablename__ = "Provider_Qualifications"
    qualification_id = Column(String(128), primary_key=True, index=True)
    provider_id = Column(String(128), ForeignKey("Service_Providers.provider_id", ondelete="CASCADE"), nullable=False)
    degree_or_bar_id = Column(String(200), nullable=False)
    issuing_authority = Column(String(200), nullable=False)
    enrollment_year = Column(Integer, nullable=False)
    verified_by_admin = Column(Integer, nullable=False, default=0)


class ProviderServiceRecord(Base):
    __tablename__ = "Provider_Services"
    service_id = Column(String(128), primary_key=True, index=True)
    provider_id = Column(String(128), ForeignKey("Service_Providers.provider_id", ondelete="CASCADE"), nullable=False)
    category = Column(String(80), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    fee_inr = Column(Integer, nullable=False, default=0)
    is_free_aid = Column(Integer, nullable=False, default=1)


class ProviderAvailabilityRecord(Base):
    __tablename__ = "Provider_Availability"
    slot_id = Column(String(128), primary_key=True, index=True)
    provider_id = Column(String(128), ForeignKey("Service_Providers.provider_id", ondelete="CASCADE"), nullable=False)
    day_label = Column(String(80), nullable=False)
    time_window = Column(String(80), nullable=False)
    consultation_mode = Column(String(60), nullable=False)
    is_available = Column(Integer, nullable=False, default=1)


class ServiceRequestRecord(Base):
    __tablename__ = "Service_Requests"
    request_id = Column(String(128), primary_key=True, index=True)
    citizen_id = Column(String(128), ForeignKey("Users.user_id", ondelete="CASCADE"), nullable=False)
    provider_id = Column(String(128), ForeignKey("Service_Providers.provider_id", ondelete="CASCADE"), nullable=False)
    slot_id = Column(String(128), ForeignKey("Provider_Availability.slot_id", ondelete="SET NULL"), nullable=True)
    legal_category = Column(String(80), nullable=False)
    district = Column(String(120), nullable=False)
    summary_note = Column(Text, nullable=False)
    consultation_mode = Column(String(60), nullable=False)
    safe_contact_mode = Column(String(80), nullable=False)
    safe_time_window = Column(String(80), nullable=False)
    consent_location_sharing = Column(Integer, nullable=False, default=0)
    status = Column(String(32), nullable=False, default="Requested")
    created_at = Column(String(40), nullable=False, default=lambda: datetime.now(timezone.utc).isoformat())


class BookingRecord(Base):
    __tablename__ = "Bookings"
    booking_id = Column(String(128), primary_key=True, index=True)
    request_id = Column(String(128), ForeignKey("Service_Requests.request_id", ondelete="CASCADE"), nullable=False)
    citizen_id = Column(String(128), ForeignKey("Users.user_id", ondelete="CASCADE"), nullable=False)
    provider_id = Column(String(128), ForeignKey("Service_Providers.provider_id", ondelete="CASCADE"), nullable=False)
    slot_id = Column(String(128), ForeignKey("Provider_Availability.slot_id", ondelete="SET NULL"), nullable=True)
    appointment_time = Column(String(120), nullable=False)
    consultation_mode = Column(String(60), nullable=False)
    meeting_or_office_note = Column(Text, nullable=True)
    status = Column(String(32), nullable=False, default="Requested")
    updated_at = Column(String(40), nullable=False, default=lambda: datetime.now(timezone.utc).isoformat())


class BookingStatusHistoryRecord(Base):
    __tablename__ = "Booking_Status_History"
    history_id = Column(String(128), primary_key=True, index=True)
    booking_id = Column(String(128), ForeignKey("Bookings.booking_id", ondelete="CASCADE"), nullable=False)
    status = Column(String(32), nullable=False)
    changed_by_role = Column(String(24), nullable=False)
    note = Column(Text, nullable=True)
    changed_at = Column(String(40), nullable=False, default=lambda: datetime.now(timezone.utc).isoformat())


class ReviewRecord(Base):
    __tablename__ = "Reviews"
    review_id = Column(String(128), primary_key=True, index=True)
    booking_id = Column(String(128), ForeignKey("Bookings.booking_id", ondelete="CASCADE"), nullable=False)
    citizen_id = Column(String(128), ForeignKey("Users.user_id", ondelete="CASCADE"), nullable=False)
    provider_id = Column(String(128), ForeignKey("Service_Providers.provider_id", ondelete="CASCADE"), nullable=False)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, nullable=True)
    complaint_flag = Column(Integer, nullable=False, default=0)
    complaint_status = Column(String(24), nullable=False, default="None")
    created_at = Column(String(40), nullable=False, default=lambda: datetime.now(timezone.utc).isoformat())


class EmergencyResourceRecord(Base):
    __tablename__ = "Emergency_Resources"
    resource_id = Column(String(128), primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    category = Column(String(80), nullable=False)
    state = Column(String(80), nullable=False)
    district = Column(String(80), nullable=False)
    helpline = Column(String(120), nullable=False)
    website = Column(String(300), nullable=False)
    address = Column(Text, nullable=False)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    availability = Column(String(120), nullable=False)
    verified_source = Column(String(160), nullable=False)


class LegalQueryRecord(Base):
    __tablename__ = "Legal_Queries"
    query_id = Column(String(128), primary_key=True, index=True)
    user_id = Column(String(128), ForeignKey("Users.user_id", ondelete="CASCADE"), nullable=False)
    question = Column(Text, nullable=False)
    input_language = Column(String(8), nullable=False)
    answer_language = Column(String(8), nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class LegalResponseRecord(Base):
    __tablename__ = "Legal_Responses"
    response_id = Column(String(128), primary_key=True, index=True)
    query_id = Column(String(128), ForeignKey("Legal_Queries.query_id", ondelete="CASCADE"), nullable=False)
    generated_answer = Column(Text, nullable=False)
    sources = Column(Text, nullable=False)
    disclaimer = Column(Text, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class UploadedDocumentRecord(Base):
    __tablename__ = "Uploaded_Documents"
    document_id = Column(String(128), primary_key=True, index=True)
    user_id = Column(String(128), ForeignKey("Users.user_id", ondelete="CASCADE"), nullable=False)
    file_name = Column(String(256), nullable=False)
    file_type = Column(String(128), nullable=False)
    storage_path = Column(String(512), nullable=False)
    upload_date = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class DocumentAnalysisRecord(Base):
    __tablename__ = "Document_Analysis"
    analysis_id = Column(String(128), primary_key=True, index=True)
    document_id = Column(String(128), ForeignKey("Uploaded_Documents.document_id", ondelete="CASCADE"), nullable=False)
    extracted_text = Column(Text, nullable=False)
    summary = Column(Text, nullable=False)
    analysis_date = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class LegalSourceRecord(Base):
    __tablename__ = "Legal_Sources"
    source_id = Column(String(128), primary_key=True, index=True)
    title = Column(String(300), nullable=False)
    law_name = Column(String(300), nullable=False)
    section_number = Column(String(120), nullable=False)
    source_url = Column(String(512), nullable=False)
    source_type = Column(String(64), nullable=False)
    last_verified = Column(String(32), nullable=False)


class FeedbackRecord(Base):
    __tablename__ = "Feedback"
    feedback_id = Column(String(128), primary_key=True, index=True)
    user_id = Column(String(128), ForeignKey("Users.user_id", ondelete="CASCADE"), nullable=False)
    query_id = Column(String(128), ForeignKey("Legal_Queries.query_id", ondelete="CASCADE"), nullable=False)
    rating = Column(Integer, nullable=False)
    comments = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class ResearchDatasetRecord(Base):
    __tablename__ = "Research_Dataset"
    dataset_id = Column(String(128), primary_key=True, index=True)
    dataset_name = Column(String(200), nullable=False)
    source = Column(String(300), nullable=False)
    record_count = Column(Integer, nullable=False)
    uploaded_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class ModelResultRecord(Base):
    __tablename__ = "Model_Results"
    result_id = Column(String(128), primary_key=True, index=True)
    dataset_id = Column(String(128), ForeignKey("Research_Dataset.dataset_id", ondelete="CASCADE"), nullable=False)
    model_name = Column(String(120), nullable=False)
    model_role = Column(String(80), nullable=False)
    accuracy = Column(Float, nullable=False)
    precision = Column(Float, nullable=False)
    recall = Column(Float, nullable=False)
    f1_score = Column(Float, nullable=False)
    experiment_date = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class ModelExplanationRecord(Base):
    __tablename__ = "Model_Explanations"
    explanation_id = Column(String(128), primary_key=True, index=True)
    result_id = Column(String(128), ForeignKey("Model_Results.result_id", ondelete="CASCADE"), nullable=False)
    feature_name = Column(String(160), nullable=False)
    contribution = Column(Float, nullable=False)
    explanation_text = Column(Text, nullable=False)


def init_db():
    Base.metadata.create_all(bind=engine)
