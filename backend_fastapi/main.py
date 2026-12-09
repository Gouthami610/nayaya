"""
Optional Standalone FastAPI Reference Server for production Python/Docker deployments.
Note: In the live AI Studio runtime, Express (server.ts) serves all API endpoints and Vite on port 3000.
"""
import io
import os
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from database import init_db
from ml_pipeline import inspect_imljd_dataframe, train_and_explain

app = FastAPI(title="NyayaSahaya FastAPI Research & Legal API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("APP_URL", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

init_db()


class TrainRequest(BaseModel):
    target_column: str
    feature_columns: list[str]
    seed: int = 42


@app.get("/api/health")
def health():
    return {"status": "ok", "runtime": "fastapi"}


@app.post("/api/ml/inspect")
async def inspect_dataset(file: UploadFile = File(...)):
    raw = await file.read()
    if file.filename.endswith(".csv"):
        df = pd.read_csv(io.BytesIO(raw))
    elif file.filename.endswith((".xlsx", ".xls")):
        df = pd.read_excel(io.BytesIO(raw))
    else:
        raise HTTPException(status_code=400, detail="Only CSV or Excel files are supported.")
    return inspect_imljd_dataframe(df)


@app.post("/api/ml/train-file")
async def train_from_file(target_column: str, feature_columns: str, file: UploadFile = File(...)):
    raw = await file.read()
    df = pd.read_csv(io.BytesIO(raw)) if file.filename.endswith(".csv") else pd.read_excel(io.BytesIO(raw))
    cols = [c.strip() for c in feature_columns.split(",") if c.strip()]
    return train_and_explain(df, target_column, cols)
