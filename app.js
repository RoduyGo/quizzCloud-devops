/**
 * AWS CLF-C02 BILINGUAL QUIZ APP - LOGIC ENGINE
 */

// --- STATE MANAGEMENT ---
let originalQuestions = [];
let activeQuestions = [];
let currentIndex = 0;
let userAnswers = {}; // { questionId: { selectedIndexes: [], isCorrect: boolean, shuffledMap: { displayIdx: originalIdx } } }
let bookmarks = new Set();
let quizMode = 'sequential'; // 'sequential', 'shuffle', 'errors', 'bookmarks'
let selectedChapter = 'all'; // 'all', '1', '2', '3', '4', '5'
let searchQuery = '';
let currentLang = 'en'; // 'en' or 'vi'

// Stats
let currentStreak = 0;
let bestStreak = 0;
let startTime = Date.now();
let timerInterval = null;

// --- DOM ELEMENTS ---
const elements = {
    qGrid: document.getElementById('question-grid'),
    searchInput: document.getElementById('search-input'),
    navHeader: document.getElementById('nav-header'),
    chapterSelect: document.getElementById('chapter-select'),
    modeSelect: document.getElementById('mode-select'),
    themeToggle: document.getElementById('theme-toggle'),
    langToggle: document.getElementById('lang-toggle'),
    resetBtn: document.getElementById('reset-btn'),
    importBtn: document.getElementById('import-btn'),
    fileInput: document.getElementById('file-input'),
    
    statAttempted: document.getElementById('stat-attempted'),
    statCorrect: document.getElementById('stat-correct'),
    statIncorrect: document.getElementById('stat-incorrect'),
    statStreak: document.getElementById('stat-streak'),
    statAccuracy: document.getElementById('stat-accuracy'),
    statTime: document.getElementById('stat-time'),
    
    quizCard: document.getElementById('quiz-card'),
    progressFill: document.getElementById('progress-fill'),
    qBadge: document.getElementById('q-badge'),
    bookmarkBtn: document.getElementById('bookmark-btn'),
    qText: document.getElementById('question-text'),
    optionsList: document.getElementById('options-list'),
    feedbackBox: document.getElementById('feedback-box'),
    
    prevBtn: document.getElementById('prev-btn'),
    nextBtn: document.getElementById('next-btn')
};

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initLanguage();
    loadQuestions();
    initEventListeners();
    startTimer();
});

function initTheme() {
    const savedTheme = localStorage.getItem('quiz_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeToggleUI(savedTheme);
}

function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('quiz_theme', newTheme);
    updateThemeToggleUI(newTheme);
}

function updateThemeToggleUI(theme) {
    if (elements.themeToggle) {
        const icon = elements.themeToggle.querySelector('.theme-toggle-icon');
        icon.textContent = theme === 'dark' ? '☀️' : '🌙';
    }
}

function initLanguage() {
    const savedLang = localStorage.getItem('quiz_lang') || 'en';
    currentLang = savedLang;
    updateLangToggleUI();
}

function toggleLanguage() {
    currentLang = currentLang === 'en' ? 'vi' : 'en';
    localStorage.setItem('quiz_lang', currentLang);
    updateLangToggleUI();
    renderQuestion(); // Re-render in new language
}

function updateLangToggleUI() {
    if (elements.langToggle) {
        const icon = elements.langToggle.querySelector('.lang-toggle-icon');
        icon.textContent = currentLang === 'en' ? '🇬🇧 EN' : '🇻🇳 VI';
    }
}

