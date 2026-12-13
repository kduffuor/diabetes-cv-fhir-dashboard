import os
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import create_engine, text

# -- Settings --
ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
engine = create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)

REPORT_DATE = date(2026, 12, 1)
HBA1C, SBP, DBP, LDL, SMOKING = "4548-4", "8480-6", "8462-4", "13457-7", "72166-2"

# Illustrative thresholds for a portfolio demo, not clinical advice
HBA1C_TARGET = 7.0
HBA1C_HIGH = 9.0
BP_TARGET = (130, 80)
BP_HIGH = (140, 90)
LDL_HIGH = 3.5

app = FastAPI(title="Diabetes and Cardiovascular Health Informatics Dashboard", version="1.0")

FEATURES_SQL = """
SELECT p.id, p.age, p.gender,
       h.value_num AS hba1c, bp.sbp, bp.dbp, l.value_num AS ldl, s.value_text AS smoking,
       EXISTS (SELECT 1 FROM condition c WHERE c.patient_id = p.id AND c.code = '38341003') AS has_htn,
       EXISTS (SELECT 1 FROM condition c WHERE c.patient_id = p.id AND c.code = '53741008') AS has_cad
FROM patient p
LEFT JOIN LATERAL (
    SELECT value_num FROM observation
    WHERE patient_id = p.id AND code = :hba1c AND value_num BETWEEN 3 AND 20 AND effective_date <= :as_of
    ORDER BY effective_date DESC LIMIT 1) h ON TRUE
LEFT JOIN LATERAL (
    SELECT sb.value_num AS sbp, db.value_num AS dbp
    FROM observation sb
    JOIN observation db ON db.patient_id = sb.patient_id
         AND db.effective_date = sb.effective_date AND db.code = :dbp
    WHERE sb.patient_id = p.id AND sb.code = :sbp AND sb.value_num BETWEEN 60 AND 260 AND sb.effective_date <= :as_of
    ORDER BY sb.effective_date DESC LIMIT 1) bp ON TRUE
LEFT JOIN LATERAL (
    SELECT value_num FROM observation
    WHERE patient_id = p.id AND code = :ldl AND effective_date <= :as_of ORDER BY effective_date DESC LIMIT 1) l ON TRUE
LEFT JOIN LATERAL (
    SELECT value_text FROM observation
    WHERE patient_id = p.id AND code = :smoking AND effective_date <= :as_of ORDER BY effective_date DESC LIMIT 1) s ON TRUE
WHERE p.birth_date <= :report_date
"""


def load_features(as_of=date(2100, 1, 1)):
    params = {"hba1c": HBA1C, "sbp": SBP, "dbp": DBP, "ldl": LDL, "smoking": SMOKING, "report_date": REPORT_DATE, "as_of": as_of}
    with engine.connect() as connection:
        frame = pd.read_sql(text(FEATURES_SQL), connection, params=params)
    frame["current_smoker"] = frame["smoking"].eq("Smokes tobacco daily")
    frame["bp_controlled"] = (frame["sbp"] < BP_TARGET[0]) & (frame["dbp"] < BP_TARGET[1])
    factors = (
        (frame["hba1c"] >= HBA1C_HIGH).astype(int)
        + ((frame["sbp"] >= BP_HIGH[0]) | (frame["dbp"] >= BP_HIGH[1])).astype(int)
        + (frame["ldl"] >= LDL_HIGH).astype(int)
        + frame["current_smoker"].astype(int)
        + frame["has_cad"].astype(int)
    )
    frame["risk_factors"] = factors
    frame["tier"] = pd.cut(factors, bins=[-1, 1, 2, 10], labels=["Lower", "Moderate", "High"])
    return frame


def percent(part, whole):
    return round(100 * part / whole, 1) if whole else None


# -- Dashboard endpoints --
def kpis(frame):
    hba1c = frame["hba1c"].dropna()
    bp = frame.dropna(subset=["sbp", "dbp"])
    return {
        "mean_hba1c": round(float(hba1c.mean()), 2),
        "pct_hba1c_at_target": percent(int((hba1c <= HBA1C_TARGET).sum()), len(hba1c)),
        "pct_bp_controlled": percent(int(bp["bp_controlled"].sum()), len(bp)),
    }


@app.get("/api/summary")
def summary():
    frame = load_features()
    current = kpis(frame)
    previous = kpis(load_features(REPORT_DATE - timedelta(days=120)))
    return {
        "patients": int(len(frame)),
        **current,
        "pct_with_cad": percent(int(frame["has_cad"].sum()), len(frame)),
        "pct_current_smoker": percent(int(frame["current_smoker"].sum()), len(frame)),
        "deltas": {key: round(current[key] - previous[key], 2) for key in current},
        "report_date": REPORT_DATE.isoformat(),
        "thresholds": {"hba1c_target": HBA1C_TARGET, "bp_target": "<130/80", "note": "Illustrative, not clinical advice"},
    }


