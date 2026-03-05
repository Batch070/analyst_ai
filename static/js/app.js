
let sessionId = null;
let currentMode = 'standard'; // 'standard', 'research' or 'deep'
let activeFile = null; // null = all files, string = specific filename
// Store last generated report markdown for combined export
let lastDeepReportMarkdown = null;
let lastPhDReportMarkdown = null;

document.addEventListener('DOMContentLoaded', () => {
    startSession();
    setupEventListeners();
    initializeTheme();
});

async function startSession() {
    try {
        const response = await fetch('/api/start_session', { method: 'POST' });
        const data = await response.json();
        sessionId = data.session_id;
        document.getElementById('session-status').innerHTML = '● Session Active';
        document.getElementById('session-status').style.color = 'var(--brand-primary)';
    } catch (error) {
        console.error('Failed to start session:', error);
        document.getElementById('session-status').innerHTML = '● Connection Failed';
        document.getElementById('session-status').style.color = '#ef4444';
    }
}

function setupEventListeners() {
    // Navigation
    // Handle nav items manual clicks if needed, but mostly handled inline in HTML

    // File Upload (Hidden Input)
    const fileInput = document.getElementById('file-input');

    fileInput.addEventListener('change', (e) => handleFiles(e.target.files));

    // Chat
    const sendBtn = document.getElementById('send-btn');
    if (sendBtn) sendBtn.addEventListener('click', sendMessage);
    document.getElementById('chat-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // Speech to Text
    const sttBtn = document.getElementById('stt-btn');
    if (sttBtn) {
        sttBtn.addEventListener('click', toggleSTT);
    }
    // Button Handlers

    // Attachment Button
    const btnUpload = document.getElementById('btn-upload');
    if (btnUpload) btnUpload.addEventListener('click', () => fileInput.click());

    // Expand Button
    const btnExpand = document.getElementById('btn-expand');
    if (btnExpand) {
        btnExpand.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen();
            } else {
                document.exitFullscreen();
            }
        });
    }

    // Clear Chat Button (Trash Icon)
    const btnMore = document.getElementById('btn-more');
    if (btnMore) {
        btnMore.addEventListener('click', () => {
            // Clear chat messages and reset to welcome state
            const chatMessages = document.getElementById('chat-messages');
            if (chatMessages) chatMessages.innerHTML = '';
            chatMessages.style.display = 'none';
            document.getElementById('welcome-state').style.display = '';
            document.getElementById('chat-view').classList.remove('chatting');
            const inputContainer = document.getElementById('input-container');
            if (inputContainer) inputContainer.classList.add('initial');

            // Show toast
            const toast = document.createElement('div');
            toast.textContent = '🗑️ Chat cleared';
            toast.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#1e293b;color:white;padding:10px 24px;border-radius:20px;z-index:9999;font-size:0.85rem;';
            document.body.appendChild(toast);
            setTimeout(() => { toast.style.opacity = '0'; toast.style.transition = 'opacity 0.3s'; setTimeout(() => toast.remove(), 300); }, 2000);
        });
    }

    // Sidebar specific toggles
    const sidebarCloseBtn = document.getElementById('sidebar-close');
    const sidebarLogoContainer = document.getElementById('sidebar-logo-container');
    const sidebar = document.querySelector('.sidebar');

    if (sidebarCloseBtn && sidebar) {
        sidebarCloseBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent bubbling to the logo container
            sidebar.classList.toggle('collapsed');
        });
    }

    if (sidebarLogoContainer && sidebar) {
        sidebarLogoContainer.addEventListener('click', () => {
            if (sidebar.classList.contains('collapsed')) {
                sidebar.classList.remove('collapsed');
            }
        });
    }

    // Theme Toggle
    const themeToggle = document.getElementById('dark-mode-toggle');
    if (themeToggle) {
        themeToggle.addEventListener('change', () => {
            if (themeToggle.checked) {
                document.body.classList.add('dark-theme');
                localStorage.setItem('theme', 'dark');
            } else {
                document.body.classList.remove('dark-theme');
                localStorage.setItem('theme', 'light');
            }
        });
    }

    // Language Preference
    const langSelect = document.getElementById('user-language');
    if (langSelect) {
        const savedLang = localStorage.getItem('language') || 'English';
        langSelect.value = savedLang;
        langSelect.addEventListener('change', () => {
            localStorage.setItem('language', langSelect.value);
            addSystemMessage(`Language set to ${langSelect.value}`);
        });
    }

    // Custom API Key
    const apiKeyInput = document.getElementById('custom-api-key');
    if (apiKeyInput) {
        apiKeyInput.value = localStorage.getItem('api_key') || '';
        apiKeyInput.addEventListener('change', () => {
            localStorage.setItem('api_key', apiKeyInput.value.trim());
        });
    }
}

function saveApiKey() {
    const apiKeyInput = document.getElementById('custom-api-key');
    if (apiKeyInput) {
        localStorage.setItem('api_key', apiKeyInput.value.trim());
        addSystemMessage("Custom API Key saved locally.");
    }
}

function openApiKeyHelp() {
    const modal = document.getElementById('apikey-modal');
    if (modal) modal.style.display = 'flex';
}

function closeApiKeyHelp() {
    const modal = document.getElementById('apikey-modal');
    if (modal) modal.style.display = 'none';
}

function initializeTheme() {
    const savedTheme = localStorage.getItem('theme');
    const themeToggle = document.getElementById('dark-mode-toggle');

    if (savedTheme === 'dark') {
        document.body.classList.add('dark-theme');
        if (themeToggle) themeToggle.checked = true;
    } else {
        document.body.classList.remove('dark-theme');
        if (themeToggle) themeToggle.checked = false;
    }
}

function switchView(viewId) {
    // Hide all views first
    const allViews = ['chat-view', 'insights-view', 'report-view', 'settings-view', 'web-view'];
    allViews.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    // Show selected
    const view = document.getElementById(viewId);
    if (view) {
        view.style.display = (viewId === 'chat-view') ? 'flex' : 'block';
    }

    // Show/hide chat-specific floating controls (fullscreen, trash)
    const floatingRight = document.querySelector('.floating-controls-right');
    if (floatingRight) {
        floatingRight.style.display = (viewId === 'chat-view') ? 'flex' : 'none';
    }

    // Update nav active state (simple loop)
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    // Find the one that called this - helper
    if (event && event.currentTarget) event.currentTarget.classList.add('active');
}

function setMode(mode) {
    currentMode = mode;    // Update UI
    document.querySelectorAll('.mode-card').forEach(card => card.classList.remove('active'));
    document.getElementById(`mode-${mode}`).classList.add('active');

    // Sync dropdown if it exists
    const modeSelect = document.getElementById('mode-select-compact');
    if (modeSelect) {
        modeSelect.value = mode;
    }

    // Toast Feedback
    const toast = document.createElement('div');
    toast.className = 'val-toast';
    toast.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: var(--brand-primary);
        color: white;
        padding: 12px 24px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.1);
        z-index: 1000;
        animation: slideIn 0.3s ease;
    `;
    toast.innerText = `Mode switched to: ${mode.charAt(0).toUpperCase() + mode.slice(1)}`;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}

function setInput(text) {
    const input = document.getElementById('chat-input');
    input.value = text;
    input.focus();
    // Auto-resize textarea
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
}

let recognition = null;
let isRecording = false;

function toggleSTT() {
    if (isRecording) {
        stopSTT();
    } else {
        startSTT();
    }
}

function startSTT() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        alert("Speech Recognition is not supported in this browser.");
        return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
        isRecording = true;
        document.getElementById('stt-btn').classList.add('recording');
        document.getElementById('stt-btn').innerHTML = '<i class="fa-solid fa-microphone-slash"></i>';
        // Show wave animation
        const overlay = document.getElementById('voice-wave-overlay');
        if (overlay) overlay.classList.add('active');
    };

    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        const input = document.getElementById('chat-input');
        input.value += (input.value ? ' ' : '') + transcript;
        input.focus();
        // Trigger resize
        input.style.height = 'auto';
        input.style.height = input.scrollHeight + 'px';
    };

    recognition.onerror = (event) => {
        console.error("STT Error:", event.error);
        stopSTT();
        if (event.error === 'not-allowed') {
            alert('Microphone access was denied. Please allow microphone permissions in your browser settings to use voice chat.');
        } else if (event.error === 'no-speech') {
            // normal timeout if no speech detected, just stop silently or subtle toast
        } else {
            alert('Speech Recognition Error: ' + event.error + '. Try using Google Chrome or Edge.');
        }
    };

    recognition.onend = () => {
        stopSTT();
    };

    recognition.start();
}

function stopSTT() {
    if (recognition) {
        recognition.stop();
    }
    isRecording = false;
    const btn = document.getElementById('stt-btn');
    if (btn) {
        btn.classList.remove('recording');
        btn.innerHTML = '<i class="fa-solid fa-microphone"></i>';
    }
    // Hide wave animation
    const overlay = document.getElementById('voice-wave-overlay');
    if (overlay) overlay.classList.remove('active');
}

async function removeUploadedFile(event, fileName, btn) {
    event.stopPropagation();
    const chip = btn.closest('.file-chip');
    if (!chip) return;

    // Optimistic remove
    chip.style.opacity = '0.4';
    chip.style.pointerEvents = 'none';

    try {
        const resp = await fetch(`/api/remove_file`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: sessionId, file_name: fileName })
        });
        if (resp.ok) {
            chip.remove();
            if (activeFile === fileName) activeFile = null;
            // Show empty state if no files left
            const fileList = document.getElementById('file-list');
            if (fileList && !fileList.querySelector('.file-chip')) {
                fileList.innerHTML = `<div class="empty-state" style="font-size:0.8rem; color:var(--text-secondary); text-align:center; font-style:italic;">No files uploaded</div>`;
            }
            addSystemMessage(`Removed ${fileName}.`);
        } else {
            chip.style.opacity = '';
            chip.style.pointerEvents = '';
        }
    } catch (e) {
        chip.style.opacity = '';
        chip.style.pointerEvents = '';
    }
}

async function handleFiles(files) {
    const fileList = document.getElementById('file-list');

    for (const file of files) {
        const formData = new FormData();
        formData.append('file', file);

        try {
            // Optimistic UI
            const item = document.createElement('div');
            item.className = 'file-chip';
            item.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> <span>${file.name}</span>`;
            fileList.appendChild(item);

            const apiKey = localStorage.getItem('api_key') || '';
            const response = await fetch(`/api/upload?session_id=${sessionId}&api_key=${encodeURIComponent(apiKey)}`, {
                method: 'POST',
                body: formData
            });
            const data = await response.json();

            if (response.ok) {
                // Clear empty state if present
                const emptyState = fileList.querySelector('.empty-state');
                if (emptyState) emptyState.remove();

                item.innerHTML = `
                    <div class="file-chip-inner">
                        <span class="file-chip-name">${file.name}</span>
                        <div class="file-chip-actions">
                            <i class="fa-solid fa-check" style="color:var(--brand-primary); font-size:0.75rem;"></i>
                            <button class="file-chip-delete" title="Remove file"
                                onclick="removeUploadedFile(event, '${file.name}', this)">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                    </div>
                `;

                // Add click handler for selection (on the name span only)
                item.style.cursor = 'pointer';
                const nameSpan = item.querySelector('.file-chip-name');
                nameSpan.onclick = (e) => {
                    e.stopPropagation();
                    document.querySelectorAll('.file-chip').forEach(el => {
                        el.classList.remove('selected');
                    });

                    if (activeFile === file.name) {
                        activeFile = null;
                        item.classList.remove('selected');
                        addSystemMessage("Context: Using ALL uploaded files.");
                    } else {
                        activeFile = file.name;
                        item.classList.add('selected');
                        addSystemMessage(`Context: Focused on ${file.name}`);
                    }
                };

                // Add system message about analysis
                addSystemMessage(`Successfully read and analyzed ${file.name}.`);
                if (data.analysis) {
                    renderInsights(data.analysis, file.name);
                }
            } else {
                item.innerHTML = `<span>${file.name}</span> <i class="fa-solid fa-circle-exclamation" style="color:red"></i>`;
                alert(`Error uploading ${file.name}: ${data.detail}`);
            }
        } catch (error) {
            console.error(error);
            alert(`Error uploading ${file.name}`);
        }
    }
}

