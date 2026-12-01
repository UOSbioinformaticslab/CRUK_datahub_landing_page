import React, { useState, useEffect, useMemo } from 'react';
import { Header } from './Header.jsx';
import { getToolsUrl } from '../utils/urlUtils';
import { isTokenExpired, handleAuthExpired } from '../utils/authUtils.js';
import useUnsavedChanges from '../hooks/useUnsavedChanges.js';
import UnsavedChangesModal from './UnsavedChangesModal.jsx';
const API_BASE_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";
const AI_MICROSERVICE_URL = import.meta.env.VITE_MICROSERVICE_URL || "http://localhost:8001";

export const ToolUploadPage = () => {
    const [formData, setFormData] = useState({
        name: '',
        url: '',
        category_id: '',
        description: '',
        results_insights: '',
        associated_authors: '',
        tech_stack: '',
        license: '',
        any_dataset: false,
    });
    
    // Dataset & Project Linking state
    const [datasetSearchText, setDatasetSearchText] = useState('');
    const [linkedDatasets, setLinkedDatasets] = useState([]);
    
    const [projectSearchText, setProjectSearchText] = useState('');
    const [linkedProjects, setLinkedProjects] = useState([]);
    const [teamProjects, setTeamProjects] = useState([]);

    // Existing Tools State for Active Team Amendment
    const [teamTools, setTeamTools] = useState([]);
    const [editingToolId, setEditingToolId] = useState(null);
    
    // AI Assistant state
    const [teamDatasets, setTeamDatasets] = useState([]);
    const [selectedAiDatasetId, setSelectedAiDatasetId] = useState('');
    const [isAiLoading, setIsAiLoading] = useState(false);
    const [aiTools, setAiTools] = useState([]);
    const [aiError, setAiError] = useState(null);

    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);

    // Track active team & composite form state for dirty tracking
    const activeTeamId = localStorage.getItem('activeTeamId');
    const toolFormState = useMemo(() => ({
        ...formData,
        linkedDatasets,
        linkedProjects
    }), [formData, linkedDatasets, linkedProjects]);

    const {
        isDirty,
        isModalOpen,
        confirmAction,
        handleStay,
        handleDiscardAndLeave,
        resetDirtyState,
        getStoredDraft,
        clearStoredDraft
    } = useUnsavedChanges({
        formData: toolFormState,
        storageKey: `cruk_local_draft_tool_${activeTeamId || 'default'}`
    });

    const [localDraftNotice, setLocalDraftNotice] = useState(null);
    const [incomingLinkNotice, setIncomingLinkNotice] = useState(null);
    const [pendingFollowupQueue, setPendingFollowupQueue] = useState(null);

    useEffect(() => {
        const stored = getStoredDraft();
        if (stored && stored.data && Object.keys(stored.data).length > 0) {
            setLocalDraftNotice(stored);
        }

        // Read multi-step follow-up queue if present
        const rawQueue = sessionStorage.getItem('cruk_pending_followups') || localStorage.getItem('cruk_pending_followups');
        if (rawQueue) {
            try {
                const parsed = JSON.parse(rawQueue);
                if (parsed && Array.isArray(parsed.queue)) {
                    setPendingFollowupQueue(parsed);
                }
            } catch (e) {}
        }

        // Detect if user was redirected from dataset or project with a pre-linked resource
        const params = new URLSearchParams(window.location.search);
        const linkDsId = params.get('linkDatasetId');
        const linkDsTitle = params.get('linkDatasetTitle');
        const linkProjId = params.get('linkProjectId');
        const linkProjTitle = params.get('linkProjectTitle');
        const linkToolHint = params.get('linkToolHint');

        let nextFormData = formData;
        let nextLinkedDatasets = linkedDatasets;
        let nextLinkedProjects = linkedProjects;
        let hasUrlPrefill = false;

        if (linkToolHint) {
            const decodedHint = decodeURIComponent(linkToolHint).trim();
            if (decodedHint) {
                hasUrlPrefill = true;
                nextFormData = {
                    ...formData,
                    ...(decodedHint.match(/^https?:\/\//i)
                        ? { url: formData.url || decodedHint }
                        : { name: formData.name || decodedHint })
                };
                setFormData(nextFormData);
            }
        }

        if (linkDsId || linkDsTitle) {
            hasUrlPrefill = true;
            const title = linkDsTitle ? decodeURIComponent(linkDsTitle) : `Dataset ID: ${linkDsId}`;
            nextLinkedDatasets = linkedDatasets.includes(title) ? linkedDatasets : [...linkedDatasets, title];
            setLinkedDatasets(nextLinkedDatasets);
            setIncomingLinkNotice({ type: 'dataset', id: linkDsId, title });
        } else if (linkProjId || linkProjTitle) {
            hasUrlPrefill = true;
            const title = linkProjTitle ? decodeURIComponent(linkProjTitle) : `Project ID: ${linkProjId}`;
            nextLinkedProjects = linkedProjects.includes(title) ? linkedProjects : [...linkedProjects, title];
            setLinkedProjects(nextLinkedProjects);
            setIncomingLinkNotice({ type: 'project', id: linkProjId, title });
        }

        if (hasUrlPrefill) {
            resetDirtyState({
                ...nextFormData,
                linkedDatasets: nextLinkedDatasets,
                linkedProjects: nextLinkedProjects
            });
        }
    }, [getStoredDraft, resetDirtyState]);

    const handleSkipToNextFollowup = () => {
        if (!pendingFollowupQueue || !pendingFollowupQueue.queue) return;
        const remaining = pendingFollowupQueue.queue.filter(q => q !== 'tool');
        if (remaining.length > 0) {
            const nextItem = remaining[0];
            const updatedQueue = {
                ...pendingFollowupQueue,
                queue: remaining,
                current: nextItem,
                currentStepIndex: (pendingFollowupQueue.currentStepIndex || 1) + 1
            };
            sessionStorage.setItem('cruk_pending_followups', JSON.stringify(updatedQueue));
            localStorage.setItem('cruk_pending_followups', JSON.stringify(updatedQueue));

            if (nextItem === 'publication') {
                const doiHint = pendingFollowupQueue.hints?.publication ? `&linkDoi=${encodeURIComponent(pendingFollowupQueue.hints.publication)}` : '';
                window.location.href = `upload_publications.html?linkDatasetId=${pendingFollowupQueue.datasetId}&linkDatasetTitle=${encodeURIComponent(pendingFollowupQueue.datasetTitle)}${doiHint}`;
            } else if (nextItem === 'project') {
                window.location.href = `upload_project.html?linkDatasetId=${pendingFollowupQueue.datasetId}&linkDatasetTitle=${encodeURIComponent(pendingFollowupQueue.datasetTitle)}`;
            }
        } else {
            sessionStorage.removeItem('cruk_pending_followups');
            localStorage.removeItem('cruk_pending_followups');
            window.location.href = `upload.html?id=${pendingFollowupQueue.datasetId}`;
        }
    };

    const handleReturnToDataset = () => {
        const targetId = pendingFollowupQueue?.datasetId || new URLSearchParams(window.location.search).get('linkDatasetId');
        if (targetId) {
            window.location.href = `upload.html?id=${targetId}`;
        } else {
            window.location.href = getToolsUrl();
        }
    };
    
    const fetchTeamTools = (activeTeamId) => {
        if (!activeTeamId) return;
        fetch(`${API_BASE_URL}/tools/`)
            .then(res => res.json())
            .then(data => {
                if (Array.isArray(data)) {
                    const teamTls = data.filter(t => t.team_id === parseInt(activeTeamId, 10));
                    setTeamTools(teamTls);
                }
            })
            .catch(err => console.error("Error fetching team tools:", err));
    };

    useEffect(() => {
        const activeTeamId = localStorage.getItem('activeTeamId');
        if (activeTeamId) {
            fetch(`${API_BASE_URL}/datasets/`)
                .then(res => res.json())
                .then(data => {
                    if (Array.isArray(data)) {
                        const teamDs = data.filter(d => d.team_id === parseInt(activeTeamId, 10));
                        setTeamDatasets(teamDs);
                    }
                })
                .catch(err => console.error("Error fetching datasets for AI panel:", err));
                
            fetch(`${API_BASE_URL}/projects/`)
                .then(res => res.json())
                .then(data => {
                    if (Array.isArray(data)) {
                        const teamProjs = data.filter(p => p.team_id === parseInt(activeTeamId, 10));
                        setTeamProjects(teamProjs);
                    }
                })
                .catch(err => console.error("Error fetching projects:", err));

            fetchTeamTools(activeTeamId);
        }
    }, []);

    const handleSelectTool = (toolIdStr) => {
        const doSelect = () => {
            setError(null);
            setSuccess(false);
            if (!toolIdStr) {
                setEditingToolId(null);
                const emptyForm = {
                    name: '',
                    url: '',
                    category_id: '',
                    description: '',
                    results_insights: '',
                    associated_authors: '',
                    tech_stack: '',
                    license: '',
                    any_dataset: false,
                };
                setFormData(emptyForm);
                setLinkedDatasets([]);
                setLinkedProjects([]);
                resetDirtyState({ ...emptyForm, linkedDatasets: [], linkedProjects: [] });
                return;
            }

            const selected = teamTools.find(t => t.id.toString() === toolIdStr.toString());
            if (selected) {
                setEditingToolId(selected.id);
                const loadedForm = {
                    name: selected.name || '',
                    url: selected.url || '',
                    category_id: selected.category_id !== null && selected.category_id !== undefined ? selected.category_id : '',
                    description: selected.description || '',
                    results_insights: selected.results_insights || '',
                    associated_authors: Array.isArray(selected.associated_authors) ? selected.associated_authors.join(', ') : (selected.associated_authors || ''),
                    tech_stack: Array.isArray(selected.tech_stack) ? selected.tech_stack.join(', ') : (selected.tech_stack || ''),
                    license: selected.license || '',
                    any_dataset: selected.any_dataset || false,
                };
                setFormData(loadedForm);
                
                const dsTitles = (selected.datasets || []).map(d =>
                    d.metadata_blob?.summary?.title || d.computed_title || d.title || `Dataset ID: ${d.id}`
                );
                setLinkedDatasets(dsTitles);
                
                const projNames = (selected.projects || []).map(p =>
                    p.project_grant_name || p.projectGrantName || p.metadata_blob?.project_grant_name || p.metadata_blob?.summary?.title || p.title || `Project ID: ${p.id}`
                );
                setLinkedProjects(projNames);
                resetDirtyState({ ...loadedForm, linkedDatasets: dsTitles, linkedProjects: projNames });
            }
        };

        if (isDirty) {
            confirmAction(doSelect);
        } else {
            doSelect();
        }
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value
        }));
    };
    
    const handleAddDataset = () => {
        if (datasetSearchText && !linkedDatasets.includes(datasetSearchText)) {
            setLinkedDatasets(prev => [...prev, datasetSearchText]);
            setDatasetSearchText('');
        }
    };
    
    const handleRemoveDataset = (idToRemove) => {
        setLinkedDatasets(prev => prev.filter(id => id !== idToRemove));
    };

    const handleAddProject = () => {
        if (projectSearchText && !linkedProjects.includes(projectSearchText)) {
            setLinkedProjects(prev => [...prev, projectSearchText]);
            setProjectSearchText('');
        }
    };
    
    const handleRemoveProject = (idToRemove) => {
        setLinkedProjects(prev => prev.filter(id => id !== idToRemove));
    };

    const handleSave = async () => {
        setError(null);
        setSuccess(false);
        const token = localStorage.getItem('token');
        const activeTeamId = localStorage.getItem('activeTeamId');

        if (!token || isTokenExpired(token)) {
            handleAuthExpired();
            return;
        }
        if (!activeTeamId) {
            setError("You must select an active team before saving.");
            return;
        }
        
        let authors = [];
        if (formData.associated_authors) {
            authors = formData.associated_authors.split(',').map(s => s.trim()).filter(Boolean);
        }
        let stack = [];
        if (formData.tech_stack) {
            stack = formData.tech_stack.split(',').map(s => s.trim()).filter(Boolean);
        }

        // Resolve linked datasets from names to IDs
        const resolvedDatasetIds = linkedDatasets.map(name => {
            const ds = teamDatasets.find(d => {
                const dName = d.metadata_blob?.summary?.title || d.computed_title || d.title || `Dataset ID: ${d.id}`;
                return dName === name;
            });
            return ds ? parseInt(ds.id, 10) : null;
        }).filter(id => id !== null);

        // Ensure pre-linked incoming dataset ID is included
        if (incomingLinkNotice?.type === 'dataset' && incomingLinkNotice.id) {
            const parsedId = parseInt(incomingLinkNotice.id, 10);
            if (!isNaN(parsedId) && !resolvedDatasetIds.includes(parsedId)) {
                resolvedDatasetIds.push(parsedId);
            }
        }
        
        // Resolve linked projects from names to IDs
        const resolvedProjectIds = linkedProjects.map(name => {
            const proj = teamProjects.find(p => {
                const pName = p.project_grant_name || p.projectGrantName || p.metadata_blob?.project_grant_name || p.metadata_blob?.summary?.title || p.title || `Project ID: ${p.id}`;
                return pName === name;
            });
            return proj ? parseInt(proj.id, 10) : null;
        }).filter(id => id !== null);

        // Ensure pre-linked incoming project ID is included
        if (incomingLinkNotice?.type === 'project' && incomingLinkNotice.id) {
            const parsedId = parseInt(incomingLinkNotice.id, 10);
            if (!isNaN(parsedId) && !resolvedProjectIds.includes(parsedId)) {
                resolvedProjectIds.push(parsedId);
            }
        }

        const payload = {
            ...formData,
            category_id: formData.category_id === '' ? null : formData.category_id,
            associated_authors: authors,
            tech_stack: stack,
            team_id: parseInt(activeTeamId, 10),
            linked_datasets: resolvedDatasetIds,
            linked_projects: resolvedProjectIds,
            status: "ACTIVE",
        };

        const isSandbox = localStorage.getItem('isSandboxTeam') === 'true';
        if (isSandbox) {
            setError("Saving tools to the database is disabled in Sandbox mode.");
            return;
        }

        const endpoint = editingToolId ? `${API_BASE_URL}/tools/${editingToolId}` : `${API_BASE_URL}/tools/`;
        const method = editingToolId ? 'PUT' : 'POST';

        try {
            const res = await fetch(endpoint, {
                method: method,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });

            if (res.status === 401) {
                handleAuthExpired();
                return;
            }

            if (!res.ok) {
                const text = await res.text();
                throw new Error(text || "Failed to save tool.");
            }

            resetDirtyState(toolFormState);
            setSuccess(true);

            // Check if there are further queued follow-ups from the dataset session
            const queuedRaw = sessionStorage.getItem('cruk_pending_followups') || localStorage.getItem('cruk_pending_followups');
            if (queuedRaw) {
                try {
                    const queued = JSON.parse(queuedRaw);
                    if (queued && Array.isArray(queued.queue)) {
                        // Filter out the tool that was just completed
                        const remaining = queued.queue.filter(q => q !== 'tool');
                        if (remaining.length > 0) {
                            const next = remaining[0];
                            const rest = remaining.slice(1);
                            const updated = {
                                ...queued,
                                queue: rest,
                                current: next,
                                currentStepIndex: (queued.currentStepIndex || 1) + 1
                            };
                            sessionStorage.setItem('cruk_pending_followups', JSON.stringify(updated));
                            localStorage.setItem('cruk_pending_followups', JSON.stringify(updated));

                            if (next === 'publication') {
                                const doiHint = queued.hints?.publication ? `&linkDoi=${encodeURIComponent(queued.hints.publication)}` : '';
                                alert(`Tool saved and linked to "${queued.datasetTitle}"!\n\nNext: You also flagged a publication for this dataset. Taking you to the Publication page now...`);
                                window.location.href = `upload_publications.html?linkDatasetId=${queued.datasetId}&linkDatasetTitle=${encodeURIComponent(queued.datasetTitle)}${doiHint}`;
                                return;
                            } else if (next === 'project') {
                                alert(`Tool saved and linked to "${queued.datasetTitle}"!\n\nNext: You also flagged a project for this dataset. Taking you to the Project page now...`);
                                window.location.href = `upload_project.html?linkDatasetId=${queued.datasetId}&linkDatasetTitle=${encodeURIComponent(queued.datasetTitle)}`;
                                return;
                            }
                        } else {
                            sessionStorage.removeItem('cruk_pending_followups');
                            localStorage.removeItem('cruk_pending_followups');
                            alert(`Tool saved and linked to "${queued.datasetTitle}"!\n\nAll flagged items are complete. Returning to your dataset...`);
                            window.location.href = `upload.html?id=${queued.datasetId}`;
                            return;
                        }
                    }
                } catch (e) {
                    console.warn("Failed processing queued followups:", e);
                }
            }

            setTimeout(() => {
                window.location.href = getToolsUrl();
            }, 1500);
        } catch (err) {
            if (err.message && err.message.includes('401')) {
                handleAuthExpired();
            } else {
                setError(err.message);
            }
        }
    };

    const handleDeleteTool = async () => {
        if (!editingToolId) return;
        if (!window.confirm("Are you sure you want to delete this tool?")) return;
        
        const token = localStorage.getItem('token');
        if (!token || isTokenExpired(token)) {
            handleAuthExpired();
            return;
        }

        try {
            const res = await fetch(`${API_BASE_URL}/tools/${editingToolId}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (res.status === 401) {
                handleAuthExpired();
                return;
            }

            if (!res.ok) {
                const text = await res.text();
                throw new Error(text || "Failed to delete tool.");
            }
            resetDirtyState({});
            alert("Tool deleted successfully.");
            window.location.href = getToolsUrl();
        } catch (err) {
            if (err.message && err.message.includes('401')) {
                handleAuthExpired();
            } else {
                setError(err.message);
            }
        }
    };

    const handleAutoDiscover = async () => {
        const isSandbox = localStorage.getItem('isSandboxTeam') === 'true';
        if (isSandbox) {
            setAiError("AI tool discovery is disabled in Sandbox mode.");
            return;
        }

        if (!selectedAiDatasetId) return;
        setAiError(null);
        setIsAiLoading(true);
        setAiTools([]);
        
        // Find dataset details
        const ds = teamDatasets.find(d => d.id === parseInt(selectedAiDatasetId));
        if (!ds) {
            setAiError("Dataset not found");
            setIsAiLoading(false);
            return;
        }

        const datasetName = ds.metadata_blob?.summary?.title || ds.title || "Unknown Dataset";
        const datasetAbstract = ds.metadata_blob?.summary?.abstract || "";

        try {
            const res = await fetch(`${AI_MICROSERVICE_URL}/api/tools/discover`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'X-Is-Sandbox': isSandbox ? 'true' : 'false'
                },
                body: JSON.stringify({ 
                    dataset_name: datasetName, 
                    dataset_abstract: datasetAbstract,
                    team_id: activeTeamId ? parseInt(activeTeamId, 10) : null
                })
            });
            if (!res.ok) throw new Error("Failed to discover tools.");
            const data = await res.json();
            setAiTools(data);
        } catch (err) {
            setAiError(err.message);
        } finally {
            setIsAiLoading(false);
        }
    };

    const handlePrefill = (tool) => {
        setFormData(prev => ({
            ...prev,
            name: tool.name || prev.name,
            url: tool.url || prev.url,
            description: tool.description || prev.description,
            results_insights: tool.results_insights || prev.results_insights,
            associated_authors: tool.associated_authors || prev.associated_authors,
            tech_stack: tool.tech_stack || prev.tech_stack,
            license: tool.license || prev.license
        }));
        
        // Auto-link to the selected dataset!
        if (selectedAiDatasetId) {
            const ds = teamDatasets.find(d => d.id.toString() === selectedAiDatasetId.toString());
            if (ds) {
                const displayName = ds.metadata_blob?.summary?.title || ds.title || `Dataset ID: ${ds.id}`;
                if (!linkedDatasets.includes(displayName)) {
                    setLinkedDatasets(prev => [...prev, displayName]);
                }
            }
        }
    };

    return (
        <div className="bg-gray-50 min-h-screen flex flex-col">
            <Header />

            {localDraftNotice && (
                <div className="max-w-7xl mx-auto w-full px-8 pt-4">
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center justify-between text-sm text-blue-900 shadow-xs">
                        <div className="flex items-center gap-2">
                            <span className="text-base">📁</span>
                            <span>
                                <strong>Unsaved browser draft found:</strong> Recovered unsaved tool edits from your browser ({new Date(localDraftNotice.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    const d = localDraftNotice.data;
                                    setFormData({
                                        name: d.name || '',
                                        url: d.url || '',
                                        category_id: d.category_id || '',
                                        description: d.description || '',
                                        results_insights: d.results_insights || '',
                                        associated_authors: d.associated_authors || '',
                                        tech_stack: d.tech_stack || '',
                                        license: d.license || '',
                                        any_dataset: d.any_dataset || false
                                    });
                                    if (d.linkedDatasets) setLinkedDatasets(d.linkedDatasets);
                                    if (d.linkedProjects) setLinkedProjects(d.linkedProjects);
                                    setLocalDraftNotice(null);
                                }}
                                className="bg-[#00468c] hover:bg-blue-800 text-white px-3 py-1 rounded text-xs font-semibold shadow-xs"
                            >
                                Restore Draft
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    clearStoredDraft();
                                    setLocalDraftNotice(null);
                                }}
                                className="text-gray-500 hover:text-gray-700 text-xs font-medium px-2 py-1"
                            >
                                Discard
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <UnsavedChangesModal
                isOpen={isModalOpen}
                onStay={handleStay}
                onDiscard={handleDiscardAndLeave}
                recordType="tool"
            />

            <div className="flex-1 p-8">
                <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-8">
                    
                    {/* LEFT PANEL: Manual Form */}
                    <div className="w-full lg:w-2/3 bg-white p-8 rounded shadow-sm border border-gray-200">
                        {pendingFollowupQueue ? (
                            <div className="mb-6 p-4 bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white rounded-xl shadow-md border border-indigo-700/50 flex flex-col md:flex-row md:items-center justify-between gap-3 animate-fadeIn">
                                <div className="flex items-center gap-3">
                                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/30 text-indigo-300 font-bold text-base flex-shrink-0">
                                        🔗
                                    </span>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[11px] font-bold text-indigo-300 uppercase tracking-wider bg-indigo-800/60 px-2 py-0.5 rounded">
                                                Dataset Follow-up Queue &bull; Step {pendingFollowupQueue.currentStepIndex || 1} of {pendingFollowupQueue.totalSteps || (pendingFollowupQueue.queue.length + 1)}
                                            </span>
                                            <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold px-2 py-0.5 rounded">
                                                Pre-linked to: {pendingFollowupQueue.datasetTitle}
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-300 mt-1">
                                            Creating: <strong>Related Tool</strong> {pendingFollowupQueue.queue.filter(q => q !== 'tool').length > 0 ? `• Next: ${pendingFollowupQueue.queue.filter(q => q !== 'tool').map(q => q === 'publication' ? 'Publication' : 'Project').join(', ')}` : '• (Final flagged item)'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                    {pendingFollowupQueue.queue.filter(q => q !== 'tool').length > 0 && (
                                        <button
                                            type="button"
                                            onClick={handleSkipToNextFollowup}
                                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-600 transition-all cursor-pointer"
                                            title="Skip tool creation and advance to next flagged resource"
                                        >
                                            Skip to Next Flag →
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={handleReturnToDataset}
                                        className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 text-xs font-medium border border-slate-700 transition-all cursor-pointer"
                                    >
                                        Return to Dataset
                                    </button>
                                </div>
                            </div>
                        ) : incomingLinkNotice && (
                            <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900 shadow-xs flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span className="text-xl">🔗</span>
                                    <span>
                                        <strong>Pre-linked from {incomingLinkNotice.type === 'dataset' ? 'Dataset' : 'Project'}:</strong> "{incomingLinkNotice.title}". This tool will be automatically connected to it when saved.
                                    </span>
                                </div>
                                <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2.5 py-1 rounded">
                                    Pre-Linked
                                </span>
                            </div>
                        )}
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 border-b pb-4 gap-4">
                            <div>
                                <h1 className="text-2xl font-bold text-gray-800">
                                    {editingToolId ? "Amend Analysis Script, Tool or Software" : "Create Analysis Script, Tool or Software"}
                                </h1>
                                <p className="text-sm text-gray-500 mt-1">
                                    {editingToolId
                                        ? `Editing Tool #${editingToolId}. Changes will update this tool in-place.`
                                        : "Analysis script, tool or software can be anything you or someone else created or used during a research project."}
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                {editingToolId && (
                                    <button 
                                        onClick={handleDeleteTool}
                                        className="bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 font-medium py-2 px-4 rounded text-sm transition-colors shadow-sm whitespace-nowrap"
                                    >
                                        Delete Tool
                                    </button>
                                )}
                                <button onClick={handleSave} className="bg-[var(--cruk-blue)] hover:bg-blue-800 text-white font-medium py-2 px-6 rounded text-sm transition-colors shadow-sm whitespace-nowrap">
                                    {editingToolId ? "Update Tool" : "Save Tool"}
                                </button>
                            </div>
                        </div>

                        {/* Select existing tool for active team */}
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                            <label className="block text-xs font-bold text-[#00468C] uppercase tracking-wider mb-2">
                                Select uploaded tool to amend (Active Team)
                            </label>
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                                <select
                                    value={editingToolId || ''}
                                    onChange={(e) => handleSelectTool(e.target.value)}
                                    className="flex-1 bg-white border border-blue-300 rounded px-3 py-2 text-sm font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#00468C]"
                                >
                                    <option value="">-- Create New Tool --</option>
                                    {teamTools.map(t => (
                                        <option key={t.id} value={t.id}>
                                            {t.name} (ID: {t.id})
                                        </option>
                                    ))}
                                </select>
                                {editingToolId ? (
                                    <button
                                        onClick={() => handleSelectTool('')}
                                        className="px-4 py-2 bg-white text-[#00468C] border border-blue-300 hover:bg-blue-100 rounded text-sm font-semibold whitespace-nowrap"
                                    >
                                        + Create New Tool
                                    </button>
                                ) : (
                                    <span className="text-xs text-[#00468C] italic flex items-center">
                                        {teamTools.length} tool(s) found in active team
                                    </span>
                                )}
                            </div>
                        </div>
                        
                        {error && <div className="bg-red-50 text-red-600 p-4 rounded mb-6 text-sm border border-red-200">{error}</div>}
                        {success && <div className="bg-green-50 text-green-600 p-4 rounded mb-6 text-sm border border-green-200">Successfully saved! Redirecting...</div>}
                        
                        <div className="space-y-6">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">URL or Github link</label>
                                <p className="text-xs text-gray-400 mb-2">Where can we find this analysis script, tool or software?</p>
                                <input type="text" name="url" value={formData.url} onChange={handleChange} className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]" />
                            </div>
                            
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Name <span className="text-red-500">*</span></label>
                                <input type="text" name="name" value={formData.name} onChange={handleChange} className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]" required />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                                <textarea name="description" value={formData.description} onChange={handleChange} rows="4" className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]"></textarea>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Results / Insights</label>
                                <textarea name="results_insights" value={formData.results_insights} onChange={handleChange} rows="4" className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]"></textarea>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Authors</label>
                                <input type="text" name="associated_authors" value={formData.associated_authors} onChange={handleChange} placeholder="e.g. Jane Doe, John Smith" className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]" />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Tech Stack (comma separated)</label>
                                    <input type="text" name="tech_stack" value={formData.tech_stack} onChange={handleChange} placeholder="e.g. Python, R, React" className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">License</label>
                                    <input type="text" name="license" list="license-options" value={formData.license} onChange={handleChange} placeholder="e.g. MIT, GPL-3.0" className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]" />
                                    <datalist id="license-options">
                                        <option value="MIT" />
                                        <option value="GPL-3.0" />
                                        <option value="Apache-2.0" />
                                        <option value="BSD-3-Clause" />
                                        <option value="Proprietary" />
                                        <option value="Open Access" />
                                    </datalist>
                                </div>
                            </div>
                            
                            <hr />
                            
                            {/* Linking Datasets and Projects */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Link to Datasets</label>
                                    <div className="flex gap-2 mb-2">
                                        <input 
                                            type="text" 
                                            value={datasetSearchText} 
                                            onChange={(e) => setDatasetSearchText(e.target.value)} 
                                            placeholder="Search dataset by name..." 
                                            list="dataset-options"
                                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]" 
                                        />
                                        <datalist id="dataset-options">
                                            {teamDatasets.map(ds => {
                                                const displayName = ds.metadata_blob?.summary?.title || ds.title || `Dataset ID: ${ds.id}`;
                                                return <option key={ds.id} value={displayName} />;
                                            })}
                                        </datalist>
                                        <button onClick={handleAddDataset} className="bg-[#00468C] text-white px-4 py-2 rounded text-sm hover:bg-blue-800 transition-colors">Add</button>
                                    </div>
                                    {linkedDatasets.length > 0 && (
                                        <ul className="text-sm text-gray-600 bg-gray-50 p-3 rounded">
                                            {linkedDatasets.map(name => {
                                                return (
                                                    <li key={name} className="flex justify-between items-center mb-1">
                                                        <span className="truncate pr-2 text-[13px]" title={name}>{name}</span>
                                                        <button onClick={() => handleRemoveDataset(name)} className="text-red-500 hover:text-red-700 text-xs whitespace-nowrap">Remove</button>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </div>
                                
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Link to Projects</label>
                                    <div className="flex gap-2 mb-2">
                                        <input 
                                            type="text" 
                                            value={projectSearchText} 
                                            onChange={(e) => setProjectSearchText(e.target.value)} 
                                            placeholder="Search project by name..." 
                                            list="project-options"
                                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] focus:border-[#00468C]" 
                                        />
                                        <datalist id="project-options">
                                            {teamProjects.map(proj => {
                                                const displayName = proj.project_grant_name || proj.projectGrantName || proj.title || `Project ID: ${proj.id}`;
                                                return <option key={proj.id} value={displayName} />;
                                            })}
                                        </datalist>
                                        <button onClick={handleAddProject} className="bg-[#00468C] text-white px-4 py-2 rounded text-sm hover:bg-blue-800 transition-colors">Add</button>
                                    </div>
                                    {linkedProjects.length > 0 && (
                                        <ul className="text-sm text-gray-600 bg-gray-50 p-3 rounded">
                                            {linkedProjects.map(name => (
                                                <li key={name} className="flex justify-between items-center mb-1">
                                                    <span className="truncate pr-2 text-[13px]" title={name}>{name}</span>
                                                    <button onClick={() => handleRemoveProject(name)} className="text-red-500 hover:text-red-700 text-xs">Remove</button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </div>

                            <div className="pt-4">
                                <label className="flex items-center text-sm font-medium text-gray-700">
                                    <input type="checkbox" name="any_dataset" checked={formData.any_dataset} onChange={handleChange} className="mr-2" />
                                    Can this tool be used with any dataset?
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* RIGHT PANEL: AI Assistant */}
                    <div className="w-full lg:w-1/3 bg-gradient-to-b from-blue-50 to-white p-6 rounded shadow-sm border border-blue-100 flex flex-col">
                        <div className="mb-4">
                            <h2 className="text-xl font-bold text-[#00468C] flex items-center">
                                <svg className="w-5 h-5 mr-2 text-[#00468C]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>
                                AI Auto-Discovery
                            </h2>
                            <p className="text-sm text-gray-600 mt-1">Let our AI find tools used with your datasets on GitHub.</p>
                        </div>
                        
                        <div className="space-y-4 flex-1">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Select Dataset</label>
                                <select 
                                    className="w-full border border-blue-200 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00468C] bg-white"
                                    value={selectedAiDatasetId}
                                    onChange={(e) => setSelectedAiDatasetId(e.target.value)}
                                >
                                    <option value="">-- Choose a dataset --</option>
                                    {teamDatasets.map(ds => (
                                        <option key={ds.id} value={ds.id}>{ds.metadata_blob?.summary?.title || ds.title || `Dataset ${ds.id}`}</option>
                                    ))}
                                </select>
                            </div>
                            <button 
                                onClick={handleAutoDiscover} 
                                disabled={!selectedAiDatasetId || isAiLoading}
                                className={`w-full py-2 px-4 rounded font-medium text-sm transition-colors flex justify-center items-center ${!selectedAiDatasetId || isAiLoading ? 'bg-blue-300 cursor-not-allowed' : 'bg-[#00468C] hover:bg-blue-800'} text-white shadow-sm`}
                            >
                                {isAiLoading ? (
                                    <>
                                        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                        </svg>
                                        Searching GitHub...
                                    </>
                                ) : "Auto-discover tools"}
                            </button>

                            {aiError && <div className="text-sm text-red-600 mt-2 bg-red-50 p-2 rounded">{aiError}</div>}
                            
                            {aiTools.length > 0 && (
                                <div className="mt-6 space-y-3">
                                    <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">Suggestions</h3>
                                    {aiTools.map((tool, idx) => (
                                        <div key={idx} className="bg-white border border-blue-200 rounded p-4 hover:border-blue-400 transition-colors shadow-sm group">
                                            <div className="flex justify-between items-start">
                                                <h4 className="font-bold text-gray-900 text-sm truncate pr-2">{tool.name}</h4>
                                                <button 
                                                    onClick={() => handlePrefill(tool)}
                                                    className="text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                                                >
                                                    Use This
                                                </button>
                                            </div>
                                            <p className="text-xs text-gray-500 mt-1 line-clamp-2">{tool.description}</p>
                                            <div className="flex flex-wrap gap-2 mt-3">
                                                {tool.tech_stack && <span className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full border border-gray-200">{tool.tech_stack}</span>}
                                                {tool.license && <span className="text-[10px] bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full border border-blue-100">{tool.license}</span>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                            
                            {!isAiLoading && aiTools.length === 0 && selectedAiDatasetId && !aiError && (
                                <p className="text-xs text-gray-500 italic text-center mt-4">Click discover to find tools.</p>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
