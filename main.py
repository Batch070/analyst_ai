
from fastapi import FastAPI, File, UploadFile, HTTPException, Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import shutil
import os
import uuid
import json
import io
import re
from typing import List, Optional, Tuple
from datetime import datetime
from analysis_engine import AnalysisEngine
from llm_client import LLMClient
import httpx
from bs4 import BeautifulSoup

app = FastAPI()

# Mount static files
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
async def root():
    return RedirectResponse(url="/static/index.html")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory storage for session data (for demo purposes)
# in production, use Redis or a database
sessions = {}

class ChatRequest(BaseModel):
    session_id: str
    message: str
    mode: Optional[str] = "research"
    model: Optional[str] = None
    language: Optional[str] = "English"
    details: Optional[dict] = {}
    api_key: Optional[str] = None

class ReportRequest(BaseModel):
    session_id: str
    instructions: Optional[str] = ""
    model: Optional[str] = None
    api_key: Optional[str] = None

class PhDReportRequest(BaseModel):
    session_id: str
    topic: Optional[str] = ""
    model: Optional[str] = None
    api_key: Optional[str] = None

class ReportSectionRequest(BaseModel):
    session_id: str
    section_title: str
    notes: Optional[str] = ""
    existing_report_context: Optional[str] = ""
    model: Optional[str] = None
    api_key: Optional[str] = None

class ReportSectionEditRequest(BaseModel):
    session_id: str
    section_name: str          # e.g. "Overview"
    current_content: str       # the existing text of that section from DOM
    edit_instruction: str      # what the user wants changed
    model: Optional[str] = None
    api_key: Optional[str] = None

class HighlightRequest(BaseModel):
    session_id: str
    text: str
    action: str
    api_key: Optional[str] = None
    language: Optional[str] = "English"

def _resolve_key(api_key: Optional[str]) -> Optional[str]:
    """Return None if api_key is empty/whitespace so LLMClient falls back to .env key."""
    if not api_key or not api_key.strip():
        return None
    return api_key.strip()

class PDFActionRequest(BaseModel):
    session_id: str
    action: str
    text: Optional[str] = None
    model: Optional[str] = None
    language: Optional[str] = "English"
    file_name: Optional[str] = None
    api_key: Optional[str] = None

class NoteRequest(BaseModel):
    session_id: str
    content: str

class PromptRequest(BaseModel):
    session_id: str
    file_name: Optional[str] = None
    current_input: Optional[str] = ""
    model: Optional[str] = None
    language: Optional[str] = "English"
    api_key: Optional[str] = None

class WebSearchRequest(BaseModel):
    query: str

class WebFetchRequest(BaseModel):
    session_id: str
    url: str
    title: Optional[str] = ""

class WebRemoveRequest(BaseModel):
    session_id: str
    url: str

@app.post("/api/start_session")
async def start_session():
    session_id = str(uuid.uuid4())
    sessions[session_id] = {
        "engine": AnalysisEngine(),
        "files": [],
        "chat_history": [],
        "notes": []
    }
    return {"session_id": session_id}

