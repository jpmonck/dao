/**
 * Content Script - Runs on social media pages
 * 
 * Detects Chinese text and provides real-time assistance
 */

(function() {
  'use strict';

  // Detect platform
  const platform = detectPlatform();
  
  // Initialize shoulder angel
  initializeShoulderAngel(platform);

  function detectPlatform() {
    const hostname = window.location.hostname;
    if (hostname.includes('wechat.com')) return 'wechat';
    if (hostname.includes('weibo.com')) return 'weibo';
    if (hostname.includes('douyin.com')) return 'douyin';
    if (hostname.includes('xiaohongshu.com')) return 'xiaohongshu';
    return 'general';
  }

  function initializeShoulderAngel(platform) {
    console.log('[Shoulder Angel] Initializing for platform:', platform);

    // Inject overlay styles
    injectStyles();

    // Monitor text inputs
    monitorTextInputs(platform);

    // Monitor incoming messages
    monitorIncomingMessages(platform);

    // Add composition assistant
    addCompositionAssistant(platform);
  }

  function injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .shoulder-angel-overlay {
        position: fixed;
        top: 10px;
        right: 10px;
        background: white;
        border: 2px solid #3b82f6;
        border-radius: 8px;
        padding: 12px;
        box-shadow: 0 4px 6px rgba(0,0,0,0.1);
        z-index: 10000;
        max-width: 300px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      }
      .shoulder-angel-suggestion {
        background: #eff6ff;
        border-left: 3px solid #3b82f6;
        padding: 8px;
        margin: 4px 0;
        border-radius: 4px;
        font-size: 14px;
      }
      .shoulder-angel-highlight {
        background: #fef3c7;
        padding: 2px 4px;
        border-radius: 2px;
        cursor: help;
      }
    `;
    document.head.appendChild(style);
  }

  function monitorTextInputs(platform) {
    // Watch for text inputs
    const observer = new MutationObserver(() => {
      const inputs = document.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]');
      inputs.forEach(input => {
        if (!input.dataset.shoulderAngelAttached) {
          attachCompositionAssistant(input, platform);
          input.dataset.shoulderAngelAttached = 'true';
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    // Also check immediately
    document.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]').forEach(input => {
      attachCompositionAssistant(input, platform);
      input.dataset.shoulderAngelAttached = 'true';
    });
  }

  function attachCompositionAssistant(element, platform) {
    let debounceTimer;
    
    element.addEventListener('input', (e) => {
      clearTimeout(debounceTimer);
      
      debounceTimer = setTimeout(() => {
        const text = element.value || element.textContent;
        if (containsChinese(text)) {
          requestCompositionSuggestions(text, platform, element);
        }
      }, 500); // Debounce 500ms
    });
  }

  function containsChinese(text) {
    return /[\u4e00-\u9fa5]/.test(text);
  }

  function requestCompositionSuggestions(text, platform, element) {
    // Send message to background script
    chrome.runtime.sendMessage({
      type: 'analyze_composition',
      text: text,
      platform: platform
    }, (response) => {
      if (response && response.suggestions) {
        showSuggestions(response.suggestions, element);
      }
    });
  }

  function showSuggestions(suggestions, element) {
    // Remove existing overlay
    const existing = document.getElementById('shoulder-angel-suggestions');
    if (existing) existing.remove();

    // Create overlay
    const overlay = document.createElement('div');
    overlay.id = 'shoulder-angel-suggestions';
    overlay.className = 'shoulder-angel-overlay';
    overlay.innerHTML = '<strong>💡 建议：</strong>';

    suggestions.forEach(suggestion => {
      const div = document.createElement('div');
      div.className = 'shoulder-angel-suggestion';
      div.textContent = suggestion.improved || suggestion;
      overlay.appendChild(div);
    });

    // Position near input
    const rect = element.getBoundingClientRect();
    overlay.style.top = `${rect.bottom + 10}px`;
    overlay.style.left = `${rect.left}px`;

    document.body.appendChild(overlay);

    // Auto-hide after 10 seconds
    setTimeout(() => overlay.remove(), 10000);
  }

  function monitorIncomingMessages(platform) {
    // Platform-specific message monitoring
    if (platform === 'wechat') {
      monitorWeChatMessages();
    } else if (platform === 'weibo') {
      monitorWeiboMessages();
    }
  }

  function monitorWeChatMessages() {
    // Watch for new messages in WeChat web
    const observer = new MutationObserver(() => {
      const messages = document.querySelectorAll('[class*="message"], [class*="chat"]');
      messages.forEach(msg => {
        if (!msg.dataset.shoulderAngelAnalyzed && containsChinese(msg.textContent)) {
          analyzeIncomingMessage(msg.textContent, 'wechat');
          msg.dataset.shoulderAngelAnalyzed = 'true';
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  function monitorWeiboMessages() {
    // Similar for Weibo
    const observer = new MutationObserver(() => {
      const posts = document.querySelectorAll('[class*="post"], [class*="weibo"]');
      posts.forEach(post => {
        if (!post.dataset.shoulderAngelAnalyzed && containsChinese(post.textContent)) {
          analyzeIncomingMessage(post.textContent, 'weibo');
          post.dataset.shoulderAngelAnalyzed = 'true';
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  function analyzeIncomingMessage(text, platform) {
    chrome.runtime.sendMessage({
      type: 'analyze_incoming',
      text: text,
      platform: platform
    }, (response) => {
      if (response && response.analysis) {
        highlightCulturalContext(text, response.analysis);
      }
    });
  }

  function highlightCulturalContext(text, analysis) {
    // Highlight slang terms and cultural subtext
    // Implementation depends on specific needs
  }

  function addCompositionAssistant(platform) {
    // Add floating assistant button
    const button = document.createElement('button');
    button.textContent = '道';
    button.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 50px;
      height: 50px;
      border-radius: 50%;
      background: #3b82f6;
      color: white;
      border: none;
      cursor: pointer;
      z-index: 10000;
      box-shadow: 0 4px 6px rgba(0,0,0,0.2);
    `;
    
    button.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'open_popup' });
    });

    document.body.appendChild(button);
  }
})();

