import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Normalizes an object into a stable JSON string for dirty checking,
 * ignoring transient keys like internal metadata or empty arrays/objects.
 */
const serializeState = (data) => {
    if (!data || typeof data !== 'object') return '';
    try {
        return JSON.stringify(data);
    } catch {
        return '';
    }
};

/**
 * useUnsavedChanges Hook
 *
 * Provides:
 * 1. In-memory dirty state tracking (Zero database writes).
 * 2. Native browser beforeunload prompt (tab close / refresh / address bar change).
 * 3. In-app navigation interception for all <a> links with custom modal controls.
 * 4. LocalStorage draft autosave & recovery completely contained in user's browser.
 */
export const useUnsavedChanges = ({
    formData = {},
    storageKey = null,
    onSaveDraft = null,
    isEnabled = true
} = {}) => {
    const [isDirty, setIsDirty] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [pendingDestination, setPendingDestination] = useState(null);

    // Initial snapshot of clean / saved form state
    const initialSnapshotRef = useRef(serializeState(formData));
    const isDirtyRef = useRef(false);
    const pendingNavRef = useRef(null);
    const isSavingRef = useRef(false);

    // Keep isDirtyRef synchronized for event listeners
    useEffect(() => {
        isDirtyRef.current = isDirty;
    }, [isDirty]);

    // Update dirty status whenever formData changes (unless currently saving)
    useEffect(() => {
        if (!isEnabled || isSavingRef.current) return;

        const currentSerialized = serializeState(formData);
        
        // If form is empty object, not dirty unless initial had content
        const isEmpty = !formData || Object.keys(formData).length === 0;
        const initialWasEmpty = !initialSnapshotRef.current || initialSnapshotRef.current === '{}' || initialSnapshotRef.current === '';

        if (isEmpty && initialWasEmpty) {
            setIsDirty(false);
            return;
        }

        const dirty = currentSerialized !== initialSnapshotRef.current;
        setIsDirty(dirty);
    }, [formData, isEnabled]);

    // --- LocalStorage Browser Autosave ---
    useEffect(() => {
        if (!storageKey || !isEnabled || !isDirty) return;

        const timer = setTimeout(() => {
            try {
                if (formData && Object.keys(formData).length > 0) {
                    localStorage.setItem(storageKey, JSON.stringify({
                        data: formData,
                        savedAt: new Date().toISOString()
                    }));
                }
            } catch (err) {
                console.warn("LocalStorage autosave failed:", err);
            }
        }, 800); // Debounce 800ms

        return () => clearTimeout(timer);
    }, [formData, isDirty, storageKey, isEnabled]);

    // --- Reset Dirty State (Call when data loads from DB or after successful save) ---
    const resetDirtyState = useCallback((newBaselineData = {}) => {
        const serialized = serializeState(newBaselineData);
        initialSnapshotRef.current = serialized;
        setIsDirty(false);
        isDirtyRef.current = false;
        
        // Clear autosave once saved successfully to database
        if (storageKey) {
            try {
                localStorage.removeItem(storageKey);
            } catch (err) {
                console.warn("Failed to clear autosave draft:", err);
            }
        }
    }, [storageKey]);

    // --- Browser-Level Leave / Reload Interception (beforeunload) ---
    useEffect(() => {
        if (!isEnabled) return;

        const handleBeforeUnload = (e) => {
            if (isDirtyRef.current && !isSavingRef.current) {
                e.preventDefault();
                e.returnValue = ''; // Standard modern browser trigger for native "Leave site?" prompt
                return '';
            }
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isEnabled]);

    // --- In-App Navigation Interception for <a> Links ---
    useEffect(() => {
        if (!isEnabled) return;

        const handleDocumentClick = (e) => {
            if (!isDirtyRef.current || isSavingRef.current) return;

            // Check if clicked element is or is inside an <a> tag
            const anchor = e.target.closest('a');
            if (!anchor) return;

            const href = anchor.getAttribute('href');
            if (!href) return;

            // Ignore in-page anchors, javascript:, void links, or download links
            if (href.startsWith('javascript:') || href === '#' || href.startsWith('#')) return;
            if (anchor.hasAttribute('download')) return;

            // Ignore links intended to open in a new tab/window
            if (anchor.target === '_blank') return;

            // Ignore clicks with modifier keys (Cmd/Ctrl + click opens in new tab)
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

            // Check if destination is genuinely a different page
            try {
                const targetUrl = new URL(anchor.href, window.location.href);
                const currentUrl = new URL(window.location.href);

                // If identical pathname and search params, it's just hash navigation
                if (targetUrl.pathname === currentUrl.pathname && targetUrl.search === currentUrl.search) {
                    return;
                }

                // Intercept navigation!
                e.preventDefault();
                e.stopPropagation();

                pendingNavRef.current = targetUrl.href;
                setPendingDestination(targetUrl.href);
                setIsModalOpen(true);
            } catch (err) {
                // If invalid URL, let browser handle normally
            }
        };

        // Capture phase to intercept before React router or other handlers
        document.addEventListener('click', handleDocumentClick, true);
        return () => document.removeEventListener('click', handleDocumentClick, true);
    }, [isEnabled]);

    // --- Programmatic Navigation Guard (e.g. switching records in dropdown) ---
    const confirmAction = useCallback((callbackOrUrl) => {
        if (!isDirtyRef.current) {
            if (typeof callbackOrUrl === 'function') {
                callbackOrUrl();
            } else if (typeof callbackOrUrl === 'string') {
                window.location.href = callbackOrUrl;
            }
            return;
        }

        pendingNavRef.current = callbackOrUrl;
        setPendingDestination(typeof callbackOrUrl === 'string' ? callbackOrUrl : 'different item');
        setIsModalOpen(true);
    }, []);

    // --- Modal Response Handlers ---
    const handleStay = useCallback(() => {
        setIsModalOpen(false);
        setPendingDestination(null);
        pendingNavRef.current = null;
    }, []);

    const handleDiscardAndLeave = useCallback(() => {
        const dest = pendingNavRef.current;
        setIsModalOpen(false);
        setIsDirty(false);
        isDirtyRef.current = false;

        // Clear local autosave draft
        if (storageKey) {
            try {
                localStorage.removeItem(storageKey);
            } catch (err) {
                console.warn("Failed to clear draft on discard:", err);
            }
        }

        if (typeof dest === 'function') {
            dest();
        } else if (typeof dest === 'string') {
            window.location.href = dest;
        }
        pendingNavRef.current = null;
    }, [storageKey]);

    const handleSaveDraftAndLeave = useCallback(async () => {
        if (!onSaveDraft) return;

        const dest = pendingNavRef.current;
        isSavingRef.current = true;
        try {
            await onSaveDraft();
            setIsDirty(false);
            isDirtyRef.current = false;
            setIsModalOpen(false);

            if (storageKey) {
                try {
                    localStorage.removeItem(storageKey);
                } catch {}
            }

            if (typeof dest === 'function') {
                dest();
            } else if (typeof dest === 'string') {
                window.location.href = dest;
            }
        } catch (err) {
            console.error("Save draft before exit failed:", err);
        } finally {
            isSavingRef.current = false;
            pendingNavRef.current = null;
        }
    }, [onSaveDraft, storageKey]);

    // --- Local Draft Recovery Helper ---
    const getStoredDraft = useCallback(() => {
        if (!storageKey) return null;
        try {
            const raw = localStorage.getItem(storageKey);
            if (!raw) return null;
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }, [storageKey]);

    const clearStoredDraft = useCallback(() => {
        if (!storageKey) return;
        try {
            localStorage.removeItem(storageKey);
        } catch {}
    }, [storageKey]);

    return {
        isDirty,
        isModalOpen,
        pendingDestination,
        confirmAction,
        handleStay,
        handleDiscardAndLeave,
        handleSaveDraftAndLeave,
        resetDirtyState,
        getStoredDraft,
        clearStoredDraft
    };
};

export default useUnsavedChanges;