@app.post("/api/upload")
async def upload_file(session_id: str, file: UploadFile = File(...), api_key: Optional[str] = None):

    if session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    
    session = sessions[session_id]
    engine = session["engine"]
    
    file_content = await file.read()
    filename = file.filename
    extension = filename.split(".")[-1].lower()
    
    if extension in ["csv", "xlsx", "xls", "json", "xml"]:
        llm = LLMClient(api_key=_resolve_key(api_key))
        result = await engine.load_data(file_content, extension, llm_client=llm)
        if "error" in result:
             raise HTTPException(status_code=400, detail=result["error"])
        
        # Perform analysis immediately
        analysis = engine.analyze_data(llm_client=llm)
        session["files"].append({"name": filename, "type": "structured", "analysis": analysis})
        return {"message": "File uploaded and analyzed", "analysis": analysis}
        
    elif extension == "pdf":
        result = engine.extract_text_from_pdf(file_content)
        if "error" in result:
             raise HTTPException(status_code=400, detail=result["error"])
        
        # Add AI analysis for PDFs
        llm = LLMClient(api_key=_resolve_key(api_key))
        text_sample = result["text"][:5000]
        ai_insights = await llm.ai_pre_analyze_data(text_sample, schema="PDF Document")
        
        pdf_analysis = {
            "ai_insights": ai_insights,
            "data_quality_score": 100,
            "shape": [len(result["text"].split()), 1],
            "visual_insights": []
        }
        
        session["files"].append({"name": filename, "type": "document", "content": result["text"], "analysis": pdf_analysis})
        return {"message": "PDF uploaded and text extracted", "analysis": pdf_analysis, "text_snippet": result["text"][:200]}
    
    else:
        raise HTTPException(status_code=400, detail="Unsupported file type")

class RemoveFileRequest(BaseModel):
    session_id: str
    file_name: str

