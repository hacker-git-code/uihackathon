// Application state
let editor;
let currentLanguage = 'javascript';
let isDarkTheme = true;
let currentFile = 'main.js';
let files = {}; // Holds content for open files { 'filename.js': 'content...' }
let openFiles = ['main.js']; // Tracks the order of open tabs
let executionTimer = null;
let debuggerActive = false; // Debugging logic needs further implementation
let autoSaveEnabled = true;
let currentStep = 0; // For debugger
let debugSteps = []; // For debugger
let errorMarkers = []; // Store CodeMirror error markers

// Common code patterns for error detection (Simplified for example)
const commonPatterns = {
    javascript: {
        undefinedVariable: /ReferenceError: (\w+) is not defined/,
        missingSemicolon: /SyntaxError: Unexpected token/, // Generic syntax error
        missingBracket: /SyntaxError: Unexpected end of input/,
        typeMismatch: /TypeError: (.*)/
    },
    python: { // Requires backend for actual execution/error checking
        undefinedVariable: /NameError: name '(\w+)' is not defined/,
        indentationError: /IndentationError: (.*)/,
        syntaxError: /SyntaxError: (.*)/,
        typeMismatch: /TypeError: (.*)/
    }
};

// Error explanations in simple language
const errorExplanations = {
    undefinedVariable: (variable) => `You're trying to use a variable called '${variable}' but it hasn't been created yet. Make sure you declare it before using it.`,
    missingSemicolon: () => `There might be a syntax error (like a missing semicolon ';', comma ',', or mismatched brackets) near this location. Check the line carefully.`,
    missingBracket: () => `You might be missing a closing bracket '}', parenthesis ')', or brace ']' somewhere in your code.`,
    typeMismatch: (msg) => `You're trying to perform an operation on the wrong type of data. ${msg}`,
    indentationError: (msg) => `Python relies heavily on indentation. ${msg}`,
    syntaxError: (msg) => `There's a syntax error in your Python code: ${msg}`
};

// --- Initialization ---

document.addEventListener('DOMContentLoaded', () => {
    loadState(); // Load saved state first
    initializeEditor(); // Setup CodeMirror
    setupEventListeners(); // Attach event listeners to UI elements
    updateFileTabs(); // Populate file tabs based on loaded state
    updateStatusBar(); // Set initial status bar text
    setupActivityBar(); // Setup activity bar button listeners
    setupSidebar(); // Setup sidebar view switching and initial file explorer
    applySettings(); // Apply loaded/default settings to the editor
});

// --- Editor Setup ---

function initializeEditor() {
    const editorElement = document.getElementById('code-editor');
    // Ensure there's at least one file to open
    if (openFiles.length === 0 || !files[currentFile]) {
        currentFile = Object.keys(files)[0] || 'main.js'; // Fallback
        if (!files[currentFile]) {
            files[currentFile] = getDefaultContent(currentLanguage); // Create default if needed
        }
        if (!openFiles.includes(currentFile)) {
            openFiles.unshift(currentFile); // Ensure current file is in openFiles
        }
    }

    editor = CodeMirror.fromTextArea(editorElement, {
        mode: getCodeMirrorMode(currentLanguage),
        theme: isDarkTheme ? 'dracula' : 'default',
        lineNumbers: true,
        autoCloseBrackets: true,
        matchBrackets: true,
        indentUnit: 4, // Default, overridden by settings
        tabSize: 4, // Default, overridden by settings
        indentWithTabs: false,
        lineWrapping: true, // Default, overridden by settings
        lint: false, // Basic linting can be enabled per mode later
        gutters: ['CodeMirror-lint-markers', 'CodeMirror-linenumbers'],
        extraKeys: {
            'Ctrl-Space': 'autocomplete',
            'Tab': (cm) => {
                if (cm.somethingSelected()) {
                    cm.indentSelection("add");
                } else {
                    cm.replaceSelection(Array(cm.getOption("indentUnit") + 1).join(" "), "end", "+input");
                }
            },
            'Shift-Tab': (cm) => cm.indentSelection("subtract"),
            'Ctrl-/': (cm) => cm.toggleComment({ indent: true }),
            'Ctrl-S': saveCurrentFileAction, // Use action function
            'Ctrl-Enter': runCode,
            // 'Ctrl-D': debugCode, // Debugging needs more work
        }
    });

    // Set initial content
    if (files[currentFile]) {
        editor.setValue(files[currentFile]);
    } else {
        editor.setValue(''); // Fallback for safety
    }
    setEditorMode(currentFile); // Set mode based on initial file

    // Editor event listeners
    editor.on('change', (cm, change) => {
        if (change.origin !== 'setValue') { // Avoid triggering on programmatic changes
             files[currentFile] = cm.getValue(); // Update in-memory file content
             if (autoSaveEnabled) {
                 saveState(); // Auto-save if enabled
             }
             // Mark tab as potentially unsaved (visual indicator could be added)
        }
        clearErrorMarkers(); // Clear visual error markers on change
        updateStatusBar(); // Update line/col info
    });

    editor.on('cursorActivity', () => {
        updateStatusBar(); // Update line/col on cursor move
    });
}

