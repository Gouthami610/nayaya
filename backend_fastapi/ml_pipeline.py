"""
IMLJD Karnataka High Court Section 482 CrPC ML + SHAP Reference Pipeline (Python / Scikit-learn / SHAP).
"""
import re
import numpy as np
import pandas as pd
import shap
import joblib
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, precision_recall_fscore_support, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import GaussianNB
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC
from sklearn.utils.class_weight import compute_sample_weight

CRITICAL_LEAKAGE_PATTERN = re.compile(r"(raw_html|dispos|outcome|verdict|final.*order|relief)", re.I)
HIGH_LEAKAGE_PATTERN = re.compile(r"(decision_date|^_?year$|pdf_link|_bench_key|quash|dismiss|allow|remark)", re.I)


def extract_imljd_pre_disposal_features(df: pd.DataFrame) -> pd.DataFrame:
    """Deduplicates by CNR and derives strictly pre-disposal features from hc_29_3.parquet."""
    work = df.drop_duplicates(subset=["cnr"]).copy() if "cnr" in df.columns else df.copy()
    title = work.get("title", pd.Series("", index=work.index)).astype(str)
    desc = work.get("description", pd.Series("", index=work.index)).astype(str)
    reg = work.get("date_of_registration", pd.Series("", index=work.index)).astype(str)
    bench_key = work.get("_bench_key", pd.Series("", index=work.index)).astype(str)
    cnr = work.get("cnr", pd.Series("", index=work.index)).astype(str)

    work["bench"] = np.where(
        bench_key.str.contains("dharwad", case=False) | cnr.str.startswith("KAHC02"),
        "Dharwad",
        np.where(bench_key.str.contains("kalaburagi", case=False) | cnr.str.startswith("KAHC03"), "Kalaburagi", "Bengaluru"),
    )
    work["registration_year"] = pd.to_numeric(reg.str.extract(r"(\d{4})$")[0], errors="coerce")
    work["registration_month"] = pd.to_numeric(reg.str.extract(r"^\d{2}-(\d{2})-\d{4}$")[0], errors="coerce")
    work["petition_filing_year"] = pd.to_numeric(title.str.extract(r"CRL\.P/\d+/(\d{4})")[0], errors="coerce").fillna(work["registration_year"])
    work["woman_petitioner_indicator"] = (
        title.str.contains(r"\b(?:SMT\.|MRS\.|KUM\.|MS\.|W/O|D/O)\b", case=False, regex=True)
        | desc.str.slice(0, 380).str.contains(r"\b(?:SMT\.|MRS\.|W/O|D/O)\b", case=False, regex=True)
    ).map({True: "Yes", False: "No"})
    work["state_respondent_indicator"] = title.str.contains(r"Vs\s+(?:THE\s+)?STATE", case=False, regex=True).map({True: "Yes", False: "No"})
    work["private_complainant_impleaded"] = title.str.contains(r"\bAND ANR\b|\bAND ORS\b", case=False, regex=True).map({True: "Yes", False: "No"})
    work["multiple_petitioners_indicator"] = (title + " " + desc.str.slice(0, 400)).str.contains(r"AND ORS|1\.\s|2\.\s", case=False, regex=True).map({True: "Yes", False: "No"})
    work["connected_petitions_indicator"] = desc.str.contains(r"C/W\s+CRL", case=False, regex=True).map({True: "Yes", False: "No"})
    work["petitioner_age"] = pd.to_numeric(desc.str.extract(r"AGE\s*[:.]?\s*(\d{2})")[0], errors="coerce")

    disp = work["disposal_nature"].astype(str).str.strip().str.upper()
    work["outcome_binary_relief"] = np.where(
        disp.isin(["ALLOWED", "PARTLY ALLOWED", "ALLOWED AND REMANDED"]),
        "Relief_Granted",
        np.where(disp.isin(["DISMISSED", "DISMISSED FOR NON-PROSECUTION", "REJECTED"]), "Dismissed_or_Rejected", np.nan),
    )
    return work


def inspect_imljd_dataframe(df: pd.DataFrame) -> dict:
    columns = []
    for col in df.columns:
        missing = int(df[col].isna().sum())
        unique = int(df[col].nunique(dropna=True))
        leakage = "critical" if CRITICAL_LEAKAGE_PATTERN.search(col) else ("high" if HIGH_LEAKAGE_PATTERN.search(col) else "none")
        columns.append({
            "name": col,
            "dtype": str(df[col].dtype),
            "missing_count": missing,
            "unique_count": unique,
            "leakage_risk": leakage,
        })
    return {"total_rows": len(df), "total_columns": len(df.columns), "columns": columns}