function loadQuestions() {
    const savedQuestions = localStorage.getItem('quiz_custom_questions');
    if (savedQuestions) {
        try {
            originalQuestions = JSON.parse(savedQuestions);
        } catch (e) {
            originalQuestions = [...initialQuestions];
        }
    } else if (typeof initialQuestions !== 'undefined') {
        originalQuestions = [...initialQuestions];
    } else {
        showEmptyState("Data not found.");
        return;
    }

    const savedAnswers = localStorage.getItem('quiz_user_answers');
    if (savedAnswers) {
        try { userAnswers = JSON.parse(savedAnswers); } catch (e) { userAnswers = {}; }
    }

    const savedBookmarks = localStorage.getItem('quiz_bookmarks');
    if (savedBookmarks) {
        try { bookmarks = new Set(JSON.parse(savedBookmarks)); } catch (e) { bookmarks = new Set(); }
    }

    quizMode = localStorage.getItem('quiz_mode') || 'sequential';
    if (elements.modeSelect) elements.modeSelect.value = quizMode;

    selectedChapter = localStorage.getItem('quiz_selected_chapter') || 'all';
    if (elements.chapterSelect) elements.chapterSelect.value = selectedChapter;

    const savedStreak = localStorage.getItem('quiz_streak_data');
    if (savedStreak) {
        try {
            const streakData = JSON.parse(savedStreak);
            currentStreak = streakData.current || 0;
            bestStreak = streakData.best || 0;
        } catch (e) {
            currentStreak = 0; bestStreak = 0;
        }
    }

    applyModeAndFilter();
}

function applyModeAndFilter() {
    let filtered = [...originalQuestions];

    if (selectedChapter !== 'all') {
        const chapterNum = parseInt(selectedChapter, 10);
        filtered = filtered.filter(q => q.chapter === chapterNum);
    }

    if (searchQuery.trim() !== '') {
        const cleanQuery = searchQuery.toLowerCase();
        filtered = filtered.filter(q => {
            const textToSearch = (q.question_en + " " + q.question_vi + " " + q.answers_en.join(" ") + " " + q.answers_vi.join(" ")).toLowerCase();
            return textToSearch.includes(cleanQuery);
        });
    }

    if (quizMode === 'shuffle') {
        filtered = shuffleArray(filtered);
    } else if (quizMode === 'errors') {
        filtered = filtered.filter(q => userAnswers[q.id] && userAnswers[q.id].isCorrect === false);
    } else if (quizMode === 'bookmarks') {
        filtered = filtered.filter(q => bookmarks.has(q.id));
    }

    activeQuestions = filtered;
    
    if (currentIndex >= activeQuestions.length) {
        currentIndex = Math.max(0, activeQuestions.length - 1);
    } else if (currentIndex < 0) {
        currentIndex = 0;
    }

    updateStats();
    renderSidebarGrid();
    renderQuestion();
}

function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

// Global variable to keep track of current selection for multi-select
let currentSelection = new Set();
let lastRenderedQuestionId = null;

