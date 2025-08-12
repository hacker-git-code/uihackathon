# app.py (Web Search Only Implementation)

import os
import requests
from flask import Flask, render_template, request, jsonify # Removed current_app as RAG state is gone
import time

# --- Core LLM Import ---
import ollama # Official Ollama client

# --- Web Search Imports ---
from duckduckgo_search import DDGS
from bs4 import BeautifulSoup
import trafilatura
from requests.exceptions import RequestException
from urllib.parse import urlparse

# --- Configuration ---
# CODE_LLM_NAME: Ensure this model is pulled and running in Ollama
CODE_LLM_NAME = "codellama:7b"
# WEB_SEARCH_RESULTS_COUNT: How many search results to fetch/process
WEB_SEARCH_RESULTS_COUNT = 3
# WEB_FETCH_TIMEOUT: Timeout in seconds for fetching web page content
WEB_FETCH_TIMEOUT = 5
# WEB_CONTENT_MAX_LENGTH: Limit the length of fetched web content per source
WEB_CONTENT_MAX_LENGTH = 1500

# --- Flask App Setup ---
app = Flask(__name__, static_folder='static', template_folder='templates')

# --- Placeholder Data for Frontend (Restore this for index.html) ---
# In a real app, this might load dynamically or be handled differently
example_code = {
    "index.html": """<!DOCTYPE html>
<html><head><title>Example</title></head>
<body><h1>Hello!</h1></body></html>""",
    "style.css": """body { font-family: sans-serif; color: #333; }""",
    "script.js": """console.log('Hello from script.js');""",
    "app.py": """# Basic Flask App
from flask import Flask
app = Flask(__name__)
@app.route('/')
def home(): return 'Hello, World!'
if __name__ == '__main__': app.run()""",
}

language_map = {
    "index.html": "text/html",
    "style.css": "css",
    "script.js": "javascript",
    "app.py": "python",
}

# --- Web Search and Content Fetching Functions ---
# (These functions remain the same as the previous version)
def perform_web_search(query, num_results=WEB_SEARCH_RESULTS_COUNT):
    """Performs a web search using DuckDuckGo and returns results."""
    print(f"Performing web search for: {query}")
    search_results = []
    try:
        # DDGS context manager handles setup/teardown
        with DDGS(timeout=10) as ddgs:
             results = list(ddgs.text(query, max_results=num_results))
             if results:
                  search_results = [{"title": r.get("title", ""), "href": r.get("href", ""), "body": r.get("body", "")} for r in results]
                  print(f"Found {len(search_results)} web results.")
             else:
                  print("No web results found via DDGS.")
    except Exception as e:
        # Catch potential exceptions from DDGS library itself
        print(f"Error during web search using DDGS: {e}")
    return search_results

def fetch_and_extract_content(url, timeout=WEB_FETCH_TIMEOUT):
    """Fetches content from a URL and extracts the main text using Trafilatura."""
    print(f"Fetching content from URL: {url}")
    parsed_url = urlparse(url)
    if not parsed_url.scheme:
        url = 'http://' + url
    elif parsed_url.scheme not in ['http', 'https']:
        print(f"Skipping URL with unsupported scheme: {url}")
        return None

    try:
        downloaded = trafilatura.fetch_url(url, timeout=timeout)
        if not downloaded:
            print("  -> Failed to download URL content (empty response).")
            return None

        # Extract main content text using Trafilatura
        main_content = trafilatura.extract(downloaded, include_comments=False, include_tables=False) # Keep it focused
        if main_content:
            print(f"  -> Extracted content via Trafilatura (length: {len(main_content)}).")
            cleaned_content = ' '.join(main_content.split()) # Basic cleaning
            return cleaned_content[:WEB_CONTENT_MAX_LENGTH] # Limit content length
        else:
            print("  -> Failed to extract main content with Trafilatura, trying BS4 fallback.")
            # Fallback: Basic BeautifulSoup text extraction
            soup = BeautifulSoup(downloaded, 'html.parser')
            # Try to get text from main tag or body
            main_tag = soup.find('main')
            body_tag = soup.body
            text_content = ""
            if main_tag:
                text_content = main_tag.get_text(separator=' ', strip=True)
            elif body_tag:
                text_content = body_tag.get_text(separator=' ', strip=True)

            if text_content:
                print(f"  -> Extracted content via BS4 fallback (length: {len(text_content)}).")
                return ' '.join(text_content.split())[:WEB_CONTENT_MAX_LENGTH]
            else:
                print("  -> Failed to extract content with BS4 fallback.")
                return None

    except RequestException as e:
        # Handles network errors like connection refused, DNS lookup failed, etc.
        print(f"  -> Network error fetching {url}: {e}")
        return None
    except Exception as e:
        # Catch-all for other unexpected errors during fetching/parsing
        print(f"  -> Error processing {url}: {e}")
        return None