def train_and_explain(df: pd.DataFrame, target_col: str, feature_cols: list[str], seed: int = 42) -> dict:
    forbidden = {target_col, "disposal_nature", "raw_html", "decision_date", "pdf_link", "_year", "_bench_key"}
    overlap = forbidden.intersection(set(feature_cols))
    if overlap:
        raise ValueError(f"Target leakage prevented: forbidden columns in feature_cols: {sorted(overlap)}")

    clean_df = df.dropna(subset=[target_col]).copy()
    X = clean_df[feature_cols]
    y = clean_df[target_col].astype(str)

    X_train, X_temp, y_train, y_temp = train_test_split(X, y, test_size=0.30, stratify=y, random_state=seed)
    X_val, X_test, y_val, y_test = train_test_split(X_temp, y_temp, test_size=0.50, stratify=y_temp, random_state=seed)

    num_cols = [c for c in feature_cols if pd.api.types.is_numeric_dtype(X[c])]
    cat_cols = [c for c in feature_cols if c not in num_cols]

    num_prep = Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())])
    num_unscaled = Pipeline([("imp", SimpleImputer(strategy="median"))])
    cat_prep = Pipeline([("imp", SimpleImputer(strategy="constant", fill_value="Missing")), ("ohe", OneHotEncoder(handle_unknown="ignore", max_categories=12, sparse_output=False))])

    tree_prep = ColumnTransformer([("num", num_unscaled, num_cols), ("cat", cat_prep, cat_cols)])
    scaled_prep = ColumnTransformer([("num", num_prep, num_cols), ("cat", cat_prep, cat_cols)])
    sample_weights = compute_sample_weight(class_weight="balanced", y=y_train)

    models = {
        "Explainable Random Forest": (tree_prep, RandomForestClassifier(n_estimators=150, max_depth=8, class_weight="balanced", random_state=seed), "Main Proposed Model"),
        "Support Vector Machine": (scaled_prep, SVC(kernel="rbf", class_weight="balanced", probability=True, random_state=seed), "Baseline Model"),
        "Logistic Regression": (scaled_prep, LogisticRegression(max_iter=1000, class_weight="balanced", random_state=seed), "Baseline Model"),
        "Naive Bayes": (tree_prep, GaussianNB(), "Baseline Model"),
    }

    results = []
    saved_pipelines = {}
    rf_pipeline = None
    for name, (prep, clf, role) in models.items():
        pipe = Pipeline([("prep", prep), ("clf", clf)])
        if name == "Naive Bayes":
            pipe.fit(X_train, y_train, clf__sample_weight=sample_weights)
        else:
            pipe.fit(X_train, y_train)
        saved_pipelines[name] = pipe
        preds = pipe.predict(X_test)
        acc = float(accuracy_score(y_test, preds))
        prec, rec, f1, _ = precision_recall_fscore_support(y_test, preds, average="weighted", zero_division=0)
        auc = None
        if len(pipe.classes_) == 2 and hasattr(pipe, "predict_proba"):
            pos_idx = list(pipe.classes_).index("Relief_Granted") if "Relief_Granted" in pipe.classes_ else 0
            auc = round(float(roc_auc_score((y_test == pipe.classes_[pos_idx]).astype(int), pipe.predict_proba(X_test)[:, pos_idx])), 4)
        results.append({
            "model_name": name,
            "model_role": role,
            "accuracy": round(acc, 4),
            "precision_weighted": round(float(prec), 4),
            "recall_weighted": round(float(rec), 4),
            "f1_weighted": round(float(f1), 4),
            "roc_auc": auc,
            "confusion_matrix": confusion_matrix(y_test, preds).tolist(),
            "classification_report": classification_report(y_test, preds, output_dict=True, zero_division=0),
        })
        if name == "Explainable Random Forest":
            rf_pipeline = pipe

    joblib.dump(saved_pipelines, "imljd_trained_models_pipelines.joblib")

    X_test_enc = rf_pipeline.named_steps["prep"].transform(X_test)
    if hasattr(X_test_enc, "toarray"):
        X_test_enc = X_test_enc.toarray()
    explainer = shap.TreeExplainer(rf_pipeline.named_steps["clf"])
    shap_values = explainer.shap_values(X_test_enc[:50])

    return {
        "records_used": len(clean_df),
        "train_count": len(X_train),
        "val_count": len(X_val),
        "test_count": len(X_test),
        "models": results,
        "feature_names": rf_pipeline.named_steps["prep"].get_feature_names_out().tolist(),
        "shap_computed_samples": min(50, len(X_test)),
        "shap_shape": np.asarray(shap_values).shape,
    }