function renderQuestion() {
    if (activeQuestions.length === 0) {
        showEmptyStateForActiveMode();
        return;
    }

    elements.quizCard.style.display = 'flex';
    const currentQ = activeQuestions[currentIndex];
    
    elements.quizCard.classList.remove('fade-in');
    void elements.quizCard.offsetWidth;
    elements.quizCard.classList.add('fade-in');

    const progressPercent = ((currentIndex + 1) / activeQuestions.length) * 100;
    elements.progressFill.style.width = `${progressPercent}%`;

    const qTextLabel = currentLang === 'en' ? 'Question' : 'Câu hỏi';
    elements.qBadge.textContent = `${qTextLabel} ${currentIndex + 1} / ${activeQuestions.length} (ID: ${currentQ.id})`;
    
    if (bookmarks.has(currentQ.id)) {
        elements.bookmarkBtn.classList.add('active');
        elements.bookmarkBtn.textContent = '★';
    } else {
        elements.bookmarkBtn.classList.remove('active');
        elements.bookmarkBtn.textContent = '☆';
    }

    elements.qText.textContent = currentLang === 'en' ? currentQ.question_en : currentQ.question_vi;

    elements.optionsList.innerHTML = '';
    const answerState = userAnswers[currentQ.id];
    
    // For a new question, reset current selection state
    if (lastRenderedQuestionId !== currentQ.id) {
        currentSelection.clear();
        lastRenderedQuestionId = currentQ.id;
    }

    const answersArray = currentLang === 'en' ? currentQ.answers_en : currentQ.answers_vi;
    let displayedAnswers = [...answersArray];
    let originalIndexes = Array.from(answersArray.keys());

    if (answerState && answerState.shuffledMap) {
        originalIndexes = answerState.shuffledMap;
        displayedAnswers = originalIndexes.map(idx => answersArray[idx]);
    } else if (quizMode === 'shuffle') {
        const zip = answersArray.map((ans, idx) => ({ ans, idx }));
        const shuffledZip = shuffleArray(zip);
        displayedAnswers = shuffledZip.map(item => item.ans);
        originalIndexes = shuffledZip.map(item => item.idx);
    }
    
    const isMulti = currentQ.correct_index.length > 1;

    displayedAnswers.forEach((ans, displayIdx) => {
        const origIdx = originalIndexes[displayIdx];
        
        const optionBtn = document.createElement('button');
        optionBtn.className = 'option-btn';
        if (isMulti && !answerState && currentSelection.has(origIdx)) {
            optionBtn.classList.add('selected'); // custom style for pending multi-select
        }
        
        const marker = document.createElement('span');
        marker.className = 'option-marker';
        marker.textContent = isMulti ? '☐' : String.fromCharCode(65 + displayIdx);
        if (isMulti && !answerState && currentSelection.has(origIdx)) {
            marker.textContent = '☑';
        }
        
        const textSpan = document.createElement('span');
        textSpan.textContent = ans;

        optionBtn.appendChild(marker);
        optionBtn.appendChild(textSpan);

        if (answerState) {
            optionBtn.disabled = true;
            const isSelected = answerState.selectedIndexes.includes(origIdx);
            const isCorrectOption = currentQ.correct_index.includes(origIdx);
            
            if (isMulti) {
                marker.textContent = isSelected ? '☑' : '☐';
            }
            
            if (isSelected) {
                if (isCorrectOption) {
                    optionBtn.classList.add('selected-correct');
                } else {
                    optionBtn.classList.add('selected-incorrect');
                }
            } else if (isCorrectOption) {
                optionBtn.classList.add('correct-reveal');
            }
        } else {
            optionBtn.onclick = () => handleOptionClick(currentQ, origIdx, originalIndexes, isMulti);
        }

        elements.optionsList.appendChild(optionBtn);
    });

    // Removed the manual submit button block for multi-select.
    // The system will auto-submit when the required number of options is selected.

    if (answerState) {
        elements.feedbackBox.style.display = 'block';
        let feedbackHTML = '';
        
        const explainText = currentLang === 'en' ? currentQ.explanation_en : currentQ.explanation_vi;
        const formattedExplain = explainText.replace(/\n/g, '<br>');
        const resultCorrect = currentLang === 'en' ? 'Correct!' : 'Chính xác!';
        const resultIncorrect = currentLang === 'en' ? 'Incorrect!' : 'Chưa đúng!';
        const explanationLabel = currentLang === 'en' ? 'Explanation:' : 'Giải thích:';
        
        if (answerState.isCorrect) {
            elements.feedbackBox.className = 'feedback-box correct';
            feedbackHTML = `<strong>${resultCorrect}</strong><br><br><strong>${explanationLabel}</strong><br>${formattedExplain}`;
        } else {
            elements.feedbackBox.className = 'feedback-box incorrect';
            feedbackHTML = `<strong>${resultIncorrect}</strong><br><br><strong>${explanationLabel}</strong><br>${formattedExplain}`;
        }

        const redoText = currentLang === 'en' ? '🔄 Redo' : '🔄 Làm lại';
        feedbackHTML += `<div style="margin-top: 12px; display: flex; justify-content: flex-end;">
            <button id="redo-q-btn" class="btn-glass" style="padding: 6px 12px; font-size: 12px; font-weight: 700; border-radius: 6px; background: rgba(255, 255, 255, 0.05); color: var(--text-primary); cursor: pointer;">
                ${redoText}
            </button>
        </div>`;
        elements.feedbackBox.innerHTML = feedbackHTML;

        const redoBtn = document.getElementById('redo-q-btn');
        if (redoBtn) {
            redoBtn.onclick = () => {
                delete userAnswers[currentQ.id];
                localStorage.setItem('quiz_user_answers', JSON.stringify(userAnswers));
                currentStreak = 0;
                localStorage.setItem('quiz_streak_data', JSON.stringify({ current: currentStreak, best: bestStreak }));
                updateStats();
                renderQuestion();
                renderSidebarGrid();
            };
        }
    } else {
        elements.feedbackBox.style.display = 'none';
    }

    elements.prevBtn.disabled = currentIndex === 0;
    elements.nextBtn.disabled = currentIndex === activeQuestions.length - 1;
}