async function sendMessage() {
    const input = document.getElementById('chat-input');
    const message = input.value.trim();
    if (!message) return;

    // Toggle view states
    document.getElementById('welcome-state').style.display = 'none';
    document.getElementById('chat-messages').style.display = 'block';
    document.getElementById('chat-view').classList.add('chatting');

    // Transition input from center to bottom
    const inputContainer = document.getElementById('input-container');
    if (inputContainer && inputContainer.classList.contains('initial')) {
        inputContainer.classList.remove('initial');
    }

    // Add User Message
    addMessage(message, 'user');
    input.value = '';

    // Show thinking animation
    const typingId = addThinkingMessage();

    try {
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                message: message,
                mode: currentMode,
                model: document.getElementById('model-select').value,
                language: document.getElementById('user-language') ? document.getElementById('user-language').value : 'English',
                details: { active_file: activeFile },
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        const data = await response.json();

        document.getElementById(typingId)?.remove();

        if (response.ok) {
            addMessage(data.response, 'assistant');
        } else {
            addSystemMessage(`Error: ${data.detail}`);
        }
    } catch (error) {
        document.getElementById(typingId)?.remove();
        addSystemMessage("Network Error");
    }
}

function addMessage(text, role) {
    const chatContainer = document.getElementById('chat-messages');
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${role}`;

    // Content Wrapper
    const content = document.createElement('div');
    content.className = 'message-content';

    if (role === 'assistant') {
        // --- Typewriter Effect ---
        const textNode = document.createElement('div');
        textNode.className = 'typewriter-body';

        // Blinking cursor element
        const cursor = document.createElement('span');
        cursor.className = 'typewriter-cursor';
        cursor.textContent = '▋';

        content.appendChild(textNode);
        content.appendChild(cursor);
        msgDiv.appendChild(content);
        chatContainer.appendChild(msgDiv);

        let charIndex = 0;
        const totalChars = text.length;
        // Batch size: type more chars per tick for faster feel on long texts
        const batchSize = Math.max(1, Math.floor(totalChars / 400));
        const speed = 12; // ms per tick

        function typeNextBatch() {
            if (charIndex < totalChars) {
                charIndex = Math.min(charIndex + batchSize, totalChars);
                const partial = text.slice(0, charIndex);

                // First parse markdown, THEN replace the citations in the generated HTML to prevent sanitization/escaping
                let htmlContent = marked.parse(partial);
                htmlContent = htmlContent.replace(/(?:<strong>)?\[\s*Page\s+(\d+)\s*\](?:<\/strong>)?/gi, '<span class="source-chip" onclick="goToPage($1)" title="Go to Page $1">Page $1</span>');

                textNode.innerHTML = htmlContent;
                chatContainer.scrollTop = chatContainer.scrollHeight;
                setTimeout(typeNextBatch, speed);
            } else {
                // Typing complete — remove cursor, render charts, add action buttons
                cursor.remove();
                renderChartsInElement(textNode);
                addActionButtons(content, text);
                chatContainer.scrollTop = chatContainer.scrollHeight;
            }
        }

        typeNextBatch();

    } else {
        // Instant messages (User or history)
        let htmlContent = role === 'user' ? text : marked.parse(text);

        // If it's AI text, convert citations AFTER marked.js parses the markdown
        if (role !== 'user') {
            htmlContent = htmlContent.replace(/(?:<strong>)?\[\s*Page\s+(\d+)\s*\](?:<\/strong>)?/gi, '<span class="source-chip" onclick="goToPage($1)" title="Go to Page $1">Page $1</span>');
        }

        content.innerHTML = htmlContent;

        // Render charts if AI response
        if (role !== 'user') renderChartsInElement(content);

        msgDiv.appendChild(content);
        chatContainer.appendChild(msgDiv);
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }
}

// ─── Chart Rendering Engine ───────────────────────────────────────────────────
// ── Proper bracket-depth extractor ─────────────────────────────────────────
// A regex like /\[CHART_DATA:([\s\S]*?)\]/ always matches the FIRST `]` it
// finds inside the JSON (e.g. the one closing the labels array), not the
// outer `]`. We must count bracket depth manually.
function extractChartBlocks(rawHtml) {
    const MARKER = '[CHART_DATA:';
    const blocks = []; // {start, end, json}
    let pos = 0;

    while (true) {
        const markerIdx = rawHtml.indexOf(MARKER, pos);
        if (markerIdx === -1) break;

        const jsonStart = markerIdx + MARKER.length;

        // Strip HTML tags/entities from a window around this marker before scanning
        // (marked.js may have injected <br> etc. inside the JSON text)
        let depth = 0;
        let inStr = false;
        let escape = false;
        let i = jsonStart;
        let found = false;

        while (i < rawHtml.length) {
            // Skip HTML tags entirely
            if (!inStr && rawHtml[i] === '<') {
                const closeTag = rawHtml.indexOf('>', i);
                if (closeTag !== -1) { i = closeTag + 1; continue; }
            }

            const c = rawHtml[i];

            if (escape) { escape = false; i++; continue; }
            if (inStr && c === '\\') { escape = true; i++; continue; }
            if (c === '"' && !escape) { inStr = !inStr; i++; continue; }

            if (!inStr) {
                if (c === '{' || c === '[') depth++;
                else if (c === '}' || c === ']') {
                    depth--;
                    if (depth === -1) {
                        // Extract and clean the raw JSON substring
                        let rawJson = rawHtml.slice(jsonStart, i);
                        rawJson = rawJson
                            .replace(/<br\s*\/?>/gi, '')
                            .replace(/<[^>]+>/g, '')
                            .replace(/&amp;/g, '&')
                            .replace(/&lt;/g, '<')
                            .replace(/&gt;/g, '>')
                            .replace(/&quot;/g, '"')
                            .replace(/&#39;/g, "'")
                            .replace(/[\u2012\u2013\u2014\u2015\u2212\u2011\ufe58\ufe63\uff0d]/g, '-')
                            .replace(/[\u2018\u2019]/g, "'")
                            .replace(/[\u201C\u201D]/g, '"')
                            .replace(/\s+/g, ' ')
                            .trim();
                        blocks.push({ start: markerIdx, end: i + 1, json: rawJson });
                        found = true;
                        pos = i + 1;
                        break;
                    }
                }
            }
            i++;
        }
        if (!found) break;
    }
    return blocks;
}

function renderChartsInElement(container) {
    // Find all text nodes containing [CHART_DATA:...]
    const html = container.innerHTML;
    if (!html.includes('[CHART_DATA:')) return;

    const blocks = extractChartBlocks(html);
    if (blocks.length === 0) return;

    // Build new HTML by substituting each chart block with a canvas card
    let newHtml = html;
    // Process in reverse so character positions stay valid
    for (let b = blocks.length - 1; b >= 0; b--) {
        const { start, end, json } = blocks[b];
        const id = 'chart-' + Math.random().toString(36).slice(2, 9);
        const card = `<div class="chart-card" data-chartjson="${encodeURIComponent(json)}" data-chartid="${id}">
            <canvas id="${id}" style="width:100%;max-height:400px;"></canvas>
            <div class="chart-footer">
                <span class="chart-label"></span>
                <button class="btn-chart-dl" onclick="downloadChart('${id}')" title="Download chart as PNG">
                    <i class="fa-solid fa-download"></i> Download
                </button>
            </div>
        </div>`;
        newHtml = newHtml.slice(0, start) + card + newHtml.slice(end);
    }
    container.innerHTML = newHtml;

    // Now parse the chart data and initialise Chart.js
    container.querySelectorAll('.chart-card').forEach(card => {
        const jsonStr = decodeURIComponent(card.dataset.chartjson);
        const chartId = card.dataset.chartid;

        try {
            const spec = JSON.parse(jsonStr);
            const canvas = document.getElementById(chartId);
            if (!canvas) return;

            const palette = [
                'rgba(59,130,246,0.82)',   // blue
                'rgba(16,185,129,0.82)',   // green
                'rgba(245,158,11,0.82)',   // amber
                'rgba(239,68,68,0.82)',    // red
                'rgba(139,92,246,0.82)',   // violet
                'rgba(236,72,153,0.82)',   // pink
                'rgba(14,165,233,0.82)',   // sky
                'rgba(251,191,36,0.82)',   // yellow
            ];

            const borderPalette = palette.map(c => c.replace(',0.82)', ',1)'));
            const isPie = ['pie', 'doughnut'].includes(spec.type);

            const datasets = spec.datasets.map((ds, i) => ({
                label: ds.label || `Series ${i + 1}`,
                data: ds.data,
                backgroundColor: isPie ? palette : palette[i % palette.length],
                borderColor: isPie ? borderPalette : borderPalette[i % borderPalette.length],
                borderWidth: isPie ? 2 : 2,
                tension: spec.type === 'line' ? 0.4 : undefined,
                fill: spec.type === 'line' ? false : undefined,
                pointRadius: spec.type === 'line' ? 4 : undefined,
            }));

            new Chart(canvas, {
                type: spec.type || 'bar',
                data: { labels: spec.labels || [], datasets },
                options: {
                    responsive: true,
                    plugins: {
                        title: { display: !!spec.title, text: spec.title || '', font: { size: 15, weight: '600' }, color: '#1e293b', padding: { bottom: 12 } },
                        legend: { position: 'top', labels: { font: { size: 12 } } },
                        tooltip: { mode: 'index', intersect: false }
                    },
                    scales: isPie ? {} : {
                        y: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.15)' } },
                        x: { grid: { color: 'rgba(148,163,184,0.08)' } }
                    },
                    animation: { duration: 600, easing: 'easeOutQuart' }
                }
            });

            card.querySelector('.chart-label').textContent = spec.title || '';

        } catch (e) {
            card.innerHTML = `<div style="color:#ef4444;padding:12px;">⚠ Chart error: ${e.message} — Raw data: ${jsonStr.slice(0, 100)}</div>`;
        }
    });
}

window.downloadChart = function (chartId) {
    const canvas = document.getElementById(chartId);
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `chart-${chartId}.png`;
    a.click();
}

// ──────────────────────────────────────────────────────────────────────────────
// Global toast (works everywhere, no scope dependency)
// ──────────────────────────────────────────────────────────────────────────────
window.showToast = function (message, type) {
    var isError = type === 'error';
    var toast = document.createElement('div');
    toast.style.cssText =
        'position:fixed;bottom:24px;right:24px;padding:12px 20px;border-radius:10px;' +
        'font-size:0.86rem;font-weight:500;z-index:99999;font-family:Inter,sans-serif;max-width:320px;' +
        'background:' + (isError ? 'rgba(239,68,68,0.14)' : 'rgba(16,185,129,0.14)') + ';' +
        'border:1px solid ' + (isError ? 'rgba(239,68,68,0.4)' : 'rgba(16,185,129,0.4)') + ';' +
        'color:' + (isError ? '#ef4444' : '#10b981') + ';' +
        'backdrop-filter:blur(8px);';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s';
        setTimeout(function () { toast.remove(); }, 300);
    }, 3500);
}

// ──────────────────────────────────────────────────────────────────────────────
// Global goToPage — fetch page text from backend and show an overlay modal
// ──────────────────────────────────────────────────────────────────────────────
window.goToPage = async function (pageNum) {
    if (!sessionId) { window.showToast('No active session.', 'error'); return; }

    window.showToast(`Fetching Page ${pageNum}...`);

    try {
        const response = await fetch('/api/pdf/page', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: sessionId, page: parseInt(pageNum) })
        });

        const data = await response.json();

        if (response.ok && data.text) {
            _showPageModal(pageNum, data.text);
        } else {
            window.showToast(data.detail || 'Could not load page.', 'error');
        }
    } catch (e) {
        window.showToast('Network error: ' + e.message, 'error');
    }
}

function _showPageModal(pageNum, text) {
    const existing = document.getElementById('page-viewer-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'page-viewer-modal';
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(15,23,42,0.7);z-index:99999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);';

    const modal = document.createElement('div');
    modal.style.cssText = 'background:#ffffff;border-radius:14px;width:90%;max-width:800px;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 25px 50px -12px rgba(0,0,0,0.3);overflow:hidden;';

    const header = document.createElement('div');
    header.style.cssText = 'padding:16px 24px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;background:#f8fafc;flex-shrink:0;';

    const title = document.createElement('h3');
    title.innerHTML = `<i class="fa-solid fa-file-lines" style="color:#3b82f6;margin-right:8px;"></i>Document Reference: Page ${pageNum}`;
    title.style.cssText = 'margin:0;font-size:1.05rem;color:#0f172a;font-weight:600;';

    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    closeBtn.style.cssText = 'background:none;border:none;font-size:1.2rem;color:#64748b;cursor:pointer;padding:4px 8px;border-radius:6px;';
    closeBtn.onclick = () => overlay.remove();
    header.append(title, closeBtn);

    const body = document.createElement('div');
    body.style.cssText = 'padding:24px;overflow-y:auto;font-family:Georgia,serif;font-size:1.02rem;line-height:1.75;color:#334155;white-space:pre-wrap;flex:1;';
    body.textContent = text;

    const footer = document.createElement('div');
    footer.style.cssText = 'padding:12px 24px;border-top:1px solid #e2e8f0;background:#f8fafc;display:flex;justify-content:flex-end;gap:10px;flex-shrink:0;';

    const copyBtn = document.createElement('button');
    copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
    copyBtn.style.cssText = 'padding:8px 14px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-size:0.88rem;font-weight:500;';
    copyBtn.onclick = () => { navigator.clipboard.writeText(text); window.showToast('Copied!'); };

    const noteBtn = document.createElement('button');
    noteBtn.innerHTML = '<i class="fa-solid fa-clipboard"></i> Save to Notes';
    noteBtn.style.cssText = 'padding:8px 14px;border-radius:6px;border:none;background:#3b82f6;color:white;cursor:pointer;font-size:0.88rem;font-weight:500;';
    noteBtn.onclick = () => { if (typeof addNote === 'function') addNote(`**From Page ${pageNum}:**\n${text}`); overlay.remove(); };

    footer.append(copyBtn, noteBtn);
    modal.append(header, body, footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

function addActionButtons(content, text) {
    const actions = document.createElement('div');
    actions.className = 'message-actions';
    actions.style.display = 'flex';
    actions.style.gap = '5px';

    const formats = [
        { icon: 'fa-regular fa-copy', action: () => navigator.clipboard.writeText(text), title: 'Copy' },
        { icon: 'fa-solid fa-clipboard', action: () => addNote(text), title: 'Save to Note' },
        { icon: 'fa-solid fa-file-pdf', action: () => exportMessage(text, 'pdf'), title: 'PDF' },
        { icon: 'fa-solid fa-file-word', action: () => exportMessage(text, 'doc'), title: 'DOC' },
        { icon: 'fa-solid fa-file-excel', action: () => exportMessage(text, 'xls'), title: 'XLS' }
    ];

    formats.forEach(fmt => {
        const btn = document.createElement('button');
        btn.className = 'btn-icon';
        btn.innerHTML = `<i class="${fmt.icon}"></i>`;
        btn.title = fmt.title;
        btn.onclick = fmt.action;
        actions.appendChild(btn);
    });

    content.appendChild(actions);
}

async function exportMessage(text, format) {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    const filename = `analysis_export_${timestamp}`;

    if (format === 'pdf') {
        // Render markdown to a styled hidden div, then capture with html2canvas
        const tempDiv = document.createElement('div');
        tempDiv.style.cssText = [
            'position:fixed', 'left:-9999px', 'top:0',
            'width:750px', 'padding:40px',
            'background:#ffffff', 'color:#1e293b',
            'font-family:Georgia,serif', 'font-size:13px', 'line-height:1.75',
            'box-sizing:border-box'
        ].join(';');
        tempDiv.innerHTML = `
            <style>
                h1{font-size:22px;border-bottom:2px solid #3b82f6;padding-bottom:6px;margin-bottom:16px;color:#1e40af;}
                h2{font-size:18px;color:#1e3a8a;margin-top:20px;}
                h3{font-size:15px;color:#374151;margin-top:14px;}
                p{margin:8px 0;text-align:justify;}
                ul,ol{padding-left:22px;margin:8px 0;}
                li{margin:4px 0;}
                strong{font-weight:700;}
                em{font-style:italic;}
                code{background:#f1f5f9;padding:2px 5px;border-radius:3px;font-family:monospace;font-size:12px;}
                pre{background:#f1f5f9;padding:12px;border-radius:6px;overflow:hidden;font-size:11px;}
                blockquote{border-left:4px solid #3b82f6;margin:8px 0;padding:4px 12px;background:#eff6ff;color:#334155;}
                table{border-collapse:collapse;width:100%;margin:10px 0;}
                th,td{border:1px solid #cbd5e1;padding:6px 10px;text-align:left;font-size:12px;}
                th{background:#dbeafe;font-weight:700;}
                hr{border:none;border-top:1px solid #e2e8f0;margin:16px 0;}
            </style>
            ${marked.parse(text)}
        `;
        document.body.appendChild(tempDiv);

        const canvas = await html2canvas(tempDiv, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
        document.body.removeChild(tempDiv);

        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = pageWidth - 20;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let yPos = 10;
        let remaining = imgHeight;
        while (remaining > 0) {
            pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 10, yPos, imgWidth, imgHeight);
            remaining -= (pageHeight - 20);
            if (remaining > 0) { pdf.addPage(); yPos = -(imgHeight - remaining) + 10; }
        }
        pdf.save(`${filename}.pdf`);

    } else if (format === 'doc') {
        // POST markdown to backend → python-docx generates a real .docx
        await downloadDocx(text, filename);

    } else if (format === 'xls') {
        const wb = XLSX.utils.book_new();
        const ws_data = [[text]];
        const ws = XLSX.utils.aoa_to_sheet(ws_data);
        XLSX.utils.book_append_sheet(wb, ws, "Analysis");
    }
}

// ─── Shared helper: POST markdown to backend → download real .docx ─────────
async function downloadDocx(markdownText, filenameBase) {
    try {
        const res = await fetch('/api/export/docx', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ markdown: markdownText, filename: filenameBase })
        });
        if (!res.ok) throw new Error('Export failed');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${filenameBase}.docx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    } catch (e) {
        alert('Word export failed: ' + e.message);
    }
}

function addSystemMessage(text) {
    const id = 'sys-' + Date.now();
    const chatContainer = document.getElementById('chat-messages');
    if (!chatContainer) return id;

    // If the chat container is hidden (welcome state), temporarily show it
    const wasHidden = chatContainer.style.display === 'none';
    if (wasHidden) {
        chatContainer.style.display = 'flex';
    }

    const msgDiv = document.createElement('div');
    msgDiv.id = id;

    const lower = text.toLowerCase();
    let icon, colorClass;
    if (lower.startsWith('error') || lower.includes('failed') || lower.includes('network error')) {
        icon = 'fa-circle-exclamation'; colorClass = 'sys-error';
    } else if (lower.includes('successfully') || lower.includes('complete') || lower.includes('done')) {
        icon = 'fa-circle-check'; colorClass = 'sys-success';
    } else if (lower.includes('context:') || lower.includes('language set') || lower.includes('focused on')) {
        icon = 'fa-circle-info'; colorClass = 'sys-info';
    } else {
        icon = 'fa-circle-info'; colorClass = 'sys-info';
    }

    msgDiv.className = `sys-pill ${colorClass}`;
    msgDiv.innerHTML = `<i class="fa-solid ${icon}"></i><span>${text}</span>`;
    chatContainer.appendChild(msgDiv);
    chatContainer.scrollTop = chatContainer.scrollHeight;

    function cleanupPill() {
        msgDiv.classList.add('sys-pill-fade');
        setTimeout(() => {
            msgDiv.remove();
            // Restore hidden state if no real messages remain
            if (wasHidden && !chatContainer.querySelector('.message')) {
                chatContainer.style.display = 'none';
            }
        }, 500);
    }

    if (colorClass !== 'sys-error') {
        setTimeout(cleanupPill, 4000);
    } else {
        msgDiv.style.cursor = 'pointer';
        msgDiv.title = 'Click to dismiss';
        msgDiv.addEventListener('click', cleanupPill);
    }
    return id;
}


function addThinkingMessage() {
    const id = 'thinking-' + Date.now();
    const chatContainer = document.getElementById('chat-messages');
    const msgDiv = document.createElement('div');
    msgDiv.id = id;
    msgDiv.className = 'ai-thinking-indicator';
    msgDiv.innerHTML = `
        <div class="thinking-orbs">
            <span class="thinking-orb"></span>
            <span class="thinking-orb"></span>
            <span class="thinking-orb"></span>
        </div>
        <div class="thinking-trail">
            <span class="trail-dot"></span>
            <span class="trail-dot"></span>
            <span class="trail-dot"></span>
            <span class="trail-dot"></span>
            <span class="trail-dot"></span>
        </div>
        <span class="thinking-label">reasoning</span>
    `;
    chatContainer.appendChild(msgDiv);
    chatContainer.scrollTop = chatContainer.scrollHeight;
    return id;
}


function removeMessage(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
}

function renderInsights(analysis, filename) {
    const grid = document.getElementById('insights-grid');
    const insightsFilename = document.getElementById('insights-filename');
    if (insightsFilename) insightsFilename.innerText = `Dataset: ${filename}`;

    grid.innerHTML = '';

    // 1. Data Quality & Overview Card
    const overviewCard = document.createElement('div');
    overviewCard.className = 'insight-card';
    overviewCard.style.gridColumn = '1 / -1';

    const quality = analysis.data_quality_score || 0;
    const missing = analysis.missing_values ? Object.values(analysis.missing_values).reduce((a, b) => a + b, 0) : 0;

    overviewCard.innerHTML = `
        <h3 style="color: var(--brand-primary);"><i class="fa-solid fa-gauge-high"></i> Integrity & Metrics</h3>
        <div class="quality-rings">
            <div class="ring-stat">
                <canvas id="quality-ring" width="100" height="100"></canvas>
                <div class="ring-label">Accuracy Score</div>
            </div>
            <div class="ring-stat">
                <div style="font-size: 1.6rem; font-weight: 700; color: var(--text-primary);">${analysis.shape ? analysis.shape[0] : 'N/A'}</div>
                <div class="ring-label">Observations</div>
            </div>
             <div class="ring-stat">
                <div style="font-size: 1.6rem; font-weight: 700; color: var(--text-primary);">${analysis.shape ? analysis.shape[1] : 'N/A'}</div>
                <div class="ring-label">Dimensions</div>
            </div>
            <div class="ring-stat">
                <div style="font-size: 1.6rem; font-weight: 700; color: ${missing > 0 ? '#ef4444' : '#10b981'};">${missing}</div>
                <div class="ring-label">Null Cells</div>
            </div>
        </div>
    `;
    grid.appendChild(overviewCard);

    // AI Classification Insights Card
    if (analysis.ai_insights) {
        const aiCard = document.createElement('div');
        aiCard.className = 'insight-card';
        aiCard.style.gridColumn = '1 / -1';
        aiCard.style.background = 'var(--bg-card)';
        aiCard.style.border = '1px solid var(--border-color)';

        aiCard.innerHTML = `
            <h3 style="color: var(--brand-primary);"><i class="fa-solid fa-wand-magic-sparkles"></i> AI Intel & Classification</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; padding: 10px 0;">
                ${analysis.ai_insights.classifications ? Object.entries(analysis.ai_insights.classifications).map(([k, v]) => `
                    <div style="background: var(--bg-body); padding: 12px; border-radius: 12px; border: 1px solid var(--border-color);">
                        <div style="font-size: 0.75rem; color: #a855f7; font-weight: 700; text-transform: uppercase;">${k}</div>
                        <div style="font-size: 0.95rem; color: var(--text-primary); font-weight: 600; margin-top: 4px;">${v}</div>
                    </div>
                `).join('') : '<p>Collecting AI insights...</p>'}
            </div>
            ${analysis.ai_insights.summary ? `
                <div style="margin-top: 10px; padding: 12px; background: var(--brand-light); border-radius: 12px; border-left: 4px solid var(--brand-primary); font-size: 0.9rem; color: var(--text-secondary); line-height: 1.5;">
                    ${analysis.ai_insights.summary}
                </div>
            ` : ''}
        `;
        grid.appendChild(aiCard);
    }

    // Initialize Quality Doughnut
    setTimeout(() => {
        new Chart(document.getElementById('quality-ring'), {
            type: 'doughnut',
            data: {
                datasets: [{
                    data: [quality, 100 - quality],
                    backgroundColor: ['#8b5cf6', getComputedStyle(document.body).getPropertyValue('--border-color')],
                    borderWidth: 0,
                }]
            },
            options: {
                cutout: '80%',
                responsive: false,
                plugins: { tooltip: { enabled: false }, legend: { display: false } }
            },
            plugins: [{
                id: 'centerText',
                beforeDraw: (chart) => {
                    const { width, height, ctx } = chart;
                    ctx.restore();
                    ctx.font = "bold 1.1rem sans-serif";
                    ctx.textBaseline = "middle";
                    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');
                    const text = quality + "%";
                    const textX = Math.round((width - ctx.measureText(text).width) / 2);
                    const textY = height / 2;
                    ctx.fillText(text, textX, textY);
                    ctx.save();
                }
            }]
        });
    }, 0);

    // 2. Individual Insights
    if (analysis.visual_insights) {
        analysis.visual_insights.forEach((insight, index) => {
            const card = document.createElement('div');
            card.className = 'insight-card';
            const chartId = `chart-${index}`;

            let icon = 'fa-chart-simple';
            if (insight.type === 'trend') icon = 'fa-arrow-trend-up';
            else if (insight.type === 'categorical') icon = 'fa-chart-pie';

            card.innerHTML = `
                <h3><i class="fa-solid ${icon}"></i> ${insight.label || insight.column}</h3>
                <div class="chart-container">
                    <canvas id="${chartId}"></canvas>
                </div>
            `;
            grid.appendChild(card);

            setTimeout(() => {
                const ctx = document.getElementById(chartId).getContext('2d');
                const chartColor = getChartColor(index);

                if (insight.type === 'numeric' || insight.type === 'trend') {
                    const gradient = ctx.createLinearGradient(0, 0, 0, 220);
                    gradient.addColorStop(0, chartColor + '33');
                    gradient.addColorStop(1, chartColor + '00');

                    new Chart(ctx, {
                        type: 'line',
                        data: {
                            labels: insight.labels,
                            datasets: [{
                                data: insight.values,
                                borderColor: chartColor,
                                backgroundColor: gradient,
                                fill: true,
                                tension: 0.4,
                                pointRadius: 3,
                                pointBackgroundColor: getComputedStyle(document.body).getPropertyValue('--bg-card'),
                                pointBorderWidth: 2,
                                pointBorderColor: chartColor
                            }]
                        },
                        options: {
                            maintainAspectRatio: false,
                            plugins: {
                                legend: { display: false },
                                tooltip: {
                                    backgroundColor: getComputedStyle(document.body).getPropertyValue('--bg-card'),
                                    titleColor: getComputedStyle(document.body).getPropertyValue('--text-primary'),
                                    bodyColor: getComputedStyle(document.body).getPropertyValue('--text-secondary'),
                                    borderColor: getComputedStyle(document.body).getPropertyValue('--border-color'),
                                    borderWidth: 1,
                                    padding: 10,
                                    displayColors: false
                                }
                            },
                            scales: {
                                y: { grid: { color: getComputedStyle(document.body).getPropertyValue('--border-color') }, ticks: { color: getComputedStyle(document.body).getPropertyValue('--text-secondary'), font: { size: 11 } } },
                                x: { grid: { display: false }, ticks: { color: getComputedStyle(document.body).getPropertyValue('--text-secondary'), font: { size: 11 } } }
                            }
                        }
                    });
                } else if (insight.type === 'categorical') {
                    new Chart(ctx, {
                        type: 'bar',
                        data: {
                            labels: insight.labels,
                            datasets: [{
                                label: 'Frequency',
                                data: insight.values,
                                backgroundColor: chartColor + 'bb',
                                borderRadius: 6,
                                barThickness: 16
                            }]
                        },
                        options: {
                            indexAxis: 'y',
                            maintainAspectRatio: false,
                            plugins: {
                                legend: { display: false },
                                tooltip: {
                                    callbacks: {
                                        label: (context) => {
                                            const val = context.raw;
                                            const share = insight.shares[context.dataIndex];
                                            return `Count: ${val} (${share}%)`;
                                        }
                                    }
                                }
                            },
                            scales: {
                                y: { grid: { display: false }, ticks: { color: '#475569', font: { size: 11 } } },
                                x: { grid: { color: '#f1f5f9' }, ticks: { color: '#94a3b8', font: { size: 11 } } }
                            }
                        }
                    });
                }
            }, 0);
        });
    }
}

function getChartColor(index) {
    const colors = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#6366f1'];
    return colors[index % colors.length];
}

async function generateReport() {
    const content = document.getElementById('report-content');
    content.innerHTML = `
        <div class="report-loading-screen">
            <i class="fa-solid fa-wand-magic-sparkles rls-icon" style="color: var(--brand-primary);"></i>
            <div style="text-align:center;">
                <h3 class="rls-title">Generating Deep Analysis</h3>
                <p class="rls-subtitle">Analyzing data, synthesizing insights, and formatting report...</p>
            </div>
            <div class="rls-progress"><div class="rls-progress-bar"></div></div>
            <div class="rls-steps">
                <span class="rls-step-dot active"></span>
                <span class="rls-step-dot active"></span>
                <span class="rls-step-dot active"></span>
            </div>
        </div>
    `;
    document.getElementById('report-toolbar').style.display = 'none';
    _removeReportEditorPanel();

    try {
        const response = await fetch('/api/generate_report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                model: document.getElementById('model-select').value,
                instructions: "Generate a comprehensive deep-dive analysis.",
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        const data = await response.json();
        if (response.ok) {
            lastDeepReportMarkdown = data.report;
            const wrapper = document.createElement('div');
            wrapper.className = 'message-content';
            wrapper.style.cssText = 'background:transparent; border:none; padding:0;';
            content.innerHTML = '';
            content.appendChild(wrapper);
            typewriterIntoElement(wrapper, data.report, () => {
                document.getElementById('report-toolbar').style.display = 'flex';
                _updateBothExportBtn();
                injectReportEditorPanel();
            });
        } else {
            content.innerHTML = `<p style="color:red">Error: ${data.detail}</p>`;
        }
    } catch (error) {
        content.innerHTML = `<p>Network Error</p>`;
    }
}

async function generatePhDReport() {
    const content = document.getElementById('report-content');
    const topic = (document.getElementById('phd-topic')?.value || '').trim();
    _removeReportEditorPanel();
    document.getElementById('report-toolbar').style.display = 'none';

    // Loading state
    content.innerHTML = `
        <div class="report-loading-screen">
            <i class="fa-solid fa-graduation-cap rls-icon" style="color: #7c3aed;"></i>
            <div style="text-align:center;">
                <h3 class="rls-title">Drafting PhD Research Report</h3>
                <p class="rls-subtitle">Writing scholarly paragraphs. This may take 20–40 seconds...</p>
            </div>
            <div class="rls-progress"><div class="rls-progress-bar" style="background: linear-gradient(90deg, #7c3aed, #c084fc);"></div></div>
            <div class="rls-steps">
                <span class="rls-step-dot active" style="background: #7c3aed; box-shadow: 0 0 6px #7c3aed;"></span>
                <span class="rls-step-dot active" style="background: #7c3aed; box-shadow: 0 0 6px #7c3aed;"></span>
                <span class="rls-step-dot active" style="background: #7c3aed; box-shadow: 0 0 6px #7c3aed;"></span>
            </div>
        </div>
    `;

    try {
        const response = await fetch('/api/generate_phd_report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                topic: topic,
                model: document.getElementById('model-select').value,
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        const data = await response.json();

        if (response.ok) {
            lastPhDReportMarkdown = data.report;
            const topicLine = topic
                ? `<p style="color:#a855f7; font-size:0.85rem; margin-bottom:20px; font-style:italic;">Research Focus: ${topic}</p>`
                : '';
            content.innerHTML = `
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:18px; padding-bottom:16px; border-bottom:2px solid #7c3aed33;">
                    <i class="fa-solid fa-graduation-cap" style="color:#7c3aed; font-size:1.4rem;"></i>
                    <div>
                        <div style="font-size:1rem; font-weight:700; color:var(--text-primary);">PhD-Level Academic Research Report</div>
                        <div style="font-size:0.78rem; color:var(--text-secondary);">Generated ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                    </div>
                </div>
                ${topicLine}
            `;
            const body = document.createElement('div');
            body.className = 'message-content phd-report-body';
            body.style.cssText = 'background:transparent; border:none; padding:0;';
            content.appendChild(body);
            typewriterIntoElement(body, data.report, () => {
                document.getElementById('report-toolbar').style.display = 'flex';
                _updateBothExportBtn();
                injectReportEditorPanel();
            });
        } else {
            content.innerHTML = `<p style="color:red">Error: ${data.detail}</p>`;
        }
    } catch (error) {
        content.innerHTML = `<p style="color:red;">Network Error — please check your connection.</p>`;
    }
}


// ─── Typewriter for Reports ───────────────────────────────────────────────────
// Types markdown text in batches into 'el', re-renders after each tick.
function typewriterIntoElement(el, markdownText, onComplete) {
    const total = markdownText.length;
    if (total === 0) { if (onComplete) onComplete(); return; }
    const batchSize = Math.max(4, Math.floor(total / 250)); // ~250 ticks total
    let idx = 0;
    el.innerHTML = '';
    function tick() {
        idx = Math.min(idx + batchSize, total);
        el.innerHTML = marked.parse(markdownText.slice(0, idx));
        // Auto-scroll the report-body container
        const body = document.getElementById('report-content');
        if (body) body.scrollTop = body.scrollHeight;
        if (idx < total) {
            requestAnimationFrame(tick);
        } else {
            if (onComplete) onComplete();
        }
    }
    requestAnimationFrame(tick);
}

// ─── Report Editor Panel ──────────────────────────────────────────────────────
let _reportEditMode = false;

function _removeReportEditorPanel() {
    const existing = document.getElementById('report-editor-panel');
    if (existing) existing.remove();
    _reportEditMode = false;
    const content = document.getElementById('report-content');
    if (content) { content.removeAttribute('contenteditable'); content.style.outline = ''; }
}

function injectReportEditorPanel() {
    _removeReportEditorPanel();
    const reportBody = document.querySelector('.report-body') || document.getElementById('report-content');
    if (!reportBody) return;

    const panel = document.createElement('div');
    panel.id = 'report-editor-panel';
    panel.className = 'report-editor-panel';
    panel.innerHTML = `
        <div class="rep-editor-header">
            <div class="rep-tabs">
                <button class="rep-tab active" id="rep-tab-edit" onclick="_switchRepTab('edit')">
                    <i class="fa-solid fa-pencil"></i> Edit Section
                </button>
                <button class="rep-tab" id="rep-tab-add" onclick="_switchRepTab('add')">
                    <i class="fa-solid fa-plus"></i> Add Section
                </button>
                <button class="rep-tab" id="rep-tab-remove" onclick="_switchRepTab('remove')" style="color: #ef4444;">
                    <i class="fa-solid fa-trash"></i> Remove
                </button>
            </div>
        </div>

        <!-- EDIT TAB -->
        <div class="rep-editor-body" id="rep-panel-edit">
            <div class="rep-field-label">Which section do you want to edit?</div>
            <input id="rep-edit-section-name" type="text" class="rep-input" style="margin-bottom:10px;"
                placeholder="e.g. Overview, Abstract, Methodology, Conclusion…"
                list="rep-section-suggestions" />
            <datalist id="rep-section-suggestions"></datalist>
            <div class="rep-field-label" style="margin-top:6px;">What changes do you want?</div>
            <textarea id="rep-edit-instruction" class="rep-input rep-textarea"
                placeholder="e.g. Make it more concise, add recent literature on climate impact, strengthen the argument…"></textarea>
            <div style="margin-top:10px; display:flex; gap:8px; justify-content:flex-end;">
                <button onclick="editSectionWithAI()" class="rep-btn rep-btn-add" id="btn-edit-section">
                    <i class="fa-solid fa-wand-sparkles"></i> Edit with AI
                </button>
            </div>
        </div>

        <!-- ADD TAB -->
        <div class="rep-editor-body" id="rep-panel-add" style="display:none;">
            <div class="rep-field-label">New section title</div>
            <input id="rep-section-title" type="text" class="rep-input" style="margin-bottom:10px;"
                placeholder="e.g. Ethical Considerations, Comparative Analysis…" />
            <div class="rep-field-label" style="margin-top:6px;">What should this section cover? (optional focus)</div>
            <textarea id="rep-section-notes" class="rep-input rep-textarea"
                placeholder="e.g. Focus on privacy implications, include recent datasets from 2022–2024…"></textarea>
            <div style="margin-top:10px; display:flex; gap:8px; justify-content:flex-end;">
                <button onclick="addSectionWithAI()" class="rep-btn rep-btn-add" id="btn-add-section">
                    <i class="fa-solid fa-plus"></i> Generate &amp; Add
                </button>
            </div>
        </div>

        <!-- REMOVE TAB -->
        <div class="rep-editor-body" id="rep-panel-remove" style="display:none;">
            <div class="rep-field-label">Which section do you want to safely remove?</div>
            <input id="rep-remove-section-name" type="text" class="rep-input" style="margin-bottom:10px;"
                placeholder="e.g. Methodology"
                list="rep-section-suggestions" />
            <p style="font-size: 0.75rem; color: var(--text-secondary); margin-bottom: 10px;">This will extract the section from the DOM without affecting the rest of the report.</p>
            <div style="display:flex; gap:8px; justify-content:flex-end;">
                <button onclick="removeSectionFromReport()" class="rep-btn" style="background:#ef4444; color:white;">
                    <i class="fa-solid fa-trash"></i> Remove Section
                </button>
            </div>
        </div>
    `;
    reportBody.insertAdjacentElement('afterend', panel);

    // Populate section autocomplete from h2/h3 headings in the report
    _populateSectionSuggestions();
}

function _populateSectionSuggestions() {
    const dl = document.getElementById('rep-section-suggestions');
    if (!dl) return;
    const headings = document.getElementById('report-content')?.querySelectorAll('h2, h3') || [];
    dl.innerHTML = '';
    headings.forEach(h => {
        const opt = document.createElement('option');
        opt.value = h.textContent.trim();
        dl.appendChild(opt);
    });
}

function _switchRepTab(tab) {
    document.getElementById('rep-panel-edit').style.display = tab === 'edit' ? 'block' : 'none';
    document.getElementById('rep-panel-add').style.display = tab === 'add' ? 'block' : 'none';
    document.getElementById('rep-panel-remove').style.display = tab === 'remove' ? 'block' : 'none';

    document.getElementById('rep-tab-edit').classList.toggle('active', tab === 'edit');
    document.getElementById('rep-tab-add').classList.toggle('active', tab === 'add');
    if (document.getElementById('rep-tab-remove')) {
        document.getElementById('rep-tab-remove').classList.toggle('active', tab === 'remove');
    }
}

// ─── removeSectionFromReport: find section in DOM → remove nodes
function removeSectionFromReport() {
    const sectionName = (document.getElementById('rep-remove-section-name')?.value || '').trim();
    if (!sectionName) { document.getElementById('rep-remove-section-name')?.focus(); return; }

    const reportContent = document.getElementById('report-content');
    const headings = reportContent?.querySelectorAll('h2, h3') || [];
    let targetHeading = null;
    for (const h of headings) {
        if (h.textContent.trim().toLowerCase().includes(sectionName.toLowerCase())) {
            targetHeading = h; break;
        }
    }
    if (!targetHeading) {
        alert(`Section "${sectionName}" not found in the report.`);
        return;
    }

    if (!confirm(`Are you sure you want to permanently delete the section "${targetHeading.textContent.trim()}"?`)) return;

    // Remove nodes until next h2/h3
    let node = targetHeading.nextSibling;
    while (node && !(node.nodeName === 'H2' || node.nodeName === 'H3')) {
        const next = node.nextSibling;
        node.remove();
        node = next;
    }
    // Remove the heading itself
    targetHeading.remove();
    document.getElementById('rep-remove-section-name').value = '';
    _populateSectionSuggestions(); // update autocomplete
}

// ─── editSectionWithAI: find section in DOM → extract text → API → replace with typewriter
async function editSectionWithAI() {
    const sectionName = (document.getElementById('rep-edit-section-name')?.value || '').trim();
    const instruction = (document.getElementById('rep-edit-instruction')?.value || '').trim();
    const btn = document.getElementById('btn-edit-section');
    if (!sectionName) { document.getElementById('rep-edit-section-name')?.focus(); return; }
    if (!instruction) { document.getElementById('rep-edit-instruction')?.focus(); return; }

    // Find the h2/h3 in the report content that matches the section name
    const reportContent = document.getElementById('report-content');
    const headings = reportContent?.querySelectorAll('h2, h3') || [];
    let targetHeading = null;
    for (const h of headings) {
        if (h.textContent.trim().toLowerCase().includes(sectionName.toLowerCase())) {
            targetHeading = h; break;
        }
    }
    if (!targetHeading) {
        alert(`Section "${sectionName}" not found in the report. Check the exact heading name.`);
        return;
    }

    // Collect nodes from this heading to the next h2/h3
    const sectionNodes = [targetHeading];
    let node = targetHeading.nextSibling;
    while (node && !(node.nodeName === 'H2' || node.nodeName === 'H3')) {
        sectionNodes.push(node);
        node = node.nextSibling;
    }
    const currentContent = sectionNodes.map(n => n.textContent || '').join('\n').trim();

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Rewriting…';

    try {
        const response = await fetch('/api/report/edit_section', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                section_name: targetHeading.textContent.trim(),
                current_content: currentContent,
                edit_instruction: instruction,
                model: document.getElementById('model-select').value,
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        const data = await response.json();
        if (response.ok && data.section) {
            // Replace current section nodes with a placeholder div, then typewrite into it
            const placeholder = document.createElement('div');
            placeholder.className = 'message-content phd-report-body';
            placeholder.style.cssText = 'background:transparent; border:none; padding:0;';
            targetHeading.parentNode.insertBefore(placeholder, targetHeading);
            sectionNodes.forEach(n => n.remove());
            typewriterIntoElement(placeholder, data.section, () => {
                // Update suggestions after edit
                _populateSectionSuggestions();
            });
            document.getElementById('rep-edit-section-name').value = '';
            document.getElementById('rep-edit-instruction').value = '';
        } else {
            alert('Edit failed: ' + (data.detail || 'Unknown error'));
        }
    } catch (e) {
        alert('Network error while editing section.');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-wand-sparkles"></i> Edit with AI';
    }
}

// ─── addSectionWithAI: generate new section → append with typewriter
async function addSectionWithAI() {
    const titleInput = document.getElementById('rep-section-title');
    const notesInput = document.getElementById('rep-section-notes');
    const btn = document.getElementById('btn-add-section');
    const title = (titleInput?.value || '').trim();
    const notes = (notesInput?.value || '').trim();
    if (!title) { titleInput?.focus(); return; }

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generating…';

    const existingCtx = (lastDeepReportMarkdown || lastPhDReportMarkdown || '').slice(0, 2000);
    try {
        const response = await fetch('/api/report/generate_section', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                section_title: title,
                notes: notes,
                existing_report_context: existingCtx,
                model: document.getElementById('model-select').value,
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        const data = await response.json();
        if (response.ok && data.section) {
            const content = document.getElementById('report-content');
            const divider = document.createElement('hr');
            divider.style.cssText = 'border:none; border-top:1px dashed var(--border-color); margin:24px 0;';
            content.appendChild(divider);
            const newSection = document.createElement('div');
            newSection.className = 'message-content phd-report-body';
            newSection.style.cssText = 'background:transparent; border:none; padding:0;';
            content.appendChild(newSection);
            typewriterIntoElement(newSection, data.section, () => {
                _populateSectionSuggestions(); // update autocomplete with new heading
            });
            titleInput.value = '';
            notesInput.value = '';
        } else {
            alert('Failed to generate section: ' + (data.detail || 'Unknown error'));
        }
    } catch (e) {
        alert('Network error while generating section.');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-plus"></i> Generate &amp; Add';
    }
}

// Legacy: kept for any stray calls but no longer needed
function toggleReportEdit() { }



// --- Helper: show/hide the "Export Both" buttons ---
function _updateBothExportBtn() {
    const bothGroup = document.getElementById('export-both-group');
    if (bothGroup) {
        bothGroup.style.display = (lastDeepReportMarkdown && lastPhDReportMarkdown) ? 'flex' : 'none';
    }
}

// --- Generate BOTH reports sequentially ---
async function generateBothReports() {
    const content = document.getElementById('report-content');
    lastDeepReportMarkdown = null;
    lastPhDReportMarkdown = null;
    _updateBothExportBtn();
    document.getElementById('report-toolbar').style.display = 'none';

    content.innerHTML = `
        <div class="report-loading-screen">
            <i class="fa-solid fa-layer-group rls-icon" style="color: #6366f1;"></i>
            <div style="text-align:center;">
                <h3 class="rls-title">Generating Comprehensive Reports</h3>
                <p class="rls-subtitle" id="both-rep-status">Step 1 of 2 — Deep Analysis Report...</p>
            </div>
            <div class="rls-progress"><div class="rls-progress-bar"></div></div>
            <div class="rls-steps">
                <span class="rls-step-dot active"></span>
                <span class="rls-step-dot active"></span>
                <span class="rls-step-dot active"></span>
                <span class="rls-step-dot"></span>
                <span class="rls-step-dot"></span>
            </div>
        </div>
    `;

    // Step 1: Deep Report
    try {
        const r1 = await fetch('/api/generate_report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                model: document.getElementById('model-select').value,
                instructions: 'Generate a comprehensive deep-dive analysis.',
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        const d1 = await r1.json();
        if (r1.ok) { lastDeepReportMarkdown = d1.report; }
    } catch (e) { console.error('Deep report failed', e); }

    const statusEl = document.getElementById('both-rep-status');
    if (statusEl) statusEl.innerText = 'Step 2 of 2 — PhD Academic Report...';
    // Make all dots active for step 2
    document.querySelectorAll('.rls-step-dot').forEach(el => el.classList.add('active'));

    // Step 2: PhD Report
    const topic = (document.getElementById('phd-topic')?.value || '').trim();
    try {
        const r2 = await fetch('/api/generate_phd_report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                topic: topic,
                model: document.getElementById('model-select').value,
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        const d2 = await r2.json();
        if (r2.ok) { lastPhDReportMarkdown = d2.report; }
    } catch (e) { console.error('PhD report failed', e); }

    // Render combined view
    if (lastDeepReportMarkdown || lastPhDReportMarkdown) {
        const topicLine = topic ? `<p style="color:#a855f7;font-size:0.82rem;margin-bottom:12px;font-style:italic;">PhD Focus: ${topic}</p>` : '';
        // Build static header, then typewrite the bodies
        let headerHTML = '';
        if (lastDeepReportMarkdown) {
            headerHTML += `
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;padding-bottom:12px;border-bottom:2px solid #6366f133;">
                <i class="fa-solid fa-wand-magic-sparkles" style="color:#6366f1;font-size:1.2rem;"></i>
                <div style="font-size:0.95rem;font-weight:700;color:var(--text-primary);">Deep Analysis Report</div>
            </div>`;
        }
        content.innerHTML = headerHTML;

        const deepBody = document.createElement('div');
        deepBody.className = 'message-content';
        deepBody.style.cssText = 'background:transparent;border:none;padding:0;margin-bottom:48px;';
        content.appendChild(deepBody);

        const phdHeader = document.createElement('div');
        phdHeader.innerHTML = `
            <hr style="border:none;border-top:2px dashed var(--border-color);margin:32px 0;">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;padding-bottom:12px;border-bottom:2px solid #7c3aed33;">
                <i class="fa-solid fa-graduation-cap" style="color:#7c3aed;font-size:1.2rem;"></i>
                <div style="font-size:0.95rem;font-weight:700;color:var(--text-primary);">PhD-Level Academic Research Report</div>
            </div>
            ${topicLine}
        `;
        content.appendChild(phdHeader);

        const phdBody = document.createElement('div');
        phdBody.className = 'message-content phd-report-body';
        phdBody.style.cssText = 'background:transparent;border:none;padding:0;';
        content.appendChild(phdBody);

        // Typewrite deep first, then PhD
        typewriterIntoElement(deepBody, lastDeepReportMarkdown || '', () => {
            typewriterIntoElement(phdBody, lastPhDReportMarkdown || '', () => {
                document.getElementById('report-toolbar').style.display = 'flex';
                _updateBothExportBtn();
                injectReportEditorPanel();
            });
        });
    } else {
        content.innerHTML = `<p style="color:red;">Both reports failed to generate. Please try again.</p>`;
    }
}

// --- Export BOTH reports combined into one file ---
async function exportBothReports(format) {
    if (!lastDeepReportMarkdown && !lastPhDReportMarkdown) {
        alert('Please generate at least one report first.'); return;
    }
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
    const combinedMarkdown = [
        lastDeepReportMarkdown ? `# Deep Analysis Report\n\n${lastDeepReportMarkdown}` : '',
        lastPhDReportMarkdown ? `# PhD-Level Academic Research Report\n\n${lastPhDReportMarkdown}` : ''
    ].filter(Boolean).join('\n\n---\n\n');

    const combinedHTML = marked.parse(combinedMarkdown);

    if (format === 'pdf') {
        // Render markdown to a styled hidden div, capture with html2canvas
        const tempDiv = document.createElement('div');
        tempDiv.style.cssText = [
            'position:fixed', 'left:-9999px', 'top:0',
            'width:750px', 'padding:40px',
            'background:#ffffff', 'color:#1e293b',
            'font-family:Georgia,serif', 'font-size:13px', 'line-height:1.75',
            'box-sizing:border-box'
        ].join(';');
        tempDiv.innerHTML = `
            <style>
                h1{font-size:22px;border-bottom:2px solid #3b82f6;padding-bottom:6px;margin-bottom:16px;color:#1e40af;}
                h2{font-size:18px;color:#1e3a8a;margin-top:20px;}
                h3{font-size:15px;color:#374151;margin-top:14px;}
                p{margin:8px 0;text-align:justify;}
                ul,ol{padding-left:22px;margin:8px 0;}
                li{margin:4px 0;}
                strong{font-weight:700;}
                em{font-style:italic;}
                code{background:#f1f5f9;padding:2px 5px;border-radius:3px;font-family:monospace;font-size:12px;}
                pre{background:#f1f5f9;padding:12px;border-radius:6px;overflow:hidden;font-size:11px;}
                blockquote{border-left:4px solid #3b82f6;margin:8px 0;padding:4px 12px;background:#eff6ff;color:#334155;}
                table{border-collapse:collapse;width:100%;margin:10px 0;}
                th,td{border:1px solid #cbd5e1;padding:6px 10px;text-align:left;font-size:12px;}
                th{background:#dbeafe;font-weight:700;}
                hr{border:none;border-top:2px dashed #94a3b8;margin:20px 0;}
            </style>
            ${combinedHTML}
        `;
        document.body.appendChild(tempDiv);

        const canvas = await html2canvas(tempDiv, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
        document.body.removeChild(tempDiv);

        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = pageWidth - 20;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let yPos = 10;
        let remaining = imgHeight;
        while (remaining > 0) {
            pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 10, yPos, imgWidth, imgHeight);
            remaining -= (pageHeight - 20);
            if (remaining > 0) { pdf.addPage(); yPos = -(imgHeight - remaining) + 10; }
        }
        pdf.save(`combined-reports-${timestamp}.pdf`);

    } else if (format === 'docx') {
        // POST combined markdown to backend → python-docx generates real .docx
        await downloadDocx(combinedMarkdown, `combined-reports-${timestamp}`);
    }
}

// --- Report Export Functions ---

function exportReportPDF() {
    const content = document.getElementById('report-content');
    if (!content || content.querySelector('.report-empty')) return;

    const { jsPDF } = window.jspdf;
    html2canvas(content, { scale: 2, useCORS: true }).then(canvas => {
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = pageWidth - 20;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let y = 10;
        let remainingHeight = imgHeight;

        while (remainingHeight > 0) {
            pdf.addImage(imgData, 'PNG', 10, y, imgWidth, imgHeight);
            remainingHeight -= pageHeight;
            if (remainingHeight > 0) {
                pdf.addPage();
                y = -(imgHeight - remainingHeight) + 10;
            }
        }
        pdf.save('analyst-ai-report.pdf');
    });
}

async function exportReportDOCX() {
    const content = document.getElementById('report-content');
    if (!content || content.querySelector('.report-empty')) return;

    // Extract plain text from the rendered HTML to send as markdown
    // (the report-content may contain rendered HTML; we use innerText as fallback
    //  but prefer lastDeepReportMarkdown / lastPhDReportMarkdown if available)
    const md = (lastDeepReportMarkdown || lastPhDReportMarkdown)
        ? [lastDeepReportMarkdown, lastPhDReportMarkdown].filter(Boolean).join('\n\n---\n\n')
        : content.innerText;

    await downloadDocx(md, 'analyst-ai-report');
}

function exportReportXLSX() {
    const content = document.getElementById('report-content');
    if (!content || content.querySelector('.report-empty')) return;

    // Extract tables if present, otherwise export text
    const tables = content.querySelectorAll('table');
    const wb = XLSX.utils.book_new();

    if (tables.length > 0) {
        tables.forEach((table, i) => {
            const ws = XLSX.utils.table_to_sheet(table);
            XLSX.utils.book_append_sheet(wb, ws, `Table ${i + 1}`);
        });
    } else {
        // Export text content as a single sheet
        const text = content.innerText.split('\n').map(line => [line]);
        const ws = XLSX.utils.aoa_to_sheet(text);
        XLSX.utils.book_append_sheet(wb, ws, 'Report');
    }

    XLSX.writeFile(wb, 'analyst-ai-report.xlsx');
}

function printReport() {
    const content = document.getElementById('report-content');
    if (!content || content.querySelector('.report-empty')) return;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <html><head><title>Analyst AI Report</title>
        <style>
            body { font-family: 'Inter', sans-serif; padding: 40px; line-height: 1.7; color: #1e293b; }
            h1, h2, h3 { margin-top: 20px; }
            table { border-collapse: collapse; width: 100%; margin: 16px 0; }
            td, th { border: 1px solid #e2e8f0; padding: 10px 14px; text-align: left; }
            th { background: #f8fafc; font-weight: 600; }
            code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; }
            @media print { body { padding: 20px; } }
        </style></head>
        <body>${content.innerHTML}</body></html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.focus();
    printWindow.print();
}

// --- Notes & Sections Features ---
function toggleNotes() {
    const panel = document.getElementById('notes-panel');
    if (panel) {
        panel.classList.toggle('open');
        if (panel.classList.contains('open')) {
            fetchNotes();
            populateSectionFileDropdown();
        }
    }
}

function switchNotesTab(tabName) {
    document.querySelectorAll('.notes-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tabName));
    document.querySelectorAll('.notes-tab-content').forEach(c => { c.classList.remove('active'); c.style.display = 'none'; });
    const target = document.getElementById(`tab-${tabName}`);
    if (target) { target.classList.add('active'); target.style.display = 'flex'; }
    if (tabName === 'sections') populateSectionFileDropdown();
}

function populateSectionFileDropdown() {
    const select = document.getElementById('section-file-select');
    if (!select) return;
    const currentVal = select.value;
    select.innerHTML = '<option value="">-- Select a PDF --</option>';
    // Files are rendered as .file-chip with <span>filename</span> inside
    document.querySelectorAll('.file-chip').forEach(item => {
        const span = item.querySelector('span');
        const name = span?.textContent?.trim();
        if (name && name.toLowerCase().endsWith('.pdf')) {
            const opt = document.createElement('option');
            opt.value = name; opt.textContent = name;
            select.appendChild(opt);
        }
    });
    if (currentVal) select.value = currentVal;
}

async function loadPDFSections() {
    const fileName = document.getElementById('section-file-select').value;
    const list = document.getElementById('sections-list');
    if (!fileName) { list.innerHTML = '<div class="sections-empty"><i class="fa-solid fa-file-pdf"></i><span>Select a PDF above</span></div>'; return; }
    list.innerHTML = '<div class="sections-empty"><i class="fa-solid fa-spinner fa-spin"></i><span>Extracting sections...</span></div>';
    try {
        const resp = await fetch('/api/pdf/sections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_id: sessionId, file_name: fileName }) });
        if (resp.ok) { renderSectionCards((await resp.json()).sections); }
        else { list.innerHTML = '<div class="sections-empty"><i class="fa-solid fa-triangle-exclamation"></i><span>Could not extract sections</span></div>'; }
    } catch (e) { list.innerHTML = '<div class="sections-empty"><i class="fa-solid fa-triangle-exclamation"></i><span>Error</span></div>'; }
}

function renderSectionCards(sections) {
    const list = document.getElementById('sections-list');
    list.innerHTML = '';
    if (!sections || sections.length === 0) { list.innerHTML = '<div class="sections-empty">No sections found</div>'; return; }
    sections.forEach(s => {
        const card = document.createElement('div');
        card.className = 'section-card'; card.dataset.index = s.index;
        card.onclick = () => card.classList.toggle('selected');
        card.innerHTML = `<div class="section-checkbox"><i class="fa-solid fa-check"></i></div><div class="section-info"><div class="section-page">Page ${s.page}</div><div class="section-title">${escapeHtml(s.title)}</div><div class="section-preview">${escapeHtml(s.preview)}</div></div>`;
        list.appendChild(card);
    });
}

function escapeHtml(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
function selectAllSections() { document.querySelectorAll('.section-card').forEach(c => c.classList.add('selected')); }
function deselectAllSections() { document.querySelectorAll('.section-card').forEach(c => c.classList.remove('selected')); }

async function analyzeSelectedSections() {
    const selected = document.querySelectorAll('.section-card.selected');
    if (selected.length === 0) { alert('Select at least one section.'); return; }
    const indices = Array.from(selected).map(c => parseInt(c.dataset.index));
    const fileName = document.getElementById('section-file-select').value;
    const question = document.getElementById('section-question').value.trim() || 'Summarize and explain these sections in detail.';
    const lang = document.getElementById('user-language') ? document.getElementById('user-language').value : 'English';
    toggleNotes(); switchView('chat-view');
    addMessage(`*Analyzing ${indices.length} section(s) from ${fileName}:*\n> "${question}"`, 'user');
    const typingId = addSystemMessage('Analyzing selected sections...');
    try {
        const resp = await fetch('/api/pdf/analyze-sections', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                file_name: fileName,
                section_indices: indices,
                question: question,
                model: document.getElementById('model-select').value,
                language: lang,
                api_key: localStorage.getItem('api_key') || ''
            })
        });
        removeMessage(typingId);
        if (resp.ok) { addMessage((await resp.json()).response, 'assistant'); }
        else { addMessage('Failed to analyze sections.', 'assistant'); }
    } catch (e) { removeMessage(typingId); addMessage('Error analyzing sections.', 'assistant'); }
}

async function fetchNotes() {
    try {
        const response = await fetch(`/api/notes/${sessionId}`);
        if (response.ok) {
            const data = await response.json();
            renderNotes(data.notes);
        }
    } catch (e) {
        console.error("Error fetching notes", e);
    }
}

function renderNotes(notes) {
    const list = document.getElementById('notes-list');
    list.innerHTML = '';

    if (notes.length === 0) {
        list.innerHTML = '<div style="color:var(--text-secondary); text-align:center; margin-top: 20px; font-size:0.9rem;">No notes yet. Add thoughts or save document highlights!</div>';
        return;
    }

    notes.forEach(n => {
        const div = document.createElement('div');
        div.className = 'note-item';
        div.innerHTML = `
            ${marked.parse(n.content)}
            <button class="note-delete" onclick="deleteNote('${n.id}')" title="Delete Note"><i class="fa-solid fa-trash"></i></button>
        `;
        list.appendChild(div);
    });
}

async function addNote(passedContent = null) {
    const input = document.getElementById('note-input');
    const content = passedContent || (input ? input.value.trim() : '');

    if (!content) return;

    try {
        const response = await fetch('/api/notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                content: content
            })
        });

        if (response.ok) {
            if (!passedContent && input) input.value = '';
            fetchNotes();
            // Auto-open notes panel
            const panel = document.getElementById('notes-panel');
            if (panel && !panel.classList.contains('open')) toggleNotes();
            if (passedContent) addSystemMessage("Added highlight to Notes.");
        }
    } catch (e) {
        console.error("Error adding note", e);
    }
}

async function deleteNote(noteId) {
    try {
        const response = await fetch(`/api/notes/${sessionId}/${noteId}`, {
            method: 'DELETE'
        });
        if (response.ok) {
            fetchNotes();
        }
    } catch (e) {
        console.error("Error deleting note", e);
    }
}

// --- Document Reader & Highlight Logic ---
let currentSelectedText = "";

function viewDocumentReader(filename, content) {
    const modal = document.getElementById('reader-modal');
    const title = document.getElementById('reader-title');
    const textContainer = document.getElementById('reader-content');

    if (modal && textContainer) {
        title.innerHTML = `<i class="fa-regular fa-file-pdf"></i> ${filename}`;
        textContainer.textContent = content;
        modal.style.display = 'flex';
        // Set active file context for actions inside the reader
        activeFile = filename;
    }
}

function closeReader() {
    const modal = document.getElementById('reader-modal');
    if (modal) {
        modal.style.display = 'none';
        document.getElementById('highlight-menu').style.display = 'none';
    }
}

document.addEventListener('mouseup', function (e) {
    const selection = window.getSelection();
    const highlightMenu = document.getElementById('highlight-menu');

    // Check if we are selecting text inside a message or a reader
    if (selection.toString().trim().length > 0 &&
        (e.target.closest('.message-content') || e.target.closest('#reader-content'))) {

        currentSelectedText = selection.toString().trim();

        // Position the menu near the cursor
        highlightMenu.style.display = 'flex';
        let x = e.pageX - (highlightMenu.offsetWidth / 2);
        let y = e.pageY - highlightMenu.offsetHeight - 10;

        // Boundaries
        if (x < 0) x = 10;
        if (y < 0) y = e.pageY + 20;

        highlightMenu.style.left = `${x}px`;
        highlightMenu.style.top = `${y}px`;

    } else if (highlightMenu && !highlightMenu.contains(e.target)) {
        highlightMenu.style.display = 'none';
        currentSelectedText = "";
    }
});

async function handleHighlightAction(action) {
    const menu = document.getElementById('highlight-menu');
    if (menu) menu.style.display = 'none';

    if (!currentSelectedText) return;

    if (action === 'note') {
        const noteContent = `**Excerpt:**\n> ${currentSelectedText}`;
        addNote(noteContent);

        // Force open notes panel so user sees it worked
        const panel = document.getElementById('notes-panel');
        if (panel && !panel.classList.contains('open')) {
            toggleNotes();
        }
        return;
    }

    // Close reader and switch to chat view to see results
    closeReader();
    switchView('chat-view');

    if (action === 'explain') {
        addMessage(`*Please explain this isolated quote:*\n> ${currentSelectedText}`, 'user');
    } else if (action === 'related') {
        addMessage(`*Find related papers matching this quote:*\n> ${currentSelectedText}`, 'user');
    }

    const typingId = addSystemMessage("Analyzing highlight...");

    try {
        const response = await fetch('/api/pdf/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                action: action,
                text: currentSelectedText,
                model: document.getElementById('model-select').value,
                language: document.getElementById('user-language') ? document.getElementById('user-language').value : 'English',
                file_name: activeFile,
                api_key: localStorage.getItem('api_key') || ''
            })
        });

        document.getElementById(typingId)?.remove();

        if (response.ok) {
            const data = await response.json();
            addMessage(data.result, 'assistant');
        } else {
            addSystemMessage("Error performing action.");
        }
    } catch (error) {
        document.getElementById(typingId)?.remove();
        addSystemMessage("Network Error");
    }
}

async function generatePDFSummary() {
    if (!activeFile) return;

    closeReader();
    switchView('chat-view');
    addMessage(`*Generate a section summary for ${activeFile}*`, 'user');
    const typingId = addSystemMessage("Generating summary...");

    try {
        const response = await fetch('/api/pdf/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: sessionId,
                action: 'summary',
                model: document.getElementById('model-select').value,
                language: document.getElementById('user-language') ? document.getElementById('user-language').value : 'English',
                file_name: activeFile
            })
        });

        document.getElementById(typingId)?.remove();

        if (response.ok) {
            const data = await response.json();
            addMessage(data.result, 'assistant');
        } else {
            addSystemMessage("Error generating summary.");
        }
    } catch (error) {
        document.getElementById(typingId)?.remove();
        addSystemMessage("Network Error");
    }
}


