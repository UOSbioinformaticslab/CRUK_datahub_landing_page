import { useState, useCallback, useEffect, useRef } from 'react';
import {
    cleanFilterTag,
    deduplicateFilters,
    fetchFilterRecommendations
} from '../utils/filterRecommenderUtils';
import filterTelemetry from '../utils/filterModificationsTelemetry';

const getRejectedStorageKey = (datasetId) =>
    `cruk_rejected_filters_${datasetId ? String(datasetId) : 'new_draft'}`;

const loadRejectedFromSession = (datasetId) => {
    try {
        const raw = sessionStorage.getItem(getRejectedStorageKey(datasetId));
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
    } catch {
        return new Set();
    }
};

const saveRejectedToSession = (datasetId, idSet) => {
    try {
        sessionStorage.setItem(
            getRejectedStorageKey(datasetId),
            JSON.stringify(Array.from(idSet))
        );
    } catch {
        // Ignore storage quota/availability errors
    }
};

/**
 * useFilterRecommendations
 * Encapsulates all state, API interactions, tag deduplication, evidence stripping,
 * sessionStorage-backed rejection memory, and automatic background recommendation scans.
 *
 * Keeps SchemaPage.jsx lightweight, modular, and decoupled.
 */
export const useFilterRecommendations = ({ formData, onFormChange, apiBaseUrl }) => {
    const [suggestedFilters, setSuggestedFilters] = useState([]);
    const [isGeneratingSuggestions, setIsGeneratingSuggestions] = useState(false);
    const [suggestionNotice, setSuggestionNotice] = useState(null);

    const resolvedDatasetId = formData?.datasetid || formData?.id || null;

    // Persistent registry of all filter IDs accepted in this editing session
    const acceptedFilterIdsRef = useRef(new Set());
    // SessionStorage-backed registry of filter IDs explicitly dismissed by the user
    const rejectedFilterIdsRef = useRef(loadRejectedFromSession(resolvedDatasetId));
    // Tracks last scanned metadata signature to avoid redundant auto-scans
    const lastScannedSignatureRef = useRef('');

    // Reload rejected IDs whenever switching to a different dataset
    useEffect(() => {
        rejectedFilterIdsRef.current = loadRejectedFromSession(resolvedDatasetId);
        lastScannedSignatureRef.current = '';
    }, [resolvedDatasetId]);

    // Auto-synchronize: whenever active tags change, synchronize accepted registry
    // so that currently active tags are not suggested, but any deleted tags can be re-suggested!
    useEffect(() => {
        const activeIds = new Set(
            (formData.datasetFilters || []).map(tag => String(typeof tag === 'object' ? tag.id : tag))
        );
        acceptedFilterIdsRef.current = new Set(activeIds);

        setSuggestedFilters(prev => {
            const clean = prev.filter(s => s && !activeIds.has(String(s.id)));
            return clean.length === prev.length ? prev : clean;
        });
    }, [formData.datasetFilters]);

    // Requirement: Clear the 'Found ... recommended filter tags' strapline
    // automatically whenever all recommended tags have been accepted or rejected.
    useEffect(() => {
        if (suggestedFilters.length === 0 && suggestionNotice?.type === 'success') {
            setSuggestionNotice(null);
        }
    }, [suggestedFilters.length, suggestionNotice?.type]);

    /**
     * Accepts a single proposed recommendation.
     * Strips transient evidence, registers ID in accepted registry, and appends to formData.datasetFilters.
     */
    const handleAcceptSuggestion = useCallback((idToAccept) => {
        const strId = String(idToAccept);
        acceptedFilterIdsRef.current.add(strId);
        if (rejectedFilterIdsRef.current.delete(strId)) {
            saveRejectedToSession(resolvedDatasetId, rejectedFilterIdsRef.current);
        }

        setSuggestedFilters(prev => {
            const item = prev.find(s => String(s.id) === strId);
            if (item && onFormChange) {
                const cleanTag = cleanFilterTag(item);
                if (cleanTag) {
                    const currentTags = formData.datasetFilters || [];
                    const existingTagIds = new Set(currentTags.map(t => String(typeof t === 'object' ? t.id : t)));
                    if (!existingTagIds.has(String(cleanTag.id))) {
                        onFormChange(['datasetFilters'], [...currentTags, cleanTag]);
                    }
                }
            }

            const remaining = prev.filter(s => String(s.id) !== strId);
            if (remaining.length === 0) {
                setSuggestionNotice(null);
            }
            return remaining;
        });
    }, [formData.datasetFilters, onFormChange]);

    /**
     * Dismisses a single recommendation from the view.
     * Cascading dismissal: removes any silent derived filters that depended solely on this filter.
     */
    const handleDismissSuggestion = useCallback((idToDismiss) => {
        const strId = String(idToDismiss);
        rejectedFilterIdsRef.current.add(strId);
        saveRejectedToSession(resolvedDatasetId, rejectedFilterIdsRef.current);

        // Record rejection telemetry
        setSuggestedFilters(prev => {
            const dismissedItem = prev.find(s => String(s.id) === strId) || { id: strId };
            filterTelemetry.recordRejection(dismissedItem, 'INDIVIDUAL_DISMISS');

            const remaining = prev.filter(s => String(s.id) !== strId);
            if (remaining.length === 0) {
                setSuggestionNotice(null);
            }
            return remaining;
        });
    }, [resolvedDatasetId]);

    /**
     * Accepts all active recommendations in bulk.
     * Strips transient evidence, registers IDs, and adds direct recommendations.
     * Returns the updated datasetFilters array so callers (e.g. Save modal) can use it immediately.
     */
    const handleAcceptAllSuggestions = useCallback(() => {
        const currentTags = formData.datasetFilters || [];
        if (!suggestedFilters || suggestedFilters.length === 0) return currentTags;

        filterTelemetry.recordAcceptAll();
        let rejectedChanged = false;
        suggestedFilters.forEach(s => {
            const sid = String(s.id);
            acceptedFilterIdsRef.current.add(sid);
            if (rejectedFilterIdsRef.current.delete(sid)) {
                rejectedChanged = true;
            }
        });
        if (rejectedChanged) {
            saveRejectedToSession(resolvedDatasetId, rejectedFilterIdsRef.current);
        }

        const directClean = suggestedFilters.map(cleanFilterTag).filter(Boolean);
        const existingTagIds = new Set(currentTags.map(t => String(typeof t === 'object' ? t.id : t)));
        const allNew = directClean.filter(t => !existingTagIds.has(String(t.id)));
        const mergedFilters = allNew.length > 0 ? [...currentTags, ...allNew] : currentTags;

        if (onFormChange && allNew.length > 0) {
            onFormChange(['datasetFilters'], mergedFilters);
        }

        setSuggestedFilters([]);
        setSuggestionNotice(null);
        return mergedFilters;
    }, [suggestedFilters, formData.datasetFilters, onFormChange, resolvedDatasetId]);

    /**
     * Dismisses all proposed recommendations in bulk and records them in sessionStorage.
     */
    const handleDismissAllSuggestions = useCallback(() => {
        filterTelemetry.recordDismissAll(suggestedFilters);
        suggestedFilters.forEach(s => rejectedFilterIdsRef.current.add(String(s.id)));
        saveRejectedToSession(resolvedDatasetId, rejectedFilterIdsRef.current);
        setSuggestedFilters([]);
        setSuggestionNotice(null);
    }, [suggestedFilters, resolvedDatasetId]);

    /**
     * Adds externally generated suggestions (e.g. from UploadTopBar draft scan),
     * strictly deduplicating against active tags, previously accepted IDs, and rejected IDs.
     */
    const addSuggestedFilters = useCallback((newSuggestions = []) => {
        filterTelemetry.recordSuggestions(newSuggestions);
        const excludedIds = new Set([
            ...(formData.datasetFilters || []).map(t => String(typeof t === 'object' ? t.id : t)),
            ...Array.from(acceptedFilterIdsRef.current),
            ...Array.from(rejectedFilterIdsRef.current)
        ]);

        setSuggestedFilters(prev => {
            const existingSuggIds = new Set(prev.map(p => String(p.id)));
            const novel = (newSuggestions || []).filter(f =>
                f &&
                !excludedIds.has(String(f.id)) &&
                !existingSuggIds.has(String(f.id))
            );
            return [...prev, ...novel];
        });
    }, [formData.datasetFilters]);

    /**
     * Calls the recommendation API endpoint to scan metadata and extract suggestions.
     * Guaranteed never to re-offer tags that are active, accepted, or previously rejected in this session.
     */
    const handleGenerateSuggestions = useCallback(async ({ silent = false } = {}) => {
        setIsGeneratingSuggestions(true);
        if (!silent) {
            setSuggestionNotice(null);
        }

        try {
            const token = localStorage.getItem('token');
            const datasetId = formData.datasetid || formData.id;
            const incoming = await fetchFilterRecommendations({
                formData,
                datasetId,
                apiBaseUrl,
                token
            });

            const directList = incoming.suggestions || (Array.isArray(incoming) ? incoming : []);
            filterTelemetry.recordSuggestions(directList);

            const excludedIds = [
                ...Array.from(acceptedFilterIdsRef.current),
                ...Array.from(rejectedFilterIdsRef.current)
            ];

            // Deduplicate direct suggestions against active, accepted, and rejected tags
            const filteredNew = deduplicateFilters(
                formData.datasetFilters,
                directList,
                excludedIds
            );

            if (filteredNew.length === 0) {
                if (!silent) {
                    const hasText = Boolean(
                        formData?.summary?.title ||
                        formData?.summary?.abstract ||
                        formData?.documentation?.description
                    );
                    setSuggestionNotice({
                        type: 'info',
                        message: hasText
                            ? 'No additional new filter suggestions found based on current metadata.'
                            : 'No study text found yet. Please enter a title, abstract, or documentation before auto-generating suggestions.'
                    });
                }
            } else {
                setSuggestedFilters(prev => {
                    const existingSuggIds = new Set(prev.map(p => String(p.id)));
                    const novel = filteredNew.filter(f =>
                        !existingSuggIds.has(String(f.id)) &&
                        !acceptedFilterIdsRef.current.has(String(f.id)) &&
                        !rejectedFilterIdsRef.current.has(String(f.id))
                    );
                    return [...prev, ...novel];
                });
                setSuggestionNotice({
                    type: 'success',
                    message: `Found ${filteredNew.length} recommended filter tags.`
                });
            }
        } catch (err) {
            console.error("Filter recommendation error:", err);
            if (!silent) {
                setSuggestionNotice({
                    type: 'error',
                    message: `Recommendation notice: ${err.message}`
                });
            }
        } finally {
            setIsGeneratingSuggestions(false);
        }
    }, [formData, apiBaseUrl]);

    // Default auto-population: automatically scan metadata in the background as text changes,
    // staging suggestions for review without silently committing them to datasetFilters.
    useEffect(() => {
        const hasText = Boolean(
            formData?.summary?.title?.trim() ||
            formData?.summary?.abstract?.trim() ||
            formData?.summary?.description?.trim() ||
            formData?.documentation?.description?.trim()
        );
        if (!hasText) return;

        const signature = JSON.stringify({
            id: resolvedDatasetId,
            summary: formData?.summary,
            documentation: formData?.documentation,
            otherDataTypes: formData?.otherDataTypes,
            accessibility: formData?.accessibility,
            coverage: formData?.coverage,
            enrichmentAndLinkage: formData?.enrichmentAndLinkage
        });

        if (signature === lastScannedSignatureRef.current) return;

        const timer = setTimeout(() => {
            lastScannedSignatureRef.current = signature;
            handleGenerateSuggestions({ silent: true });
        }, 1500);

        return () => clearTimeout(timer);
    }, [
        resolvedDatasetId,
        formData?.summary,
        formData?.documentation,
        formData?.otherDataTypes,
        formData?.accessibility,
        formData?.coverage,
        formData?.enrichmentAndLinkage,
        handleGenerateSuggestions
    ]);

    const getRejectedFilterIds = useCallback(() => {
        return Array.from(rejectedFilterIdsRef.current);
    }, []);

    /**
     * Resets recommendation state (e.g. when switching datasets).
     */
    const clearSuggestedFilters = useCallback(() => {
        filterTelemetry.reset();
        acceptedFilterIdsRef.current.clear();
        setSuggestedFilters([]);
        setSuggestionNotice(null);
    }, []);

    return {
        suggestedFilters,
        isGeneratingSuggestions,
        suggestionNotice,
        setSuggestionNotice,
        handleGenerateSuggestions,
        handleAcceptSuggestion,
        handleDismissSuggestion,
        handleAcceptAllSuggestions,
        handleDismissAllSuggestions,
        addSuggestedFilters,
        clearSuggestedFilters,
        getRejectedFilterIds
    };
};

export default useFilterRecommendations;