function handleOptionClick(question, selectedIdx, shuffledIndexes, isMulti) {
    if (!isMulti) {
        // Single select, submit immediately
        const isCorrect = question.correct_index.includes(selectedIdx);
        saveAnswer(question, [selectedIdx], isCorrect, shuffledIndexes);
    } else {
        // Multi select, toggle selection
        if (currentSelection.has(selectedIdx)) {
            currentSelection.delete(selectedIdx);
            renderQuestion(); // Re-render to show checkbox state
        } else {
            currentSelection.add(selectedIdx);
            // Auto submit when reaching the required number of answers
            if (currentSelection.size === question.correct_index.length) {
                submitMultiAnswer(question, shuffledIndexes);
            } else {
                renderQuestion(); // Re-render to show checkbox state
            }
        }
    }
}

function submitMultiAnswer(question, shuffledIndexes) {
    if (currentSelection.size === 0) return;
    
    const selectedArr = Array.from(currentSelection);
    const requiredArr = question.correct_index;
    
    const isCorrect = selectedArr.length === requiredArr.length && 
                      selectedArr.every(val => requiredArr.includes(val));
                      
    saveAnswer(question, selectedArr, isCorrect, shuffledIndexes);
}

function saveAnswer(question, selectedIndexes, isCorrect, shuffledIndexes) {
    userAnswers[question.id] = {
        selectedIndexes: selectedIndexes,
        isCorrect: isCorrect,
        shuffledMap: shuffledIndexes
    };

    if (isCorrect) {
        currentStreak++;
        if (currentStreak > bestStreak) bestStreak = currentStreak;
    } else {
        currentStreak = 0;
    }

    localStorage.setItem('quiz_user_answers', JSON.stringify(userAnswers));
    localStorage.setItem('quiz_streak_data', JSON.stringify({ current: currentStreak, best: bestStreak }));

    updateStats();
    renderQuestion();
    renderSidebarGrid();
}

function toggleBookmark() {
    if (activeQuestions.length === 0) return;
    const currentQ = activeQuestions[currentIndex];
    
    if (bookmarks.has(currentQ.id)) {
        bookmarks.delete(currentQ.id);
    } else {
        bookmarks.add(currentQ.id);
    }

    localStorage.setItem('quiz_bookmarks', JSON.stringify(Array.from(bookmarks)));
    
    if (quizMode === 'bookmarks') {
        const prevId = currentQ.id;
        applyModeAndFilter();
        const newIdx = activeQuestions.findIndex(q => q.id === prevId);
        if (newIdx !== -1) currentIndex = newIdx;
    }

    renderQuestion();
    renderSidebarGrid();
}

function navigateQuestion(direction) {
    const newIdx = currentIndex + direction;
    if (newIdx >= 0 && newIdx < activeQuestions.length) {
        currentIndex = newIdx;
        renderQuestion();
        renderSidebarGrid();
    }
}

function updateStats() {
    const totalQuestions = activeQuestions.length;
    let attempted = 0;
    let correct = 0;
    let incorrect = 0;

    activeQuestions.forEach(q => {
        if (userAnswers[q.id]) {
            attempted++;
            if (userAnswers[q.id].isCorrect) correct++;
            else incorrect++;
        }
    });

    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;

    if (elements.statAttempted) elements.statAttempted.textContent = `${attempted} / ${totalQuestions}`;
    if (elements.statCorrect) elements.statCorrect.textContent = correct;
    if (elements.statIncorrect) elements.statIncorrect.textContent = incorrect;
    if (elements.statStreak) elements.statStreak.textContent = `${currentStreak} (Max: ${bestStreak})`;
    if (elements.statAccuracy) elements.statAccuracy.textContent = `${accuracy}%`;
}

function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    const savedTime = parseInt(localStorage.getItem('quiz_elapsed_time') || '0', 10);
    startTime = Date.now() - savedTime;

    timerInterval = setInterval(() => {
        const elapsedMs = Date.now() - startTime;
        localStorage.setItem('quiz_elapsed_time', elapsedMs.toString());
        
        const seconds = Math.floor((elapsedMs / 1000) % 60);
        const minutes = Math.floor((elapsedMs / (1000 * 60)) % 60);
        const hours = Math.floor((elapsedMs / (1000 * 60 * 60)));

        const format = (num) => String(num).padStart(2, '0');
        
        if (elements.statTime) {
            if (hours > 0) {
                elements.statTime.textContent = `${format(hours)}:${format(minutes)}:${format(seconds)}`;
            } else {
                elements.statTime.textContent = `${format(minutes)}:${format(seconds)}`;
            }
        }
    }, 1000);
}