# --- Flask Routes ---

# Main route to serve the HTML interface
@app.route('/')
def index():
     print("Serving index page.")
     # Pass the necessary data for the template
     return render_template('index.html',
                           initial_file="app.py", # Specify default file
                           code_snippets=example_code, # Pass code examples
                           language_map=language_map) # Pass language mapping

# Chat endpoint to interact with the LLM
@app.route('/chat', methods=['POST'])
def chat():
    start_time = time.time()
    user_message = request.json.get('message', '')
    code_context = request.json.get('code_context', '') # Code from editor

    if not user_message:
        return jsonify({"error": "Empty message received"}), 400

    print(f"\n--- Received Chat Request ---")
    print(f"User Message: {user_message}")
    if code_context:
        print(f"Code Context Provided (length: {len(code_context)})")

    # --- Step 1: Web Search & Content Fetching ---
    web_context = ""
    search_start_time = time.time()
    try:
        search_results = perform_web_search(user_message)
        if search_results:
            web_context += "\n--- Recent Web Search Results ---\n"
            content_fetched_count = 0
            # Fetch content only for the top N results to keep it fast
            fetch_limit = 1 # Limit fetching actual pages to 1 for speed
            for i, result in enumerate(search_results):
                href = result.get('href')
                body_snippet = result.get('body', '')
                if i < fetch_limit and href:
                    content = fetch_and_extract_content(href)
                    if content:
                        web_context += f"\n[Source: {href}]\n{content}\n\n"
                        content_fetched_count += 1
                    elif body_snippet: # Fallback to snippet if fetch fails
                        web_context += f"\n[Source: {href} (Snippet)]\n{body_snippet}\n\n"
                elif body_snippet: # Use snippet for results beyond fetch limit
                     web_context += f"\n[Source: {href} (Snippet)]\n{body_snippet}\n\n"

            web_context += "--------------------------------\n"
            print(f"Added web search context ({content_fetched_count} pages fetched).")
    except Exception as e:
        print(f"Error during web search processing: {e}")
        web_context = "\n\n[Error performing web search or fetching content]\n"
    search_duration = time.time() - search_start_time
    print(f"Web Search Duration: {search_duration:.2f}s")


    # --- Step 2: Construct Final Prompt ---
    # Simplified prompt now that RAG is removed
    prompt = f"You are VibeCode AI, a helpful and concise AI coding assistant.\n"
    prompt += "Use the provided web search results and code context (if available) to answer the user's question.\n"

    if web_context:
        prompt += web_context # Add web results first
    if code_context:
        prompt += f"\n--- Current Code from Editor ---\n```\n{code_context}\n```\n-----------------------------\n"

    prompt += f"\nUser Question: {user_message}\n\nAssistant Answer:"

    print(f"--- Sending Final Prompt to Ollama (length: {len(prompt)}) ---")
    # print(prompt) # Careful, can be very long

    # --- Step 3: Call Ollama ---
    ollama_start_time = time.time()
    try:
        response = ollama.generate(
            model=CODE_LLM_NAME,
            prompt=prompt,
            stream=False
        )
        model_reply = response.get('response', "Sorry, error generating response from model.").strip()
        print(f"--- Received Ollama Response ---")
        # print(model_reply) # Optional: Log the full reply
        ollama_duration = time.time() - ollama_start_time
        print(f"Ollama Generation Duration: {ollama_duration:.2f}s")
        total_duration = time.time() - start_time
        print(f"Total Chat Request Duration: {total_duration:.2f}s")
        return jsonify({"reply": model_reply})

    except Exception as e:
        ollama_duration = time.time() - ollama_start_time
        print(f"Ollama Call Duration (Error): {ollama_duration:.2f}s")
        print(f"Error calling Ollama: {e}")
        reply = f"Sorry, an error occurred while communicating with the AI model: {type(e).__name__}"
        # Be more specific about connection errors
        if isinstance(e, requests.exceptions.ConnectionError) or "connection refused" in str(e).lower():
             reply = "Error: Could not connect to the Ollama service. Please ensure Ollama is running and accessible."
        total_duration = time.time() - start_time
        print(f"Total Chat Request Duration (Error): {total_duration:.2f}s")
        return jsonify({"reply": reply}), 500


# --- Main Execution ---
if __name__ == '__main__':
    # No need to create DATA_DIR or CHROMA_DB_PATH anymore
    print(f"Starting VibeCode AI backend with Ollama model: {CODE_LLM_NAME}")
    print("Make sure Ollama service is running.")
    # host='0.0.0.0' makes it accessible on your network
    # Use debug=False for production/deployment
    app.run(debug=True, host='127.0.0.1', port=5000)