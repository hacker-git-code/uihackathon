from flask import Flask, render_template, send_from_directory, jsonify, request
import os
import logging
from datetime import datetime
import json
import subprocess
import tempfile
import threading
import time
from pathlib import Path

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S'
)

# Create the Flask application
app = Flask(
    __name__,
    static_folder='.',
    template_folder='.',
    static_url_path=''
)

# Configure app settings
app.config['SECRET_KEY'] = os.urandom(24)
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB max file size
app.config['FILES_DIR'] = os.path.join(os.getcwd(), 'files')
app.config['THEME'] = 'light'  # Default theme

# Ensure files directory exists
if not os.path.exists(app.config['FILES_DIR']):
    os.makedirs(app.config['FILES_DIR'])

# Custom error handlers
@app.errorhandler(404)
def page_not_found(e):
    return jsonify(
        error=True,
        message="Page not found",
        timestamp=datetime.now().isoformat()
    ), 404

@app.errorhandler(500)
def server_error(e):
    logging.error(f"Server error: {str(e)}")
    return jsonify(
        error=True,
        message="Internal server error",
        timestamp=datetime.now().isoformat()
    ), 500

# Routes
@app.route('/')
def home():
    logging.info("Serving home page")
    return render_template('index.html')

@app.route('/api/run-code', methods=['POST'])
def run_code():
    try:
        data = request.json
        code = data.get('code', '')
        language = data.get('language', 'javascript')
        
        # Create temporary file
        with tempfile.NamedTemporaryFile(delete=False, suffix=f'.{language}') as temp_file:
            temp_file.write(code.encode('utf-8'))
            temp_file.flush()
            
            # Run the code based on language
            if language == 'javascript':
                result = subprocess.run(['node', temp_file.name], capture_output=True, text=True, timeout=5)
            elif language == 'python':
                result = subprocess.run(['python', temp_file.name], capture_output=True, text=True, timeout=5)
            else:
                return jsonify({
                    'error': True,
                    'message': f'Language {language} not supported'
                }), 400
                
            # Clean up
            os.unlink(temp_file.name)
            
            return jsonify({
                'error': False,
                'output': result.stdout,
                'error_output': result.stderr,
                'timestamp': datetime.now().isoformat()
            })
            
    except Exception as e:
        logging.error(f"Error running code: {str(e)}")
        return jsonify({
            'error': True,
            'message': str(e),
            'timestamp': datetime.now().isoformat()
        }), 500

@app.route('/api/save-file', methods=['POST'])
def save_file():
    try:
        data = request.json
        filename = data.get('filename', '')
        code = data.get('code', '')
        language = data.get('language', 'javascript')
        
        if not filename:
            return jsonify({
                'error': True,
                'message': 'Filename is required'
            }), 400
            
        file_path = os.path.join(app.config['FILES_DIR'], filename)
        
        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(code)
            
        return jsonify({
            'error': False,
            'message': f'File saved successfully: {filename}',
            'timestamp': datetime.now().isoformat()
        })
        
    except Exception as e:
        logging.error(f"Error saving file: {str(e)}")
        return jsonify({
            'error': True,
            'message': str(e),
            'timestamp': datetime.now().isoformat()
        }), 500

@app.route('/api/get-files')
def get_files():
    try:
        files = []
        for file in os.listdir(app.config['FILES_DIR']):
            file_path = os.path.join(app.config['FILES_DIR'], file)
            if os.path.isfile(file_path):
                files.append({
                    'name': file,
                    'size': os.path.getsize(file_path),
                    'modified': time.ctime(os.path.getmtime(file_path))
                })
        
        return jsonify({
            'error': False,
            'files': files,
            'timestamp': datetime.now().isoformat()
        })
        
    except Exception as e:
        logging.error(f"Error getting files: {str(e)}")
        return jsonify({
            'error': True,
            'message': str(e),
            'timestamp': datetime.now().isoformat()
        }), 500

@app.route('/api/get-file/<filename>')
def get_file(filename):
    try:
        file_path = os.path.join(app.config['FILES_DIR'], filename)
        if not os.path.exists(file_path):
            return jsonify({
                'error': True,
                'message': 'File not found'
            }), 404
            
        with open(file_path, 'r', encoding='utf-8') as f:
            content = f.read()
            
        return jsonify({
            'error': False,
            'content': content,
            'timestamp': datetime.now().isoformat()
        })
        
    except Exception as e:
        logging.error(f"Error getting file: {str(e)}")
        return jsonify({
            'error': True,
            'message': str(e),
            'timestamp': datetime.now().isoformat()
        }), 500

@app.route('/api/delete-file/<filename>')
def delete_file(filename):
    try:
        file_path = os.path.join(app.config['FILES_DIR'], filename)
        os.unlink(file_path)
        return jsonify({
            'error': False,
            'message': f'File deleted: {filename}',
            'timestamp': datetime.now().isoformat()
        })
        
    except Exception as e:
        logging.error(f"Error deleting file: {str(e)}")
        return jsonify({
            'error': True,
            'message': str(e),
            'timestamp': datetime.now().isoformat()
        }), 500

@app.route('/api/theme', methods=['GET', 'POST'])
def theme():
    if request.method == 'POST':
        theme = request.json.get('theme', 'light')
        app.config['THEME'] = theme
        return jsonify({
            'error': False,
            'theme': theme,
            'timestamp': datetime.now().isoformat()
        })
    else:
        return jsonify({
            'error': False,
            'theme': app.config['THEME'],
            'timestamp': datetime.now().isoformat()
        })

@app.route('/health')
def health_check():
    return jsonify(
        status="healthy",
        timestamp=datetime.now().isoformat()
    )

@app.route('/<path:path>')
def serve_static(path):
    logging.info(f"Serving static file: {path}")
    try:
        return send_from_directory('.', path)
    except Exception as e:
        logging.error(f"Error serving file {path}: {str(e)}")
        return jsonify(
            error=True,
            message=f"Error serving file: {str(e)}",
            timestamp=datetime.now().isoformat()
        ), 404

if __name__ == '__main__':
    # Get port from environment variable or use default
    port = int(os.environ.get('PORT', 3000))
    
    # Start server
    logging.info(f"Starting server on port {port}")
    app.run(
        host='0.0.0.0',
        port=port,
        debug=True,
        use_reloader=True
    )