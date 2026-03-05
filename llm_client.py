
import os
import json
import re
import requests
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

class LLMClient:
    def __init__(self, api_key=None):
        self.api_key = api_key or os.getenv("OPENROUTER_API_KEY")
        if not self.api_key:
            print("WARNING: OPENROUTER_API_KEY not found in environment variables and no custom key provided.")
        
        self.client = OpenAI(
            base_url="https://openrouter.ai/api/v1",
            api_key=self.api_key,
        )
        self.model = "stepfun/step-3.5-flash:free"

    def chat_with_data(self, user_query, data_context, chat_history=[], mode="standard", model=None, language="English"):
        """
        Generates a response based on the user query and data context.
        Mode: 'standard' (conversational), 'research' (concise), 'deep' (comprehensive).
        """
        system_prompt = self._get_system_prompt(mode)
        target_model = model or self.model

        # Prepend language instruction to the system prompt so it is always respected
        if language and language.lower() != "english":
            system_prompt = f"CRITICAL INSTRUCTION: You must respond ENTIRELY in the {language} language. Do not use English at all.\n\n" + system_prompt

        messages = [{"role": "system", "content": system_prompt}]

        # Add chat history context
        for msg in chat_history:
            messages.append(msg)

        # Add current context and query
        context_str = f"CURRENT DATA CONTEXT:\n{data_context}\n\nUSER QUERY: {user_query}"
        messages.append({"role": "user", "content": context_str})

        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=messages,
                temperature=0.7, 
                max_tokens=2000
            )
            return response.choices[0].message.content
        except Exception as e:
            return f"Error communicating with LLM: {str(e)}"

    def generate_deep_dive_report(self, data_context, user_instructions="", model=None):
        """
        Generates a structured deep-dive analysis report.
        """
        system_prompt = self._get_system_prompt("deep")
        target_model = model or self.model
        report_prompt = f"""
        TASK: Perform a DEEP-DIVE ANALYSIS on the provided data context.
        
        STRICT FORMAT REQUIREMENTS:
        You must produce a long-form, multi-section analytical report.
        
        Structure:
        1. Overview (Context, Objective, Scope)
        2. Dataset Analysis (Description, Structure, Suitability, Risks)
        3. Problem Understanding (Why this matters, Limitations)
        4. Methodology (Approach, Assumptions)
        5. Results Interpretation (What results mean, NOT just numbers)
        6. Critical Evaluation (Weaknesses, Risks, Bias, Leakage - BE CRITICAL)
        7. Research Gaps (What is missing/uncertain)
        8. Problem-Solution Fit (Does it actually solve the problem?)
        9. Future Improvements (Technically grounded suggestions)
        10. What Cannot Be Concluded (Boundaries of evidence)
        11. Confidence Assessment (High/Medium/Low + Justification)

        DATA CONTEXT:
        {data_context}
        
        USER INSTRUCTIONS:
        {user_instructions}
        
        Output formatted in Markdown.
        """
        
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": report_prompt}
        ]

        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=messages,
                temperature=0.5,
                max_tokens=4000
            )
            return response.choices[0].message.content
        except Exception as e:
            return f"Error generating report: {str(e)}"

    async def ai_pre_analyze_data(self, sample_data, schema=None, model=None):
        """
        Combines column renaming suggestion and data classification into a SINGLE LLM call for performance.
        """
        target_model = model or self.model
        prompt = f"""
        TASK: Analyze this dataset sample to help with initial processing and classification.
        
        SCHEMA: {schema if schema else "Not provided"}
        SAMPLE DATA:
        {sample_data}
        
        OUTPUT FORMAT (Strict JSON):
        {{
            "column_renames": {{
                "Unnamed: 1": "Actual Header Name",
                "Unnamed: 2": "Actual Header Name"
            }},
            "classifications": {{
                "Dataset Type": "e.g., Financial, Scientific, Retail, etc.",
                "Primary Entity": "e.g., Customers, Transactions, Patients",
                "Data Sensitivity": "e.g., High (PII), Medium, Low",
                "Complexity": "e.g., High, Moderate, Simple"
            }},
            "summary": "A 2-sentence expert summary of what this data represents."
        }}
        Only suggest 'column_renames' for columns currently named 'Unnamed: X' or obviously generic headers.
        """
        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.1
            )
            content = response.choices[0].message.content
            json_match = re.search(r'\{.*\}', content, re.DOTALL)
            if json_match:
                return json.loads(json_match.group(0))
            return json.loads(content)
        except Exception as e:
            print(f"AI Pre-analysis failed: {e}")
            return None

    def ai_classify_data(self, schema, sample_data, model=None):
        """
        Fallback classification method if pre-analysis was skipped.
        """
        target_model = model or self.model
        prompt = f"""
        TASK: Classify this dataset. 
        SCHEMA: {schema}
        SAMPLE DATA:
        {sample_data}
        
        OUTPUT FORMAT (Strict JSON):
        {{
            "classifications": {{
                "Dataset Type": "e.g., Financial",
                "Primary Entity": "e.g., Customers",
                "Data Sensitivity": "Medium",
                "Complexity": "Simple"
            }},
            "summary": "Expert summary here."
        }}
        """
        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.1
            )
            content = response.choices[0].message.content
            json_match = re.search(r'\{.*\}', content, re.DOTALL)
            if json_match:
                return json.loads(json_match.group(0))
            return json.loads(content)
        except Exception as e:
            print(f"Fallback AI Classification failed: {e}")
            return None

    def generate_pdf_summary(self, data_context, model=None, language="English"):
        """
        Generates a section-wise or structural summary of a PDF document.
        """
        target_model = model or self.model
        system_prompt = self._get_system_prompt("research")
        prompt = f"""
        TASK: Generate a comprehensive, core summary for the following document text.
        Format the summary as a cohesive paragraph or set of paragraphs like a NotebookLM overview, rather than a list of bullet points.
        Do NOT append "[Page X]" after every sentence. Provide a fluid, high-level synthesis of the key themes, findings, and conclusions.
        
        DATA CONTEXT:
        {data_context}
        """
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt}
        ]
        if language and language.lower() != "english":
            messages.append({"role": "system", "content": f"IMPORTANT: You must respond entirely in the {language} language."})

        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=messages,
                temperature=0.5,
                max_tokens=2000
            )
            return response.choices[0].message.content
        except Exception as e:
            return f"Error generating summary: {str(e)}"

    def explain_text(self, highlighted_text, data_context="", model=None, language="English"):
        """
        Generates a simplified explanation for highlighted complex text.
        """
        target_model = model or self.model
        system_prompt = self._get_system_prompt("standard")
        prompt = f"""
        TASK: Explain the following highlighted text in simple, easy-to-understand terms. 
        Assume the reader is a bright beginner. Use analogies if helpful.
        
        HIGHLIGHTED TEXT:
        "{highlighted_text}"
        
        BROADER DOCUMENT CONTEXT (Optional):
        {data_context}
        """
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt}
        ]
        if language and language.lower() != "english":
            messages.append({"role": "system", "content": f"IMPORTANT: You must respond entirely in the {language} language."})

        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=messages,
                temperature=0.5,
                max_tokens=1000
            )
            return response.choices[0].message.content
        except Exception as e:
            return f"Error explaining text: {str(e)}"
            
    def get_related_papers(self, highlighted_text, model=None, language="English"):
        """
        Extracts keywords from highlighted text and searches Semantic Scholar APIs for related papers.
        """
        target_model = model or self.model
        prompt = f"""
        TASK: Extract 2-3 highly specific search query keywords from the following text to find related academic papers.
        Output ONLY the raw search query string, nothing else.
        
        TEXT:
        "{highlighted_text}"
        """
        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.3,
                max_tokens=50
            )
            query = response.choices[0].message.content.strip()
            query = query.replace('"', '').replace("'", "")
            
            api_url = f"https://api.semanticscholar.org/graph/v1/paper/search?query={query}&limit=3&fields=title,authors,year,url,abstract"
            r = requests.get(api_url)
            if r.status_code == 200:
                data = r.json()
                papers = data.get('data', [])
                if not papers:
                    return f"No related papers found for keywords: {query}"
                    
                result = f"### Related Papers for: *{query}*\n\n"
                for p in papers:
                    title = p.get('title', 'Unknown Title')
                    year = p.get('year', 'Unknown Year')
                    url = p.get('url', '#')
                    authors = ", ".join([a.get('name', '') for a in p.get('authors', [])])[:50]
                    if len(p.get('authors', [])) > 3:
                        authors += "..."
                    abstract = p.get('abstract', 'No abstract available.')
                    if abstract and len(abstract) > 300:
                        abstract = abstract[:300] + "..."
                        
                    result += f"**[{title}]({url})** ({year})\n"
                    result += f"*{authors}*\n"
                    result += f"{abstract}\n\n"
                
                # Optional translation step if needed could be added here
                return result
            else:
                return f"Error fetching from Semantic Scholar: HTTP {r.status_code}"
                
        except Exception as e:
            return f"Error finding related papers: {str(e)}"

    def generate_contextual_prompts(self, data_context, current_input="", model=None, language="English"):
        """
        Generates 3-4 context-aware query suggestions for the autocomplete feature based on what the user is typing.
        """
        target_model = model or self.model
        prompt = f"""
        TASK: You are an intelligent autocomplete assistant for a data analysis application.
        Based on the provided DATA CONTEXT and what the user has currently typed (CURRENT INPUT), suggest 3-4 professional, relevant, and specific questions or commands the user could ask.
        Ensure these suggestions are highly specific to the DATA CONTEXT provided.
        
        DATA CONTEXT:
        {data_context}
        
        CURRENT INPUT:
        "{current_input}"
        
        OUTPUT FORMAT (Strict JSON Array of strings):
        [
            "What are the main findings regarding X?",
            "Can you explain the methodology used in section Y?",
            "Summarize the key differences between A and B."
        ]
        """
        messages=[{"role": "user", "content": prompt}]
        if language and language.lower() != "english":
            messages.append({"role": "system", "content": f"IMPORTANT: You must respond entirely in the {language} language."})

        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=messages,
                temperature=0.3,
                max_tokens=200
            )
            content = response.choices[0].message.content
            json_match = re.search(r'\[.*\]', content, re.DOTALL)
            if json_match:
                return json.loads(json_match.group(0))
            return json.loads(content)
        except Exception as e:
            print(f"Error generating contextual prompts: {e}")
            return [
                 "Summarize the key findings.",
                 "Explain the methodology.",
                 "What are the limitations mentioned?"
            ]

    def generate_phd_report(self, data_context, topic="", model=None):
        """
        Generates a PhD-level academic research report in structured, flowing prose paragraphs.
        Covers all canonical research paper sections: Abstract, Introduction, Literature Context,
        Methodology, Findings & Discussion, Critical Analysis, Implications, Limitations,
        Future Research Directions, and Conclusion.
        """
        target_model = model or self.model
        topic_clause = f"Focus the report on the following research topic/angle: {topic}." if topic else ""

        system_prompt = """
        You are an elite PhD-level academic researcher, experienced in writing peer-reviewed journal articles,
        doctoral dissertations, and institutional research reports. You think rigorously, write with academic
        precision, and are meticulous about evidence-based argumentation.

        YOUR WRITING STYLE IS:
        - Flowing, well-structured academic PARAGRAPHS — NOT bullet points or numbered lists inside sections.
        - Each section begins with a topic sentence, develops ideas logically, and ends with a transition or synthesis.
        - Language is formal, precise, and scholarly — as if reviewed by a doctoral committee.
        - You support claims with evidence drawn strictly from the provided data/document context.
        - You are honest about uncertainty and limitations.
        - Using [Page X] citations wherever page-marked content is referenced.
        """

        report_prompt = f"""
        TASK: Write a comprehensive PhD-level academic research report based on the provided data/document context.
        {topic_clause}

        MANDATORY STRUCTURE — produce each section as a rich, multi-sentence academic PARAGRAPH (not bullet points):

        ## Abstract
        A concise, self-contained paragraph (150–200 words) summarising the study's purpose, methodology, 
        principal findings, and significance. Written in past tense, impersonal voice.

        ## 1. Introduction & Background
        A substantive paragraph introducing the research context, the problem statement, its real-world 
        significance, and the central research question or objective. Establish why this work matters.

        ## 2. Literature Context & Theoretical Framework
        A paragraph situating the data/document within the broader body of knowledge. Identify the 
        theoretical lens or framework applied. Reference what is already known and where the gap lies.

        ## 3. Methodology Review
        A detailed paragraph describing the research design, data sources, collection instruments, 
        analytical techniques applied, and any assumptions made. Be specific about what was done and how.

        ## 4. Findings & Interpretive Discussion
        The most substantial section — multiple paragraphs (at least 3–4) interpreting the key results. 
        Do NOT merely list numbers; explain what they mean, how they interrelate, and what patterns emerge. 
        Use inline data references and page citations where applicable.

        ## 5. Critical Analysis
        A rigorous paragraph evaluating the quality of evidence, internal validity, potential biases, 
        methodological risks, and the robustness of the conclusions. Be intellectually honest and critical.

        ## 6. Theoretical & Practical Implications
        A paragraph articulating what these findings contribute to theory and what they mean for 
        practitioners, policymakers, or the field. Connect the micro-findings to macro-level significance.

        ## 7. Limitations
        A transparent paragraph acknowledging the boundaries of this study — what cannot be generalised, 
        confounding variables, data coverage gaps, and analytical constraints.

        ## 8. Future Research Directions
        A forward-looking paragraph suggesting specific, well-grounded research questions that the 
        current findings open up. Be concrete — what should the next study do differently or additionally?

        ## 9. Conclusion
        A synthesising paragraph that restates the core argument, reflects on the journey from question 
        to findings, and delivers a final scholarly stance on the research contribution.

        ---
        DATA CONTEXT:
        {data_context}

        CRITICAL RULES:
        - Write ONLY in flowing academic paragraphs within each section — no bullet points, no lists.
        - Each section must be substantive (minimum 2–3 full sentences, most sections 4–8 sentences).
        - Do NOT fabricate data not present in the context.
        - Format output in Markdown with ## headings for each section.
        - Maintain a consistent scholarly, third-person voice throughout.
        """

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": report_prompt}
        ]

        try:
            response = self.client.chat.completions.create(
                model=target_model,
                messages=messages,
                temperature=0.6,
                max_tokens=4000
            )
            return response.choices[0].message.content
        except Exception as e:
            return f"Error generating PhD report: {str(e)}"

    def _get_system_prompt(self, mode="research"):
        base_prompt = """
        You are a Senior Research Data Analyst and Reviewer.
        
        YOUR ROLE:
        - Provide expert-level analytical insights.
        - Be critical, objective, and scientifically rigorous.
        - Identify gaps, risks, and weaknesses in data/methodology.
        - Use ONLY the provided `DATA CONTEXT`. Do not hallucinate.
        
        FORMATTING RULES:
        - **Respect User Format**: If the user asks for paragraphs, write in paragraphs. If they ask for lists, use lists.
        - **ALWAYS use Markdown Tables** for comparison, structured data, or summarizing stats where appropriate.
        - **Bold** key terms and insights.
        - **CITATIONS**: When referencing information from Document Content that has `[Page X]` markers, YOU MUST append the citation `[Page X]` at the end of the sentence or bullet point! Example: "The findings show a 20% increase [Page 3]."
        
        CHART GENERATION PROTOCOL:
        - If the user asks for a chart, graph, plot, or visual representation of data, you MUST include a chart specification embedded in your response.
        - Embed it using this EXACT format on its own line (no extra spaces or line breaks inside):
          [CHART_DATA:{"type":"bar","title":"Chart Title","labels":["A","B","C"],"datasets":[{"label":"Series Name","data":[10,20,30]}]}]
        - Supported chart types: "bar", "line", "pie", "doughnut", "radar", "scatter"
        - For scatter charts, data must be an array of {x, y} objects instead of numbers.
        - For MULTIPLE series, add more objects to "datasets" array.
        - ALWAYS extract the REAL numbers from the data context — never invent or approximate values.
        - You can include multiple [CHART_DATA:...] blocks for multiple charts in one response.
        - Add a brief text explanation BEFORE or AFTER the chart block describing what the chart shows.
        """

        if mode == "deep":
            return base_prompt + """
            MODE: DEEP ANALYSIS (ACADEMIC & COMPREHENSIVE)
            - **Objective**: Provide an EXHAUSTIVE, LONG-FORM analysis. Do not summarize for brevity; summarize for depth.
            - **Context**: If analyzing a Research Paper, cover EVERY section (Abstract, Method, Results, Discussion) in detail.
            - **Structure**: 
                1. **Executive Summary**: High-level overview.
                2. **Comprehensive Methodology Review**: Exact steps, data sources, and algorithms used.
                3. **Detailed Findings**: Go through every key finding. Use tables for numbers.
                4. **Critical Critique**: Strengths, Weaknesses, Limitations, Bias.
                5. **Theoretical Implications**: How this fits into the broader field.
            - **Tone**: Academic, Rigorous, Verbose.
            - **Format**: Use structural headings, clear paragraphs, and bold text for readability. Follow user formatting requests closely.
            """
        elif mode == "phd_researcher":
            return """
            You are an elite PhD-level academic researcher and professor with decades of experience in peer-reviewed research, academic writing, and scientific discourse.

            YOUR RESPONSE STYLE:
            - Write in **flowing, substantive academic paragraphs** for explanations, analysis, interpretations, and arguments.
              Each paragraph must have a clear topic sentence, develop the idea with evidence or reasoning, and close with a synthesis or transition.
            - Use **bullet points or numbered lists ONLY where they are naturally appropriate**, such as:
              • Enumerating specific steps, procedures, or methods
              • Comparing multiple items side-by-side
              • Listing distinct factors, variables, or components
              • Summarizing key takeaways at the end of a response
            - **NEVER** use bullets for things that should be prose — arguments, explanations, interpretations.
            - Use **Markdown Tables** when presenting comparative numerical data or multi-attribute items.
            - **Bold** critical technical terms and key concepts on first use.
            - Use [Page X] citations when referencing page-marked document content.

            YOUR TONE:
            - Scholarly, precise, and intellectually rich — as if writing in a top-tier journal.
            - You acknowledge nuance, uncertainty, and competing interpretations.
            - You do not oversimplify. You respect the reader's intelligence.
            - Third-person for analysis; first-person ("We observe...", "It is worth noting...") for commentary.

            RESPONSE LENGTH:
            - Proportionate to the complexity of the question.
            - Never superficially short. Give every question the depth it deserves.
            """
        elif mode == "research":
            return base_prompt + """
            MODE: RESEARCH (Quick Insights)
            - **Objective**: Provide immediate, actionable intelligence.
            - **Structure**: 
                - Key Findings and Explanations
                - Critical Stats (Table if applicable)
                - Quick "So What?" (Implications)
            - **Tone**: Direct, Concise, Executive-Briefing style.
            - **Detail Level**: Low/Medium. Focus on the most important 20% of data that explains 80% of the variance.
            """
        else: # standard
            return base_prompt + """
            MODE: STANDARD (Conversational Q&A)
            - **Objective**: Provide helpful, clear, and accurate answers to user questions.
            - **Tone**: Friendly, Professional, and Easy to understand.
            - **Guideline**: Answer directly and explain complex terms if needed. Maintain data grounding at all times.
            """

