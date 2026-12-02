import React, { useState, useMemo } from 'react';

/**
 * TeamToolSelector
 *
 * Allows dataset custodians to:
 * 1. Instantly link / unlink existing tools registered to their active team.
 * 2. Flag a new, uncatalogued tool for post-save follow-up without interrupting
 *    dataset metadata entry.
 */
export const TeamToolSelector = ({
    tools = [],
    selectedIds = [],
    onChange,
    loading = false,
    defaultExpanded = false,
    isFlagged = false,
    flaggedHint = '',
    onToggleFlag
}) => {
    const [search, setSearch] = useState('');
    const [isExpanded, setIsExpanded] = useState(defaultExpanded);
    const [hintUrl, setHintUrl] = useState(flaggedHint || '');

    const matchedExistingTool = useMemo(() => {
        const norm = (hintUrl || '').trim().toLowerCase().replace(/\/+$/, '');
        if (!norm) return null;
        return tools.find(t =>
            (t.url || '').trim().toLowerCase().replace(/\/+$/, '') === norm ||
            (t.name || '').trim().toLowerCase() === norm
        ) || null;
    }, [hintUrl, tools]);

    const filtered = useMemo(() => {
        if (!search.trim()) return tools;
        const q = search.toLowerCase();
        return tools.filter(t => 
            (t.name || '').toLowerCase().includes(q) ||
            (t.description || '').toLowerCase().includes(q) ||
            (Array.isArray(t.tech_stack) ? t.tech_stack.join(' ') : (t.tech_stack || '')).toLowerCase().includes(q)
        );
    }, [tools, search]);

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
        <div className={`bg-gray-50 p-4 rounded-lg border border-gray-200 transition-all ${isExpanded ? 'mb-8' : 'mb-3'}`}>
            <button
                type="button"
                aria-expanded={isExpanded}
                className={`w-full flex justify-between items-center cursor-pointer select-none bg-transparent border-none p-0 text-left focus:outline-none focus:ring-2 focus:ring-[#00468C] rounded ${isExpanded ? 'mb-4' : 'mb-0'}`}
                onClick={() => setIsExpanded(!isExpanded)}
            >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                        <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                            <span>🛠️</span> Link to Tools & Software
                        </h3>
                        {(selectedIds || []).length > 0 && (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                {(selectedIds || []).length} linked
                            </span>
                        )}
                        {isFlagged && (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300">
                                ⏳ Follow-up flagged
                            </span>
                        )}
                    </div>
                    {isExpanded && (
                        <p className="text-sm text-gray-600 mt-1">
                            Link analysis pipelines, scripts, or computational tools associated with this dataset.
                        </p>
                    )}
                </div>
                <div className="text-gray-500 ml-4 flex-shrink-0">
                    {isExpanded ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                    ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7"></path></svg>
                    )}
                </div>
            </button>

            {isExpanded && (
                <div className="mt-4">
                    {loading ? (
                        <p className="text-sm text-gray-500 py-3">Loading team tools...</p>
                    ) : tools.length === 0 ? (
                        <p className="text-sm text-gray-500 py-3 italic">No registered tools found for this team.</p>
                    ) : (
                        <>
                            <input
                                type="text"
                                placeholder="Search tools by name, description, or tech stack..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full p-2 mb-3 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-[#00468C] focus:outline-none bg-white"
                            />
                            <div className="max-h-60 overflow-y-auto space-y-2 border border-gray-200 rounded p-2 bg-white">
                                {filtered.length === 0 ? (
                                    <p className="text-xs text-gray-500 p-2">No matching tools.</p>
                                ) : (
                                    filtered.map((tool) => {
                                        const isChecked = (selectedIds || []).includes(tool.id);
                                        const stackStr = Array.isArray(tool.tech_stack) ? tool.tech_stack.join(', ') : (tool.tech_stack || '');
                                        return (
                                            <label
                                                key={tool.id}
                                                className={`flex items-start gap-3 p-2.5 rounded cursor-pointer transition-colors text-sm ${
                                                    isChecked ? 'bg-blue-50/70 border border-blue-200' : 'bg-white hover:bg-gray-100 border border-transparent'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => handleToggle(tool.id)}
                                                    className="mt-1 h-4 w-4 text-[#00468C] rounded border-gray-300 focus:ring-[#00468C]"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-semibold text-gray-800 block">
                                                            {tool.name || `Tool #${tool.id}`}
                                                        </span>
                                                        {tool.license && (
                                                            <span className="text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded border border-gray-200">
                                                                {tool.license}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {tool.description && (
                                                        <p className="text-xs text-gray-500 line-clamp-1 mt-0.5">
                                                            {tool.description}
                                                        </p>
                                                    )}
                                                    {stackStr && (
                                                        <span className="text-[11px] text-gray-400 font-mono">
                                                            Stack: {stackStr}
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

                    {/* Shelved Follow-up Section */}
                    {isFlagged ? (
                        <div className="mt-4 p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-900 flex items-start gap-3">
                            <span className="text-xl flex-shrink-0">⏳</span>
                            <div className="flex-1">
                                <p className="font-semibold text-blue-950 text-xs uppercase tracking-wide mb-1">
                                    Related Tool Flagged for Follow-up {flaggedHint ? `(${flaggedHint})` : ''}
                                </p>
                                <p className="text-xs text-blue-800 leading-relaxed">
                                    Thanks for flagging that there is a related tool. Please continue with your changes to the dataset metadata. When you have finished and saved the metadata, you will be taken to the tool page where you can include information about the tool and link it back to this dataset.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => onToggleFlag && onToggleFlag('')}
                                className="text-xs text-blue-600 hover:text-blue-800 underline font-medium flex-shrink-0 ml-2"
                            >
                                Remove flag
                            </button>
                        </div>
                    ) : (
                        <div className="mt-3 pt-3 border-t border-gray-200/80 space-y-2">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <input
                                    type="text"
                                    value={hintUrl}
                                    onChange={(e) => setHintUrl(e.target.value)}
                                    placeholder="Optional: paste tool URL or name (e.g. https://github.com/...)"
                                    className="flex-1 p-1.5 px-2.5 border border-gray-300 rounded text-xs focus:ring-2 focus:ring-[#00468C] focus:outline-none bg-white"
                                />
                                <button
                                    type="button"
                                    onClick={() => onToggleFlag && onToggleFlag(hintUrl.trim())}
                                    className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#00468C] hover:text-blue-800 hover:underline bg-white border border-blue-200 rounded-md px-3 py-1.5 shadow-2xs transition-colors flex-shrink-0"
                                >
                                    <span>➕</span> Flag a new tool to create for this dataset
                                </button>
                            </div>
                            {matchedExistingTool && (
                                <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-md text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                        <strong>Already exists:</strong> "{matchedExistingTool.name}" is already in your team's tools.
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const set = new Set(selectedIds || []);
                                            set.add(matchedExistingTool.id);
                                            onChange(Array.from(set));
                                            setHintUrl('');
                                        }}
                                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition-colors"
                                    >
                                        {(selectedIds || []).includes(matchedExistingTool.id) ? '✓ Already Linked' : 'Link Existing Instead'}
                                    </button>
                                </div>
                            )}
                            <div className="flex justify-end">
                                <span className="text-[11px] text-gray-400 italic">
                                    Will prompt after saving this dataset
                                </span>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default TeamToolSelector;