// --- UI Setup and Event Listeners ---

function setupEventListeners() {
    // Header Controls
    document.getElementById('run-btn')?.addEventListener('click', runCode);
    document.getElementById('debug-btn')?.addEventListener('click', debugCode);
    document.getElementById('save-btn')?.addEventListener('click', saveCurrentFileAction);
    document.getElementById('settings-btn')?.addEventListener('click', openSettings);
    document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);

    // Bottom Panel Tabs & Clear Button
    document.querySelectorAll('.bottom-panel .tab-btn').forEach(button => {
        button.addEventListener('click', () => switchBottomPanelTab(button.dataset.tab));
    });
    document.getElementById('clear-btn')?.addEventListener('click', clearActivePanel);

    // Stop Execution Button
    document.getElementById('stop-execution')?.addEventListener('click', stopExecution);

    // File Tabs Container (Event Delegation)
    document.querySelector('.editor-tabs')?.addEventListener('click', handleEditorTabClick);

    // Modals
    document.getElementById('create-file-btn')?.addEventListener('click', createNewFileAction);
    document.getElementById('cancel-file-btn')?.addEventListener('click', closeNewFileModal);
    document.getElementById('close-new-file')?.addEventListener('click', closeNewFileModal);
    document.getElementById('close-settings')?.addEventListener('click', closeSettings);
    // Project modal listeners removed as projects aren't implemented

    // Settings Controls
    document.getElementById('font-size')?.addEventListener('input', applySettings);
    document.getElementById('tab-size')?.addEventListener('change', applySettings);
    document.getElementById('auto-save')?.addEventListener('change', applySettings);
    document.getElementById('line-wrap')?.addEventListener('change', applySettings);
    document.getElementById('theme-select')?.addEventListener('change', applySettings);
}

function handleEditorTabClick(e) {
    const fileTab = e.target.closest('.file-tab');
    const closeBtn = e.target.closest('.close-tab');
    const newFileBtn = e.target.closest('#new-file-btn');

    if (closeBtn && fileTab) {
        const fileName = fileTab.dataset.file;
        closeFileAction(fileName); // Use action function
        e.stopPropagation(); // Prevent switching to the tab being closed
    } else if (fileTab) {
        const fileName = fileTab.dataset.file;
        switchToFile(fileName);
    } else if (newFileBtn) {
         openNewFileModal();
    }
}

// --- Helper Functions ---

// Show notifications using Toastify
function showNotification(message, type = 'info') {
    const backgroundColor = {
        info: 'linear-gradient(to right, #89b4fa, #61afef)', // Blueish
        success: 'linear-gradient(to right, #a6e3a1, #98c379)', // Greenish
        warning: 'linear-gradient(to right, #fab387, #e5c07b)', // Orangish
        error: 'linear-gradient(to right, #f38ba8, #e06c75)' // Reddish
    }[type] || 'linear-gradient(to right, #89b4fa, #61afef)'; // Default to info

    Toastify({
        text: message,
        duration: 3000,
        close: true,
        gravity: "bottom", // `top` or `bottom`
        position: "right", // `left`, `center` or `right`
        stopOnFocus: true, // Prevents dismissing of toast on hover
        style: {
            background: backgroundColor,
            borderRadius: "4px",
            boxShadow: "0 3px 6px rgba(0,0,0,0.16), 0 3px 6px rgba(0,0,0,0.23)"
        },
        // onClick: function(){} // Callback after click
    }).showToast();
}