@app.get("/api/hba1c/trend")
def hba1c_trend():
    sql = """
    SELECT date_trunc('quarter', o.effective_date)::date AS quarter,
           ROUND(AVG(o.value_num)::numeric, 2) AS mean_hba1c, COUNT(*) AS n
    FROM observation o JOIN patient p ON p.id = o.patient_id
    WHERE o.code = :code AND o.value_num BETWEEN 3 AND 20 AND p.birth_date <= :report_date
    GROUP BY 1 ORDER BY 1
    """
    with engine.connect() as connection:
        rows = connection.execute(text(sql), {"code": HBA1C, "report_date": REPORT_DATE}).all()
    return {
        "labels": [f"{r.quarter.year} Q{(r.quarter.month - 1) // 3 + 1}" for r in rows],
        "values": [float(r.mean_hba1c) for r in rows],
        "counts": [int(r.n) for r in rows],
    }


@app.get("/api/hba1c/distribution")
def hba1c_distribution():
    values = load_features()["hba1c"].dropna()
    bands = pd.cut(values, bins=[0, 7, 8, 9, 100], labels=["Under 7", "7 to 8", "8 to 9", "9 and over"], right=False)
    counts = bands.value_counts().reindex(["Under 7", "7 to 8", "8 to 9", "9 and over"])
    return {"labels": list(counts.index), "values": [int(v) for v in counts.values]}


@app.get("/api/bp/control-by-age")
def bp_control_by_age():
    frame = load_features().dropna(subset=["sbp", "dbp"])
    labels = ["Under 55", "55 to 64", "65 to 74", "75 and over"]
    frame["band"] = pd.cut(frame["age"], bins=[0, 55, 65, 75, 150], labels=labels, right=False)
    grouped = frame.groupby("band", observed=False)["bp_controlled"].agg(["sum", "count"]).reindex(labels)
    return {
        "labels": labels,
        "values": [percent(int(row["sum"]), int(row["count"])) for _, row in grouped.iterrows()],
        "counts": [int(c) for c in grouped["count"]],
    }


@app.get("/api/risk/tiers")
def risk_tiers():
    counts = load_features()["tier"].value_counts().reindex(["Lower", "Moderate", "High"]).fillna(0)
    return {
        "labels": list(counts.index),
        "values": [int(v) for v in counts.values],
        "note": "Count of five illustrative risk factors, not a validated risk score",
    }


@app.get("/api/data-quality")
def data_quality():
    with engine.connect() as connection:
        rows = connection.execute(text("SELECT rule, description, checked, failed, pass_rate FROM data_quality ORDER BY rule")).all()
    return [
        {"rule": r.rule, "description": r.description, "checked": int(r.checked), "failed": int(r.failed), "pass_rate": float(r.pass_rate)}
        for r in rows
    ]


# -- FHIR-shaped endpoints --
def fhir_response(body, status_code=200):
    return JSONResponse(body, status_code=status_code, media_type="application/fhir+json")


@app.get("/fhir/Patient/{patient_id}")
def read_patient(patient_id: str):
    with engine.connect() as connection:
        row = connection.execute(
            text("SELECT data FROM fhir_resource WHERE resource_type = 'Patient' AND id = :id"), {"id": patient_id}
        ).first()
    if row is None:
        outcome = {"resourceType": "OperationOutcome",
                   "issue": [{"severity": "error", "code": "not-found", "diagnostics": f"Patient/{patient_id} not found"}]}
        return fhir_response(outcome, 404)
    return fhir_response(row.data)


@app.get("/fhir/Observation")
def search_observations(patient: str, code: str | None = None, count: int = Query(50, alias="_count", le=200)):
    reference = patient if patient.startswith("Patient/") else f"Patient/{patient}"
    sql = """
    SELECT data FROM fhir_resource
    WHERE resource_type = 'Observation' AND data->'subject'->>'reference' = :reference
      AND (CAST(:code AS text) IS NULL OR data->'code'->'coding'->0->>'code' = :code)
    ORDER BY data->>'effectiveDateTime' DESC LIMIT :count
    """
    with engine.connect() as connection:
        rows = connection.execute(text(sql), {"reference": reference, "code": code, "count": count}).all()
    bundle = {
        "resourceType": "Bundle", "type": "searchset", "total": len(rows),
        "entry": [{"fullUrl": f"Observation/{r.data['id']}", "resource": r.data} for r in rows],
    }
    return fhir_response(bundle)


# -- Dashboard files --
DASHBOARD_DIR = ROOT / "dashboard"
if DASHBOARD_DIR.exists():
    app.mount("/", StaticFiles(directory=DASHBOARD_DIR, html=True), name="dashboard")
