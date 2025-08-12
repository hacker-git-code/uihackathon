# app.py (Enhanced Implementation with Google Search)

import os
import requests
from flask import Flask, render_template, request, jsonify, send_from_directory
import time
import threading
import json
import logging
from logging.handlers import RotatingFileHandler
import re
from urllib.parse import quote_plus

# --- Core LLM Import ---
import ollama  # Official Ollama client

# --- Web Search Imports ---
from bs4 import BeautifulSoup
import trafilatura
from requests.exceptions import RequestException
from urllib.parse import urlparse

# --- Setup Logging ---
if not os.path.exists('logs'):
    os.makedirs('logs')
    
logger = logging.getLogger('vibecode')
logger.setLevel(logging.INFO)
handler = RotatingFileHandler('logs/vibecode.log', maxBytes=10000000, backupCount=5)
formatter = logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s')
handler.setFormatter(formatter)
logger.addHandler(handler)
console = logging.StreamHandler()
console.setLevel(logging.INFO)
console.setFormatter(formatter)
logger.addHandler(console)

# --- Configuration ---
# Load config from file if exists, otherwise use defaults
CONFIG_FILE = 'config.json'
DEFAULT_CONFIG = {
    "CODE_LLM_NAME": "codellama:7b",
    "WEB_SEARCH_RESULTS_COUNT": 3,
    "WEB_FETCH_TIMEOUT": 5,
    "WEB_CONTENT_MAX_LENGTH": 1500,
    "OLLAMA_HOST": "http://localhost:11434",
    "DEBUG_MODE": True,
    "PORT": 5000,
    "HOST": "127.0.0.1"
}

# Load or create config
if os.path.exists(CONFIG_FILE):
    try:
        with open(CONFIG_FILE, 'r') as f:
            CONFIG = json.load(f)
            # Ensure all default keys exist
            for key, value in DEFAULT_CONFIG.items():
                if key not in CONFIG:
                    CONFIG[key] = value
    except Exception as e:
        logger.error(f"Error loading config: {e}")
        CONFIG = DEFAULT_CONFIG
else:
    CONFIG = DEFAULT_CONFIG
    try:
        with open(CONFIG_FILE, 'w') as f:
            json.dump(CONFIG, indent=4, sort_keys=True, ensure_ascii=False)
            logger.info(f"Default config created at {CONFIG_FILE}") 
    except Exception as e:
        logger.error(f"Error saving default config: {e}")

# Extract config values
CODE_LLM_NAME = CONFIG["CODE_LLM_NAME"]
WEB_SEARCH_RESULTS_COUNT = CONFIG["WEB_SEARCH_RESULTS_COUNT"]
WEB_FETCH_TIMEOUT = CONFIG["WEB_FETCH_TIMEOUT"]
WEB_CONTENT_MAX_LENGTH = CONFIG["WEB_CONTENT_MAX_LENGTH"]
OLLAMA_HOST = CONFIG["OLLAMA_HOST"]
DEBUG_MODE = CONFIG["DEBUG_MODE"]

# Override Ollama client's default host if specified
ollama.client.base_url = OLLAMA_HOST

# --- Flask App Setup ---
app = Flask(__name__, static_folder='static', template_folder='templates')

# --- File Storage Handling ---
# Create directory structure for user files
USER_FILES_DIR = os.path.join(os.getcwd(), 'user_files')
if not os.path.exists(USER_FILES_DIR):
    os.makedirs(USER_FILES_DIR)
    logger.info(f"Created user files directory at {USER_FILES_DIR}")

