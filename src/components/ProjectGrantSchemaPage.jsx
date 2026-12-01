import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { Panel, Group, Separator } from "react-resizable-panels";
import schema from '../utils/schema.json';
import projectSchema from '../utils/projectSchema.json';
import semanticSchema from 'cruk-semantic-schema';
import JsonUpload from './JsonUpload.jsx';
import UploadTopBar from './UploadTopBar.jsx';
import prefixIconMapping from '../utils/prefix_icon_mapping.json';
import useUnsavedChanges from '../hooks/useUnsavedChanges.js';
import UnsavedChangesModal from './UnsavedChangesModal.jsx';

const API_BASE_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";

const deepMerge = (target, source) => {
    if (typeof target !== 'object' || target === null) return source || target;
    if (typeof source !== 'object' || source === null) return target;

    const output = Array.isArray(target) ? [...target] : { ...target };
    Object.keys(source).forEach(key => {
        const targetValue = output[key];
        const sourceValue = source[key];

        if (Array.isArray(targetValue) && Array.isArray(sourceValue)) {
            output[key] = sourceValue;
        } else if (typeof targetValue === 'object' && typeof sourceValue === 'object') {
            output[key] = deepMerge(targetValue, sourceValue);
        } else {
            output[key] = sourceValue;
        }
    });
    return output;
};

const RAW_SCHEMA = schema.properties ? schema : (schema.fullContent || {});
const PROJECT_SCHEMA = projectSchema.properties ? projectSchema : (projectSchema.fullContent || projectSchema);
const OVERLAY_SCHEMA = semanticSchema.properties ? semanticSchema : (semanticSchema.fullContent || semanticSchema);
const PARTIAL_SCHEMA = deepMerge(RAW_SCHEMA, OVERLAY_SCHEMA);
const DATA_SCHEMA = deepMerge(PARTIAL_SCHEMA, PROJECT_SCHEMA);

const EXTRA_VALIDATIONS = {
    "datasetFilters": (value) => {
        if (!Array.isArray(value)) return false;
        return value.every(item =>
            typeof item === 'object' && item !== null && typeof item.id === 'string' && typeof item.label === 'string'
        );
    }
};

const resolveRef = (ref) => {
    if (!ref || typeof ref !== 'string' || !ref.startsWith('#/$defs/')) return null;
    const defKey = ref.split('/').pop();
    return DATA_SCHEMA.$defs ? DATA_SCHEMA.$defs[defKey] : null;
};

const getValueByPath = (obj, path) => {
    return path.reduce((acc, key) => (acc && acc[key] !== undefined) ? acc[key] : undefined, obj);
};

