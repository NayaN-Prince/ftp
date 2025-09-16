// Secure File Transfer Extension - Background Service Worker
// Handles extension lifecycle and background operations

chrome.runtime.onInstalled.addListener(() => {
    console.log('Secure File Transfer Extension installed.');
});

// This listener handles messages from the popup for file uploads and downloads.
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'uploadFile') {
        // Store the file data and name in chrome.storage.local
        // The data is already a base64 string from the popup script.
        chrome.storage.local.set({
            'fileData': request.data,
            'fileName': request.fileName
        }, () => {
            if (chrome.runtime.lastError) {
                sendResponse({ success: false, error: chrome.runtime.lastError.message });
            } else {
                sendResponse({ success: true });
            }
        });
        // Return true to indicate that the response will be sent asynchronously
        return true;
    } else if (request.action === 'downloadFile') {
        // Retrieve the base64-encoded data and file name from storage
        chrome.storage.local.get(['fileData', 'fileName'], (result) => {
            if (chrome.runtime.lastError) {
                sendResponse({ success: false, error: chrome.runtime.lastError.message });
            } else if (!result.fileData) {
                sendResponse({ success: false, error: 'No file found in storage.' });
            } else {
                sendResponse({ success: true, data: result.fileData, fileName: result.fileName });
            }
        });
        // Return true to indicate that the response will be sent asynchronously
        return true;
    }
});

console.log('Background service worker loaded successfully');