# --- Placeholder Data for Frontend ---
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
    "html": "text/html",
    "htm": "text/html",
    "css": "css",
    "js": "javascript",
    "py": "python",
    "json": "application/json",
    "md": "markdown",
    "txt": "text",
    "c": "c",
    "cpp": "cpp",
    "h": "c",
    "hpp": "cpp",
    "java": "java",
    "go": "go",
    "rb": "ruby",
    "php": "php",
    "ts": "typescript",
    "jsx": "jsx",
    "tsx": "tsx",
    "vue": "vue",
    "rs": "rust",
    "swift": "swift",
    "kt": "kotlin",
    "sql": "sql",
    "sh": "shell",
    "bash": "bash",
    "yaml": "yaml",
    "yml": "yaml",
    "xml": "xml",
}

# --- Web Search and Content Fetching Functions ---
def perform_google_search(query, num_results=WEB_SEARCH_RESULTS_COUNT):
    """Performs a web search using Google and returns results."""
    logger.info(f"Performing Google search for: {query}")
    search_results = []
    
    try:
        # Format the search query
        search_query = quote_plus(query)
        url = f"https://www.google.com/search?q={search_query}&num={num_results}"
        
        # Send request with headers to avoid being blocked
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.110 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.5",
            "Referer": "https://www.google.com/"
        }
        
        response = requests.get(url, headers=headers, timeout=10)
        
        if response.status_code != 200:
            logger.error(f"Google search failed with status code: {response.status_code}")
            return search_results
            
        # Parse the response
        soup = BeautifulSoup(response.text, 'html.parser')
        
        # Extract search results
        search_divs = soup.find_all('div', class_='g')
        if not search_divs:  # If the above didn't work, try a different approach
            search_divs = soup.find_all('div', class_=re.compile(r'g|BVG0Nb'))
            
        for div in search_divs:
            if len(search_results) >= num_results:
                break
                
            # Extract title
            title_element = div.find('h3')
            if not title_element:
                continue
                
            title = title_element.text
            
            # Extract URL
            link_element = div.find('a')
            if not link_element or not link_element.has_attr('href'):
                continue
                
            href = link_element['href']
            if href.startswith('/url?'):
                # Extract actual URL from Google's redirect URL
                href = href.split('q=')[1].split('&')[0] if 'q=' in href else None
                
            if not href or href.startswith('/'):
                continue
                
            # Extract snippet
            snippet_element = div.find('div', class_=re.compile(r'IsZvec|VwiC3b|yXK7lf'))
            snippet = snippet_element.text if snippet_element else ""
            
            search_results.append({
                "title": title,
                "href": href,
                "body": snippet
            })
            
        logger.info(f"Found {len(search_results)} Google search results.")
        
    except Exception as e:
        logger.error(f"Error during Google search: {e}")
        
    return search_results

def fetch_and_extract_content(url, timeout=WEB_FETCH_TIMEOUT):
    """Fetches content from a URL and extracts the main text using Trafilatura."""
    logger.info(f"Fetching content from URL: {url}")
    parsed_url = urlparse(url)
    if not parsed_url.scheme:
        url = 'http://' + url
    elif parsed_url.scheme not in ['http', 'https']:
        logger.warning(f"Skipping URL with unsupported scheme: {url}")
        return None

    try:
        # Use a browser-like user agent to avoid being blocked
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.110 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8"
        }
        
        response = requests.get(url, headers=headers, timeout=timeout)
        if response.status_code != 200:
            logger.warning(f"Failed to download content from {url}, status code: {response.status_code}")
            return None
            
        downloaded = response.text
        
        # Extract main content text using Trafilatura
        main_content = trafilatura.extract(downloaded, include_comments=False, include_tables=False)
        if main_content:
            logger.info(f"Extracted content via Trafilatura (length: {len(main_content)}).")
            cleaned_content = ' '.join(main_content.split())  # Basic cleaning
            return cleaned_content[:WEB_CONTENT_MAX_LENGTH]  # Limit content length
        else:
            logger.warning("Failed to extract main content with Trafilatura, trying BS4 fallback.")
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
                logger.info(f"Extracted content via BS4 fallback (length: {len(text_content)}).")
                return ' '.join(text_content.split())[:WEB_CONTENT_MAX_LENGTH]
            else:
                logger.warning("Failed to extract content with BS4 fallback.")
                return None

    except RequestException as e:
        # Handles network errors like connection refused, DNS lookup failed, etc.
        logger.error(f"Network error fetching {url}: {e}")
        return None
    except Exception as e:
        # Catch-all for other unexpected errors during fetching/parsing
        logger.error(f"Error processing {url}: {e}")
        return None