function renderSidebarGrid() {
    elements.qGrid.innerHTML = '';
    const txt = currentLang === 'en' ? 'Questions' : 'Câu hỏi';
    elements.navHeader.textContent = `${txt} (${activeQuestions.length})`;

    activeQuestions.forEach((q, idx) => {
        const qBtn = document.createElement('button');
        qBtn.className = 'q-btn';
        qBtn.textContent = q.id;
        
        if (idx === currentIndex) qBtn.classList.add('active');
        
        const answer = userAnswers[q.id];
        if (answer) {
            if (answer.isCorrect) qBtn.classList.add('correct');
            else qBtn.classList.add('incorrect');
        }

        if (bookmarks.has(q.id)) {
            qBtn.classList.add('bookmarked');
        }

        qBtn.onclick = () => {
            currentIndex = idx;
            renderQuestion();
            renderSidebarGrid();
        };

        elements.qGrid.appendChild(qBtn);
    });
}

function showEmptyState(message) {
    elements.quizCard.style.display = 'none';
    elements.optionsList.innerHTML = '';
    elements.qText.textContent = '';
    
    const dragBox = document.createElement('div');
    dragBox.className = 'empty-state fade-in';

    const icon = document.createElement('div');
    icon.className = 'empty-icon';
    icon.textContent = '📥';

    const title = document.createElement('div');
    title.className = 'empty-title';
    title.textContent = 'No Data';

    const desc = document.createElement('div');
    desc.className = 'empty-desc';
    desc.textContent = message;

    dragBox.appendChild(icon);
    dragBox.appendChild(title);
    dragBox.appendChild(desc);

    elements.optionsList.appendChild(dragBox);
    elements.quizCard.style.display = 'flex';
}

function showEmptyStateForActiveMode() {
    elements.quizCard.style.display = 'flex';
    elements.progressFill.style.width = '0%';
    elements.qBadge.textContent = 'Empty';
    elements.qText.textContent = 'No questions found.';
    elements.optionsList.innerHTML = '';
}

function initEventListeners() {
    if (elements.chapterSelect) {
        elements.chapterSelect.onchange = (e) => {
            selectedChapter = e.target.value;
            localStorage.setItem('quiz_selected_chapter', selectedChapter);
            currentIndex = 0;
            applyModeAndFilter();
        };
    }

    if (elements.modeSelect) {
        elements.modeSelect.onchange = (e) => {
            quizMode = e.target.value;
            localStorage.setItem('quiz_mode', quizMode);
            currentIndex = 0;
            applyModeAndFilter();
        };
    }

    let searchTimeout;
    if (elements.searchInput) {
        elements.searchInput.oninput = (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                searchQuery = e.target.value;
                currentIndex = 0;
                applyModeAndFilter();
            }, 300);
        };
    }

    if (elements.prevBtn) elements.prevBtn.onclick = () => navigateQuestion(-1);
    if (elements.nextBtn) elements.nextBtn.onclick = () => navigateQuestion(1);
    if (elements.bookmarkBtn) elements.bookmarkBtn.onclick = () => toggleBookmark();
    if (elements.themeToggle) elements.themeToggle.onclick = () => toggleTheme();
    if (elements.langToggle) elements.langToggle.onclick = () => toggleLanguage();

    if (elements.resetBtn) {
        elements.resetBtn.onclick = () => {
            if (confirm("Reset all progress?")) {
                userAnswers = {};
                bookmarks = new Set();
                currentStreak = 0;
                bestStreak = 0;
                startTime = Date.now();
                
                localStorage.removeItem('quiz_user_answers');
                localStorage.removeItem('quiz_bookmarks');
                localStorage.removeItem('quiz_streak_data');
                localStorage.removeItem('quiz_elapsed_time');
                startTimer();
                applyModeAndFilter();
            }
        };
    }
}
