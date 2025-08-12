require.config({ paths: { 'vs': 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.20.0/min/vs' }});

require(['vs/editor/editor.main'], function() {
    // File explorer elements
    const fileExplorer = document.createElement('div');
    fileExplorer.className = 'file-explorer';
    document.querySelector('.sidebar').prepend(fileExplorer);

    const fileList = document.createElement('div');
    fileList.className = 'file-list';
    fileExplorer.appendChild(fileList);

    // Initialize Monaco editor
    const editor = monaco.editor.create(document.getElementById('editor'), {
        value: '// Start coding or ask the AI for help',
        language: 'plaintext',
        theme: 'vs-dark',
        automaticLayout: true
    });

    // Handle window resize
    window.addEventListener('resize', () => {
        editor.layout();
    });

    // File Explorer Functionality
    // Load files
    async function loadFiles() {
        try {
            const response = await fetch('/files');
            const files = await response.json();
            
            fileList.innerHTML = '';
            files.forEach(file => {
                const fileItem = document.createElement('div');
                fileItem.className = 'file-item';
                fileItem.textContent = file;
                fileItem.addEventListener('click', () => openFile(file));
                fileList.appendChild(fileItem);
            });
            updateRecentFiles();
        } catch (error) {
            console.error('Failed to load files:', error);
        }
    }

    // Open file
    async function openFile(filename) {
        const response = await fetch(`/files/${filename}`);
        const content = await response.text();
        editor.setValue(content);
        document.querySelectorAll('.file-item').forEach(item => {
            item.classList.remove('active');
        });
        event.target.classList.add('active');
    }

    // Save current file
    async function saveFile(filename) {
        const content = editor.getValue();
        await fetch(`/files/${filename}`, {
            method: 'POST',
            body: content
        });
    }

    // Initialize
    loadFiles();

    // Load files from server
    async function loadFilesFromServer() {
        const response = await fetch('http://localhost:5001/files');
        const files = await response.json();
        
        fileList.innerHTML = '';
        files.forEach(file => {
            const fileEl = document.createElement('div');
            fileEl.className = 'file-item';
            fileEl.textContent = file;
            fileEl.onclick = () => openFile(file);
            fileList.appendChild(fileEl);
        });
    }

    // Open file in editor
    async function openFileInEditor(filename) {
        const response = await fetch(`http://localhost:5001/files/${filename}`);
        const data = await response.json();
        
        if (response.ok) {
            const language = filename.split('.').pop();
            monaco.editor.setModelLanguage(editor.getModel(), language);
            editor.setValue(data.content);
        }
    }

    // Initialize file explorer
    loadFilesFromServer();

    // Initialize terminal element
    const terminalEl = document.querySelector('.terminal');
    
    // Chat elements (now in right sidebar)
    const chatInput = document.querySelector('.right-sidebar .chat-input input');
    const chatButton = document.querySelector('.right-sidebar .chat-input button');
    const chatMessages = document.querySelector('.right-sidebar .chat-messages');
    
    // Add message to chat
    function addMessage(role, content) {
        const messageEl = document.createElement('div');
        messageEl.className = `message ${role}`;
        messageEl.textContent = content;
        chatMessages.appendChild(messageEl);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
    
    // Handle chat input
    chatButton.addEventListener('click', async () => {
        const prompt = chatInput.value.trim();
        if (!prompt) return;
        
        // Add user message to chat
        addMessage('user', prompt);
        chatInput.value = '';
        
        // Show AI is thinking
        addMessage('ai', 'Thinking...');
        
        try {
            // Call backend to generate code
            const response = await fetch('http://localhost:5001/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt })
            });
            
            const data = await response.json();
            
            if (response.ok) {
                // Update editor with generated code
                editor.setValue(data.code);
                
                // Replace 'Thinking...' with response
                chatMessages.lastChild.textContent = 
                    'Here\'s the code I generated for you. Would you like me to explain it?';
                
                // Add explanation button
                const explainBtn = document.createElement('button');
                explainBtn.textContent = 'Explain this code';
                explainBtn.className = 'explain-btn';
                explainBtn.onclick = async () => {
                    explainBtn.disabled = true;
                    explainBtn.textContent = 'Explaining...';
                    
                    try {
                        const explainResponse = await fetch('http://localhost:5001/explain', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ code: editor.getValue() })
                        });
                        
                        const explainData = await explainResponse.json();
                        
                        if (explainResponse.ok) {
                            addMessage('ai', explainData.explanation);
                        } else {
                            addMessage('ai', 'Error getting explanation: ' + explainData.error);
                        }
                    } catch (error) {
                        addMessage('ai', 'Error getting explanation');
                        console.error(error);
                    } finally {
                        explainBtn.remove();
                    }
                };
                
                chatMessages.lastChild.appendChild(document.createElement('br'));
                chatMessages.lastChild.appendChild(explainBtn);
            } else {
                chatMessages.lastChild.textContent = 'Error: ' + data.error;
            }
        } catch (error) {
            chatMessages.lastChild.textContent = 'Error communicating with AI';
            console.error(error);
        }
    });
    
    // Allow pressing Enter to send message
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            chatButton.click();
        }
    });

    // Chat functionality
    const chatInputContainer = document.querySelector('.chat-input-container input');
    const chatButtonContainer = document.querySelector('.chat-input-container button');
    const chatMessagesContainer = document.querySelector('.chat-messages');

    async function sendMessage() {
        const message = chatInputContainer.value.trim();
        if (!message) return;
        
        // Add user message
        const id = addMessageContainer('user', message);
        chatInputContainer.value = '';
        
        try {
            // Show typing indicator
            const typingId = addMessageContainer('ai', 'Typing...');
            
            // Call backend
            const response = await fetch('/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: message })
            });
            
            const data = await response.json();
            
            // Replace typing indicator with response
            updateMessageContainer(typingId, 'ai', data.response || data.error);
        } catch (error) {
            updateMessageContainer(id, 'ai', 'Error: Failed to get response');
        }
    }

    function addMessageContainer(role, content) {
        const id = 'msg-' + Date.now();
        const messageEl = document.createElement('div');
        messageEl.id = id;
        messageEl.className = `message ${role}`;
        messageEl.textContent = content;
        chatMessagesContainer.appendChild(messageEl);
        chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
        return id;
    }

    function updateMessageContainer(id, role, content) {
        const messageEl = document.getElementById(id);
        if (messageEl) {
            messageEl.textContent = content;
            chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
        }
    }

    // Event listeners
    chatButtonContainer.addEventListener('click', sendMessage);
    chatInputContainer.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendMessage();
    });

    // Handle right sidebar resize
    const rightSidebar = document.querySelector('#right-sidebar');
    const resizeHandle = document.querySelector('.resize-handle');

    let isResizing = false;

    resizeHandle.addEventListener('mousedown', (e) => {
        isResizing = true;
        document.body.style.cursor = 'col-resize';
        e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
        if (!isResizing) return;
        
        const newWidth = window.innerWidth - e.clientX;
        if (newWidth > 200 && newWidth < 400) {
            rightSidebar.style.width = `${newWidth}px`;
            document.querySelector('.main').style.marginRight = `${newWidth}px`;
            document.querySelector('.editor-container').style.right = `${newWidth}px`;
            document.querySelector('.terminal').style.right = `${newWidth}px`;
            editor.layout();
        }
    });

    window.addEventListener('mouseup', () => {
        isResizing = false;
        document.body.style.cursor = '';
    });

    // Set active file in explorer
    document.querySelector('.file-item').addEventListener('click', function() {
        document.querySelectorAll('.file-item').forEach(item => {
            item.classList.remove('active');
        });
        this.classList.add('active');
    });

    // Terminal tab switching
    const tabs = document.querySelectorAll('.terminal-tabs .tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            // Add logic to switch terminal views here
        });
    });

    // Toggle bottom bar expansion
    const terminalTabs = document.querySelector('.terminal-tabs');
    terminalTabs.addEventListener('click', (e) => {
        if (e.target.classList.contains('tab')) {
            document.querySelector('.bottom-bar').classList.toggle('expanded');
        }
    });

    // Refresh editor button
    document.getElementById('refresh-editor').addEventListener('click', () => {
        editor.layout();
        // Add any additional refresh logic here
    });

    // Clear terminal button
    document.getElementById('clear-terminal').addEventListener('click', () => {
        document.querySelector('.terminal-content').innerHTML = '';
    });

    // Update file list handling
    const mainFileList = document.querySelector('.file-dropdown .file-list');

    async function loadFiles() {
        try {
            const response = await fetch('/files');
            const files = await response.json();
            
            mainFileList.innerHTML = '';
            files.forEach(file => {
                const fileItem = document.createElement('div');
                fileItem.className = 'file-item';
                fileItem.textContent = file;
                fileItem.addEventListener('click', () => openFile(file));
                mainFileList.appendChild(fileItem);
            });
            
            updateRecentFiles();
        } catch (error) {
            console.error('Failed to load files:', error);
        }
    }

    // Update selectors for dropdown items
    const dropdownItems = document.querySelectorAll('.dropdown-item');

    dropdownItems[0].addEventListener('click', () => {
        const filename = prompt('Enter filename:');
        if (filename) {
            editor.setValue('');
            loadFiles();
        }
    });

    dropdownItems[1].addEventListener('click', async () => {
        const activeFile = mainFileList.querySelector('.file-item.active');
        const filename = activeFile?.textContent || prompt('Save as:');
        if (filename) await saveFile(filename);
    });

    dropdownItems[2].addEventListener('click', handleImport);
    dropdownItems[3].addEventListener('click', handleExport);
    dropdownItems[4].addEventListener('click', handleDelete);

    async function handleImport() {
        const input = document.createElement('input');
        input.type = 'file';
        input.onchange = async e => {
            const file = e.target.files[0];
            if (!file) return;
            
            const content = await file.text();
            editor.setValue(content);
            await saveFile(file.name);
            loadFiles();
        };
        input.click();
    }

    async function handleExport() {
        const activeFile = mainFileList.querySelector('.file-item.active');
        const content = editor.getValue();
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = activeFile?.textContent || 'code.txt';
        a.click();
    }

    async function handleDelete() {
        const activeFile = document.querySelector('.file-item.active');
        const filename = activeFile?.textContent;
        if (filename && confirm(`Delete ${filename}?`)) {
            await fetch(`/files/${filename}`, { method: 'DELETE' });
            activeFiles.delete(filename);
            updateActiveFilesList();
            loadFiles();
        }
    }

    // Hover functionality for dropdown
    const fileMenu = document.querySelector('.file-menu');
    const fileDropdown = document.querySelector('.file-dropdown');

    fileMenu.addEventListener('mouseenter', () => {
        fileDropdown.style.display = 'block';
    });

    fileMenu.addEventListener('mouseleave', () => {
        fileDropdown.style.display = 'none';
    });

    // Keep dropdown open when hovering over it
    fileDropdown.addEventListener('mouseenter', () => {
        fileDropdown.style.display = 'block';
    });

    fileDropdown.addEventListener('mouseleave', () => {
        fileDropdown.style.display = 'none';
    });

    // Toggle dropdown on click
    const fileMenuHeader = document.querySelector('.file-menu-header');

    fileMenuHeader.addEventListener('click', () => {
        fileDropdown.style.display = fileDropdown.style.display === 'block' ? 'none' : 'block';
    });

    // Close dropdown when clicking elsewhere
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.file-menu')) {
            fileDropdown.style.display = 'none';
        }
    });

    // File operations
    const newFileBtn = document.getElementById('new-file');
    const saveFileBtn = document.getElementById('save-file');
    const importFileBtn = document.getElementById('import-file');
    const exportFileBtn = document.getElementById('export-file');
    const deleteFileBtn = document.getElementById('delete-file');

    newFileBtn.addEventListener('click', () => {
        const filename = prompt('Enter new filename:');
        if (filename) {
            editor.setValue('');
            // TODO: Implement actual file creation
        }
    });

    saveFileBtn.addEventListener('click', () => {
        // TODO: Implement actual file saving
        alert('File saved!');
    });

    importFileBtn.addEventListener('click', () => {
        // TODO: Implement file import
        alert('Import functionality coming soon');
    });

    exportFileBtn.addEventListener('click', () => {
        // TODO: Implement file export
        alert('Export functionality coming soon');
    });

    deleteFileBtn.addEventListener('click', () => {
        if (confirm('Are you sure you want to delete this file?')) {
            // TODO: Implement actual file deletion
            alert('File deleted!');
        }
    });

    // Update recent files handling
    async function updateRecentFiles() {
        try {
            const response = await fetch('/files');
            const files = await response.json();
            const recentFilesEl = document.querySelector('.recent-files');
            
            recentFilesEl.innerHTML = '';
            files.slice(0, 5).forEach(file => {
                const fileEl = document.createElement('div');
                fileEl.className = 'dropdown-item';
                fileEl.textContent = file;
                fileEl.addEventListener('click', () => openFile(file));
                recentFilesEl.appendChild(fileEl);
            });
        } catch (error) {
            console.error('Failed to load files:', error);
        }
    }

    updateRecentFiles();

    document.getElementById('new-file').addEventListener('click', () => {
        const filename = prompt('Enter filename:');
        if (filename) {
            editor.setValue('');
            activeFiles.add(filename);
            updateActiveFilesList();
            loadFiles();
        }
    });

    // Track active files
    const activeFiles = new Set();
    let currentFile = null;

    // Initialize file dropdown
    document.addEventListener('DOMContentLoaded', () => {
        const fileMenuHeader = document.querySelector('.file-menu-header');
        
        // Toggle dropdown
        fileMenuHeader.addEventListener('click', (e) => {
            e.stopPropagation();
            fileDropdown.classList.toggle('show');
        });
        
        // Close dropdown when clicking elsewhere
        document.addEventListener('click', () => {
            fileDropdown.classList.remove('show');
        });
        
        // Set up file operations
        document.getElementById('new-file').addEventListener('click', createNewFile);
        document.getElementById('save-file').addEventListener('click', saveCurrentFile);
        document.getElementById('delete-file').addEventListener('click', deleteCurrentFile);
        
        // Load initial files
        loadFiles();
    });

    async function loadFiles() {
        try {
            const response = await fetch('/files');
            const files = await response.json();
            const fileList = document.querySelector('.file-dropdown .file-list');
            
            fileList.innerHTML = '';
            files.forEach(file => {
                const fileItem = document.createElement('div');
                fileItem.className = 'dropdown-item file-item';
                fileItem.textContent = file;
                fileItem.addEventListener('click', () => openFile(file));
                fileList.appendChild(fileItem);
            });
        } catch (error) {
            console.error('Failed to load files:', error);
        }
    }

    async function openFile(filename) {
        try {
            const response = await fetch(`/files/${filename}`);
            const content = await response.text();
            editor.setValue(content);
            
            // Update active files
            currentFile = filename;
            activeFiles.add(filename);
            updateActiveFilesList();
            
            // Update active states
            document.querySelectorAll('.file-item, .active-file').forEach(item => {
                item.classList.toggle('active', item.textContent === filename);
            });
        } catch (error) {
            console.error('Error opening file:', error);
        }
    }

    function updateActiveFilesList() {
        const activeFilesList = document.querySelector('.active-files-list');
        activeFilesList.innerHTML = '';
        
        activeFiles.forEach(filename => {
            const fileEl = document.createElement('div');
            fileEl.className = `active-file ${filename === currentFile ? 'active' : ''}`;
            fileEl.textContent = filename;
            fileEl.addEventListener('click', () => openFile(filename));
            activeFilesList.appendChild(fileEl);
        });
    }

    async function createNewFile() {
        const filename = prompt('Enter filename:');
        if (filename) {
            await fetch(`/files/${filename}`, {
                method: 'POST',
                body: ''
            });
            editor.setValue('');
            currentFile = filename;
            activeFiles.add(filename);
            updateActiveFilesList();
            loadFiles();
        }
    }

    async function saveCurrentFile() {
        if (currentFile) {
            await fetch(`/files/${currentFile}`, {
                method: 'POST',
                body: editor.getValue()
            });
            alert('File saved successfully!');
        } else {
            alert('No file is currently open!');
        }
    }

    async function deleteCurrentFile() {
        if (currentFile && confirm(`Delete ${currentFile}?`)) {
            await fetch(`/files/${currentFile}`, { method: 'DELETE' });
            activeFiles.delete(currentFile);
            currentFile = null;
            editor.setValue('');
            updateActiveFilesList();
            loadFiles();
        }
    }
});