// ==================================================================
// WEB SOURCES — NotebookLM-style
// ==================================================================

let webSourcesAdded = new Set();

function getFaviconUrl(url) {
    try {
        const domain = new URL(url).hostname;
        return 'https://www.google.com/s2/favicons?sz=32&domain=' + domain;
    } catch (e) { return ''; }
}

function getDomain(url) {
    try { return new URL(url).hostname; } catch (e) { return url; }
}

async function searchWeb() {
    const query = document.getElementById('web-search-input').value.trim();
    if (!query) return;

    const resultsContainer = document.getElementById('web-results-container');
    const resultsList = document.getElementById('web-results-list');
    const searchBtn = document.getElementById('web-search-btn');
    const resultsLabel = document.getElementById('web-results-label');

    resultsContainer.style.display = 'block';
    resultsLabel.textContent = 'Searching for "' + query + '"...';
    resultsList.innerHTML = [1, 2, 3, 4].map(() =>
        '<div class="web-result-skeleton">' +
        '<div class="skeleton-line medium"></div>' +
        '<div class="skeleton-line short"></div>' +
        '<div class="skeleton-line long"></div>' +
        '</div>'
    ).join('');

    searchBtn.disabled = true;
    searchBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

    try {
        const resp = await fetch('/api/web/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query })
        });
        const data = await resp.json();

        if (!resp.ok) {
            resultsList.innerHTML = '<div style="padding:24px 20px; color:var(--text-secondary); font-size:0.88rem;"><i class="fa-solid fa-circle-exclamation" style="color:#ef4444;"></i> ' + (data.detail || 'No results found.') + '</div>';
            resultsLabel.textContent = 'Search Results';
            return;
        }

        resultsLabel.textContent = data.results.length + ' result' + (data.results.length !== 1 ? 's' : '') + ' for "' + query + '"';
        resultsList.innerHTML = '';

        data.results.forEach(function (result) {
            const isAdded = webSourcesAdded.has(result.url);
            const faviconUrl = getFaviconUrl(result.url);

            const card = document.createElement('div');
            card.className = 'web-result-card';

            const faviconHtml = faviconUrl
                ? '<img src="' + faviconUrl + '" alt="" width="20" height="20" style="border-radius:4px;" onerror="this.style.display=\'none\'">'
                : '<i class="fa-solid fa-globe"></i>';

            card.innerHTML =
                '<div class="web-result-favicon">' + faviconHtml + '</div>' +
                '<div class="web-result-body">' +
                '<div class="web-result-title" title="' + result.title + '">' + result.title + '</div>' +
                '<div class="web-result-url">' + result.url + '</div>' +
                '<div class="web-result-snippet">' + (result.snippet || 'No description available.') + '</div>' +
                '</div>' +
                '<button class="btn-web-result-add' + (isAdded ? ' added' : '') + '" data-url="' + encodeURIComponent(result.url) + '" data-title="' + encodeURIComponent(result.title || '') + '">' +
                (isAdded ? '<i class="fa-solid fa-check"></i> Added' : '<i class="fa-solid fa-plus"></i> Add') +
                '</button>';

            card.querySelector('.btn-web-result-add').addEventListener('click', function () {
                addWebSource(result.url, result.title || '', this);
            });

            resultsList.appendChild(card);
        });

    } catch (err) {
        resultsList.innerHTML = '<div style="padding:24px 20px; color:#ef4444; font-size:0.88rem;"><i class="fa-solid fa-triangle-exclamation"></i> Network error: ' + err.message + '</div>';
    } finally {
        searchBtn.disabled = false;
        searchBtn.innerHTML = '<i class="fa-solid fa-arrow-right"></i>';
    }
}