// Get Font Awesome icon class based on file extension
function getFileIconClass(extension) {
    switch (extension) {
        case 'js': return 'fab fa-js-square text-yellow-400'; // Example using pseudo-Tailwind classes
        case 'py': return 'fab fa-python text-blue-400';
        case 'html': return 'fab fa-html5 text-orange-500';
        case 'css': return 'fab fa-css3-alt text-blue-500';
        case 'json': return 'fas fa-brackets-curly text-purple-400'; // Example
        case 'md': return 'fab fa-markdown text-gray-400'; // Example
        default: return 'fas fa-file-alt text-gray-400'; // Default file icon
    }
    // Note: Actual Tailwind classes won't work directly here, just for illustration.
    // You'd need to map these to actual CSS classes defined in styles.css if needed.
    // For now, using Font Awesome base classes.
    switch (extension) {
        case 'js': return 'fab fa-js-square';
        case 'py': return 'fab fa-python';
        case 'html': return 'fab fa-html5';
        case 'css': return 'fab fa-css3-alt';
        default: return 'fas fa-file-alt';
    }
}

// Get CodeMirror mode from language/extension
function getCodeMirrorMode(languageOrFile) {
    const extension = languageOrFile.includes('.') ? languageOrFile.split('.').pop().toLowerCase() : languageOrFile;
    switch (extension) {
        case 'js':
        case 'javascript':
            return 'javascript';
        case 'py':
        case 'python':
            return 'python';
        case 'html':
            return 'htmlmixed'; // Use htmlmixed for HTML
        case 'css':
            return 'css';
        case 'json':
            return { name: 'javascript', json: true };
        case 'md':
            return 'markdown';
        default:
            return 'null'; // Plain text
    }
}

// Set editor mode based on filename
function setEditorMode(fileName) {
    const mode = getCodeMirrorMode(fileName);
    editor.setOption('mode', mode);
    // Basic linting setup (can be expanded)
    if (mode === 'javascript') {
        editor.setOption('lint', { esversion: 11 }); // Use JSHint passed via window
    } else {
        editor.setOption('lint', false);
    }
}

// Get default content for a new file
function getDefaultContent(language) {
    const mode = getCodeMirrorMode(language);
    switch (mode) {
        case 'javascript': return `// ${language}.js\nconsole.log('Hello, Vibe Coder!');\n`;
        case 'python': return `# ${language}.py\nprint('Hello, Vibe Coder!')\n`;
        case 'htmlmixed': return `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>Document</title>\n</head>\n<body>\n  <h1>Hello!</h1>\n</body>\n</html>`;
        case 'css': return `/* ${language}.css */\nbody {\n  font-family: sans-serif;\n}`;
        default: return `// ${language}\n`;
    }
}

// --- Activity Bar and Sidebar Logic ---

function setupActivityBar() {
    document.querySelectorAll('.activity-bar-btn').forEach(button => {
        button.addEventListener('click', () => {
            const viewId = button.dataset.view;
            switchSidebarView(viewId);
            // Update active button state
            document.querySelectorAll('.activity-bar-btn').forEach(btn => btn.classList.remove('active'));
            button.classList.add('active');
        });
    });
}

function setupSidebar() {
    switchSidebarView('explorer'); // Default view
    updateFileExplorer(); // Populate file explorer initially
    // Add listener for clicks within the file explorer (event delegation)
    document.getElementById('file-explorer-tree')?.addEventListener('click', (e) => {
        const listItem = e.target.closest('li[data-file-name]');
        if (listItem) {
            switchToFile(listItem.dataset.fileName);
        }
    });
}

function updateFileExplorer() {
    const treeContainer = document.getElementById('file-explorer-tree');
    if (!treeContainer) return;
    treeContainer.innerHTML = ''; // Clear existing
    const fileList = document.createElement('ul');
    fileList.className = 'file-list'; // Add class for styling

    Object.keys(files).sort().forEach(fileName => {
        const listItem = document.createElement('li');
        listItem.dataset.fileName = fileName;
        listItem.className = 'file-item'; // Add class for styling
        if (fileName === currentFile) {
            listItem.classList.add('active'); // Highlight current file
        }

        const icon = document.createElement('i');
        const extension = fileName.split('.').pop().toLowerCase();
        icon.className = `file-icon ${getFileIconClass(extension)}`; // Add classes

        const nameSpan = document.createElement('span');
        nameSpan.textContent = fileName;
        nameSpan.className = 'file-name';

        listItem.appendChild(icon);
        listItem.appendChild(nameSpan);
        fileList.appendChild(listItem);
    });
    treeContainer.appendChild(fileList);
}

function switchSidebarView(viewId) {
    document.querySelectorAll('.sidebar-view').forEach(view => {
        view.classList.toggle('active', view.id === `${viewId}-view`);
    });
}

// --- Code Execution Logic ---

