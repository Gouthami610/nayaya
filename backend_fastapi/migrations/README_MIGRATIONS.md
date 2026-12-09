# Database Migrations (SQLite Prototype -> PostgreSQL)

All relational tables live in `data/nyayasahaya_prototype.db` (SQLite) in the prototype and mirror identically in SQLAlchemy ORM (`backend_fastapi/database.py`) for PostgreSQL 16 deployment.

## Applying Migration 001

```bash
# Against default SQLite prototype database:
python3 backend_fastapi/migrations/001_service_coordination_schema.py upgrade

# Against PostgreSQL:
DATABASE_URL="postgresql+psycopg2://user:pass@localhost:5432/nyayasahaya" \
  python3 backend_fastapi/migrations/001_service_coordination_schema.py upgrade
```

## Implemented Tables (18 Operational + 1 Planned)
1. **Citizen Legal Assistance**: `Users`, `Legal_Queries`, `Legal_Responses`, `Uploaded_Documents`, `Document_Analysis`
2. **Service Marketplace & Providers**: `Service_Providers`, `Provider_Qualifications`, `Provider_Services`, `Provider_Availability`
3. **Booking & Safety Lifecycle**: `Service_Requests`, `Bookings`, `Booking_Status_History`, `Reviews`
4. **Verified Knowledge & Locator**: `Legal_Sources`, `Emergency_Resources`
5. **Isolated ML Research**: `Research_Dataset`, `Model_Results`, `Model_Explanations`
6. **Planned Future Table**: `Feedback` (query-level RAG helpfulness score; booking feedback is live in `Reviews`).