@app.post("/api/remove_file")
async def remove_file(request: RemoveFileRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    session = sessions[request.session_id]
    before = len(session["files"])
    session["files"] = [f for f in session["files"] if f.get("name") != request.file_name]
    if len(session["files"]) == before:
        raise HTTPException(status_code=404, detail="File not found in session")
    return {"status": "removed", "file": request.file_name}

# ─── Web Search & Fetch Endpoints ───────────────────────────────────────────

@app.post("/api/web/search")
async def web_search(request: WebSearchRequest):
    """Search the web using DuckDuckGo and return results."""
    query = request.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query is required")

    results = []
    try:
        # Use DuckDuckGo HTML search (no API key needed)
        headers = {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36"
        }
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            # DuckDuckGo HTML endpoint
            resp = await client.get(
                "https://html.duckduckgo.com/html/",
                params={"q": query, "kl": "us-en"},
                headers=headers
            )
            if resp.status_code == 200:
                soup = BeautifulSoup(resp.text, "lxml")
                for result in soup.select(".result")[:8]:
                    title_el = result.select_one(".result__a")
                    snippet_el = result.select_one(".result__snippet")
                    if not title_el:
                        continue
                    title = title_el.get_text(strip=True)
                    href = title_el.get("href", "")
                    # DuckDuckGo wraps links, extract real URL
                    real_url = href
                    if "uddg=" in href:
                        import urllib.parse
                        qs = urllib.parse.urlparse(href).query
                        params = urllib.parse.parse_qs(qs)
                        real_url = params.get("uddg", [href])[0]
                        real_url = urllib.parse.unquote(real_url)
                    snippet = snippet_el.get_text(strip=True) if snippet_el else ""
                    if title and real_url and real_url.startswith("http"):
                        results.append({"title": title, "url": real_url, "snippet": snippet})
    except Exception as e:
        print(f"Web search error: {e}")

    if not results:
        # Fallback: return a descriptive error so frontend can show it
        raise HTTPException(status_code=502, detail="No results found. Try a different search term.")

    return {"results": results}


@app.post("/api/web/fetch")
async def web_fetch(request: WebFetchRequest):
    """Fetch a web page, extract clean text, and add it to the session.
    Strategy:
      1. Direct BeautifulSoup scrape (fast, works for open pages)
      2. Jina AI Reader (r.jina.ai) — free headless renderer, handles JS/bot-blocked sites
      3. Clear error message if both fail
    """
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")

    url = request.url.strip()
    if not url.startswith("http"):
        raise HTTPException(status_code=400, detail="Invalid URL")

    from urllib.parse import urlparse
    try:
        domain = urlparse(url).netloc.lower().replace("www.", "")
    except Exception:
        domain = ""

    browser_headers = {
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/122.0.0.0 Safari/537.36"
        ),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Cache-Control": "no-cache",
    }

    async def _scrape_direct(target_url: str) -> Optional[str]:
        """Try plain HTTP scrape with BeautifulSoup."""
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
                resp = await client.get(target_url, headers=browser_headers)
            if resp.status_code in (401, 403, 429):
                return None
            resp.raise_for_status()

            soup = BeautifulSoup(resp.text, "lxml")
            for tag in soup(["script", "style", "nav", "footer", "header",
                              "aside", "iframe", "noscript", "form", "button"]):
                tag.decompose()

            content_el = (
                soup.find("article") or
                soup.find("main") or
                soup.find(id=re.compile(r"content|main|body|article", re.I)) or
                soup.find("div", class_=re.compile(r"article|post|content|entry|body", re.I)) or
                soup.body
            )
            text = content_el.get_text(separator="\n", strip=True) if content_el else ""
            lines = [l.strip() for l in text.splitlines() if l.strip()]
            clean = "\n".join(lines)
            return clean if len(clean) >= 200 else None
        except Exception:
            return None

    async def _scrape_jina(target_url: str) -> Optional[Tuple[str, str]]:
        """Use Jina AI Reader — free, headless, handles JS and many bot-blocked sites."""
        jina_url = "https://r.jina.ai/" + target_url
        try:
            async with httpx.AsyncClient(timeout=40, follow_redirects=True) as client:
                resp = await client.get(jina_url, headers={
                    "Accept": "text/plain",
                    "X-Return-Format": "text",
                })
            if resp.status_code != 200:
                return None
            text = resp.text.strip()
            if len(text) < 100:
                return None
            # Jina returns "Title: ...\nURL: ...\n\n<content>"
            lines = text.splitlines()
            extracted_title = None
            content_start = 0
            for i, line in enumerate(lines):
                if line.startswith("Title:"):
                    extracted_title = line[6:].strip()
                if line.strip() == "" and i > 2:
                    content_start = i
                    break
            content = "\n".join(lines[content_start:]).strip()
            return content[:50000], extracted_title
        except Exception:
            return None

    try:
        title = request.title or url
        clean_text = None
        jina_title = None

        # Strategy 1: Direct scrape
        clean_text = await _scrape_direct(url)

        # Strategy 2: Jina Reader fallback
        if not clean_text:
            jina_result = await _scrape_jina(url)
            if jina_result:
                clean_text, jina_title = jina_result

        if not clean_text:
            raise HTTPException(
                status_code=422,
                detail=(
                    "Could not extract content from this page. "
                    "It may require login, or be entirely JavaScript-rendered with no public text. "
                    "Try pasting a Wikipedia, arXiv, or open blog URL instead."
                )
            )

        # Determine best title
        try:
            async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
                head_resp = await client.get(url, headers=browser_headers)
            soup_t = BeautifulSoup(head_resp.text, "lxml")
            page_title = soup_t.title.string.strip() if soup_t.title and soup_t.title.string else None
            title = page_title or jina_title or request.title or url
        except Exception:
            title = jina_title or request.title or url

        session = sessions[request.session_id]
        session["files"] = [f for f in session["files"] if not (f.get("type") == "web" and f.get("url") == url)]
        session["files"].append({
            "name": title,
            "url": url,
            "type": "web",
            "content": clean_text
        })

        return {"title": title, "url": url, "char_count": len(clean_text), "snippet": clean_text[:300]}

    except httpx.RequestError as e:
        raise HTTPException(status_code=502, detail=f"Could not reach the page: {str(e)}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Unexpected error: {str(e)}")


@app.post("/api/web/remove")
async def web_remove(request: WebRemoveRequest):
    """Remove a web source from the session."""
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    session = sessions[request.session_id]
    before = len(session["files"])
    session["files"] = [f for f in session["files"] if not (f.get("type") == "web" and f.get("url") == request.url)]
    return {"status": "removed", "removed": before - len(session["files"])}