function prepareExecution() {
    const consoleOutput = document.getElementById('console-output');
    const stopButton = document.getElementById('stop-execution');
    const startTime = performance.now();

    if (consoleOutput) consoleOutput.innerHTML = '';
    clearErrorMarkers();

    if (stopButton) stopButton.classList.remove('hidden');
    updateExecutionTime(0);
    // Clear previous timer if any
    if (executionTimer) clearInterval(executionTimer);
    executionTimer = setInterval(() => {
        const elapsed = performance.now() - startTime;
        updateExecutionTime(elapsed);
    }, 100);

    redirectConsoleOutput(consoleOutput);
    return startTime;
}

function redirectConsoleOutput(consoleOutput) {
    if (!window.originalConsole) {
        window.originalConsole = { log: console.log, error: console.error, warn: console.warn, info: console.info };
    }
    console.log = (...args) => { if (consoleOutput) logToPanel(consoleOutput, args, 'console-line'); window.originalConsole.log(...args); };
    console.error = (...args) => { if (consoleOutput) logToPanel(consoleOutput, args, 'console-line console-error'); window.originalConsole.error(...args); };
    console.warn = (...args) => { if (consoleOutput) logToPanel(consoleOutput, args, 'console-line console-warning'); window.originalConsole.warn(...args); };
    console.info = (...args) => { if (consoleOutput) logToPanel(consoleOutput, args, 'console-line console-info'); window.originalConsole.info(...args); };
}

function logToPanel(outputElement, args, className) {
    const line = document.createElement('div');
    line.className = className;
    line.textContent = args.map(arg => typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)).join(' ');
    outputElement.appendChild(line);
    outputElement.scrollTop = outputElement.scrollHeight;
}

function restoreConsoleOutput() {
    if (window.originalConsole) {
        console.log = window.originalConsole.log;
        console.error = window.originalConsole.error;
        console.warn = window.originalConsole.warn;
        console.info = window.originalConsole.info;
    }
}

function executeCodeSandboxed(code, startTime) {
    const language = getCodeMirrorMode(currentLanguage); // Get CM mode
    if (language === 'javascript') {
        const timeoutPromise = new Promise((_, reject) => {
            executionTimer = setTimeout(() => { // Reuse executionTimer for timeout
                 reject(new Error('Execution timed out (5 seconds). Possible infinite loop.'));
            }, 5000);
        });

        Promise.race([
            new Promise(resolve => {
                try {
                    // Basic sandboxing using Function constructor
                    const sandboxedFunction = new Function(code);
                    const result = sandboxedFunction(); // Execute
                    if (result !== undefined) {
                        console.log('→', result); // Use redirected console
                    }
                    resolve({ success: true });
                } catch (error) {
                    resolve({ success: false, error: error }); // Resolve with error
                }
            }),
            timeoutPromise
        ]).then(result => {
            clearTimeout(executionTimer); // Clear timeout on normal completion/error
            executionTimer = null;
            handleExecutionResult(result, startTime);
        }).catch(timeoutError => {
             // This catch handles the timeout rejection
             executionTimer = null; // Timer already fired or cleared
             handleExecutionResult({ success: false, error: timeoutError }, startTime);
        });
    } else {
        console.info(`Running ${currentLanguage} code requires a backend.`);
        console.info('(Frontend demo only)');
        handleExecutionResult({ success: true }, startTime); // No frontend execution possible
    }
}

function handleExecutionResult(result, startTime) {
    if (!result.success && result.error) {
        displayError(result.error);
    }
    finishExecution(startTime);
}

function runCode() {
    const code = editor.getValue();
    const startTime = prepareExecution();
    try {
        executeCodeSandboxed(code, startTime);
        switchBottomPanelTab('console'); // Show console
    } catch (error) { // Catch sync errors during setup (unlikely)
        displayError(error);
        finishExecution(startTime);
    }
}

function finishExecution(startTime) {
    const stopButton = document.getElementById('stop-execution');
    if (stopButton) stopButton.classList.add('hidden');

    if (executionTimer) { // Clear interval timer if running
        clearInterval(executionTimer);
        executionTimer = null;
    }
    if (startTime) {
        const elapsed = performance.now() - startTime;
        updateExecutionTime(elapsed);
    }
    restoreConsoleOutput();
}

function stopExecution() {
    finishExecution(); // Cleanup UI, restore console
    const consoleOutput = document.getElementById('console-output');
    if (consoleOutput) {
        logToPanel(consoleOutput, ['Execution stopped by user.'], 'console-line console-warning');
    }
    showNotification('Execution stopped', 'warning');
}

function updateExecutionTime(elapsed) {
    const executionTimeEl = document.getElementById('execution-time');
    if (executionTimeEl) {
        executionTimeEl.textContent = `Execution time: ${Math.round(elapsed)}ms`;
    }
}

