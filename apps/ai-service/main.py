from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from model import nlp_model

app = FastAPI(title="CineSync AI Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    text: str


@app.get("/health")
def health():
    return {"status": "ok", "service": "cinesync-ai"}


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    return nlp_model.predict(req.text)


@app.get("/metrics")
def metrics():
    return nlp_model.get_metrics()
