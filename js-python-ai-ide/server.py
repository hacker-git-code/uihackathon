from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import subprocess
import json
import os
import glob
import requests

app = Flask(__name__, static_folder=None)
CORS(app)  # Enable CORS for all routes

# Serve static files
@app.route('/')
def serve_index():
    return send_from_directory(os.path.dirname(__file__), 'index.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory(os.path.dirname(__file__), path)

# File system operations
WORKSPACE_DIR = os.path.join(os.path.dirname(__file__), 'workspace')
os.makedirs(WORKSPACE_DIR, exist_ok=True)

# File management endpoints
@app.route('/files', methods=['GET'])
def list_files():
    try:
        files = [f for f in os.listdir(WORKSPACE_DIR) 
                if os.path.isfile(os.path.join(WORKSPACE_DIR, f))]
        return jsonify(files)
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/files/<filename>', methods=['GET', 'POST', 'DELETE'])
def file_operations(filename):
    filepath = os.path.join(WORKSPACE_DIR, filename)
    
    if request.method == 'GET':
        if os.path.exists(filepath):
            return send_from_directory(WORKSPACE_DIR, filename)
        return jsonify({'error': 'File not found'}), 404
    
    elif request.method == 'POST':
        content = request.get_data().decode('utf-8')
        with open(filepath, 'w') as f:
            f.write(content)
        return jsonify({'message': 'File saved'})
    
    elif request.method == 'DELETE':
        if os.path.exists(filepath):
            os.remove(filepath)
            return jsonify({'message': 'File deleted'})
        return jsonify({'error': 'File not found'}), 404

# Enhanced Ollama integration
@app.route('/generate', methods=['POST'])
def generate_code():
    try:
        data = request.get_json()
        prompt = data.get('prompt', '')
        
        # Call Ollama CodeLlama 7B
        ollama_url = 'http://localhost:11434/api/generate'
        response = requests.post(
            ollama_url,
            json={
                'model': 'codellama:7b',
                'prompt': f'Write code for: {prompt}. Provide only the code.',
                'stream': False
            }
        )
        
        if response.status_code == 200:
            return jsonify({'response': response.json().get('response', '')})
        return jsonify({'error': 'AI service unavailable'}), 503
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/explain', methods=['POST'])
def explain_code():
    """
    Explain existing code in plain English
    """
    try:
        code = request.json.get('code', '')
        if not code:
            return jsonify({'error': 'Code is required'}), 400
            
        prompt = f"Explain this code in simple terms:\n\n{code}"
        
        result = subprocess.run(
            ['ollama', 'run', 'codellama:7b', prompt],
            capture_output=True,
            text=True
        )
        
        if result.returncode != 0:
            return jsonify({
                'error': 'Failed to explain code',
                'details': result.stderr
            }), 500
            
        return jsonify({
            'explanation': result.stdout,
            'model': 'codellama:7b'
        })
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/chat', methods=['POST'])
def chat():
    try:
        data = request.get_json()
        prompt = data.get('prompt', '')
        
        # Call your AI model here (e.g., Ollama CodeLlama)
        # response = call_ai_model(prompt)
        
        # For now, return a mock response
        return jsonify({
            'response': f'AI response to: {prompt}\n\n// Generated code would appear here'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5001)