// --- Error Handling and Display ---

function displayError(error) {
    const consoleOutput = document.getElementById('console-output');
    if (!consoleOutput) return;

    logToPanel(consoleOutput, [`Error: ${error.message}`], 'console-line console-error');

    // Try to extract line number
    const stack = error.stack || '';
    let lineNumber = null;
    // Try common stack trace formats
    let match = stack.match(/:(\d+):\d+/); // Chrome/FF
    if (!match) match = stack.match(/@.*:(\d+)/); // Safari
    if (!match && error.lineNumber) lineNumber = error.lineNumber; // Older FF property
    if (match && match[1]) lineNumber = parseInt(match[1], 10);

    if (lineNumber) {
        logToPanel(consoleOutput, [`at line ${lineNumber}`], 'console-line console-info');
        highlightErrorInEditor(lineNumber);
    }

    // Provide explanation
    const explanation = getErrorExplanation(error, lineNumber);
    if (explanation) {
        logToPanel(consoleOutput, [explanation], 'console-line');
    }

    switchBottomPanelTab('console'); // Ensure console is visible
}

function getErrorExplanation(error, lineNumber) {
    const errorMsg = error.message;
    const langPatterns = commonPatterns[currentLanguage];
    if (!langPatterns) return null;

    for (const key in langPatterns) {
        const match = errorMsg.match(langPatterns[key]);
        if (match && errorExplanations[key]) {
            return errorExplanations[key](match[1] || errorMsg); // Pass captured group or full msg
        }
    }
    return null; // Default if no specific pattern matches
}

function highlightErrorInEditor(lineNumber) {
    clearErrorMarkers();
    if (!lineNumber || !editor) return;

    try {
        // Add a class to the line widget
        const lineHandle = editor.addLineClass(lineNumber - 1, 'background', 'editor-error-line');
        // Add a gutter marker
        const marker = document.createElement('div');
        marker.className = 'editor-error-gutter-marker';
        marker.innerHTML = '&nbsp;'; // Or an icon
        editor.setGutterMarker(lineNumber - 1, 'CodeMirror-lint-markers', marker);

        // Store handle and marker for clearing later
        errorMarkers.push({ lineHandle, marker, line: lineNumber - 1 });

        // Scroll to the error line
        editor.scrollIntoView({ line: lineNumber - 1, ch: 0 }, 100); // Add margin
    } catch (e) {
        console.error("Error highlighting line:", e); // Log error if highlighting fails
    }
}

function clearErrorMarkers() {
    if (!editor) return;
    errorMarkers.forEach(({ lineHandle, marker, line }) => {
        try {
            if (lineHandle) editor.removeLineClass(lineHandle, 'background', 'editor-error-line');
            // Check if marker exists before trying to clear
            if (marker && editor.getGutterElement) { // Check if getGutterElement exists
                 editor.setGutterMarker(line, 'CodeMirror-lint-markers', null);
            } else if (marker) {
                 // Fallback or alternative clearing method if needed
                 // For older CM versions, might need different approach
            }
        } catch(e) {
            // Ignore errors during cleanup, line might no longer exist
        }
    });
    errorMarkers = [];
}

// --- Bottom Panel Logic ---

function clearActivePanel() {
    const activeTabContent = document.querySelector('.bottom-panel .tab-content.active');
    if (!activeTabContent) return;

    switch (activeTabContent.id) {
        case 'console-tab':
            const consoleOutput = document.getElementById('console-output');
            if (consoleOutput) consoleOutput.innerHTML = '';
            clearErrorMarkers();
            break;
        case 'problems-tab':
            const problemsP = activeTabContent.querySelector('p');
            if (problemsP) problemsP.textContent = 'No problems detected.';
            break;
        case 'output-tab':
            const outputP = activeTabContent.querySelector('p');
            if (outputP) outputP.textContent = '';
            break;
        case 'terminal-tab':
            const terminalOutput = document.getElementById('terminal-output');
            if (terminalOutput) terminalOutput.textContent = '>'; // Reset placeholder
            break;
    }
}

function switchBottomPanelTab(tabName) {
    document.querySelectorAll('.bottom-panel .tab-content').forEach(tab => {
        tab.classList.toggle('active', tab.id === `${tabName}-tab`);
    });
    document.querySelectorAll('.bottom-panel .tab-btn').forEach(button => {
        button.classList.toggle('active', button.dataset.tab === tabName);
    });
}

// --- File Management ---

