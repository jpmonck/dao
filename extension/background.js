/**
 * Background Service Worker
 * 
 * Handles API calls and message routing
 */

chrome.runtime.onInstalled.addListener(() => {
  console.log('[Shoulder Angel] Extension installed');
});

// Handle messages from content scripts
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'analyze_composition') {
    handleCompositionAnalysis(request.text, request.platform)
      .then(suggestions => sendResponse({ suggestions }))
      .catch(error => {
        console.error('[Shoulder Angel] Error:', error);
        sendResponse({ suggestions: [] });
      });
    return true; // Async response
  }

  if (request.type === 'analyze_incoming') {
    handleIncomingAnalysis(request.text, request.platform)
      .then(analysis => sendResponse({ analysis }))
      .catch(error => {
        console.error('[Shoulder Angel] Error:', error);
        sendResponse({ analysis: null });
      });
    return true;
  }
});

async function handleCompositionAnalysis(text, platform) {
  // Call your API endpoint
  try {
    const response = await fetch('http://localhost:3000/api/shoulder-angel/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, platform }),
    });

    const data = await response.json();
    return data.suggestions || [];
  } catch (error) {
    console.error('[Shoulder Angel] API error:', error);
    return [];
  }
}

async function handleIncomingAnalysis(text, platform) {
  try {
    const response = await fetch('http://localhost:3000/api/shoulder-angel/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, platform }),
    });

    const data = await response.json();
    return data.analysis || null;
  } catch (error) {
    console.error('[Shoulder Angel] API error:', error);
    return null;
  }
}

