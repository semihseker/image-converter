/**
 * Fotoğraf Dönüştürücü — Image Format Converter
 * Supports: JPEG, PNG, WebP, AVIF, BMP, GIF, ICO, HEIC/HEIF
 */

(function () {
    'use strict';

    // ===== State =====
    const state = {
        files: [],           // { id, file, name, size, type, thumbUrl, width, height }
        results: [],         // { id, name, blob, url, originalSize, newSize, thumbUrl }
        outputFormat: 'image/webp',
        outputExt: 'webp',
        quality: 0.85,
        resize: false,
        resizeWidth: null,
        resizeHeight: null,
        keepAspect: true,
        converting: false,
    };

    // ===== DOM Refs =====
    const $dropZone = document.getElementById('dropZone');
    const $fileInput = document.getElementById('fileInput');
    const $settingsPanel = document.getElementById('settingsPanel');
    const $fileCount = document.getElementById('fileCount');
    const $formatSelector = document.getElementById('formatSelector');
    const $qualityGroup = document.getElementById('qualityGroup');
    const $qualitySlider = document.getElementById('qualitySlider');
    const $qualityValue = document.getElementById('qualityValue');
    const $resizeCheck = document.getElementById('resizeCheck');
    const $resizeControls = document.getElementById('resizeControls');
    const $resizeWidth = document.getElementById('resizeWidth');
    const $resizeHeight = document.getElementById('resizeHeight');
    const $resizeLinkBtn = document.getElementById('resizeLinkBtn');
    const $clearBtn = document.getElementById('clearBtn');
    const $convertBtn = document.getElementById('convertBtn');
    const $fileList = document.getElementById('fileList');
    const $resultsPanel = document.getElementById('resultsPanel');
    const $resultsList = document.getElementById('resultsList');
    const $downloadAllBtn = document.getElementById('downloadAllBtn');
    const $toastContainer = document.getElementById('toastContainer');

    // ===== Utility =====
    let idCounter = 0;
    const uid = () => ++idCounter;

    function formatBytes(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    function getExtension(filename) {
        return filename.split('.').pop().toLowerCase();
    }

    function removeExtension(filename) {
        const parts = filename.split('.');
        if (parts.length > 1) parts.pop();
        return parts.join('.');
    }

    function showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        const icon = type === 'success'
            ? '<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="8" stroke="#34d399" stroke-width="1.5"/><path d="M6 9L8 11L12 7" stroke="#34d399" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
            : '<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="8" stroke="#f87171" stroke-width="1.5"/><path d="M6 6L12 12M12 6L6 12" stroke="#f87171" stroke-width="1.5" stroke-linecap="round"/></svg>';
        toast.innerHTML = `${icon}<span>${message}</span>`;
        $toastContainer.appendChild(toast);
        setTimeout(() => {
            toast.classList.add('removing');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    // ===== HEIC Detection =====
    function isHeicFile(file) {
        const ext = getExtension(file.name);
        return ext === 'heic' || ext === 'heif';
    }

    // ===== Load Image =====
    async function loadImageAsCanvas(file) {
        // HEIC/HEIF handling
        if (isHeicFile(file)) {
            if (typeof heic2any === 'undefined') {
                throw new Error('HEIC desteği yüklenemedi');
            }
            const blob = await heic2any({ blob: file, toType: 'image/png', quality: 1 });
            const resultBlob = Array.isArray(blob) ? blob[0] : blob;
            return loadBlobToCanvas(resultBlob);
        }
        return loadBlobToCanvas(file);
    }

    function loadBlobToCanvas(blob) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                URL.revokeObjectURL(url);
                resolve({ canvas, width: img.naturalWidth, height: img.naturalHeight });
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('Görsel yüklenemedi'));
            };
            img.src = url;
        });
    }

    function createThumbUrl(file) {
        if (isHeicFile(file)) {
            // Will generate after HEIC decode
            return null;
        }
        return URL.createObjectURL(file);
    }

    // ===== File Handling =====
    async function addFiles(fileList) {
        const imageTypes = [
            'image/jpeg', 'image/png', 'image/webp', 'image/gif',
            'image/bmp', 'image/tiff', 'image/avif', 'image/x-icon',
            'image/vnd.microsoft.icon', 'image/heic', 'image/heif'
        ];
        const imageExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff', 'tif', 'avif', 'ico', 'heic', 'heif'];

        let added = 0;
        for (const file of fileList) {
            const ext = getExtension(file.name);
            if (imageTypes.includes(file.type) || imageExts.includes(ext)) {
                const entry = {
                    id: uid(),
                    file,
                    name: file.name,
                    size: file.size,
                    type: file.type || `image/${ext}`,
                    thumbUrl: createThumbUrl(file),
                    width: null,
                    height: null,
                };
                state.files.push(entry);
                added++;
            }
        }

        if (added > 0) {
            updateUI();
            showToast(`${added} dosya eklendi`);
        } else {
            showToast('Desteklenen formatta dosya bulunamadı', 'error');
        }
    }

    function removeFile(id) {
        const idx = state.files.findIndex(f => f.id === id);
        if (idx !== -1) {
            if (state.files[idx].thumbUrl) URL.revokeObjectURL(state.files[idx].thumbUrl);
            state.files.splice(idx, 1);
            updateUI();
        }
    }

    function clearAll() {
        state.files.forEach(f => { if (f.thumbUrl) URL.revokeObjectURL(f.thumbUrl); });
        state.files = [];
        state.results.forEach(r => { if (r.url) URL.revokeObjectURL(r.url); });
        state.results = [];
        updateUI();
    }

    // ===== Conversion =====
    async function convertAll() {
        if (state.files.length === 0 || state.converting) return;

        state.converting = true;
        state.results.forEach(r => { if (r.url) URL.revokeObjectURL(r.url); });
        state.results = [];
        $resultsPanel.classList.remove('visible');
        $convertBtn.disabled = true;
        $convertBtn.innerHTML = '<div class="spinner" style="width:18px;height:18px;border-width:2px;"></div> Dönüştürülüyor...';

        const fileItems = $fileList.querySelectorAll('.file-item');
        let successCount = 0;

        for (let i = 0; i < state.files.length; i++) {
            const entry = state.files[i];
            const item = fileItems[i];
            if (!item) continue;

            // Show spinner
            const statusEl = item.querySelector('.file-status');
            statusEl.innerHTML = '<div class="spinner"></div>';

            try {
                const { canvas, width, height } = await loadImageAsCanvas(entry.file);
                entry.width = width;
                entry.height = height;

                // Apply resize if needed
                let outputCanvas = canvas;
                if (state.resize && (state.resizeWidth || state.resizeHeight)) {
                    outputCanvas = resizeCanvas(canvas, width, height);
                }

                // Convert
                const blob = await canvasToBlob(outputCanvas, state.outputFormat, state.quality);
                const newName = removeExtension(entry.name) + '.' + state.outputExt;
                const url = URL.createObjectURL(blob);

                // Generate thumb
                const thumbCanvas = document.createElement('canvas');
                const thumbSize = 88;
                const scale = Math.min(thumbSize / outputCanvas.width, thumbSize / outputCanvas.height);
                thumbCanvas.width = outputCanvas.width * scale;
                thumbCanvas.height = outputCanvas.height * scale;
                const tctx = thumbCanvas.getContext('2d');
                tctx.drawImage(outputCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

                state.results.push({
                    id: entry.id,
                    name: newName,
                    blob,
                    url,
                    originalSize: entry.size,
                    newSize: blob.size,
                    thumbUrl: thumbCanvas.toDataURL('image/jpeg', 0.7),
                    width: outputCanvas.width,
                    height: outputCanvas.height,
                });

                statusEl.innerHTML = '<div class="status-icon success"><svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 8L7 11L12 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
                successCount++;
            } catch (err) {
                console.error('Conversion error:', err);
                statusEl.innerHTML = '<div class="status-icon error"><svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 4L12 12M12 4L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>';
            }
        }

        state.converting = false;
        $convertBtn.disabled = false;
        $convertBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 9H15M11 5L15 9L11 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg> Dönüştür';

        if (successCount > 0) {
            showResults();
            showToast(`${successCount} dosya başarıyla dönüştürüldü`);
        } else {
            showToast('Dönüştürme başarısız oldu', 'error');
        }
    }

    function resizeCanvas(canvas, origW, origH) {
        let newW = state.resizeWidth;
        let newH = state.resizeHeight;

        if (newW && !newH) {
            newH = Math.round(origH * (newW / origW));
        } else if (!newW && newH) {
            newW = Math.round(origW * (newH / origH));
        } else if (!newW && !newH) {
            return canvas;
        }

        const out = document.createElement('canvas');
        out.width = newW;
        out.height = newH;
        const ctx = out.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, 0, 0, newW, newH);
        return out;
    }

    function canvasToBlob(canvas, mimeType, quality) {
        return new Promise((resolve, reject) => {
            // Formats that support quality parameter
            const qualityFormats = ['image/jpeg', 'image/webp', 'image/avif'];

            // For ICO format, convert to PNG at small size
            if (mimeType === 'image/x-icon') {
                // ICO: resize to 256x256 max and output as PNG (browsers can't export true ICO)
                const maxSize = 256;
                let w = canvas.width, h = canvas.height;
                if (w > maxSize || h > maxSize) {
                    const scale = Math.min(maxSize / w, maxSize / h);
                    w = Math.round(w * scale);
                    h = Math.round(h * scale);
                }
                const icoCanvas = document.createElement('canvas');
                icoCanvas.width = w;
                icoCanvas.height = h;
                const ctx = icoCanvas.getContext('2d');
                ctx.drawImage(canvas, 0, 0, w, h);
                icoCanvas.toBlob(blob => {
                    if (blob) resolve(blob);
                    else reject(new Error('ICO dönüşümü başarısız'));
                }, 'image/png');
                return;
            }

            const args = [blob => {
                if (blob) resolve(blob);
                else reject(new Error('Dönüşüm başarısız'));
            }, mimeType];

            if (qualityFormats.includes(mimeType)) {
                args.push(quality);
            }

            canvas.toBlob(...args);
        });
    }

    // ===== Downloads =====
    function downloadFile(url, name) {
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    }

    function downloadAll() {
        if (state.results.length === 0) return;

        if (state.results.length === 1) {
            downloadFile(state.results[0].url, state.results[0].name);
            return;
        }

        // Download individually with slight delay
        state.results.forEach((r, i) => {
            setTimeout(() => downloadFile(r.url, r.name), i * 200);
        });
        showToast(`${state.results.length} dosya indiriliyor...`);
    }

    // ===== UI Updates =====
    function updateUI() {
        // Settings panel visibility
        const hasFiles = state.files.length > 0;
        $settingsPanel.classList.toggle('visible', hasFiles);
        $fileCount.textContent = `${state.files.length} dosya seçili`;

        // Render file list
        renderFileList();
    }

    function renderFileList() {
        $fileList.innerHTML = '';
        state.files.forEach((entry, idx) => {
            const item = document.createElement('div');
            item.className = 'file-item';
            item.style.animationDelay = `${idx * 0.05}s`;

            const ext = getExtension(entry.name).toUpperCase();
            const thumbHtml = entry.thumbUrl
                ? `<img src="${entry.thumbUrl}" alt="${entry.name}">`
                : `<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:0.6rem;color:var(--text-muted)">${ext}</div>`;

            item.innerHTML = `
                <div class="file-thumb">${thumbHtml}</div>
                <div class="file-info">
                    <div class="file-name">${entry.name}</div>
                    <div class="file-meta">
                        <span>${formatBytes(entry.size)}</span>
                        <span>${ext}</span>
                    </div>
                </div>
                <div class="file-status"></div>
                <button class="file-remove" data-id="${entry.id}" title="Kaldır">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                    </svg>
                </button>
            `;

            $fileList.appendChild(item);
        });

        // Attach remove handlers
        $fileList.querySelectorAll('.file-remove').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = parseInt(btn.dataset.id);
                removeFile(id);
            });
        });
    }

    function showResults() {
        $resultsPanel.classList.add('visible');
        $resultsList.innerHTML = '';

        state.results.forEach(r => {
            const item = document.createElement('div');
            item.className = 'result-item';

            const sizeDiff = r.newSize - r.originalSize;
            const pct = r.originalSize > 0 ? Math.round((sizeDiff / r.originalSize) * 100) : 0;
            let savingsHtml = '';
            if (pct < 0) {
                savingsHtml = `<span class="result-savings">${Math.abs(pct)}% daha küçük</span>`;
            } else if (pct > 0) {
                savingsHtml = `<span class="result-increase">+${pct}% daha büyük</span>`;
            }

            item.innerHTML = `
                <div class="result-thumb"><img src="${r.thumbUrl}" alt="${r.name}"></div>
                <div class="result-info">
                    <div class="result-name">${r.name}</div>
                    <div class="result-meta">
                        <span>${formatBytes(r.newSize)}</span>
                        <span>${r.width}×${r.height}</span>
                        ${savingsHtml}
                    </div>
                </div>
                <button class="result-download" data-id="${r.id}" title="İndir">
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                        <path d="M9 3V11M5 9L9 13L13 9M3 15H15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                </button>
            `;

            $resultsList.appendChild(item);
        });

        // Attach download handlers
        $resultsList.querySelectorAll('.result-download').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.id);
                const result = state.results.find(r => r.id === id);
                if (result) downloadFile(result.url, result.name);
            });
        });

        // Scroll to results
        $resultsPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // ===== Event Listeners =====

    // Drop zone click
    $dropZone.addEventListener('click', () => $fileInput.click());

    // File input change
    $fileInput.addEventListener('change', () => {
        if ($fileInput.files.length > 0) {
            addFiles($fileInput.files);
            $fileInput.value = '';
        }
    });

    // Drag & Drop
    $dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        $dropZone.classList.add('drag-over');
    });

    $dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        $dropZone.classList.remove('drag-over');
    });

    $dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        $dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files.length > 0) {
            addFiles(e.dataTransfer.files);
        }
    });

    // Prevent default drag on body
    document.body.addEventListener('dragover', (e) => e.preventDefault());
    document.body.addEventListener('drop', (e) => e.preventDefault());

    // Format selector
    $formatSelector.querySelectorAll('.format-option').forEach(btn => {
        btn.addEventListener('click', () => {
            $formatSelector.querySelectorAll('.format-option').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.outputFormat = btn.dataset.format;
            state.outputExt = btn.dataset.ext;

            // Show/hide quality for formats that support it
            const qualityFormats = ['image/jpeg', 'image/webp', 'image/avif'];
            $qualityGroup.style.display = qualityFormats.includes(state.outputFormat) ? 'block' : 'none';
        });
    });

    // Quality slider
    $qualitySlider.addEventListener('input', () => {
        state.quality = parseInt($qualitySlider.value) / 100;
        $qualityValue.textContent = $qualitySlider.value;
    });

    // Resize checkbox
    $resizeCheck.addEventListener('change', () => {
        state.resize = $resizeCheck.checked;
        $resizeControls.classList.toggle('visible', state.resize);
    });

    // Resize inputs
    $resizeWidth.addEventListener('input', () => {
        state.resizeWidth = $resizeWidth.value ? parseInt($resizeWidth.value) : null;
        if (state.keepAspect && state.resizeWidth && state.files.length > 0) {
            // Auto-calculate height from first file if we know dimensions
            // For now, just leave it
        }
    });

    $resizeHeight.addEventListener('input', () => {
        state.resizeHeight = $resizeHeight.value ? parseInt($resizeHeight.value) : null;
    });

    // Aspect ratio lock
    $resizeLinkBtn.classList.add('active');
    $resizeLinkBtn.addEventListener('click', () => {
        state.keepAspect = !state.keepAspect;
        $resizeLinkBtn.classList.toggle('active', state.keepAspect);
    });

    // Clear button
    $clearBtn.addEventListener('click', clearAll);

    // Convert button
    $convertBtn.addEventListener('click', convertAll);

    // Download all
    $downloadAllBtn.addEventListener('click', downloadAll);

    // Keyboard shortcut
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            if (state.files.length > 0 && !state.converting) {
                convertAll();
            }
        }
    });

})();