function switchToFile(fileName) {
    if (!files.hasOwnProperty(fileName) || fileName === currentFile) {
        return; // Do nothing if file doesn't exist or is already current
    }

    // Save current file's content before switching
    if (editor && files.hasOwnProperty(currentFile)) {
        files[currentFile] = editor.getValue();
    }

    currentFile = fileName;
    editor.setValue(files[currentFile]);
    setEditorMode(currentFile); // Update syntax highlighting

    updateActiveFileTab(); // Update visual indicator for active tab
    updateFileExplorer(); // Update highlight in explorer
    updateStatusBar(); // Update status bar info
    saveState(); // Save the new current file
}

function closeFileAction(fileName) {
    if (openFiles.length <= 1) {
        showNotification('Cannot close the last file', 'warning');
        return;
    }

    const fileIndex = openFiles.indexOf(fileName);
    if (fileIndex > -1) {
        openFiles.splice(fileIndex, 1); // Remove from open list

        // If closing the current file, switch to the next/previous one
        if (fileName === currentFile) {
            const newIndex = Math.max(0, fileIndex - 1); // Switch to previous or first
            switchToFile(openFiles[newIndex]);
        }

        // Optional: Remove file content from memory if no longer needed
        // delete files[fileName]; // Uncomment if files should be fully removed on close

        updateFileTabs(); // Refresh the tab bar
        updateFileExplorer(); // Refresh explorer (if file was fully removed)
        saveState();
        showNotification(`Closed ${fileName}`, 'info');
    }
}

function updateFileTabs() {
    const fileTabsContainer = document.querySelector('.editor-tabs');
    const newFileBtn = document.getElementById('new-file-btn'); // Keep the '+' button
    if (!fileTabsContainer || !newFileBtn) return;

    // Clear existing tabs (except the '+' button)
    while (fileTabsContainer.firstChild && fileTabsContainer.firstChild !== newFileBtn) {
        fileTabsContainer.removeChild(fileTabsContainer.firstChild);
    }

    // Add tabs for open files
    openFiles.forEach(fileName => {
        const fileTab = document.createElement('div');
        fileTab.className = 'file-tab';
        fileTab.dataset.file = fileName;
        if (fileName === currentFile) {
            fileTab.classList.add('active');
        }

        const fileNameSpan = document.createElement('span');
        fileNameSpan.textContent = fileName;

        const closeBtn = document.createElement('button');
        closeBtn.className = 'close-tab';
        closeBtn.title = 'Close File';
        closeBtn.innerHTML = '<i class="fas fa-times"></i>';

        fileTab.appendChild(fileNameSpan);
        fileTab.appendChild(closeBtn);
        fileTabsContainer.insertBefore(fileTab, newFileBtn); // Insert before '+' button
    });
}

function updateActiveFileTab() {
    document.querySelectorAll('.editor-tabs .file-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.file === currentFile);
    });
}

function openNewFileModal() {
    document.getElementById('new-file-modal')?.classList.add('active');
    document.getElementById('new-file-name')?.focus();
}

function closeNewFileModal() {
    const modal = document.getElementById('new-file-modal');
    if (modal) {
        modal.classList.remove('active');
        const input = document.getElementById('new-file-name');
        if (input) input.value = ''; // Clear input
    }
}

function createNewFileAction() {
    const fileNameInput = document.getElementById('new-file-name');
    const fileTypeSelect = document.getElementById('new-file-type');
    if (!fileNameInput || !fileTypeSelect) return;

    const fileName = fileNameInput.value.trim();
    const fileType = fileTypeSelect.value; // e.g., 'javascript'

    if (!fileName) {
        showNotification('Please enter a file name', 'warning');
        return;
    }

    // Add extension if needed
    let fullFileName = fileName;
    const extensions = { javascript: '.js', python: '.py', html: '.html', css: '.css' };
    if (!fileName.includes('.')) {
        fullFileName += extensions[fileType] || '';
    }

    if (files.hasOwnProperty(fullFileName)) {
        showNotification(`File "${fullFileName}" already exists`, 'error');
        return;
    }

    // Create file, add to state, switch to it
    files[fullFileName] = getDefaultContent(fileType);
    if (!openFiles.includes(fullFileName)) {
        openFiles.push(fullFileName); // Add to open files list
    }
    currentFile = fullFileName; // Set as current immediately
    editor.setValue(files[fullFileName]);
    setEditorMode(fullFileName);

    updateFileTabs(); // Refresh tabs
    updateFileExplorer(); // Refresh explorer
    closeNewFileModal();
    saveState();
    showNotification(`Created file: ${fullFileName}`, 'success');
}