# Function to check if Ollama service is running
def check_ollama_service():
    """Check if Ollama service is available and if the model is loaded."""
    try:
        # Try to list models to see if Ollama is running
        models_response = requests.get(f"{OLLAMA_HOST}/api/tags")
        if models_response.status_code != 200:
            return False, "Ollama service is not responding correctly"
        
        # Check if our model is available
        models = models_response.json().get("models", [])
        model_names = [model.get("name") for model in models]
        
        if CODE_LLM_NAME not in model_names:
            logger.warning(f"Model {CODE_LLM_NAME} not found in Ollama. Available models: {model_names}")
            return False, f"Model {CODE_LLM_NAME} not loaded in Ollama. Please run 'ollama pull {CODE_LLM_NAME}'."
            
        return True, "Ollama service is running with the required model"
    except Exception as e:
        logger.error(f"Error checking Ollama service: {e}")
        return False, f"Cannot connect to Ollama service: {str(e)}"

# --- File Operations ---
def get_file_list():
    """Get list of files in the user_files directory with their metadata."""
    files = []
    if os.path.exists(USER_FILES_DIR):
        for filename in os.listdir(USER_FILES_DIR):
            file_path = os.path.join(USER_FILES_DIR, filename)
            if os.path.isfile(file_path):
                ext = os.path.splitext(filename)[1].lstrip('.')
                language = language_map.get(ext, "text")
                files.append({
                    "name": filename,
                    "language": language,
                    "size": os.path.getsize(file_path),
                    "last_modified": os.path.getmtime(file_path)
                })
    return sorted(files, key=lambda x: x["name"])

# --- Flask Routes ---

# Main route to serve the HTML interface
@app.route('/')
def index():
    logger.info("Serving index page.")
    # Get list of user files
    user_files = get_file_list()
    
    # Check ollama status
    ollama_status, ollama_message = check_ollama_service()
    
    # Pass the necessary data for the template
    return render_template('index.html',
                          initial_file="app.py",  # Specify default file
                          code_snippets=example_code,  # Pass code examples
                          language_map=language_map,  # Pass language mapping
                          user_files=user_files,  # Pass user files
                          ollama_status=ollama_status,  # Pass Ollama status
                          ollama_message=ollama_message)  # Pass Ollama message