async function addWebSource(url, title, btnEl) {
    if (webSourcesAdded.has(url)) return;

    if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Adding...';
    }

    try {
        const resp = await fetch('/api/web/fetch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: sessionId, url: url, title: title })
        });
        const data = await resp.json();

        if (!resp.ok) {
            if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="fa-solid fa-plus"></i> Add'; }
            showWebToast('Warning: ' + (data.detail || 'Failed to fetch page.'), 'error');
            return;
        }

        webSourcesAdded.add(url);
        if (btnEl) {
            btnEl.classList.add('added');
            btnEl.innerHTML = '<i class="fa-solid fa-check"></i> Added';
        }

        const finalTitle = data.title || title;
        renderWebSourceChip(url, finalTitle, data.char_count);
        updateWebSourceCount();
        addWebChipToSidebar(url, finalTitle);
        showWebToast(finalTitle.slice(0, 40) + ' added as a source.', 'success');
        addSystemMessage('Web source added: ' + finalTitle.slice(0, 50));

    } catch (err) {
        if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = '<i class="fa-solid fa-plus"></i> Add'; }
        showWebToast('Network error: ' + err.message, 'error');
    }
}

async function addWebSourceFromUrl() {
    const urlInput = document.getElementById('web-url-input');
    const url = urlInput ? urlInput.value.trim() : '';
    if (!url) { showWebToast('Please paste a URL first.', 'error'); return; }
    if (!url.startsWith('http')) { showWebToast('Please enter a valid URL starting with http.', 'error'); return; }
    await addWebSource(url, url, null);
    if (urlInput) urlInput.value = '';
}

