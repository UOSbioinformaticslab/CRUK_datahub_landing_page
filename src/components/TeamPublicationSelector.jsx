import React, { useState, useMemo } from 'react';

/**
 * TeamPublicationSelector
 *
 * Allows dataset custodians to:
 * 1. Instantly link / unlink existing publications entered by their active team.
 * 2. Flag a new, uncatalogued publication for post-save follow-up without interrupting
 *    dataset metadata entry.
 */
export const TeamPublicationSelector = ({
    publications = [],
    selectedLinks = [],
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
    const [hintDoi, setHintDoi] = useState(flaggedHint || '');

    const normalizedLinks = useMemo(() => {
        if (Array.isArray(selectedLinks) && selectedLinks.length > 0) {
            return selectedLinks;
        }
        return (selectedIds || []).map(id => ({ publication_id: id, link_type: 'USING' }));
    }, [selectedLinks, selectedIds]);

    const linkMap = useMemo(() => {
        const map = new Map();
        normalizedLinks.forEach(l => map.set(l.publication_id, l.link_type || 'USING'));
        return map;
    }, [normalizedLinks]);

    const normalizeDoi = (val) => (val || '').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').toLowerCase();

    const matchedExistingPub = useMemo(() => {
        const norm = normalizeDoi(hintDoi);
        if (!norm) return null;
        return publications.find(p => normalizeDoi(p.paper_doi) === norm) || null;
    }, [hintDoi, publications]);

    const filtered = useMemo(() => {
        if (!search.trim()) return publications;
        const q = search.toLowerCase();
        return publications.filter(p => 
            (p.paper_title || '').toLowerCase().includes(q) ||
            (p.paper_doi || '').toLowerCase().includes(q) ||
            (p.journal_name || '').toLowerCase().includes(q) ||
            (p.year_of_publication || '').toLowerCase().includes(q)
        );
    }, [publications, search]);

    const handleToggle = (id) => {
        if (linkMap.has(id)) {
            onChange(normalizedLinks.filter(l => l.publication_id !== id));
        } else {
            onChange([...normalizedLinks, { publication_id: id, link_type: 'USING' }]);
        }
    };

    const handleLinkTypeChange = (id, newLinkType) => {
        onChange(
            normalizedLinks.map(l =>
                l.publication_id === id ? { ...l, link_type: newLinkType } : l
            )
        );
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
                            <span>📄</span> Link to Publications
                        </h3>
                        {normalizedLinks.length > 0 && (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                {normalizedLinks.length} linked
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
                            Link published papers, preprints, or journal articles describing or citing this dataset.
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
                        <p className="text-sm text-gray-500 py-3">Loading team publications...</p>
                    ) : publications.length === 0 ? (
                        <p className="text-sm text-gray-500 py-3 italic">No registered publications found for this team.</p>
                    ) : (
                        <>
                            <input
                                type="text"
                                placeholder="Search publications by title, journal, or DOI..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full p-2 mb-3 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-[#00468C] focus:outline-none bg-white"
                            />
                            <div className="max-h-60 overflow-y-auto space-y-2 border border-gray-200 rounded p-2 bg-white">
                                {filtered.length === 0 ? (
                                    <p className="text-xs text-gray-500 p-2">No matching publications.</p>
                                ) : (
                                    filtered.map((pub) => {
                                        const isChecked = linkMap.has(pub.id);
                                        const currentLinkType = linkMap.get(pub.id) || 'USING';
                                        return (
                                            <div
                                                key={pub.id}
                                                className={`flex items-start gap-3 p-2.5 rounded transition-colors text-sm ${
                                                    isChecked ? 'bg-blue-50/70 border border-blue-200' : 'bg-white hover:bg-gray-100 border border-transparent'
                                                }`}
                                            >
                                                <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={() => handleToggle(pub.id)}
                                                        className="mt-1 h-4 w-4 text-[#00468C] rounded border-gray-300 focus:ring-[#00468C]"
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <span className="font-semibold text-gray-800 block">
                                                            {pub.paper_title || `Publication #${pub.id}`}
                                                        </span>
                                                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-gray-500">
                                                            {pub.journal_name && (
                                                                <span className="italic text-gray-600 font-medium">
                                                                    {pub.journal_name}
                                                                </span>
                                                            )}
                                                            {pub.year_of_publication && (
                                                                <span>({pub.year_of_publication})</span>
                                                            )}
                                                            {pub.paper_doi && (
                                                                <span className="font-mono text-[11px] text-blue-600">
                                                                    DOI: {pub.paper_doi}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </label>
                                                {isChecked && (
                                                    <select
                                                        value={currentLinkType}
                                                        onChange={(e) => handleLinkTypeChange(pub.id, e.target.value)}
                                                        aria-label={`Link type for ${pub.paper_title || pub.id}`}
                                                        className="mt-0.5 px-2 py-1 border border-blue-300 rounded bg-white text-xs font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#00468C] shrink-0"
                                                    >
                                                        <option value="USING">Using dataset</option>
                                                        <option value="ABOUT">About dataset</option>
                                                        <option value="UNKNOWN">Unknown</option>
                                                    </select>
                                                )}
                                            </div>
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
                                    Related Publication Flagged for Follow-up {flaggedHint ? `(${flaggedHint})` : ''}
                                </p>
                                <p className="text-xs text-blue-800 leading-relaxed">
                                    Thanks for flagging that there is a related publication. Please continue with your changes to the dataset metadata. When you have finished and saved the metadata, you will be taken to the publication page where you can include information about the publication and link it back to this dataset.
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
                                    value={hintDoi}
                                    onChange={(e) => setHintDoi(e.target.value)}
                                    placeholder="Optional: paste DOI to check duplicates (e.g. 10.1038/...)"
                                    className="flex-1 p-1.5 px-2.5 border border-gray-300 rounded text-xs focus:ring-2 focus:ring-[#00468C] focus:outline-none bg-white"
                                />
                                <button
                                    type="button"
                                    onClick={() => onToggleFlag && onToggleFlag(hintDoi.trim())}
                                    className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#00468C] hover:text-blue-800 hover:underline bg-white border border-blue-200 rounded-md px-3 py-1.5 shadow-2xs transition-colors flex-shrink-0"
                                >
                                    <span>➕</span> Flag a new publication to create for this dataset
                                </button>
                            </div>
                            {matchedExistingPub && (
                                <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-md text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                        <strong>Already exists:</strong> "{matchedExistingPub.paper_title || matchedExistingPub.paper_doi}" is already in your team's publications.
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const set = new Set(selectedIds || []);
                                            set.add(matchedExistingPub.id);
                                            onChange(Array.from(set));
                                            setHintDoi('');
                                        }}
                                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition-colors"
                                    >
                                        {(selectedIds || []).includes(matchedExistingPub.id) ? '✓ Already Linked' : 'Link Existing Instead'}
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

export default TeamPublicationSelector;