# Chat endpoint to interact with the LLM
@app.route('/chat', methods=['POST'])
def chat():
    start_time = time.time()
    data = request.json
    user_message = data.get('message', '')
    code_context = data.get('code_context', '')  # Code from editor
    current_file = data.get('current_file', '')  # Current file name
    conversation_history = data.get('conversation_history', [])  # Past conversation

    if not user_message:
        return jsonify({"error": "Empty message received"}), 400

    logger.info(f"\n--- Received Chat Request ---")
    logger.info(f"User Message: {user_message}")
    if current_file:
        logger.info(f"Current File: {current_file}")
    if code_context:
        logger.info(f"Code Context Provided (length: {len(code_context)})")

    # --- Step 1: Web Search & Content Fetching ---
    web_context = ""
    search_start_time = time.time()
    try:
        search_results = perform_google_search(user_message)
        if search_results:
            web_context += "\n--- Recent Web Search Results ---\n"
            content_fetched_count = 0
            # Fetch content only for the top N results to keep it fast
            fetch_limit = min(2, len(search_results))  # Increased to 2 sources
            for i, result in enumerate(search_results):
                href = result.get('href')
                body_snippet = result.get('body', '')
                title = result.get('title', '')
                
                if i < fetch_limit and href:
                    content = fetch_and_extract_content(href)
                    if content:
                        web_context += f"\n[Source: {title} - {href}]\n{content}\n\n"
                        content_fetched_count += 1
                    elif body_snippet:  # Fallback to snippet if fetch fails
                        web_context += f"\n[Source: {title} - {href} (Snippet)]\n{body_snippet}\n\n"
                elif body_snippet:  # Use snippet for results beyond fetch limit
                     web_context += f"\n[Source: {title} - {href} (Snippet)]\n{body_snippet}\n\n"

            web_context += "--------------------------------\n"
            logger.info(f"Added web search context ({content_fetched_count} pages fetched).")
    except Exception as e:
        logger.error(f"Error during web search processing: {e}")
        web_context = "\n\n[Error performing web search or fetching content]\n"
    search_duration = time.time() - search_start_time
    logger.info(f"Web Search Duration: {search_duration:.2f}s")

    # --- Step 2: Construct Final Prompt ---
    # Enhanced prompt with better instructions
    prompt = f"""You are VibeCode AI, a helpful and intelligent AI coding assistant. 
You are an expert in programming, software development, and computer science.

Guidelines:
- Be concise but complete in your explanations
- Use code examples where appropriate
- Provide practical solutions to coding problems
- When writing code, ensure it's well-commented and follows best practices
- If you're not sure about something, be honest about limitations

"""

    # Add conversation history for context (limited to last 3 exchanges)
    if conversation_history:
        prompt += "\n--- Conversation History ---\n"
        # Get last 3 exchanges (6 messages - 3 user, 3 assistant)
        recent_history = conversation_history[-6:] if len(conversation_history) > 6 else conversation_history
        for msg in recent_history:
            role = "User" if msg.get("role") == "user" else "Assistant"
            prompt += f"{role}: {msg.get('content', '')}\n"
        prompt += "-----------------------------\n"

    # Add web search context if available
    if web_context:
        prompt += web_context
    
    # Add current file information
    if current_file:
        file_ext = os.path.splitext(current_file)[1].lstrip('.')
        language = language_map.get(file_ext, "text")
        prompt += f"\n--- Current File: {current_file} (Language: {language}) ---\n"
    
    # Add code context if available
    if code_context:
        prompt += f"\n--- Current Code from Editor ---\n```\n{code_context}\n```\n-----------------------------\n"

    # Add user question
    prompt += f"\nUser Question: {user_message}\n\nAssistant Answer:"

    logger.info(f"--- Sending Final Prompt to Ollama (length: {len(prompt)}) ---")
    # logger.debug(prompt)  # Uncomment for debugging

    # --- Step 3: Call Ollama ---
    ollama_start_time = time.time()
    try:
        # Check if Ollama is available first
        ollama_available, ollama_message = check_ollama_service()
        if not ollama_available:
            return jsonify({"reply": f"Error: {ollama_message}"}), 500
            
        response = ollama.generate(
            model=CODE_LLM_NAME,
            prompt=prompt,
            stream=False
        )
        model_reply = response.get('response', "Sorry, error generating response from model.").strip()
        logger.info(f"--- Received Ollama Response ---")
        # logger.debug(model_reply)  # Optional: Log the full reply
        ollama_duration = time.time() - ollama_start_time
        logger.info(f"Ollama Generation Duration: {ollama_duration:.2f}s")
        total_duration = time.time() - start_time
        logger.info(f"Total Chat Request Duration: {total_duration:.2f}s")
        return jsonify({"reply": model_reply})

    except Exception as e:
        ollama_duration = time.time() - ollama_start_time
        logger.error(f"Ollama Call Duration (Error): {ollama_duration:.2f}s")
        logger.error(f"Error calling Ollama: {e}")
        reply = f"Sorry, an error occurred while communicating with the AI model: {type(e).__name__}"
        # Be more specific about connection errors
        if isinstance(e, requests.exceptions.ConnectionError) or "connection refused" in str(e).lower():
             reply = "Error: Could not connect to the Ollama service. Please ensure Ollama is running and accessible."
        total_duration = time.time() - start_time
        logger.error(f"Total Chat Request Duration (Error): {total_duration:.2f}s")
        return jsonify({"reply": reply}), 500

