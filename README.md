# CreditLens: Loan Default Risk Prediction System

An end-to-end machine learning system that estimates the **probability that a borrower will default on a loan**, converts it into a **Low Risk / High Risk decision** using a tuned decision threshold, and serves it through a **FastAPI** service with an interactive web interface. The project covers the full lifecycle: data cleaning, feature engineering, model training, probability calibration, explainability with SHAP, API development and cloud deployment.

**Live demo:** [credit-risk-ml-system-using-shap.onrender.com](https://credit-risk-ml-system-using-shap.onrender.com/) &nbsp;|&nbsp; **API docs:** [/docs](https://credit-risk-ml-system-using-shap.onrender.com/docs)

> The app runs on Render's free tier, so the first request after a period of inactivity can take up to a minute while the server wakes up.

---

## Highlights

- **Probability-first modelling:** the model outputs a calibrated default probability, not just a class label, so lenders can reason about risk quantitatively.
- **Probability calibration:** predicted probabilities are calibrated so that a score of 0.30 corresponds to roughly a 30% observed default rate (checked with reliability curves and Brier score).
- **Optimised decision threshold:** instead of the default 0.5 cut-off, the threshold is tuned on validation data to balance missed defaults against false rejections, and stored separately (`best_threshold.pkl`).
- **Explainability with SHAP:** global feature importance and per-prediction explanations show which factors push a loan towards default.
- **Production-style API:** typed request validation with Pydantic, model loaded once at startup, JSON response with probability, threshold and decision.
- **Interactive frontend:** responsive HTML/CSS/JavaScript interface with dark and light themes, animated risk gauge and loading states, served by the same FastAPI app.
- **Cloud deployment:** deployed on Render with pinned dependencies for reproducible model loading.

---

## Project workflow

### 1. Data understanding and cleaning
- Dataset: **[dataset name / source]**, **[N]** records and **11** input features plus a binary target (`loan_status`).
- Inspected distributions, class imbalance and correlations between income, loan amount, interest rate and default rate.
- Handled missing values (e.g. employment length, interest rate), duplicates and unrealistic values (e.g. extreme ages or employment length).
- Validated category values for home ownership, loan intent, loan grade and prior default flag.

### 2. Feature engineering and preprocessing
- Used `loan_percent_income` (loan amount ÷ annual income) as a core affordability feature.
- Encoded categorical features and handled numeric scaling inside a single scikit-learn pipeline so that **training and inference use identical preprocessing**.
- Split data with stratification to preserve the default rate across train, validation and test sets.

### 3. Model training and selection
- Baselines and candidates compared: **[Logistic Regression, Random Forest, XGBoost, ...]**.
- Final model: **XGBoost classifier** tuned with **[GridSearchCV / RandomizedSearchCV / Optuna]** using cross-validation.
- Class imbalance handled with **[class weights / scale_pos_weight / resampling]**.
- Metrics tracked: ROC-AUC, PR-AUC, precision, recall, F1 and Brier score.

### 4. Calibration
- Raw tree-ensemble scores are often over- or under-confident. Probabilities were calibrated with **[Platt scaling (sigmoid) / isotonic regression]** using `CalibratedClassifierCV`.
- Quality verified with calibration (reliability) curves and the Brier score before and after calibration.

### 5. Threshold optimisation
- Scanned thresholds on validation data and selected the one that maximises **[F1 / recall at a minimum precision / expected cost]**.
- Final threshold: **[value]**, saved to `best_threshold.pkl` and applied at inference: `High Risk` if `probability >= threshold`.

### 6. Explainability (SHAP)
- Computed SHAP values to rank global drivers of default risk (for example loan grade, loan-to-income ratio, interest rate, home ownership and prior default).
- Used SHAP summary and dependence plots to confirm the model's behaviour is sensible and consistent with domain expectations.

### 7. API and deployment
- Model and threshold are loaded once at application startup using FastAPI's lifespan handler.
- `POST /predict` validates the input with Pydantic and returns the probability, threshold and risk decision.
- The static frontend is served by the same app, so the UI and API share one origin and one deployment.
- Deployed on **Render** with pinned library versions so the serialized model loads exactly as it was trained.

---

## Model performance

| Metric | Test set |
| --- | --- |
| ROC-AUC | **[ ]** |
| PR-AUC | **[ ]** |
| Precision | **[ ]** |
| Recall | **[ ]** |
| F1-score | **[ ]** |
| Brier score (calibrated) | **[ ]** |
| Decision threshold | **[ ]** |

---

## Tech stack

| Area | Tools |
| --- | --- |
| Language | Python 3.13 |
| Data and ML | Pandas, NumPy, scikit-learn, XGBoost |
| Explainability | SHAP |
| Serialization | Joblib |
| Backend | FastAPI, Pydantic, Uvicorn |
| Frontend | HTML5, CSS3, vanilla JavaScript |
| Deployment | Render, Git and GitHub |

---

## API reference

### `POST /predict`

**Request**

```json
{
  "person_age": 27,
  "person_income": 58000,
  "person_home_ownership": "RENT",
  "person_emp_length": 4,
  "loan_intent": "PERSONAL",
  "loan_grade": "B",
  "loan_amnt": 10000,
  "loan_int_rate": 11.5,
  "loan_percent_income": 0.17,
  "cb_person_default_on_file": "N",
  "cb_person_cred_hist_length": 5
}
```

**Response**

```json
{
  "default_probability": 0.288,
  "default_prediction": 0,
  "threshold": 0.42,
  "Result": "Low Risk"
}
```

| Field | Description |
| --- | --- |
| `default_probability` | Calibrated probability that the borrower defaults (0 to 1) |
| `threshold` | Decision cut-off selected during validation |
| `default_prediction` | `1` if probability ≥ threshold, otherwise `0` |
| `Result` | `High Risk` or `Low Risk` |

Interactive documentation is available at `/docs` (Swagger UI).

---

## Project structure

```
Credit-Risk-ML-System/
├── main.py                    # FastAPI application
├── credit_risk_model.pkl      # Trained (and calibrated) model pipeline
├── best_threshold.pkl         # Optimised decision threshold
├── requirements.txt           # Pinned dependencies
├── render.yaml                # Render deployment config
├── .python-version            # Python version for Render
├── notebooks/                 # EDA, training, calibration, SHAP
└── static/
    ├── index.html
    ├── style.css
    └── script.js
```

---

## Run locally

```bash
# 1. Clone
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>

# 2. Create a virtual environment
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS / Linux

# 3. Install dependencies
pip install -r requirements.txt

# 4. Start the server
uvicorn main:app --reload
```

Open **http://127.0.0.1:8000** for the web app or **http://127.0.0.1:8000/docs** for the API docs.

---

## Deployment on Render

| Setting | Value |
| --- | --- |
| Runtime | Python |
| Build command | `pip install -r requirements.txt` |
| Start command | `uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Environment variable | `PYTHON_VERSION=3.13.12` |

Library versions in `requirements.txt` are pinned to the versions used for training, because pickled scikit-learn and XGBoost models must be loaded with matching versions.

---

## Limitations and responsible use

- The model is trained on a historical public dataset and may not generalise to other populations, regions or economic conditions.
- Predictions are statistical estimates and **must not be the sole basis for a lending decision**. A human review and regulatory compliance checks are required in real-world credit decisioning.
- Features such as age and home ownership can introduce fairness concerns; a fairness audit is recommended before any real-world use.

## Future improvements

- Return top SHAP drivers for each individual prediction from the API.
- Add model monitoring for data drift and calibration drift.
- Containerise with Docker and add CI/CD with automated tests.
- Add batch scoring via CSV upload.

---

## Author

(Viqar Ahmed)**: Full Stack Developer exploring Machine Learning and AI

[GitHub](https://github.com/viqar-developer) · [LinkedIn](https://linkedin.com/in/developerviqar) · developerviqar@gmail.com