function saveCurrentFileAction() {
    saveCurrentFile(); // Save content to memory/state
    showNotification(`${currentFile} saved!`, 'success');
    // In a real app, this would trigger actual file system saving
}

// --- Status Bar ---

function updateStatusBar() {
    if (!editor) return;
    const cursor = editor.getCursor();
    const line = cursor.line + 1;
    const col = cursor.ch + 1;
    const lang = getCodeMirrorMode(currentFile); // Get current mode name
    const langName = lang.name || lang || 'Plain Text'; // Handle object modes

    document.getElementById('status-line-col').textContent = `Ln ${line}, Col ${col}`;
    document.getElementById('status-language').textContent = langName.charAt(0).toUpperCase() + langName.slice(1); // Capitalize
    // Update other status elements (indent, encoding) if needed
    document.getElementById('status-indent').textContent = editor.getOption('indentWithTabs') ? 'Tabs' : `Spaces: ${editor.getOption('indentUnit')}`;
    document.getElementById('status-encoding').textContent = 'UTF-8'; // Assume UTF-8

    // Update error/warning counts (requires linting integration)
    // document.getElementById('status-errors').textContent = `X ${errorCount}`;
    // document.getElementById('status-warnings').textContent = `! ${warningCount}`;
}

// --- Theme Toggle ---

function toggleTheme() {
    isDarkTheme = !isDarkTheme;
    applyTheme();
    saveState(); // Save theme preference
}

function applyTheme() {
    const body = document.body;
    const themeToggleIcon = document.querySelector('#theme-toggle i');
    const editorTheme = isDarkTheme ? 'dracula' : 'default';

    body.classList.toggle('light-theme', !isDarkTheme);
    if (themeToggleIcon) {
        themeToggleIcon.className = isDarkTheme ? 'fas fa-moon' : 'fas fa-sun';
    }
    if (editor) {
        editor.setOption('theme', editorTheme);
    }
    // Update theme select dropdown in settings if open
    const themeSelect = document.getElementById('theme-select');
    if (themeSelect) themeSelect.value = editorTheme;
}

// --- State Management (Load/Save) ---

function saveState() {
    try {
        const state = {
            currentFile,
            files,
            openFiles,
            isDarkTheme,
            autoSaveEnabled,
            editorSettings: { // Save relevant editor settings
                // fontSize: document.querySelector('.CodeMirror')?.style.fontSize || '14px', // Get from style
                tabSize: editor?.getOption('tabSize'),
                indentUnit: editor?.getOption('indentUnit'),
                lineWrapping: editor?.getOption('lineWrapping')
            }
        };
        localStorage.setItem('vibeCodingState', JSON.stringify(state));
    } catch (e) {
        console.error("Error saving state:", e);
        showNotification("Could not save session state.", "error");
    }
}

function loadState() {
    const savedState = localStorage.getItem('vibeCodingState');
    let state = {};
    if (savedState) {
        try {
            state = JSON.parse(savedState);
        } catch (e) {
            console.error("Failed to parse saved state:", e);
            localStorage.removeItem('vibeCodingState'); // Clear corrupted state
        }
    }

    // Load properties with defaults
    files = state.files && Object.keys(state.files).length > 0 ? state.files : { 'main.js': getDefaultContent('javascript') };
    openFiles = state.openFiles && state.openFiles.length > 0 ? state.openFiles : Object.keys(files); // Default to all files if openFiles is missing/empty
    currentFile = state.currentFile && files[state.currentFile] ? state.currentFile : openFiles[0] || 'main.js'; // Ensure currentFile is valid
    isDarkTheme = state.isDarkTheme !== undefined ? state.isDarkTheme : true;
    autoSaveEnabled = state.autoSaveEnabled !== undefined ? state.autoSaveEnabled : true;

    // Clean up openFiles - ensure they exist in files
    openFiles = openFiles.filter(f => files.hasOwnProperty(f));
    if (openFiles.length === 0 && Object.keys(files).length > 0) {
        openFiles = Object.keys(files); // Fallback if openFiles became empty
        currentFile = openFiles[0];
    }
     if (openFiles.length === 0) { // Absolute fallback if files is also empty
         files = { 'main.js': getDefaultContent('javascript') };
         openFiles = ['main.js'];
         currentFile = 'main.js';
     }


    // Store loaded settings to apply after editor is initialized
    window.loadedEditorSettings = state.editorSettings || {};

    // Apply theme immediately (before editor init)
    applyTheme();
}