# --- File Management Routes ---
@app.route('/files', methods=['GET'])
def list_files():
    """List all user files."""
    try:
        files = get_file_list()
        return jsonify({"files": files})
    except Exception as e:
        logger.error(f"Error listing files: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/files/<filename>', methods=['GET'])
def get_file(filename):
    """Get file content."""
    try:
        file_path = os.path.join(USER_FILES_DIR, filename)
        if not os.path.exists(file_path):
            # Check if it's one of our example files
            if filename in example_code:
                return jsonify({"content": example_code[filename]})
            return jsonify({"error": f"File {filename} not found"}), 404
            
        with open(file_path, 'r', encoding='utf-8') as f:
            content = f.read()
        return jsonify({"content": content})
    except Exception as e:
        logger.error(f"Error reading file {filename}: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/files/<filename>', methods=['POST'])
def save_file(filename):
    """Save file content."""
    try:
        content = request.json.get('content', '')
        file_path = os.path.join(USER_FILES_DIR, filename)
        
        # Create directories if needed
        os.makedirs(os.path.dirname(file_path), exist_ok=True)
        
        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(content)
        logger.info(f"Saved file: {filename}")
        return jsonify({"status": "success"})
    except Exception as e:
        logger.error(f"Error saving file {filename}: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/files/<filename>', methods=['DELETE'])
def delete_file(filename):
    """Delete a file."""
    try:
        file_path = os.path.join(USER_FILES_DIR, filename)
        if not os.path.exists(file_path):
            return jsonify({"error": f"File {filename} not found"}), 404
            
        os.remove(file_path)
        logger.info(f"Deleted file: {filename}")
        return jsonify({"status": "success"})
    except Exception as e:
        logger.error(f"Error deleting file {filename}: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/create_directory', methods=['POST'])
def create_directory():
    """Create a new directory."""
    try:
        directory_name = request.json.get('name', '')
        if not directory_name:
            return jsonify({"error": "Directory name is required"}), 400
            
        directory_path = os.path.join(USER_FILES_DIR, directory_name)
        if os.path.exists(directory_path):
            return jsonify({"error": f"Directory {directory_name} already exists"}), 400
            
        os.makedirs(directory_path)
        logger.info(f"Created directory: {directory_name}")
        return jsonify({"status": "success"})
    except Exception as e:
        logger.error(f"Error creating directory {request.json.get('name', '')}: {e}")
        return jsonify({"error": str(e)}), 500

# Status endpoint to check if Ollama is running
@app.route('/status', methods=['GET'])
def check_status():
    """Check if Ollama service is running and model is loaded."""
    try:
        status, message = check_ollama_service()
        return jsonify({
            "ollama_status": status,
            "message": message,
            "config": {
                "model": CODE_LLM_NAME,
                "web_search_results": WEB_SEARCH_RESULTS_COUNT
            }
        })
    except Exception as e:
        logger.error(f"Error checking status: {e}")
        return jsonify({
            "ollama_status": False,
            "message": f"Error checking status: {str(e)}"
        }), 500

# --- Main Execution ---
if __name__ == '__main__':
    logger.info(f"Starting VibeCode AI backend with Ollama model: {CODE_LLM_NAME}")
    logger.info(f"Using Ollama host: {OLLAMA_HOST}")
    
    # Check Ollama on startup
    status, message = check_ollama_service()
    if not status:
        logger.warning(f"Ollama service warning: {message}")
    
    # host='0.0.0.0' makes it accessible on your network
    app.run(debug=DEBUG_MODE, host=CONFIG["HOST"], port=CONFIG["PORT"])