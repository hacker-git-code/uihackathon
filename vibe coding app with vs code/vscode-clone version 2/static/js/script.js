// static/js/script.js - Refined for Stability & Core Functionality
(function() {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        // --- Constants ---
        const EDITOR_REFRESH_DEBOUNCE = 200; // Slightly quicker refresh debounce
        const CHAT_ANIMATION_DURATION = 200;
        const COPY_SUCCESS_DURATION = 1500;
        const NOTIFICATION_DURATION = 2500; // Slightly shorter default notification
        const CHAT_FETCH_TIMEOUT = 45000; // 45s timeout for chat requests

        // --- DOM Elements Cache ---
        const ui = cacheDomElements();

        // --- State ---
        const state = {
            openTabs: {}, // filename: { tabEl, editorEl, cm, lang, isUnsaved }
            activeFile: null,
            isChatVisible: true,
            hljsLoaded: typeof hljs !== 'undefined',
            fetchAbortController: null,
        };

        // --- Initialization ---
        function initialize() {
            console.log("Vibe Code Editor Initializing (Refined)...");
            if (!validateDomElements()) return;

            if (state.hljsLoaded) {
                console.log("Highlight.js detected.");
            } else {
                 console.warn("Highlight.js not found. Chat code blocks won't be highlighted.");
            }

            setupBasicInteractions(); // Includes explorer item activation
            toggleChatSidebar(state.isChatVisible, false); // Initial state without animation
            openInitialFile();
            updateEditorPlaceholder();
            setupEventListeners();
            console.log("Vibe Code Editor Initialized!");
        }

        // --- Caching & Validation ---
         function cacheDomElements() {
             const elements = {
                 activityBarItems: document.querySelectorAll('.activity-bar .action-item[data-panel-id]'),
                 leftSidebar: document.querySelector('.sidebar.left-sidebar'),
                 leftSidebarPanels: document.querySelectorAll('.sidebar.left-sidebar .sidebar-panel'),
                 fileExplorer: document.querySelector('.sidebar.left-sidebar .file-explorer'),
                 editorTabsContainer: document.getElementById('editor-tabs'),
                 editorArea: document.getElementById('editor-area'),
                 editorPlaceholder: document.getElementById('editor-placeholder'),
                 statusBar: document.querySelector('.status-bar'),
                 languageStatus: document.getElementById('language-mode'),
                 cursorPosStatus: document.getElementById('cursor-pos'),
                 saveButton: document.getElementById('save-button'),
                 chatToggleButton: document.getElementById('chat-toggle-btn'),
                 chatSidebar: document.querySelector('.chat-sidebar'),
                 chatMessagesContainer: document.querySelector('.chat-sidebar #chat-messages'),
                 chatInput: document.querySelector('.chat-sidebar #chat-input'),
                 chatSendBtn: document.querySelector('.chat-sidebar #chat-send-btn'),
                 chatCloseBtn: document.querySelector('.chat-sidebar #chat-close-btn'),
             };
             // Add more selectors if needed, maybe with more specific paths
            return elements;
         }

        function validateDomElements() {
             let allOk = true;
             for (const key in ui) {
                 if ((ui[key] instanceof NodeList && ui[key].length === 0 && key.includes('Items')) || // Allow empty NodeLists for buttons/items
                     (!ui[key] && !(ui[key] instanceof NodeList))) {
                     // Allow explorer to be potentially missing if sidebar structure changes? Be more specific.
                     if (key !== 'fileExplorer') { // Allow explorer to be null gracefully?
                         console.error(`Initialization failed: Required UI element '${key}' not found.`);
                         allOk = false;
                     } else {
                          console.warn(`UI element '${key}' not found, file operations will be limited.`);
                      }
                 }
             }
             return allOk;
         }

        // --- Setup ---
         function setupBasicInteractions() {
             // Make file explorer items clickable/keyboard accessible
             ui.fileExplorer?.querySelectorAll('.file-item.document[data-filename]').forEach(item => {
                item.addEventListener('click', () => handleFileExplorerClick(item));
                 item.addEventListener('keydown', (e) => {
                     if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                         handleFileExplorerClick(item);
                    }
                 });
             });
             // Make non-implemented Activity bar items simply log a message
             ui.activityBarItems.forEach(item => {
                if(!item.dataset.panelId) { // Find items without panels defined yet
                     item.addEventListener('click', () => console.log(`${item.title || 'Action item'} clicked (Not Implemented)`));
                 }
            });
         }

         function setupEventListeners() {
            // Activity Bar panel switching
             ui.activityBarItems.forEach(item => {
                 if (item.dataset.panelId) { // Only add panel logic if panelId exists
                    item.addEventListener('click', () => handleActivityBarClick(item));
                    item.addEventListener('keydown', handleActionItemKeydown);
                 }
             });

            // Chat controls
             ui.chatInput?.addEventListener('keypress', handleChatInputKeypress);
             ui.chatInput?.addEventListener('input', autoGrowTextarea);
             ui.chatSendBtn?.addEventListener('click', handleSendMessage);
             ui.chatCloseBtn?.addEventListener('click', () => toggleChatSidebar(false));
            ui.chatToggleButton?.addEventListener('click', () => toggleChatSidebar());
            ui.chatToggleButton?.addEventListener('keydown', handleActionItemKeydown);
            ui.chatMessagesContainer?.addEventListener('click', handleChatMessageInteraction); // Copy Code delegation

             // Editor Tabs
             ui.editorTabsContainer?.addEventListener('click', handleTabInteraction);
             // Add tab keyboard nav later if needed and stable

            // Save
             ui.saveButton?.addEventListener('click', handleSaveFile);
            ui.saveButton?.addEventListener('keydown', handleActionItemKeydown);
             window.addEventListener('keydown', handleGlobalKeydown);

            // Status Bar Placeholders
            ui.statusBar?.addEventListener('click', handleStatusBarClick);
             ui.statusBar?.addEventListener('keydown', handleActionItemKeydown); // Allow key activation

             // Resize handler
            let resizeTimeout;
             window.addEventListener('resize', () => {
                clearTimeout(resizeTimeout);
                resizeTimeout = setTimeout(refreshActiveEditorLayout, EDITOR_REFRESH_DEBOUNCE);
             });
        }

        // --- Keyboard Handlers ---
        function handleActionItemKeydown(e) {
             // Generic handler for simple button-like items
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.target.click();
             }
         }
        function handleGlobalKeydown(e) {
             if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); handleSaveFile(); }
             if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toUpperCase() === 'C') { e.preventDefault(); toggleChatSidebar(); }
         }
         function handleChatInputKeypress(e) {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); }
        }

        // --- UI Update & State Functions ---
        function refreshActiveEditorLayout() {
            if (state.activeFile && state.openTabs[state.activeFile]?.cm) {
                try { state.openTabs[state.activeFile].cm.refresh(); } catch(e) { console.error("Error refreshing editor:", e);}
            }
         }
         function updateEditorPlaceholder() {
            ui.editorPlaceholder?.classList.toggle('hidden', Object.keys(state.openTabs).length > 0);
        }
         function updateStatusBarLanguage(mode) {
             if(!ui.languageStatus) return;
            let langDisplay = 'Plain Text';
             if (mode === 'text/html' || mode === 'htmlmixed') langDisplay = 'HTML';
             else if (mode === 'css') langDisplay = 'CSS';
             else if (mode === 'javascript') langDisplay = 'JavaScript';
             else if (mode === 'python') langDisplay = 'Python';
            ui.languageStatus.textContent = langDisplay;
         }
         function updateCursorStatus(cmInstance) {
             if (!ui.cursorPosStatus) return;
             const instance = cmInstance || (state.activeFile ? state.openTabs[state.activeFile]?.cm : null);
             if (instance?.getCursor) {
                 try {
                    const cursor = instance.getCursor();
                     ui.cursorPosStatus.textContent = `Ln ${cursor.line + 1}, Col ${cursor.ch + 1}`;
                 } catch (e) { ui.cursorPosStatus.textContent = `Ln --, Col --`; }
             } else {
                ui.cursorPosStatus.textContent = `Ln --, Col --`;
            }
        }
         function showStatusNotification(message, type = 'info', duration = NOTIFICATION_DURATION) {
             console.log(`[Notification - ${type.toUpperCase()}]: ${message}`);
             if (!ui.statusBar) return;
             const originalBg = ui.statusBar.notificationOriginalBg || getComputedStyle(ui.statusBar).backgroundColor; // Store original BG once
             ui.statusBar.notificationOriginalBg = originalBg; // Store it
            let tempBg = '';
             switch (type) {
                 case 'success': tempBg = '#1e8e3e'; break;
                case 'warning': tempBg = '#fbbc05'; break;
                 case 'error': tempBg = '#d93025'; break;
                 default: tempBg = 'rgba(187, 187, 187, 0.1)';
             }
            clearTimeout(ui.statusBar.notificationTimeout);
             ui.statusBar.style.transition = 'background-color 0.1s ease-in-out';
            ui.statusBar.style.backgroundColor = tempBg;
             ui.statusBar.notificationTimeout = setTimeout(() => {
                 // Only revert if the background color is still the temporary one
                if (ui.statusBar.style.backgroundColor === tempBg) {
                    ui.statusBar.style.backgroundColor = originalBg;
                 }
             }, duration);
         }


        // --- Core Logic Implementation ---
        function handleActivityBarClick(clickedItem) {
            const panelIdToShow = clickedItem.dataset.panelId;
            if (!panelIdToShow || !ui.leftSidebarPanels) return;
             ui.activityBarItems.forEach(item => item.classList.remove('active'));
            clickedItem.classList.add('active');
             ui.leftSidebarPanels.forEach(panel => panel.classList.toggle('active', panel.id === panelIdToShow));
        }
        function handleFileExplorerClick(fileItem) {
            const filename = fileItem.dataset.filename;
            const lang = fileItem.dataset.lang || 'null';
             // Ensure CodeMirror resources exist before trying to open
             if (filename && initialCodeSnippets && initialCodeSnippets[filename] !== undefined) {
                 openFile(filename, lang);
             } else if (filename) {
                 showStatusNotification(`Cannot open ${filename}: Code data unavailable.`, 'error');
            }
        }
        function handleTabInteraction(e) {
            // Handles clicks on tab or close button
             const tab = e.target.closest('.tab[role="tab"]');
             if (!tab) return;
             const filename = tab.dataset.filename;
             if (!filename) return; // Invalid tab

             if (e.target.closest('.close-tab, .unsaved-dot')) {
                 handleCloseTab(filename);
             } else if (filename !== state.activeFile) {
                 setActiveFile(filename);
             }
        }
         function handleStatusBarClick(e) {
            const target = e.target.closest('.status-item[data-action]');
            if (target && target.dataset.action !== 'language-select' && target.id !== 'language-mode') { // Only log for non-language items for now
                 console.log(`Status bar action '${target.dataset.action}' clicked (Not Implemented).`);
                 showStatusNotification(`Action '${target.title || target.dataset.action}' not implemented.`, 'info', 1000);
            }
         }

        // --- File / Editor Management ---
        function openInitialFile() {
            let fileToOpen = initialFile;
            // If initialFile isn't valid, find the first valid file defined in snippets
             if (!fileToOpen || fileToOpen === 'null' || !initialCodeSnippets?.[fileToOpen]) {
                const firstValidFilename = Object.keys(initialCodeSnippets || {})[0];
                 fileToOpen = firstValidFilename;
             }

             if (fileToOpen && initialCodeSnippets?.[fileToOpen]) {
                 const lang = languageMap?.[fileToOpen] || 'null';
                 try {
                     openFile(fileToOpen, lang);
                 } catch (e) {
                     console.error(`Error opening initial/first file ${fileToOpen}:`, e);
                 }
             } else {
                 console.log("No valid initial file or code snippets found.");
                 updateStatusBarLanguage('null');
                 updateCursorStatus(null);
             }
        }
         function openFile(filename, lang) {
             if (!filename || !initialCodeSnippets) return; // Need data
            console.log(`Request to open file: ${filename}`);
             if (!state.openTabs[filename]) {
                 try { createTabAndEditor(filename, lang); } catch (error) { return; } // Bail if creation failed
            }
             setActiveFile(filename); // Ensure it becomes active
        }
        function createTabAndEditor(filename, lang) {
            if (state.openTabs[filename]) return;

             const safeIdPart = filename.replace(/[^a-zA-Z0-9_-]/g, '-');
             const editorId = `editor-${safeIdPart}`;
             const tabId = `tab-${safeIdPart}`;
             let editorEl = document.getElementById(editorId);

            if (!editorEl && ui.editorArea) { // Check editor area exists
                editorEl = document.createElement('div');
                editorEl.className = 'editor-instance';
                 editorEl.id = editorId;
                editorEl.setAttribute('role', 'tabpanel');
                editorEl.setAttribute('aria-hidden', 'true');
                editorEl.setAttribute('aria-labelledby', tabId);
                 ui.editorArea.appendChild(editorEl);
            } else if (!ui.editorArea) { throw new Error("Cannot find editor area element"); }

            // Create Tab
             const tabEl = document.createElement('div');
            tabEl.className = 'tab'; tabEl.id = tabId; tabEl.setAttribute('role', 'tab');
             tabEl.setAttribute('aria-selected', 'false'); tabEl.setAttribute('aria-controls', editorId);
             tabEl.dataset.filename = filename; tabEl.dataset.lang = lang; tabEl.setAttribute('tabindex', '-1');
            const iconClass = getIconForLanguage(lang);
             const closeIconHtml = `<i class="fas fa-times close-tab" role="button" title="Close" aria-label="Close ${filename}"></i>`;
             tabEl.innerHTML = `<i class="${iconClass}" aria-hidden="true"></i> <span class="tab-filename">${filename}</span> ${closeIconHtml}`;
             ui.editorTabsContainer?.appendChild(tabEl);

            // Create CodeMirror Instance
             const cmOptions = {
                value: initialCodeSnippets[filename] ?? '', // Use nullish coalescing
                mode: lang, theme: 'vs-dark', lineNumbers: true,
                 tabSize: 4, indentUnit: 4, indentWithTabs: false,
                matchBrackets: true, autoCloseBrackets: true, lineWrapping: true,
                 styleActiveLine: true, // Highlight active line
                 ariaLabel: `Editor for file ${filename}`
             };
            let cmInstance;
            try {
                cmInstance = CodeMirror(editorEl, cmOptions);
             } catch (e) {
                console.error(`CodeMirror init error for ${filename}:`, e);
                tabEl.remove(); editorEl.remove(); throw e;
             }

            // Setup CM listeners
             cmInstance.on('cursorActivity', (instance) => updateCursorStatus(instance));
            cmInstance.on('change', (_, changeObj) => {
                 if (changeObj.origin !== 'setValue') markUnsaved(filename); });

            state.openTabs[filename] = { tabEl, editorEl, cm: cmInstance, lang, isUnsaved: false };
             updateEditorPlaceholder(); // Hide placeholder
        }
        function setActiveFile(filename) {
             if (!state.openTabs[filename] || filename === state.activeFile) {
                 // If trying to activate the already active file, just ensure focus
                 if (filename === state.activeFile && state.openTabs[filename]) {
                    try { state.openTabs[filename].cm?.focus(); } catch (e) {}
                 }
                 return;
             };
            console.log(`Activating file: ${filename}`);

             // Deactivate Previous
             if (state.activeFile && state.openTabs[state.activeFile]) {
                const prev = state.openTabs[state.activeFile];
                 prev.tabEl.classList.remove('active'); prev.tabEl.setAttribute('aria-selected', 'false'); prev.tabEl.setAttribute('tabindex', '-1');
                prev.editorEl.classList.remove('active'); prev.editorEl.setAttribute('aria-hidden', 'true');
                ui.fileExplorer?.querySelector(`.file-item.active-file`)?.classList.remove('active-file');
             }

            // Activate New
             const current = state.openTabs[filename];
             current.tabEl.classList.add('active'); current.tabEl.setAttribute('aria-selected', 'true'); current.tabEl.setAttribute('tabindex', '0');
            current.editorEl.classList.add('active'); current.editorEl.setAttribute('aria-hidden', 'false');
             ui.fileExplorer?.querySelector(`.file-item[data-filename="${filename}"]`)?.classList.add('active-file');

             state.activeFile = filename;

            // Use RAF for refresh and focus to ensure layout is ready
             requestAnimationFrame(() => {
                 try {
                     current.cm?.refresh();
                    current.cm?.focus();
                 } catch(e) { console.error("Error during editor refresh/focus:", e)}
             });

             updateStatusBarLanguage(current.lang);
            updateCursorStatus(current.cm);
            updateEditorPlaceholder(); // Should be hidden now
            current.tabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
        function handleCloseTab(filename) {
            if (!state.openTabs[filename]) return;
            if (state.openTabs[filename].isUnsaved && !confirm(`Discard unsaved changes in ${filename}?`)) return;

             const wasActive = (state.activeFile === filename);
             const { tabEl, editorEl } = state.openTabs[filename];
            const tabsArray = Array.from(ui.editorTabsContainer?.querySelectorAll('.tab') ?? []);
             const closingTabIndex = tabsArray.indexOf(tabEl);

            tabEl.remove();
             editorEl.remove();
            delete state.openTabs[filename];
             updateEditorPlaceholder();

             if (wasActive) {
                const remainingTabs = ui.editorTabsContainer?.querySelectorAll('.tab') ?? [];
                 if (remainingTabs.length > 0) {
                     const newActiveIndex = Math.max(0, closingTabIndex - 1); // Activate previous or first
                     const newActiveFilename = remainingTabs[newActiveIndex]?.dataset.filename;
                    if (newActiveFilename) setActiveFile(newActiveFilename);
                } else {
                     state.activeFile = null;
                     updateStatusBarLanguage('null');
                     updateCursorStatus(null);
                 }
            }
        }
        function handleSaveFile() {
             if (!state.activeFile || !state.openTabs[state.activeFile]) {
                 showStatusNotification("No active file to save.", "warning"); return; }
             const fileData = state.openTabs[state.activeFile];
            const currentContent = fileData.cm.getValue();
            console.log(`--- Saving File: ${state.activeFile} ---`);

             try {
                 localStorage.setItem(`vibeCode_${state.activeFile}`, currentContent);
                 markSaved(state.activeFile);
                showStatusNotification(`File ${state.activeFile} saved.`, "success", COPY_SUCCESS_DURATION);
             } catch (e) { showStatusNotification(`Error saving ${state.activeFile}.`, "error"); }
        }

        // --- Unsaved Markers ---
         function markUnsaved(filename) { /* ... (Keep improved implementation from previous round) ... */
            const tabData = state.openTabs[filename];
             if (tabData && !tabData.isUnsaved) { /*...*/ } }
         function markSaved(filename) { /* ... (Keep improved implementation from previous round) ... */
            const tabData = state.openTabs[filename];
             if (tabData) { /*...*/ } }

        // --- Chat & Sidebars ---
        function toggleChatSidebar(forceState, animate = true) {
            if (!ui.chatSidebar || !ui.chatToggleButton) return;
            const shouldBeVisible = (forceState !== undefined) ? forceState : !state.isChatVisible;
            ui.chatToggleButton.setAttribute('aria-pressed', shouldBeVisible.toString());
            ui.chatSidebar.setAttribute('aria-hidden', (!shouldBeVisible).toString());
            ui.chatSidebar.style.transition = animate ? `width ${CHAT_ANIMATION_DURATION}ms ease-out, opacity ${CHAT_ANIMATION_DURATION*0.8}ms ease-out` : 'none';
             ui.chatSidebar.classList.toggle('visible', shouldBeVisible);
             ui.chatToggleButton.classList.toggle('active', shouldBeVisible);
            state.isChatVisible = shouldBeVisible;
            if (shouldBeVisible) { setTimeout(() => ui.chatInput?.focus(), animate ? CHAT_ANIMATION_DURATION + 50 : 50); }
             // Debounce refresh call slightly after animation ends
            setTimeout(refreshActiveEditorLayout, animate ? CHAT_ANIMATION_DURATION + 60 : 10);
        }

         function escapeHtml(unsafe) { /* ... (Keep implementation) ... */ }
        function createChatMessageElement(message, type) { /* ... (Keep refined implementation w/ copy btn) ... */ }
        function displayChatMessage(message, type) { /* ... (Keep implementation) ... */ }

        async function handleSendMessage() {
            const message = ui.chatInput?.value.trim();
            if (!message || !ui.chatMessagesContainer) return;
            state.fetchAbortController?.abort('New message sent'); // Abort previous if any
             state.fetchAbortController = new AbortController();

            displayChatMessage(message, 'user');
             ui.chatInput.value = ''; ui.chatInput.style.height = 'auto';
             ui.chatSendBtn.disabled = true;

             // Add thinking message reliably
             const thinkingDiv = createChatMessageElement('<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Thinking...', 'bot');
             thinkingDiv.classList.add('thinking');
             ui.chatMessagesContainer.appendChild(thinkingDiv);
            ui.chatMessagesContainer.scrollTo({ top: ui.chatMessagesContainer.scrollHeight, behavior: 'smooth' });


             let codeContext = state.activeFile && state.openTabs[state.activeFile]?.cm ? state.openTabs[state.activeFile].cm.getValue() : '';

             try {
                const response = await fetch('/chat', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: message, code_context: codeContext }),
                     signal: state.fetchAbortController.signal, // Pass signal
                 });

                 thinkingDiv.remove();

                if (!response.ok) {
                    let errorDetail = `HTTP error! Status: ${response.status}`;
                    try { const errorData = await response.json(); errorDetail = errorData.reply || errorData.error || `Server error (status ${response.status})`; } catch (e) { /* ignore */ }
                    throw new Error(errorDetail);
                }
                 const data = await response.json();
                displayChatMessage(data.reply || "Received empty response.", 'bot');

            } catch (error) {
                 if (thinkingDiv.parentNode) thinkingDiv.remove();
                 if (error.name === 'AbortError') {
                    console.log('Chat fetch aborted:', error.message);
                    // Optionally show a subtle 'Cancelled' message
                     // displayChatMessage(`Request cancelled: ${error.message}`, 'bot');
                 } else {
                     console.error('Chat fetch error:', error);
                     displayChatMessage(`Error: ${error.message || 'Could not get response.'}`, 'bot');
                 }
            } finally {
                 ui.chatSendBtn.disabled = false;
                 state.fetchAbortController = null;
            }
        }
         function handleChatMessageInteraction(e) {
             const copyButton = e.target.closest('.copy-code-button');
            if (copyButton && copyButton.dataset.code) {
                 navigator.clipboard.writeText(copyButton.dataset.code).then(() => {
                     copyButton.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> Copied!'; copyButton.disabled = true;
                     setTimeout(() => { copyButton.innerHTML = '<i class="far fa-copy" aria-hidden="true"></i> Copy'; copyButton.disabled = false; }, COPY_SUCCESS_DURATION);
                 }).catch(err => { showStatusNotification('Failed to copy code.', 'error'); });
            }
        }


        // --- Helpers ---
        function getIconForLanguage(mode) { /* ... (Keep implementation) ... */ }
        function autoGrowTextarea(event) { /* ... (Keep implementation) ... */ }


        // --- Start Application ---
        initialize();
    });
})(); // End IIFE