@app.post("/api/chat")
async def chat(request: ChatRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    
    session = sessions[request.session_id]
    llm = LLMClient(api_key=_resolve_key(request.api_key))
    
    # Prepare context
    context = "Files uploaded:\n"
    
    # Filter files if active_file is specified
    active_file = request.details.get('active_file') if request.details else None
    
    files_to_process = session["files"]
    if active_file:
         files_to_process = [f for f in files_to_process if f['name'] == active_file]
         print(f"DEBUG: Filtering context for file: {active_file}")

    for f in files_to_process:
        context += f"### FILE: {f['name']} ({f['type']})\n"
        if f['type'] == 'structured':
            # Include both summary and raw data for precise retrieval
            context += "--- STATISTICAL SUMMARY ---\n"
            context += f"{json.dumps(f['analysis']['descriptive_stats'])}\n"
            
            # Access engine if available to get raw data
            engine = session["engine"]
            if engine:
                context += "--- RAW DATA SAMPLE (FIRST 100 ROWS) ---\n"
                context += f"{engine.get_raw_data_context(limit=100)}\n"
        elif f['type'] == 'document':
            # Use larger context for Deep Mode (up to ~330 pages)
            limit = 1000000 if request.mode == "deep" else 150000
            snippet = f['content'][:limit]
            context += f"--- DOCUMENT CONTENT ---\n{snippet}...\n"
        elif f['type'] == 'web':
            # Web sources
            limit = 100000 if request.mode == "deep" else 30000
            snippet = f['content'][:limit]
            context += f"--- WEB PAGE: {f.get('url', 'unknown')} ---\n{snippet}...\n"
            
    response = llm.chat_with_data(request.message, context, session["chat_history"], mode=request.mode, model=request.model, language=request.language)

    # Usage Logging
    try:
        log_file = "usage_log.csv"
        log_exists = os.path.exists(log_file)
        with open(log_file, "a") as f:
            if not log_exists:
                f.write("timestamp,session_id,model,mode,active_file,message_len,response_len\n")
            
            timestamp = datetime.now().isoformat()
            log_active_file = active_file if active_file else "ALL"
            f.write(f"{timestamp},{request.session_id},{request.model},{request.mode},{log_active_file},{len(request.message)},{len(response)}\n")
    except Exception as e:
        print(f"Logging failed: {e}")
    
    session["chat_history"].append({"role": "user", "content": request.message})
    session["chat_history"].append({"role": "assistant", "content": response})
    
    return {"response": response}

@app.post("/api/generate_report")
async def generate_report(request: ReportRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
        
    session = sessions[request.session_id]
    llm = LLMClient(api_key=_resolve_key(request.api_key))
    
    # context
    context = "Files uploaded:\n"
    for f in session["files"]:
        if f['type'] == 'structured':
            context += f"Structured Data Analysis: {json.dumps(f['analysis'])}\n"
        elif f['type'] == 'document':
             # Use larger context for Report
             context += f"Document Content: {f['content'][:30000]}...\n" # Largely increased limit

    report = llm.generate_deep_dive_report(context, request.instructions, model=request.model)
    
    return {"report": report}

@app.post("/api/generate_phd_report")
async def generate_phd_report(request: PhDReportRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
        
    session = sessions[request.session_id]
    llm = LLMClient(api_key=_resolve_key(request.api_key))
    
    # Build full context from all files
    context = "Files in session:\n"
    for f in session["files"]:
        if f['type'] == 'structured':
            context += f"[Structured Data] {f['name']}:\n"
            context += json.dumps(f['analysis'], indent=2)[:10000] + "\n"
        elif f['type'] == 'document':
            context += f"[Document] {f['name']}:\n"
            context += f['content'][:30000] + "\n"
    
    report = llm.generate_phd_report(context, topic=request.topic or "", model=request.model)
    return {"report": report}

@app.post("/api/report/generate_section")
async def generate_report_section(request: ReportSectionRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")

    session = sessions[request.session_id]
    llm = LLMClient(api_key=_resolve_key(request.api_key))

    # Build data context from session files
    data_context = "Session Data:\n"
    for f in session["files"]:
        if f['type'] == 'structured':
            data_context += f"[Data] {f['name']}: {json.dumps(f['analysis'].get('descriptive_stats', {}))[:3000]}\n"
        elif f['type'] == 'document':
            data_context += f"[Document] {f['name']}: {f['content'][:5000]}\n"

    notes_clause = f"\nAdditional notes/focus from user: {request.notes}" if request.notes else ""
    context_clause = f"\nEXISTING REPORT CONTEXT (what has already been written):\n{request.existing_report_context[:3000]}" if request.existing_report_context else ""

    prompt = f"""You are a PhD-level academic researcher. Write a SINGLE new report section titled:

## {request.section_title}

Write this section as flowing academic paragraphs (not bullet points). Be thorough, substantive, and scholarly.
Use evidence from the data/document context provided.
The section should naturally fit into an existing research report.
{notes_clause}
{context_clause}

DATA CONTEXT:
{data_context}

Output ONLY the section content (start with ## {request.section_title}), nothing else.
"""
    try:
        from openai import OpenAI
        client = OpenAI(base_url="https://openrouter.ai/api/v1", api_key=llm.api_key)
        response = client.chat.completions.create(
            model=request.model or llm.model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.65,
            max_tokens=1500
        )
        section_text = response.choices[0].message.content
        return {"section": section_text}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Section generation failed: {str(e)}")

@app.post("/api/report/edit_section")
async def edit_report_section(request: ReportSectionEditRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    llm = LLMClient()
    prompt = f"""You are a PhD-level academic researcher and expert editor.

The user wants to EDIT an existing section of a research report.

Section name: "{request.section_name}"

CURRENT SECTION CONTENT:
{request.current_content}

EDIT INSTRUCTIONS FROM USER:
{request.edit_instruction}

Rewrite this section incorporating the requested changes. Keep the same academic, paragraph-based style.
Start with the heading ## {request.section_name}
Output ONLY the rewritten section, nothing else.
"""
    try:
        from openai import OpenAI
        client = OpenAI(base_url="https://openrouter.ai/api/v1", api_key=llm.api_key)
        response = client.chat.completions.create(
            model=request.model or llm.model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.6,
            max_tokens=1500
        )
        return {"section": response.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Edit failed: {str(e)}")

@app.post("/api/pdf/action")
async def pdf_action(request: PDFActionRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
        
    session = sessions[request.session_id]
    llm = LLMClient()
    
    context = ""
    if request.file_name:
        for f in session["files"]:
            if f['name'] == request.file_name and f['type'] == 'document':
                # Allow up to ~330 pages (1M chars) for full document summaries
                context += f['content'][:1000000]
                break

    if request.action == "summary":
        result = llm.generate_pdf_summary(context, model=request.model, language=request.language)
    elif request.action == "explain":
        result = llm.explain_text(request.text, context, model=request.model, language=request.language)
    elif request.action == "related":
        result = llm.get_related_papers(request.text, model=request.model, language=request.language)
    else:
        raise HTTPException(status_code=400, detail="Invalid action")
        
    return {"result": result}

class PageRequest(BaseModel):
    session_id: str
    page: int
    file_name: Optional[str] = None

@app.post("/api/pdf/page")
async def get_pdf_page(request: PageRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
        
    session = sessions[request.session_id]
    context = ""
    for f in session["files"]:
        if f['type'] == 'document':
            if request.file_name and f['name'] != request.file_name:
                continue
            context += f['content'] + "\n"
            
    # Search for [Page X] ... up to next [Page Y] or End
    import re
    # We want to match exactly [Page {request.page}] and capture everything up to the next [Page ...
    pattern = rf"\[Page {request.page}\](.*?)(?=\[Page \d+\]|\Z)"
    match = re.search(pattern, context, re.DOTALL | re.IGNORECASE)
    
    if match:
        text = match.group(1).strip()
        if not text:
            return {"page": request.page, "text": "Page is empty or contains only unreadable elements."}
        return {"page": request.page, "text": text}
    
    return {"page": request.page, "text": "Page content could not be found in the loaded documents."}

@app.get("/api/notes/{session_id}")
async def get_notes(session_id: str):
    if session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"notes": sessions[session_id].get("notes", [])}

@app.post("/api/notes")
async def add_note(request: NoteRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    if "notes" not in sessions[request.session_id]:
        sessions[request.session_id]["notes"] = []
    
    note = {
        "id": str(uuid.uuid4()),
        "content": request.content,
        "timestamp": datetime.now().isoformat()
    }
    sessions[request.session_id]["notes"].append(note)
    return {"status": "success", "note": note}

@app.delete("/api/notes/{session_id}/{note_id}")
async def delete_note(session_id: str, note_id: str):
    if session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    if "notes" in sessions[session_id]:
        sessions[session_id]["notes"] = [n for n in sessions[session_id]["notes"] if n["id"] != note_id]
    return {"status": "success"}

@app.post("/api/prompts/suggestions")
async def get_prompt_suggestions(request: PromptRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
        
    session = sessions[request.session_id]
    llm = LLMClient()
    
    context = ""
    if request.file_name:
        for f in session["files"]:
            if f['name'] == request.file_name:
                if f['type'] == 'document':
                    context += f['content'][:5000] # Use smaller context for speed
                elif f['type'] == 'structured':
                    context += json.dumps(f['analysis'].get('descriptive_stats', {}))
                break
    else:
        # Include summary of all files if no specific file selected
        for f in session["files"]:
            if f['type'] == 'structured':
                context += f"Data File: {f['name']}\n"
            elif f['type'] == 'document':
                 context += f"PDF Document: {f['name']}\n"

    suggestions = llm.generate_contextual_prompts(
        data_context=context, 
        current_input=request.current_input, 
        model=request.model, 
        language=request.language
    )
    
    return {"suggestions": suggestions}

class SectionRequest(BaseModel):
    session_id: str
    file_name: str

class AnalyzeSectionsRequest(BaseModel):
    session_id: str
    file_name: str
    section_indices: List[int]
    question: Optional[str] = "Summarize and explain these sections in detail."
    model: Optional[str] = None
    language: Optional[str] = "English"
    api_key: Optional[str] = None


@app.post("/api/pdf/sections")
async def get_pdf_sections(request: SectionRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    
    session = sessions[request.session_id]
    target = None
    for f in session["files"]:
        if f["name"] == request.file_name and f["type"] == "document":
            target = f
            break
    
    if not target:
        raise HTTPException(status_code=404, detail="PDF not found in session")
    
    raw_text = target["content"]
    
    # Split by [Page X] markers
    import re
    pages = re.split(r'\[Page (\d+)\]', raw_text)
    
    sections = []
    i = 1  # skip first empty element
    while i < len(pages):
        page_num = int(pages[i])
        page_text = pages[i + 1].strip() if i + 1 < len(pages) else ""
        if page_text:
            # Try to extract a meaningful title from the first line
            lines = page_text.split('\n')
            title_line = lines[0].strip()[:80] if lines else f"Page {page_num}"
            preview = page_text[:200].replace('\n', ' ')
            sections.append({
                "index": len(sections),
                "page": page_num,
                "title": title_line if title_line else f"Page {page_num}",
                "preview": preview,
                "content": page_text
            })
        i += 2
    
    return {"sections": sections}

@app.post("/api/pdf/analyze-sections")
async def analyze_sections(request: AnalyzeSectionsRequest):
    if request.session_id not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    
    session = sessions[request.session_id]
    target = None
    for f in session["files"]:
        if f["name"] == request.file_name and f["type"] == "document":
            target = f
            break
    
    if not target:
        raise HTTPException(status_code=404, detail="PDF not found")
    
    # Get sections content
    raw_text = target["content"]
    import re
    pages = re.split(r'\[Page (\d+)\]', raw_text)
    
    all_sections = []
    i = 1
    while i < len(pages):
        page_num = int(pages[i])
        page_text = pages[i + 1].strip() if i + 1 < len(pages) else ""
        if page_text:
            all_sections.append({"page": page_num, "content": page_text})
        i += 2
    
    # Combine selected sections
    selected_text = ""
    for idx in request.section_indices:
        if 0 <= idx < len(all_sections):
            s = all_sections[idx]
            selected_text += f"[Page {s['page']}]\n{s['content']}\n\n"
    
    if not selected_text:
        raise HTTPException(status_code=400, detail="No valid sections selected")
    
    llm = LLMClient(api_key=_resolve_key(request.api_key))
    response = llm.chat_with_data(
        user_query=request.question,
        data_context=selected_text,
        chat_history=[],
        model=request.model,
        language=request.language
    )
    
    return {"response": response}

# ─── DOCX Export Endpoint ─────────────────────────────────────────────────────
class DocxExportRequest(BaseModel):
    markdown: str
    filename: Optional[str] = "export"

@app.post("/api/export/docx")
async def export_docx(request: DocxExportRequest):
    """Convert markdown text to a proper .docx file and return for download."""
    from docx import Document
    from docx.shared import Pt, RGBColor, Inches
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    doc = Document()

    # Set page margins
    for section in doc.sections:
        section.top_margin = Inches(1)
        section.bottom_margin = Inches(1)
        section.left_margin = Inches(1.2)
        section.right_margin = Inches(1.2)

    def add_run_with_style(paragraph, text):
        """Parse inline **bold** and *italic* markdown within a text fragment."""
        # Split on bold/italic markers
        parts = re.split(r'(\*\*.*?\*\*|\*.*?\*|`.*?`)', text)
        for part in parts:
            if part.startswith('**') and part.endswith('**'):
                run = paragraph.add_run(part[2:-2])
                run.bold = True
            elif part.startswith('*') and part.endswith('*') and len(part) > 2:
                run = paragraph.add_run(part[1:-1])
                run.italic = True
            elif part.startswith('`') and part.endswith('`') and len(part) > 2:
                run = paragraph.add_run(part[1:-1])
                run.font.name = 'Courier New'
                run.font.size = Pt(10)
            elif part:
                paragraph.add_run(part)

    lines = request.markdown.split('\n')
    i = 0
    while i < len(lines):
        line = lines[i]

        # Headings
        if line.startswith('### '):
            p = doc.add_heading(line[4:].strip(), level=3)
        elif line.startswith('## '):
            p = doc.add_heading(line[3:].strip(), level=2)
        elif line.startswith('# '):
            p = doc.add_heading(line[2:].strip(), level=1)
        # Horizontal rule
        elif line.strip() in ('---', '***', '___'):
            doc.add_paragraph('─' * 60)
        # Unordered list
        elif re.match(r'^[\-\*\+] ', line):
            p = doc.add_paragraph(style='List Bullet')
            add_run_with_style(p, line[2:].strip())
        # Ordered list
        elif re.match(r'^\d+\. ', line):
            p = doc.add_paragraph(style='List Number')
            add_run_with_style(p, re.sub(r'^\d+\.\s*', '', line).strip())
        # Blockquote
        elif line.startswith('> '):
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.4)
            run = p.add_run(line[2:].strip())
            run.italic = True
            run.font.color.rgb = RGBColor(0x55, 0x55, 0x55)
        # Empty line → paragraph break
        elif line.strip() == '':
            doc.add_paragraph('')
        # Normal paragraph
        else:
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            add_run_with_style(p, line.strip())

        i += 1

    # Save to in-memory buffer
    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)

    safe_name = re.sub(r'[^\w\-]', '_', request.filename) or 'export'
    headers = {'Content-Disposition': f'attachment; filename="{safe_name}.docx"'}
    return StreamingResponse(
        buf,
        media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        headers=headers
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