async function removeWebSource(url) {
    try {
        await fetch('/api/web/remove', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: sessionId, url: url })
        });
    } catch (e) { }

    webSourcesAdded.delete(url);

    // Remove from added-sources panel
    var chip = document.querySelector('.web-source-chip[data-url="' + url + '"]');
    if (chip) chip.remove();

    // Remove from sidebar
    var sidebarChip = document.querySelector('.web-chip[data-url="' + url + '"]');
    if (sidebarChip) sidebarChip.remove();

    // Reset result card button if visible
    document.querySelectorAll('.web-result-card').forEach(function (card) {
        var urlEl = card.querySelector('.web-result-url');
        var btn = card.querySelector('.btn-web-result-add');
        if (urlEl && btn && urlEl.textContent.trim() === url) {
            btn.classList.remove('added');
            btn.innerHTML = '<i class="fa-solid fa-plus"></i> Add';
        }
    });

    updateWebSourceCount();

    if (webSourcesAdded.size === 0) {
        var list = document.getElementById('web-added-list');
        if (list) {
            list.innerHTML =
                '<div class="web-added-empty">' +
                '<i class="fa-solid fa-globe" style="font-size:2rem; opacity:0.2;"></i>' +
                '<p>No web sources added yet.</p>' +
                '<span>Search above and click <strong>+ Add</strong> to use a web page as context.</span>' +
                '</div>';
        }
    }

    var fileList = document.getElementById('file-list');
    if (fileList && !fileList.querySelector('.file-chip') && !fileList.querySelector('.web-chip')) {
        fileList.innerHTML = '<div class="empty-state" style="font-size:0.8rem; color:var(--text-secondary); text-align:center; font-style:italic;">No files uploaded</div>';
    }
}

