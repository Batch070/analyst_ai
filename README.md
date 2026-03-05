# Data Agent & PDF Analysis Workspace
Welcome to the Data Agent & PDF Analysis Workspace! This robust Python-based AI application (powered by FastAPI, pandas, and BeautifulSoup) is designed to act as your intelligent assistant for a variety of knowledge management and analysis tasks.

Whether you are seeking statistical insights from raw datasets, demanding deep summaries of extensive research PDFs, or fetching clean content from complex web pages, this application centralizes those workflows into a unified, interactive chat interface.

---

## 🚀 Key Features

### 1. 📊 Structured Data Analysis (CSV, XLSX, JSON, XML)
- **Automatic Ingestion:** Upload any standard structured data file format.
- **Statistical Summaries:** The engine automatically calculates Descriptive Statistics, Missing Values, Outliers, and Correlation Matrices.
- **AI Classification:** The system automatically categorizes your data schema and infers feature meanings via LLM pre-analysis.
- **Data Visualizations:** Generate instant Distribution & Trend visualizations (histograms, categorical breakdowns, time-series) available for charts in the frontend.
- **Conversational Queries:** Use the chat to ask direct questions about your data (e.g., *"What is the average revenue per user?"*).

### 2. 📄 Advanced PDF Analysis & Reading
- **Full-Text Extraction:** Upload PDFs to extract their full textual content.
- **Context-Aware Chat:** Ask questions regarding the document utilizing context retrieval. The assistant uses up to 1,000,000 characters of context for deep reasoning when "Deep Search" mode is active.
- **Targeted Insights:** Generate high-level summaries, explain complex technical jargon, or request specific page extractions (e.g., *"Explain the main thesis discussed on page 12"*).

### 3. 🌐 Web Fetching & Search Integration
- **DuckDuckGo Search:** Direct integration for searching the web efficiently within the tool.
- **Intelligent Web Scraping:** The application utilizes a dual-strategy approach: it first attempts a direct BeautifulSoup scrape to pull clean readable content from articles and blogs.
- ***Jina AI Reader Fallback:*** For heavily JavaScript-rendered websites or sites with strict bot-blocking measures, it falls back to the Jina AI Reader (a headless rendering engine) to ensure successful content extraction.

### 4. 📝 Deep Dive & PhD Report Generation
- **Automated Research Reports:** Compile extensive, multi-section reports drawing from all uploaded files (data, PDFs, and web articles) currently in your session.
- **Section Generation & Editing:** Instruct the AI to act as a PhD-level researcher to write sophisticated academic text, targeting specific report sections, or rewrite existing sections based on iterative feedback.
- **Smart Prompts:** Contextual UI prompt suggestions generated automatically to help guide your investigation.

---

## 🛠️ Installation & Setup

### Prerequisites
- Python 3.9+
- A valid LLM API Key (defaulting to [OpenRouter](https://openrouter.ai/) for model access, configured for large context models).

### 1. Clone & Set Up Virtual Environment

It is highly recommended to run this project inside a Python virtual environment to manage dependencies locally.
```bash
cd /Users/mac/Desktop/ashish2
python3 -m venv venv
source venv/bin/activate
```

### 2. Install Dependencies
```bash
pip install -r requirements.txt
```

### 3. Configuration Setup
Create a `.env` file in the root directory and add your API credentials:
```env
OPENROUTER_API_KEY=your_api_key_here
```
*(Note: Users can also input their API key dynamically in the frontend UI).*

---

## 🏃 Running the Application

There are two primary ways to start the server:

### Option A: Using the Startup Script (Recommended)
Simply execute the provided shell script to start the Uvicorn server:
```bash
bash start.sh
```

### Option B: Manual Startup
Run the exact Uvicorn command if you wish to adjust host/port settings:
```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
Once the server is running, the application will be accessible at: `http://localhost:8000/`

---

## 📁 Project Architecture & Files

The backend follows a distinct separation of concerns:
* **`main.py`**: The FastAPI application entry point containing all routing logic, session management, and HTTP endpoints.
* **`analysis_engine.py`**: Handles incoming file streams. Responsible for Pandas parsing, statistical processing, outlier detection, and PdfReader text extraction. 
* **`llm_client.py`**: The AI interface class. Translates user requests (Chat, Report Generation, PDF Summaries, Prompt Suggestions) into structured API calls for the configured LLM API.
* **`static/`**: Houses the frontend CSS, Javascript (`app.js`), and `index.html`.

### Note on Sessions
Currently, sessions are tracked via UUIDs in an *in-memory dictionary* (for demonstration purposes). A server restart **will clear active session data**. For a production deployment, consider integrating a persistence layer like Redis or PostgreSQL.

### Usage Logging
Interaction metrics (User, Model choice, Message Length, Timestamps) are continuously logged into `usage_log.csv` located in the root directory for analytics purposes.

---

## ⚠️ Troubleshooting

1. **"Could not extract content from this page..." error during web fetch.**
   * This typically means the target site is heavily protected (e.g. Cloudflare) preventing both the standard BeautifulSoup scrape and the Jina headless request. Try finding the raw article text on another accessible domain.
   
2. **Missing Dependencies Error**
   * Double check that your `venv` is active via `source venv/bin/activate` before running `pip install` and `uvicorn`.

3. **LLM Connection Errors**
   * Verify your `.env` contains the correct `OPENROUTER_API_KEY`. Check your OpenRouter dashboard for rate limits or credit balances.