const MarkdownRenderer = ({ content }) => {
    if (!content) return null;
    const lines = content.replace(/\\n/g, '\n').split('\n');

    return (
        <div className="markdown-output space-y-3 text-sm text-gray-700">
            {lines.map((line, index) => {
                const trimmed = line.trim();
                if (!trimmed) return <div key={index} className="h-1" />;

                if (trimmed.startsWith('#')) {
                    const level = (trimmed.match(/^#+/) || ['#'])[0].length;
                    const text = trimmed.replace(/^#+\s*/, '');
                    const sizeClass = level === 1 ? 'text-xl' : level === 2 ? 'text-lg' : 'text-md';
                    return (
                        <h4 key={index} className={`${sizeClass} font-bold text-gray-900 mt-4 mb-2 border-b pb-1 border-gray-100`}>
                            {parseInline(text)}
                        </h4>
                    );
                }

                if (/^\d+\.\s/.test(trimmed)) {
                    const text = trimmed.replace(/^\d+\.\s*/, '');
                    const number = trimmed.match(/^\d+/)[0];
                    return (
                        <div key={index} className="flex items-start gap-3 ml-1">
                            <span className="font-bold text-indigo-600 min-w-[1.25rem]">{number}.</span>
                            <span className="leading-relaxed">{parseInline(text)}</span>
                        </div>
                    );
                }

                if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
                    const text = trimmed.replace(/^[*|-]\s*/, '');
                    return (
                        <div key={index} className="flex items-start gap-3 ml-2">
                            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-indigo-400 flex-shrink-0" />
                            <span className="leading-relaxed">{parseInline(text)}</span>
                        </div>
                    );
                }

                return <p key={index} className="leading-relaxed">{parseInline(line)}</p>;
            })}
        </div>
    );
};

const parseInline = (text) => {
    const parts = text.split(/(\*\*.*?\*\*|\*.*?\*|\[.*?\]\(.*?\))/g);
    return parts.map((part, i) => {
        if (!part) return null;
        if (part.startsWith('**') && part.endsWith('**')) return <strong key={i} className="font-bold text-gray-900">{part.slice(2, -2)}</strong>;
        if (part.startsWith('*') && part.endsWith('*')) return <em key={i} className="italic text-gray-800">{part.slice(1, -1)}</em>;
        if (part.startsWith('[') && part.includes('](')) {
            const match = part.match(/\[(.*?)\]\((.*?)\)/);
            if (match) {
                return <a key={i} href={match[2]} target="_blank" rel="noopener noreferrer" className="text-indigo-600 font-medium hover:underline">{match[1]}</a>;
            }
        }
        return part;
    });
};

const WelcomeSection = ({ onUpload, existingProjects = [], loadingProjects = false, onSelectProject }) => (
    <div className="p-8 pb-4 w-full">
        <h1 className="text-3xl font-extrabold mb-4 text-gray-900">Guide to Uploading and Modifying Information about your CRUK project</h1>

        <div className="text-sm text-gray-600 mb-1 leading-relaxed">
            If this is a new project, you will find here some initial information that we have derived from your accepted CRUK grant proposal. Feel free to add details - particularly to the
            section about the project scope.
        </div>

        <p className="text-sm text-gray-600 mb-3 leading-relaxed">
            To modify information about an existing project, select from the list below to view and edit the information displayed.
        </p>

        <div className="mb-6 max-w-lg">
            {loadingProjects ? (
                <p className="text-sm text-gray-500">Loading projects...</p>
            ) : (
                <select
                    className="w-full p-2 border border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500 bg-white text-sm text-gray-700 cursor-pointer"
                    defaultValue=""
                    onChange={(e) => onSelectProject && onSelectProject(e.target.value)}
                >
                    <option value="" disabled>-- Select an existing project --</option>
                    {existingProjects.map(proj => (
                        <option key={proj.id} value={proj.id}>
                            {proj.title || proj.project_grant_name || `Project ${proj.id}`} {proj.status ? `[${proj.status}]` : ''}
                        </option>
                    ))}
                </select>
            )}
        </div>
    </div>
);

// --- Component: Team Dataset Selector ---
const TeamDatasetSelector = ({ datasets = [], selectedIds = [], onChange, loading }) => {
    const [search, setSearch] = useState('');

    const filtered = useMemo(() => {
        if (!search.trim()) return datasets;
        const q = search.toLowerCase();
        return datasets.filter(d => (d.title || d.datasetid || '').toLowerCase().includes(q));
    }, [datasets, search]);

    const handleToggle = (id) => {
        const set = new Set(selectedIds || []);
        if (set.has(id)) {
            set.delete(id);
        } else {
            set.add(id);
        }
        onChange(Array.from(set));
    };

    return (
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm mt-8">
            <div className="flex justify-between items-center mb-2">
                <h3 className="text-lg font-bold text-gray-800">
                    Linked Datasets
                </h3>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    {(selectedIds || []).length} linked
                </span>
            </div>
            <p className="text-sm text-gray-600 mb-4">
                Select one or more datasets owned by your team to link to this project. Listed in alphabetical order.
            </p>

            {loading ? (
                <p className="text-sm text-gray-500 py-3">Loading team datasets...</p>
            ) : datasets.length === 0 ? (
                <p className="text-sm text-gray-500 py-3 italic">No linkable datasets found for the active team.</p>
            ) : (
                <>
                    <input
                        type="text"
                        placeholder="Search datasets by title or ID..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full p-2 mb-3 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                    <div className="max-h-60 overflow-y-auto space-y-2 border border-gray-100 rounded p-2 bg-gray-50">
                        {filtered.length === 0 ? (
                            <p className="text-xs text-gray-500 p-2">No matching datasets.</p>
                        ) : (
                            filtered.map((ds) => {
                                const isChecked = (selectedIds || []).includes(ds.id);
                                return (
                                    <label
                                        key={ds.id}
                                        className={`flex items-start gap-3 p-2.5 rounded cursor-pointer transition-colors text-sm ${
                                            isChecked ? 'bg-blue-50 border border-blue-200' : 'bg-white hover:bg-gray-100 border border-transparent'
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={() => handleToggle(ds.id)}
                                            className="mt-1 h-4 w-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                                <span className="font-semibold text-gray-800 block">
                                                    {ds.title || `Dataset ${ds.id}`}
                                                </span>
                                                <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                                                    ds.active ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
                                                }`}>
                                                    {ds.active ? 'Active' : 'Draft'}
                                                </span>
                                            </div>
                                            {ds.datasetid && (
                                                <span className="text-xs text-gray-500 font-mono">
                                                    ID: {ds.datasetid}
                                                </span>
                                            )}
                                        </div>
                                    </label>
                                );
                            })
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

const GuidancePanel = ({ activeGuidance }) => (
    <div className="w-full border-l border-gray-200 p-6 bg-gray-50 h-full overflow-y-auto flex-shrink-0">
        <div className="bg-white p-5 rounded-lg shadow-sm border border-gray-100">
            {activeGuidance ? (
                <>
                    <h3 className="text-md font-bold text-indigo-700 mb-3 border-b pb-2">
                        {activeGuidance.title}
                    </h3>
                    <MarkdownRenderer content={activeGuidance.guidance} />
                </>
            ) : (
                <div className="text-center py-10 text-gray-400">
                    <p>Select a field to view help.</p>
                </div>
            )}
        </div>
    </div>
);

const FieldRenderer = ({ propKey, prop, path, formData, onChange, isRequired, setActiveGuidance, level = 0 }) => {
    const getDefinitionAndEnum = (p) => {
        let definition = p;
        const resolve = (obj) => (obj && obj.$ref && typeof obj.$ref === 'string') ? resolveRef(obj.$ref) : obj;

        definition = resolve(definition) || definition;
        if (definition.allOf) {
            const refItem = definition.allOf.find(i => i.$ref);
            if (refItem) definition = resolve(refItem) || definition;
        }
        if (definition.anyOf) {
            const nonNullOptions = definition.anyOf.filter(i => resolve(i)?.type !== 'null');
            if (nonNullOptions.length > 0) {
                const selected = nonNullOptions.find(i => resolve(i)?.type === 'array' || resolve(i)?.type === 'object') || nonNullOptions[0];
                definition = resolve(selected) || selected;
            }
        }
        return { definition, enumValues: definition.enum || prop.enum, isArray: prop.type === 'array' || definition.type === 'array' };
    };

    const { definition: fieldDef, enumValues, isArray } = getDefinitionAndEnum(prop);
    const rawValue = getValueByPath(formData, path);
    const currentValue = (rawValue !== undefined && rawValue !== null) ? rawValue : (prop.default !== undefined ? prop.default : '');

    const handleFocus = () => {
        const guidance = prop.guidance || prop.description || 'No specific guidance provided.';
        setActiveGuidance({ title: prop.title || propKey, guidance });
    };

    if (isArray) {
        const items = Array.isArray(currentValue) && currentValue.length > 0 ? currentValue : [''];
        
        const handleInputChange = (index, newVal) => {
            const newArr = [...items];
            newArr[index] = newVal;
            onChange(path, newArr);
        };

        const handleRemoveItem = (index) => {
            const newArr = [...items];
            newArr.splice(index, 1);
            onChange(path, newArr);
        };

        const handleAddItem = () => {
            const newArr = [...items];
            newArr.push('');
            onChange(path, newArr);
        };

        return (
            <div className="mb-6">
                <label className="block text-sm font-bold text-gray-700 mb-1">{prop.title || propKey}</label>
                <div className="space-y-3">
                    {items.map((item, index) => (
                        <div key={index} className="relative group flex items-center">
                            <input
                                type="text"
                                className="w-full p-2 border border-gray-300 rounded focus:ring-indigo-500 pr-10"
                                placeholder={prop.examples ? prop.examples.join(', ') : "Enter value..."}
                                value={item || ''}
                                onFocus={handleFocus}
                                onChange={(e) => handleInputChange(index, e.target.value)}
                            />
                            <button 
                                type="button" 
                                onClick={() => handleRemoveItem(index)}
                                className="absolute right-2 p-1 text-gray-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-colors"
                                title="Remove item"
                            >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                            </button>
                        </div>
                    ))}
                    <button
                        type="button"
                        onClick={handleAddItem}
                        className="flex items-center text-sm font-semibold text-indigo-600 hover:text-indigo-800 transition-colors"
                    >
                        <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
                        Add another
                    </button>
                </div>
            </div>
        );
    }

    if (fieldDef.type === 'object' && fieldDef.properties && !isArray) {
        return (
            <div className={`border-l-2 border-gray-200 pl-4 mb-6 ${level > 0 ? 'mt-4' : ''}`}>
                <h3 className="text-md font-bold text-gray-700 mb-4">{prop.title || propKey}</h3>
                {Object.keys(fieldDef.properties).map((childKey) => (
                    <FieldRenderer
                        key={childKey} propKey={childKey} prop={fieldDef.properties[childKey]}
                        path={[...path, childKey]} formData={formData} onChange={onChange}
                        isRequired={fieldDef.required?.includes(childKey)} setActiveGuidance={setActiveGuidance} level={level + 1}
                    />
                ))}
            </div>
        );
    }

    const inputType = fieldDef.type === 'boolean' ? 'checkbox' : enumValues ? 'select' : prop.maxLength > 150 ? 'textarea' : 'text';

    const handleChange = (e) => {
        let val = inputType === 'checkbox' ? e.target.checked : e.target.value;
        onChange(path, val);
    };

    return (
        <div className={`bg-white p-4 rounded-lg shadow-sm border border-gray-100 mb-4`}>
            <label className="block text-sm font-bold text-gray-700 mb-1">
                {prop.title || propKey} {isRequired && <span className="text-red-500">*</span>}
            </label>
            <p className="text-sm text-gray-500 mb-3">{prop.description}</p>

            {inputType === 'textarea' ? (
                <textarea className="w-full p-2 border border-gray-300 rounded focus:ring-indigo-500" rows={4} value={currentValue || ''} onFocus={handleFocus} onChange={handleChange} />
            ) : inputType === 'select' ? (
                <select className="w-full p-2 border border-gray-300 rounded" value={currentValue || ''} onFocus={handleFocus} onChange={handleChange}>
                    <option value="">-- Select --</option>
                    {enumValues.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
            ) : inputType === 'checkbox' ? (
                <input type="checkbox" className="h-4 w-4 text-indigo-600 rounded" checked={!!currentValue} onFocus={handleFocus} onChange={handleChange} />
            ) : (
                <input type={fieldDef.format === 'date' || fieldDef.format === 'date-time' ? 'date' : 'text'} className="w-full p-2 border border-gray-300 rounded focus:ring-indigo-500" value={currentValue || ''} onFocus={handleFocus} onChange={handleChange} />
            )}
        </div>
    );
};

const SchemaForm = ({ formData, onFormChange, setActiveGuidance, teamDatasets = [], loadingDatasets = false }) => {
    const projectDef = DATA_SCHEMA.$defs?.ProjectGrant || DATA_SCHEMA;
    const properties = projectDef.properties || {};

    if (Object.keys(properties).length === 0) return <p className="p-8">No project properties found in schema.</p>;

    return (
        <div className="w-full px-8 pb-12">
            <h2 className="text-2xl font-bold mb-6 text-gray-800 border-b pb-2">Project Details</h2>
            <div className="space-y-6">
                {Object.keys(properties)
                    .filter((propKey) => propKey !== 'pid') // Exclude pid from rendering
                    .map((propKey) => (
                        <FieldRenderer
                            key={propKey}
                            propKey={propKey}
                            prop={properties[propKey]}
                            path={[propKey]}
                            formData={formData}
                            onChange={onFormChange}
                            isRequired={projectDef.required?.includes(propKey)}
                            setActiveGuidance={setActiveGuidance}
                        />
                ))}
            </div>

            <TeamDatasetSelector
                datasets={teamDatasets}
                selectedIds={formData.dataset_ids || []}
                onChange={(ids) => onFormChange(['dataset_ids'], ids)}
                loading={loadingDatasets}
            />
        </div>
    );
};

const SchemaPage = () => {
    if (!DATA_SCHEMA || !DATA_SCHEMA.$defs) return <div className="p-10 text-red-600 font-bold">Schema invalid.</div>;

    const [formData, setFormData] = useState({});
    const [activeGuidance, setActiveGuidance] = useState(null);
    const [existingProjects, setExistingProjects] = useState([]);
    const [loadingProjects, setLoadingProjects] = useState(false);
    const [teamDatasets, setTeamDatasets] = useState([]);
    const [loadingDatasets, setLoadingDatasets] = useState(false);

    const activeTeamId = localStorage.getItem('activeTeamId');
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
        formData,
        storageKey: `cruk_local_draft_project_${activeTeamId || 'default'}`
    });

    const [localDraftNotice, setLocalDraftNotice] = useState(null);
    const [incomingLinkNotice, setIncomingLinkNotice] = useState(null);
    const [pendingFollowupQueue, setPendingFollowupQueue] = useState(null);

    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search);
        const hasIdParam = urlParams.get('id') || urlParams.get('pid');
        if (!hasIdParam) {
            const stored = getStoredDraft();
            if (stored && stored.data && Object.keys(stored.data).length > 0) {
                setLocalDraftNotice(stored);
            }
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

        const linkDsId = urlParams.get('linkDatasetId');
        const linkDsTitle = urlParams.get('linkDatasetTitle');
        if (linkDsId) {
            const parsedId = parseInt(linkDsId, 10);
            if (!isNaN(parsedId)) {
                setFormData(prev => ({
                    ...prev,
                    dataset_ids: Array.from(new Set([...(prev.dataset_ids || []), parsedId]))
                }));
                const title = linkDsTitle ? decodeURIComponent(linkDsTitle) : `Dataset ID: ${linkDsId}`;
                setIncomingLinkNotice({ type: 'dataset', id: parsedId, title });
            }
        }
    }, [getStoredDraft]);

    const handleSkipToNextFollowup = () => {
        if (!pendingFollowupQueue || !pendingFollowupQueue.queue) return;
        const remaining = pendingFollowupQueue.queue.filter(q => q !== 'project');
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

            if (nextItem === 'tool') {
                window.location.href = `upload_tool.html?linkDatasetId=${pendingFollowupQueue.datasetId}&linkDatasetTitle=${encodeURIComponent(pendingFollowupQueue.datasetTitle)}`;
            } else if (nextItem === 'publication') {
                window.location.href = `upload_publications.html?linkDatasetId=${pendingFollowupQueue.datasetId}&linkDatasetTitle=${encodeURIComponent(pendingFollowupQueue.datasetTitle)}`;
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
            window.location.href = `upload_project.html`;
        }
    };

    const fetchProjects = useCallback(async () => {
        const token = localStorage.getItem('token');
        const activeTeamId = localStorage.getItem('activeTeamId');
        if (!token || !activeTeamId) {
            setExistingProjects([]);
            return;
        }
        setLoadingProjects(true);
        try {
            const response = await fetch(`${API_BASE_URL}/projects/team/${activeTeamId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const data = await response.json();
                setExistingProjects(data);
            }
        } catch (err) {
            console.error("❌ Error loading team projects:", err);
        } finally {
            setLoadingProjects(false);
        }
    }, []);

    const fetchDatasets = useCallback(async () => {
        const token = localStorage.getItem('token');
        const activeTeamId = localStorage.getItem('activeTeamId');
        if (!token || !activeTeamId) {
            setTeamDatasets([]);
            return;
        }
        setLoadingDatasets(true);
        try {
            const response = await fetch(`${API_BASE_URL}/datasets/team/${activeTeamId}/linkable`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const data = await response.json();
                setTeamDatasets(data);
            }
        } catch (err) {
            console.error("❌ Error loading linkable team datasets:", err);
        } finally {
            setLoadingDatasets(false);
        }
    }, []);

    useEffect(() => {
        fetchProjects();
        fetchDatasets();

        const handleAuthUpdate = () => {
            fetchProjects();
            fetchDatasets();
        };

        window.addEventListener('authChange', handleAuthUpdate);
        return () => {
            window.removeEventListener('authChange', handleAuthUpdate);
        };
    }, [fetchProjects, fetchDatasets]);

    const handleSelectProject = (projectId) => {
        if (!projectId) return;

        const loadProject = async () => {
            try {
                const token = localStorage.getItem('token');
                const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
                const response = await fetch(`${API_BASE_URL}/projects/${projectId}`, { headers });
                if (response.ok) {
                    const p = await response.json();
                    const meta = (typeof p.metadata_blob === 'object' && p.metadata_blob !== null) ? p.metadata_blob : {};
                    const cleanStartDate = p.project_grant_start_date ? p.project_grant_start_date.split('T')[0] : (p.projectGrantStartDate || '');
                    const cleanEndDate = p.project_grant_end_date ? p.project_grant_end_date.split('T')[0] : (p.projectGrantEndDate || '');
                    const mappedData = {
                        ...meta,
                        id: p.id,
                        pid: p.pid,
                        projectGrantName: p.project_grant_name || meta.projectGrantName || '',
                        project_grant_name: p.project_grant_name || meta.projectGrantName || '',
                        leadResearcher: p.lead_researcher || meta.leadResearcher || '',
                        lead_researcher: p.lead_researcher || meta.leadResearcher || '',
                        leadResearchInstitute: p.lead_research_institute || meta.leadResearchInstitute || '',
                        lead_research_institute: p.lead_research_institute || meta.leadResearchInstitute || '',
                        grantNumber: p.grant_numbers || meta.grantNumber || '',
                        grantNumbers: p.grant_numbers || meta.grantNumbers || '',
                        projectGrantStartDate: cleanStartDate,
                        projectGrantEndDate: cleanEndDate,
                        projectGrantScope: p.project_grant_scope || meta.projectGrantScope || '',
                        status: p.status,
                        dataset_ids: (p.datasets || []).map(d => d.id)
                    };
                    setFormData(mappedData);
                    resetDirtyState(mappedData);
                }
            } catch (err) {
                console.error("Error loading selected project:", err);
            }
        };

        if (isDirty) {
            confirmAction(loadProject);
        } else {
            loadProject();
        }
    };

    const handleDataChange = useCallback((path, value) => {
        setFormData(prev => {
            const newData = { ...prev };
            let current = newData;
            for (let i = 0; i < path.length - 1; i++) {
                const key = path[i];
                if (current[key] === undefined) current[key] = typeof path[i + 1] === 'number' ? [] : {};
                current[key] = Array.isArray(current[key]) ? [...current[key]] : { ...current[key] };
                current = current[key];
            }
            current[path[path.length - 1]] = value;
            return newData;
        });
    }, []);

    const handleJsonUpload = useCallback((uploadedData) => {
        setFormData(uploadedData);
    }, []);

    const downloadJSON = () => {
        const fileData = JSON.stringify({ ...formData, modified: new Date().toISOString() }, null, 2);
        const blob = new Blob([fileData], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = `${formData.projectGrantName?.replace(/\s+/g, '_') || 'project'}.json`;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="flex flex-col min-h-screen font-sans bg-white">
            <UploadTopBar
                formData={formData}
                schema={DATA_SCHEMA}
                prefixIconMapping={prefixIconMapping}
                pageType="project"
                onSaveSuccess={(res) => {
                    const updated = {
                        ...formData,
                        ...(res?.id ? { id: res.id } : {}),
                        ...(res?.pid ? { pid: res.pid } : {})
                    };
                    if (res?.id) setFormData(updated);
                    resetDirtyState(updated);
                    fetchProjects();

                    const queuedRaw = sessionStorage.getItem('cruk_pending_followups') || localStorage.getItem('cruk_pending_followups');
                    if (queuedRaw) {
                        try {
                            const queued = JSON.parse(queuedRaw);
                            if (queued && Array.isArray(queued.queue)) {
                                const remaining = queued.queue.filter(q => q !== 'project');
                                if (remaining.length > 0) {
                                    const next = remaining[0];
                                    const rest = remaining.slice(1);
                                    const updatedQ = {
                                        ...queued,
                                        queue: rest,
                                        current: next,
                                        currentStepIndex: (queued.currentStepIndex || 1) + 1
                                    };
                                    sessionStorage.setItem('cruk_pending_followups', JSON.stringify(updatedQ));
                                    localStorage.setItem('cruk_pending_followups', JSON.stringify(updatedQ));

                                    if (next === 'tool') {
                                        alert(`Project saved and linked to "${queued.datasetTitle}"!\n\nNext: You also flagged a tool for this dataset. Taking you to the Tool page now...`);
                                        window.location.href = `upload_tool.html?linkDatasetId=${queued.datasetId}&linkDatasetTitle=${encodeURIComponent(queued.datasetTitle)}`;
                                        return;
                                    } else if (next === 'publication') {
                                        alert(`Project saved and linked to "${queued.datasetTitle}"!\n\nNext: You also flagged a publication for this dataset. Taking you to the Publication page now...`);
                                        window.location.href = `upload_publications.html?linkDatasetId=${queued.datasetId}&linkDatasetTitle=${encodeURIComponent(queued.datasetTitle)}`;
                                        return;
                                    }
                                } else {
                                    sessionStorage.removeItem('cruk_pending_followups');
                                    localStorage.removeItem('cruk_pending_followups');
                                    alert(`Project saved and linked to "${queued.datasetTitle}"!\n\nAll flagged resources are now registered and linked. Returning to your dataset...`);
                                    window.location.href = `upload.html?id=${queued.datasetId}`;
                                    return;
                                }
                            }
                        } catch (e) {
                            console.warn("Failed processing queued followups:", e);
                        }
                    }
                }}
                onDeleteSuccess={() => {
                    setFormData({});
                    resetDirtyState({});
                    fetchProjects();
                }}
            />

            {localDraftNotice && (
                <div className="bg-blue-50 border-b border-blue-200 px-6 py-2.5 flex items-center justify-between text-sm text-blue-900 shadow-xs">
                    <div className="flex items-center gap-2">
                        <span className="text-base">📁</span>
                        <span>
                            <strong>Unsaved browser draft found:</strong> Recovered unsaved project edits from your browser ({new Date(localDraftNotice.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setFormData(localDraftNotice.data);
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
            )}

            <UnsavedChangesModal
                isOpen={isModalOpen}
                onStay={handleStay}
                onDiscard={handleDiscardAndLeave}
                recordType="project"
            />

            {pendingFollowupQueue ? (
                <div className="bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white px-6 py-3 border-b border-indigo-700/50 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-3 animate-fadeIn">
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
                                Creating: <strong>Related Project</strong> {pendingFollowupQueue.queue.filter(q => q !== 'project').length > 0 ? `• Next: ${pendingFollowupQueue.queue.filter(q => q !== 'project').map(q => q === 'tool' ? 'Tool' : 'Publication').join(', ')}` : '• (Final flagged item)'}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                        {pendingFollowupQueue.queue.filter(q => q !== 'project').length > 0 && (
                            <button
                                type="button"
                                onClick={handleSkipToNextFollowup}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-600 transition-all cursor-pointer"
                                title="Skip project creation and advance to next flagged resource"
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
                <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 flex items-center justify-between text-sm text-emerald-900 shadow-xs">
                    <div className="flex items-center gap-2">
                        <span className="text-base">🔗</span>
                        <span>
                            <strong>Pre-linked from Dataset:</strong> "{incomingLinkNotice.title}". This project is automatically connected to it.
                        </span>
                    </div>
                    <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded">
                        Dataset Attached
                    </span>
                </div>
            )}

            <div className="flex-grow overflow-hidden h-[calc(100vh-40px)]">
                <Group orientation="horizontal">
                    <Panel defaultSize={75} minSize={50}>
                        <div className="h-full flex flex-col overflow-y-auto">
                            <WelcomeSection
                                onUpload={handleJsonUpload}
                                existingProjects={existingProjects}
                                loadingProjects={loadingProjects}
                                onSelectProject={handleSelectProject}
                            />
                            <SchemaForm
                                formData={formData}
                                onFormChange={handleDataChange}
                                setActiveGuidance={setActiveGuidance}
                                teamDatasets={teamDatasets}
                                loadingDatasets={loadingDatasets}
                            />
                            <div className="p-8 border-t border-gray-200 bg-gray-50 mt-auto">
                                <button onClick={downloadJSON} className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded shadow transition-transform active:scale-95">
                                    Download JSON
                                </button>
                            </div>
                        </div>
                    </Panel>

                    <Separator className="w-1 bg-gray-200 hover:bg-indigo-400 transition-colors cursor-col-resize" />

                    <Panel defaultSize={25} minSize={20}>
                        <GuidancePanel activeGuidance={activeGuidance} />
                    </Panel>
                </Group>
            </div>
        </div>
    );
};

export default SchemaPage;