function renderWebSourceChip(url, title, charCount) {
    var list = document.getElementById('web-added-list');
    var empty = list.querySelector('.web-added-empty');
    if (empty) empty.remove();

    var faviconUrl = getFaviconUrl(url);
    var charsLabel = charCount > 1000 ? (charCount / 1000).toFixed(1) + 'k chars' : charCount + ' chars';

    var chip = document.createElement('div');
    chip.className = 'web-source-chip';
    chip.dataset.url = url;

    var faviconHtml = faviconUrl
        ? '<img src="' + faviconUrl + '" alt="" width="20" height="20" style="border-radius:4px;" onerror="this.style.display=\'none\'">'
        : '<i class="fa-solid fa-globe"></i>';

    chip.innerHTML =
        '<div class="web-source-chip-favicon">' + faviconHtml + '</div>' +
        '<div class="web-source-chip-body">' +
        '<div class="web-source-chip-title" title="' + title + '">' + title + '</div>' +
        '<div class="web-source-chip-url">' + url + '</div>' +
        '</div>' +
        '<div class="web-source-chip-chars">' + charsLabel + '</div>' +
        '<button class="btn-web-source-remove" title="Remove source"><i class="fa-solid fa-xmark"></i></button>';

    chip.querySelector('.btn-web-source-remove').addEventListener('click', function () {
        removeWebSource(url);
    });

    list.appendChild(chip);
}

