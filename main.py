from auth import router as auth_router
from pathlib import Path
import json
import random
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

BASE = Path(__file__).resolve().parent
app = FastAPI(title="Цитатник", version="2.0")
app.include_router(auth_router)
quotes = json.loads((BASE / "quotes.json").read_text(encoding="utf-8"))

@app.get("/api/categories")
def categories():
    return list(quotes)

@app.get("/api/quotes/random")
def random_quote(category: str, exclude: int | None = None):
    if category not in quotes:
        raise HTTPException(404, "Категория не найдена")
    pool = quotes[category]
    if not pool:
        return None
    ids = [i for i in range(len(pool)) if i != exclude] or list(range(len(pool)))
    i = random.choice(ids)
    return {"id": i, **pool[i]}

@app.get("/")
def home():
    return FileResponse(BASE / "frontend" / "quotebook.html")

app.mount("/", StaticFiles(directory=BASE / "frontend"), name="frontend")