// --- Settings Modal Logic ---

function openSettings() {
    const modal = document.getElementById('settings-modal');
    if (!modal || !editor) return;

    // Populate settings from current state/editor options
    // Font size needs careful handling - get from style or use a default
    const currentFontSize = document.querySelector('.CodeMirror')?.style.fontSize || '14px';
    document.getElementById('font-size').value = parseInt(currentFontSize, 10);
    document.getElementById('font-size-value').textContent = `${parseInt(currentFontSize, 10)}px`;

    document.getElementById('tab-size').value = editor.getOption('tabSize');
    document.getElementById('auto-save').checked = autoSaveEnabled;
    document.getElementById('line-wrap').checked = editor.getOption('lineWrapping');
    document.getElementById('theme-select').value = editor.getOption('theme');

    modal.classList.add('active');
}

function closeSettings() {
    document.getElementById('settings-modal')?.classList.remove('active');
}

function applySettings() {
    if (!editor) return; // Don't apply if editor isn't ready

    // Apply settings from modal or loaded state
    const settingsSource = window.loadedEditorSettings || {}; // Use loaded first, then modal

    // Font Size (Apply directly to CodeMirror wrapper)
    const fontSizeInput = document.getElementById('font-size');
    const fontSize = settingsSource.fontSize || (fontSizeInput ? fontSizeInput.value : 14);
    const fontSizePx = `${parseInt(fontSize, 10)}px`;
    const cmElement = editor.getWrapperElement();
    if (cmElement) cmElement.style.fontSize = fontSizePx;
    if (fontSizeInput) { // Update modal display if it exists
        fontSizeInput.value = parseInt(fontSize, 10);
        document.getElementById('font-size-value').textContent = fontSizePx;
    }

    // Tab Size / Indent Unit
    const tabSizeSelect = document.getElementById('tab-size');
    const tabSize = settingsSource.tabSize || (tabSizeSelect ? parseInt(tabSizeSelect.value, 10) : 4);
    editor.setOption('tabSize', tabSize);
    editor.setOption('indentUnit', tabSize); // Keep indentUnit synced with tabSize
    if (tabSizeSelect) tabSizeSelect.value = tabSize;


    // Auto Save
    const autoSaveCheckbox = document.getElementById('auto-save');
    if (autoSaveCheckbox) { // Check if element exists (might not on initial load)
       autoSaveEnabled = autoSaveCheckbox.checked;
    } else if (settingsSource.autoSaveEnabled !== undefined) {
        autoSaveEnabled = settingsSource.autoSaveEnabled; // Apply loaded setting
    }


    // Line Wrapping
    const lineWrapCheckbox = document.getElementById('line-wrap');
    const lineWrapping = settingsSource.lineWrapping !== undefined ? settingsSource.lineWrapping : (lineWrapCheckbox ? lineWrapCheckbox.checked : true);
    editor.setOption('lineWrapping', lineWrapping);
     if (lineWrapCheckbox) lineWrapCheckbox.checked = lineWrapping;


    // Editor Theme (from theme select dropdown)
    const themeSelect = document.getElementById('theme-select');
    if (themeSelect && themeSelect.value !== editor.getOption('theme')) {
        const selectedTheme = themeSelect.value;
        editor.setOption('theme', selectedTheme);
        // Update isDarkTheme based on selection if needed
        isDarkTheme = (selectedTheme === 'dracula' || selectedTheme === 'monokai'); // Example logic
        applyTheme(); // Update body class and toggle icon
    } else {
        // Apply theme based on loaded isDarkTheme state if select isn't changed
         applyTheme();
    }


    // Clear loaded settings after applying them the first time
    if (window.loadedEditorSettings) {
        delete window.loadedEditorSettings;
    }

    editor.refresh(); // Refresh editor to apply changes visually
    saveState(); // Save settings changes
}


// --- Debugging (Placeholder) ---
function debugCode() {
    showNotification('Debugging features are under development.', 'info');
    // Basic structure from previous code, needs significant work for real debugging
    debuggerActive = true;
    currentStep = 0;
    const debugOutput = document.getElementById('debug-output'); // Assuming this exists in HTML
    const debugSuggestions = document.getElementById('debug-suggestions'); // Assuming this exists
    if (debugOutput) debugOutput.innerHTML = 'Debugging not fully implemented.';
    if (debugSuggestions) debugSuggestions.innerHTML = '';
    switchBottomPanelTab('debug'); // Switch to the debug panel tab
}

// --- Utility Functions (Potentially needed) ---
// (Add any other utility functions like debounce, throttle if required)