function addWebChipToSidebar(url, title) {
    var fileList = document.getElementById('file-list');
    var empty = fileList.querySelector('.empty-state');
    if (empty) empty.remove();

    var domain = getDomain(url);

    var chip = document.createElement('div');
    chip.className = 'web-chip';
    chip.dataset.url = url;
    chip.innerHTML =
        '<div class="web-chip-inner">' +
        '<i class="fa-solid fa-globe web-chip-icon"></i>' +
        '<span class="web-chip-name" title="' + title + '">' + (title || domain) + '</span>' +
        '<button class="file-chip-delete" title="Remove web source"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>';

    chip.querySelector('.file-chip-delete').addEventListener('click', function (e) {
        e.stopPropagation();
        removeWebSource(url);
    });

    fileList.appendChild(chip);
}

function updateWebSourceCount() {
    var badge = document.getElementById('web-source-count');
    if (badge) badge.textContent = webSourcesAdded.size;
}

function showWebToast(message, type) {
    var isError = type === 'error';
    var toast = document.createElement('div');
    toast.style.cssText =
        'position:fixed;bottom:24px;right:24px;padding:12px 20px;border-radius:10px;' +
        'font-size:0.86rem;font-weight:500;z-index:9999;font-family:Inter,sans-serif;max-width:320px;' +
        'background:' + (isError ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)') + ';' +
        'border:1px solid ' + (isError ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)') + ';' +
        'color:' + (isError ? '#ef4444' : '#10b981') + ';';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s';
        setTimeout(function () { toast.remove(); }, 300);
    }, 3500);
}
