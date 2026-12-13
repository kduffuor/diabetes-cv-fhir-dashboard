# Diabetes and Cardiovascular Health Informatics Platform

A small end-to-end health informatics project. It generates a synthetic cohort of people with type 2 diabetes as FHIR R4 resources, checks and stores them in PostgreSQL, serves them through a FastAPI backend, and shows the results on a Chart.js dashboard.

**All data is synthetic. No real patient information is used anywhere in this repository.**

![Dashboard](docs/dashboard.png)

## What it does

- Generates 200 fictional patients with 317 conditions and 3,400 observations as FHIR resources (Patient, Condition and Observation).
- Codes the data with LOINC (labs and vitals), SNOMED CT (conditions and smoking status) and UCUM (units).
- Tags every resource as test data using the HL7 `HTEST` security label.
- Checks the structure of every resource with the `fhir.resources` Python library.
- Stores each resource as JSON (PostgreSQL JSONB) and as flat tables for analysis.
- Runs four data quality rules and shows the results on the dashboard.
- Serves dashboard data and FHIR-shaped read and search endpoints through FastAPI.

## Architecture

```mermaid
flowchart LR
    A[Notebook: synthetic cohort generator] --> B[Structure check with fhir.resources]
    B --> C[(PostgreSQL: JSONB resources and flat tables)]
    A --> D[Data quality rules]
    D --> C
    C --> E[FastAPI: dashboard and FHIR-shaped endpoints]
    E --> F[Dashboard: HTML, CSS, JavaScript, Chart.js]
```

## Tech stack

Python, pandas, SQLAlchemy, PostgreSQL, FastAPI, `fhir.resources` (R4B models), HTML, CSS, JavaScript and Chart.js 4.4.7 (included in `dashboard/vendor`).

## Project structure

```
api/main.py                      FastAPI backend
dashboard/                       Dashboard (index.html, style.css, app.js, vendor/)
data/synthetic/                  Generated FHIR resources (NDJSON)
notebooks/build_dataset.ipynb    Builds the dataset and loads PostgreSQL
requirements.txt                 Python packages
.env.example                     Example database setting
```

## Run it locally

1. Create the environment and install packages:
   ```
   conda create -n fhir-project python=3.12 -y
   conda activate fhir-project
   pip install -r requirements.txt
   ```
2. Install PostgreSQL and create an empty database named `diabetes_cv`.
3. Copy `.env.example` to `.env` and put your own database password in it. The `.env` file is ignored by Git.
4. Open `notebooks/build_dataset.ipynb` and run all cells. This regenerates the data and loads the database.
5. Start the server from the project root:
   ```
   python -m uvicorn api.main:app --reload
   ```
6. Open http://127.0.0.1:8000/ for the dashboard, or http://127.0.0.1:8000/docs for the API documentation.

## API endpoints

| Endpoint | Purpose |
|---|---|
| `/api/summary` | Summary figures and change since the previous visit |
| `/api/hba1c/trend` | Mean HbA1c by quarter |
| `/api/hba1c/distribution` | Latest HbA1c in four bands |
| `/api/bp/control-by-age` | Share of patients below 130/80 by age band |
| `/api/risk/tiers` | Patients by number of illustrative risk factors |
| `/api/data-quality` | Results of the data quality rules |
| `/fhir/Patient/{id}` | Read one stored FHIR Patient |
| `/fhir/Observation?patient=pt-001&code=4548-4` | Search Observations, returned as a FHIR Bundle |

## Data quality checks

Four rules run on the flattened data: HbA1c between 3 and 20 %, systolic blood pressure between 60 and 260 mmHg, every Observation points to an existing Patient, and no birth date is in the future. Nine problems were injected on purpose so the checks have something to find (3, 2, 2 and 2 per rule). The dashboard excludes the flagged records from its charts and reports how many were found.

## Limitations

- The cohort comes from a simple Python generator with made-up distributions. It is not Synthea output and does not represent any real population.
- The downward HbA1c trend is built into the simulation. It is not a finding.
- Resources are checked for structure only. The library does not enforce allowed code lists, and the codes have not been validated against a terminology server or a full FHIR R4 validator.
- The models are FHIR R4B, a close relative of R4, because current releases of the Python library no longer ship plain R4.
- There is no FHIR server. The FHIR endpoints read stored resources and are not a complete FHIR API.
- Thresholds (HbA1c of 7.0 % or lower, blood pressure below 130/80) are illustrative and are not clinical advice. The risk tiers count five risk factors and are not a validated risk score.
- Canadian profiles such as CA Core+ are not implemented. The project does not process real personal health information, so provincial privacy law (for example PHIPA in Ontario) is not engaged, but the design collects only the fields it needs.

## Possible next steps

Add a HAPI FHIR server and validate against it, profile the resources for Canadian exchange standards, add an HL7 v2 message feed, and replace the generator with Synthea output.

## Credits and licences

- SNOMED CT is copyright of SNOMED International. This repository contains only a few concept identifiers and no release files. LOINC codes are used under the LOINC licence.
- Chart.js is released under the MIT licence.
- Dashboard icons follow the Lucide icon set (ISC licence).
