// Secure File Transfer Extension - Popup Script
// Implements AES-256 encryption, compression, and file management

class SecureFileTransfer {
    constructor() {
        this.checkPakoAvailability();
        this.initializeUI();
        this.loadFiles();
    }

    // Check pako availability and handle UI state
    checkPakoAvailability() {
        if (typeof pako === 'undefined') {
            const compressCheck = document.getElementById('compressCheck');
            if (compressCheck) {
                compressCheck.checked = false;
                compressCheck.disabled = true;
                const label = compressCheck.parentNode;
                label.style.opacity = '0.5';
                label.title = 'Compression library not available';
                this.showStatus('⚠️ Compression unavailable - files will be encrypted without compression', 'warning');
            }
        }
    }

    // Initialize UI event listeners
    initializeUI() {
        document.getElementById('selectFileBtn').addEventListener('click', () => {
            document.getElementById('fileInput').click();
        });

        document.getElementById('fileInput').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                this.displaySelectedFile(file);
                this.checkUploadReadiness();
            }
        });

        document.getElementById('uploadBtn').addEventListener('click', () => {
            this.uploadFile();
        });

        document.getElementById('refreshBtn').addEventListener('click', () => {
            this.loadFiles();
        });

        document.getElementById('uploadPassword').addEventListener('input', () => {
            this.checkUploadReadiness();
        });

        document.getElementById('filesList').addEventListener('click', (e) => {
            if (e.target.classList.contains('btn')) {
                const fileId = e.target.dataset.fileId;
                const action = e.target.dataset.action;
                
                if (fileId) {
                    if (action === 'download') {
                        this.downloadFile(fileId);
                    } else if (action === 'delete') {
                        this.deleteFile(fileId);
                    }
                }
            }
        });
    }

    checkUploadReadiness() {
        const fileSelected = document.getElementById('fileInput').files.length > 0;
        const passwordEntered = document.getElementById('uploadPassword').value.length > 0;
        document.getElementById('uploadBtn').disabled = !(fileSelected && passwordEntered);
    }

    displaySelectedFile(file) {
        const fileInfo = document.getElementById('selectedFile');
        const sizeInMB = (file.size / (1024 * 1024)).toFixed(2);
        fileInfo.innerHTML = `
            <strong>${file.name}</strong><br>
            Size: ${sizeInMB} MB<br>
            Type: ${file.type || 'Unknown'}
        `;
    }

    // Generate encryption key from password using PBKDF2
    async generateKey(password, salt) {
        const passwordBuffer = new TextEncoder().encode(password);
        const importedKey = await crypto.subtle.importKey(
            'raw',
            passwordBuffer,
            { name: 'PBKDF2' },
            false,
            ['deriveKey']
        );

        return crypto.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: salt,
                iterations: 100000,
                hash: 'SHA-256'
            },
            importedKey,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    }

    // Encrypt data using AES-256-GCM
    async encryptData(data, password) {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const key = await this.generateKey(password, salt);

        const encryptedData = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: iv },
            key,
            data
        );

        // Combine salt, iv, and encrypted data
        const combined = new Uint8Array(salt.length + iv.length + encryptedData.byteLength);
        combined.set(salt);
        combined.set(iv, salt.length);
        combined.set(new Uint8Array(encryptedData), salt.length + iv.length);

        return combined;
    }

    // Decrypt data using AES-256-GCM
    async decryptData(encryptedData, password) {
        const salt = encryptedData.slice(0, 16);
        const iv = encryptedData.slice(16, 28);
        const data = encryptedData.slice(28);

        const key = await this.generateKey(password, salt);

        try {
            const decryptedData = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: iv },
                key,
                data
            );
            return new Uint8Array(decryptedData);
        } catch (error) {
            throw new Error('Decryption failed - incorrect password or corrupted data');
        }
    }

    // Compress data using pako (gzip)
    compressData(data) {
        if (typeof pako === 'undefined') {
            throw new Error('Compression library not loaded');
        }
        return pako.gzip(data, { level: 6 });
    }

    // Decompress data using pako (gzip)
    decompressData(compressedData) {
        if (typeof pako === 'undefined') {
            throw new Error('Compression library not loaded');
        }
        try {
            return pako.ungzip(compressedData);
        } catch (error) {
            throw new Error('Decompression failed - corrupted data');
        }
    }

    // Upload and encrypt file
    async uploadFile() {
        const fileInput = document.getElementById('fileInput');
        const password = document.getElementById('uploadPassword').value;
        const shouldCompress = document.getElementById('compressCheck').checked;

        if (!fileInput.files[0] || !password) {
            this.showStatus('Please select a file and enter a password', 'error');
            return;
        }

        const file = fileInput.files[0];
        
        try {
            this.showProgress('uploadProgress', 0, 'Reading file...');

            const fileData = await this.readFileAsArrayBuffer(file);
            this.showProgress('uploadProgress', 25, 'File read successfully');

            let processedData = new Uint8Array(fileData);
            let isCompressed = false;

            if (shouldCompress && typeof pako !== 'undefined') {
                this.showProgress('uploadProgress', 40, 'Compressing file...');
                processedData = this.compressData(processedData);
                isCompressed = true;
                this.showProgress('uploadProgress', 60, 'File compressed');
            }

            this.showProgress('uploadProgress', 70, 'Encrypting file...');
            const encryptedData = await this.encryptData(processedData, password);
            this.showProgress('uploadProgress', 90, 'File encrypted');

            // --- CORRECTED CODE BLOCK ---
            // Convert Uint8Array to Base64 string for storage
            const chunkSize = 65536; // Use a reasonable chunk size
            let base64Data = '';
            for (let i = 0; i < encryptedData.length; i += chunkSize) {
                const chunk = encryptedData.subarray(i, i + chunkSize);
                base64Data += String.fromCharCode.apply(null, chunk);
            }
            base64Data = btoa(base64Data);
            // --- END CORRECTED CODE BLOCK ---
            
            const fileRecord = {
                id: this.generateId(),
                name: file.name,
                originalSize: file.size,
                encryptedSize: encryptedData.byteLength,
                type: file.type,
                isCompressed: isCompressed,
                uploadDate: new Date().toISOString(),
                data: base64Data
            };

            await this.saveFileToStorage(fileRecord);
            this.showProgress('uploadProgress', 100, 'Upload complete!');

            fileInput.value = '';
            document.getElementById('uploadPassword').value = '';
            document.getElementById('selectedFile').innerHTML = '';
            document.getElementById('uploadBtn').disabled = true;

            this.showStatus('File uploaded and encrypted successfully!', 'success');
            this.loadFiles();

            setTimeout(() => {
                document.getElementById('uploadProgress').innerHTML = '';
            }, 2000);

        } catch (error) {
            this.showStatus('Upload failed: ' + error.message, 'error');
            document.getElementById('uploadProgress').innerHTML = '';
        }
    }

    // Download and decrypt file
    async downloadFile(fileId) {
        const password = document.getElementById('downloadPassword').value;

        if (!password) {
            this.showStatus('Please enter the decryption password', 'error');
            return;
        }

        try {
            this.showProgress('downloadProgress', 0, 'Loading file...');

            const fileRecord = await this.getFileFromStorage(fileId);
            if (!fileRecord) {
                throw new Error('File not found');
            }
            
            // Decode Base64 string back to Uint8Array for decryption
            const binaryString = atob(fileRecord.data);
            const encryptedData = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                encryptedData[i] = binaryString.charCodeAt(i);
            }

            this.showProgress('downloadProgress', 20, 'Decrypting file...');

            // The original code is correct, but this is the point where the error occurs.
            // Wrapping this in a separate try/catch block can provide a more specific error message.
            let decryptedData;
            try {
                decryptedData = await this.decryptData(encryptedData, password);
            } catch (decryptionError) {
                // Catch the decryption-specific error and re-throw with a custom message
                throw new Error('Decryption failed. Please check your password.');
            }
            
            this.showProgress('downloadProgress', 60, 'File decrypted');

            let finalData = decryptedData;

            if (fileRecord.isCompressed) {
                this.showProgress('downloadProgress', 80, 'Decompressing file...');
                
                // This is where your current code fails if the data is corrupted.
                // The `decompressData` function will throw an error, which the main
                // try/catch block will handle.
                finalData = this.decompressData(decryptedData);
                this.showProgress('downloadProgress', 90, 'File decompressed');
            }

            this.showProgress('downloadProgress', 95, 'Preparing download...');
            this.downloadBlob(new Blob([finalData]), fileRecord.name);
            this.showProgress('downloadProgress', 100, 'Download complete!');

            this.showStatus('File downloaded and decrypted successfully!', 'success');
            document.getElementById('downloadPassword').value = '';

            setTimeout(() => {
                document.getElementById('downloadProgress').innerHTML = '';
            }, 2000);

        } catch (error) {
            // This will catch both decryption and decompression errors
            this.showStatus('Download failed: ' + error.message, 'error');
            document.getElementById('downloadProgress').innerHTML = '';
        }
    }

    // ... (rest of the helper functions remain the same)
    
    // Delete file from storage
    async deleteFile(fileId) {
        if (confirm('Are you sure you want to delete this file? This action cannot be undone.')) {
            try {
                await this.removeFileFromStorage(fileId);
                this.showStatus('File deleted successfully', 'success');
                this.loadFiles();
            } catch (error) {
                this.showStatus('Failed to delete file: ' + error.message, 'error');
            }
        }
    }

    // Helper: Read file as ArrayBuffer
    readFileAsArrayBuffer(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsArrayBuffer(file);
        });
    }

    // Helper: Download blob as file
    downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // Helper: Generate unique ID
    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }

    // Helper: Format file size
    formatFileSize(bytes) {
        const units = ['B', 'KB', 'MB', 'GB'];
        let size = bytes;
        let unitIndex = 0;

        while (size >= 1024 && unitIndex < units.length - 1) {
            size /= 1024;
            unitIndex++;
        }

        return `${size.toFixed(1)} ${units[unitIndex]}`;
    }

    // Helper: Show progress bar
    showProgress(containerId, percent, text) {
        const container = document.getElementById(containerId);
        container.innerHTML = `
            <div class="progress-bar">
                <div class="progress-fill" style="width: ${percent}%"></div>
            </div>
            <div class="progress-text">${text}</div>
        `;
    }

    // Helper: Show status message
    showStatus(message, type) {
        const status = document.getElementById('status');
        status.textContent = message;
        status.className = `status ${type} show`;
        
        setTimeout(() => {
            status.classList.remove('show');
        }, 4000);
    }
    
    // IndexedDB operations
    async openDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('SecureFileDB', 1);
            
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
            
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains('files')) {
                    const store = db.createObjectStore('files', { keyPath: 'id' });
                    store.createIndex('name', 'name', { unique: false });
                    store.createIndex('uploadDate', 'uploadDate', { unique: false });
                }
            };
        });
    }

    async saveFileToStorage(fileRecord) {
        const db = await this.openDB();
        const transaction = db.transaction(['files'], 'readwrite');
        const store = transaction.objectStore('files');
        
        return new Promise((resolve, reject) => {
            const request = store.add(fileRecord);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    async getFileFromStorage(fileId) {
        const db = await this.openDB();
        const transaction = db.transaction(['files'], 'readonly');
        const store = transaction.objectStore('files');
        
        return new Promise((resolve, reject) => {
            const request = store.get(fileId);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async getAllFilesFromStorage() {
        const db = await this.openDB();
        const transaction = db.transaction(['files'], 'readonly');
        const store = transaction.objectStore('files');
        
        return new Promise((resolve, reject) => {
            const request = store.getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async removeFileFromStorage(fileId) {
        const db = await this.openDB();
        const transaction = db.transaction(['files'], 'readwrite');
        const store = transaction.objectStore('files');
        
        return new Promise((resolve, reject) => {
            const request = store.delete(fileId);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    // Load and display all stored files
    async loadFiles() {
        try {
            const files = await this.getAllFilesFromStorage();
            const filesList = document.getElementById('filesList');
            
            if (files.length === 0) {
                filesList.innerHTML = '<p style="text-align: center; color: #718096; font-style: italic;">No files uploaded yet</p>';
                return;
            }

            files.sort((a, b) => new Date(b.uploadDate) - new Date(a.uploadDate));

            filesList.innerHTML = files.map(file => `
                <div class="file-item">
                    <div class="file-details">
                        <div class="file-name">${file.name}</div>
                        <div class="file-meta">
                            ${this.formatFileSize(file.originalSize)} → ${this.formatFileSize(file.encryptedSize)}
                            ${file.isCompressed ? '📦' : ''} 🔒
                            <br>
                            ${new Date(file.uploadDate).toLocaleDateString()} ${new Date(file.uploadDate).toLocaleTimeString()}
                        </div>
                    </div>
                    <div class="file-actions">
                        <button class="btn download" data-file-id="${file.id}" data-action="download">
                            📥 Download
                        </button>
                        <button class="btn danger" data-file-id="${file.id}" data-action="delete">
                            🗑️ Delete
                        </button>
                    </div>
                </div>
            `).join('');

        } catch (error) {
            this.showStatus('Failed to load files: ' + error.message, 'error');
        }
    }
}

// Initialize the file transfer system when popup loads
const fileTransfer = new SecureFileTransfer();