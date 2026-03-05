
import pandas as pd
import numpy as np
import io
import json
from pypdf import PdfReader

class AnalysisEngine:
    def __init__(self):
        self.data = None
        self.metadata = {}
        self.ai_pre_analysis = None

    async def load_data(self, file_content, file_type, llm_client=None):
        """
        Loads data into a Pandas DataFrame.
        Supported types: csv, xlsx, json, xml.
        """
        try:
            if file_type == "csv":
                # Improved CSV loading with delimiter and encoding detection
                try:
                    # Try common delimiters if comma fails
                    self.data = pd.read_csv(io.BytesIO(file_content), encoding='utf-8')
                except:
                    try:
                        self.data = pd.read_csv(io.BytesIO(file_content), sep=None, engine='python', encoding='latin1')
                    except Exception as e:
                        return {"error": f"Failed to parse CSV: {str(e)}"}
            elif file_type in ["xlsx", "xls"]:
                self.data = pd.read_excel(io.BytesIO(file_content))
            elif file_type == "json":
                self.data = pd.read_json(io.BytesIO(file_content))
            elif file_type == "xml":
                self.data = pd.read_xml(io.BytesIO(file_content))
            else:
                return {"error": "Unsupported file format for structured data."}
            
            # Performance Optimized AI Pre-analysis (Renaming + Classification in 1 call)
            if llm_client and self.data is not None:
                # Always trigger pre-analysis to get classification, even if no Unnamed columns
                sample_str = self.data.head(10).to_string()
                self.ai_pre_analysis = await llm_client.ai_pre_analyze_data(sample_str)
                
                if self.ai_pre_analysis and "column_renames" in self.ai_pre_analysis:
                    new_names = self.ai_pre_analysis["column_renames"]
                    if new_names:
                        self.data.rename(columns=new_names, inplace=True)

            # Basic cleaning
            self.data = self.data.convert_dtypes() # Convert to best possible dtypes
            return {"success": True, "shape": self.data.shape, "columns": list(self.data.columns)}
        except Exception as e:
            return {"error": str(e)}

    def extract_text_from_pdf(self, file_content):
        """
        Extracts text from PDF files, including page numbers for citations.
        """
        try:
            reader = PdfReader(io.BytesIO(file_content))
            text = ""
            for i, page in enumerate(reader.pages):
                page_text = page.extract_text()
                if page_text:
                    text += f"[Page {i + 1}]\n{page_text}\n\n"
            return {"success": True, "text": text}
        except Exception as e:
            return {"error": str(e)}

    def analyze_data(self, llm_client=None):
        """
        Performs statistical analysis on the loaded DataFrame.
        Returns a dictionary of results.
        Now includes AI-driven classification.
        """
        if self.data is None:
            return {"error": "No data loaded."}

        analysis = {}

        # 1. Schema Understanding
        analysis["schema"] = {col: str(dtype) for col, dtype in self.data.dtypes.items()}
        analysis["shape"] = self.data.shape

        # 2. Missing Value Analysis
        analysis["missing_values"] = self.data.isnull().sum().to_dict()
        
        # 3. Descriptive Statistics
        desc_stats = self.data.describe(include='all').to_dict()
        analysis["descriptive_stats"] = self._clean_dict(desc_stats)

        # 4. Correlation Analysis
        numeric_data = self.data.select_dtypes(include=[np.number])
        if not numeric_data.empty:
            corr_matrix = numeric_data.corr().to_dict()
            analysis["correlation"] = self._clean_dict(corr_matrix)
        else:
            analysis["correlation"] = "No numeric columns for correlation."

        # 5. Outlier Detection
        outliers = {}
        if not numeric_data.empty:
            for col in numeric_data.columns:
                Q1 = numeric_data[col].quantile(0.25)
                Q3 = numeric_data[col].quantile(0.75)
                IQR = Q3 - Q1
                lower = Q1 - 1.5 * IQR
                upper = Q3 + 1.5 * IQR
                outliers[col] = int(((numeric_data[col] < lower) | (numeric_data[col] > upper)).sum())
        analysis["outliers"] = outliers

        # 6. Data Quality Score
        total_cells = self.data.size
        missing_cells = self.data.isnull().sum().sum()
        quality_score = max(0, 100 - (missing_cells / total_cells * 100)) if total_cells > 0 else 0
        analysis["data_quality_score"] = round(quality_score, 2)

        # 7. AI Classification (Using cached pre-analysis if available)
        if self.ai_pre_analysis:
            analysis["ai_insights"] = {
                "classifications": self.ai_pre_analysis.get("classifications", {}),
                "summary": self.ai_pre_analysis.get("summary", "Analysis complete.")
            }
        elif llm_client:
            schema_str = str(analysis["schema"])
            sample_data = self.data.head(5).to_string()
            # fallback if pre_analysis was skipped
            analysis["ai_insights"] = llm_client.ai_classify_data(schema_str, sample_data)
        else:
            analysis["ai_insights"] = {
                "classifications": {
                    "Analysis Type": "Statistical (Basic)",
                    "AI Classification": "Enable AI to see deeper context"
                },
                "summary": "This dataset contains basic tabular information. Connect AI for advanced classification."
            }

        # 8. Distribution Data for Visuals
        insights = []
        
        # Trend Detection Logic
        date_cols = self.data.select_dtypes(include=['datetime64', 'datetime']).columns.tolist()
        if not date_cols:
            for col in self.data.select_dtypes(include=['object', 'string']).columns:
                try:
                    sample = self.data[col].dropna().head(10)
                    if sample.astype(str).str.match(r'^\d{4}-\d{2}-\d{2}').all():
                        self.data[col] = pd.to_datetime(self.data[col])
                        date_cols.append(col)
                        break
                except: continue

        if date_cols and not numeric_data.empty:
            date_col = date_cols[0]
            num_col = numeric_data.columns[0]
            trend = self.data.groupby(self.data[date_col].dt.date)[num_col].mean().tail(30)
            insights.append({
                "column": f"{num_col} over {date_col}",
                "type": "trend",
                "label": f"Trend Analysis: {num_col}",
                "labels": [str(d) for d in trend.index],
                "values": trend.values.tolist()
            })

        # histograms
        for col in numeric_data.columns:
            if any(ins["column"].startswith(col) for ins in insights if ins["type"] == "trend"):
                continue
            counts, bins = np.histogram(self.data[col].dropna(), bins=10)
            insights.append({
                "column": col,
                "type": "numeric",
                "label": f"Distribution of {col}",
                "labels": [f"{round(bins[i], 1)}-{round(bins[i+1], 1)}" for i in range(len(bins)-1)],
                "values": counts.tolist()
            })

        # categorical
        categorical_data = self.data.select_dtypes(include=['object', 'category', 'string'])
        for col in categorical_data.columns:
            if self.data[col].nunique() < 25: 
                top_v = self.data[col].value_counts().head(8)
                total = self.data[col].count()
                insights.append({
                    "column": col,
                    "type": "categorical",
                    "label": f"Categorical Breakdown: {col}",
                    "labels": top_v.index.tolist(),
                    "values": top_v.values.tolist(),
                    "shares": [round((v/total)*100, 1) for v in top_v.values.tolist()]
                })
        
        analysis["visual_insights"] = insights
        return analysis

    def _clean_dict(self, d):
        """
        Recursively replaces NaN/Infinity with None/String for JSON serialization.
        """
        if isinstance(d, dict):
            return {k: self._clean_dict(v) for k, v in d.items()}
        elif isinstance(d, list):
            return [self._clean_dict(v) for v in d]
        elif isinstance(d, float):
            if np.isnan(d):
                return None
            if np.isinf(d):
                return "Infinity"
            return d
        else:
            return d

    def get_data_context(self):
        """
        Returns a string summary of the data for LLM context.
        """
        if self.data is None:
            return "No structured data loaded."
        
        analysis = self.analyze_data()
        return json.dumps(analysis, indent=2)

    def get_raw_data_context(self, limit=100):
        """
        Returns a sample of the raw data as a string (CSV/JSON) for precise retrieval.
        """
        if self.data is None:
            return "No raw data available."
        
        # Return first N rows to keep context management sane but useful
        return self.data.head(limit).to_csv(index=False)
