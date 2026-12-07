import React, { useState, useEffect, useCallback, useMemo } from 'react';
import uiHelpCopy from '../utils/uiHelpCopy.json';

const API_BASE_URL = (import.meta.env.VITE_BACKEND_URL || "http://localhost:8000").replace(/\/+$/, '');

const testRuleAgainstText = (rule, sampleText) => {
    if (!sampleText || !sampleText.trim()) return null;
    try {
        const flags = rule.case_sensitive ? '' : 'i';
        if (rule.negative_pattern) {
            const negRegex = new RegExp(rule.negative_pattern, flags);
            if (negRegex.test(sampleText)) {
                return { matched: false, reason: 'Blocked by negative_pattern' };
            }
        }
        const posRegex = new RegExp(rule.pattern, flags);
        const match = sampleText.match(posRegex);
        if (match) {
            return { matched: true, reason: `Matched "${match[0]}"` };
        }
        return { matched: false, reason: 'No match' };
    } catch (e) {
        return { matched: false, reason: `Invalid JS regex: ${e.message}` };
    }
};

const getGroupId = (filterId) => {
    const parts = String(filterId).split('_');
    // Topography groups are 0_0_0_X (4 parts); Data Type top-level groups are 0_2_X (3 parts)
    const sliceLen = parts[1] === '2' ? 3 : 4;
    return parts.slice(0, sliceLen).join('_');
};

const TopographyRuleCoveragePanel = () => {
    const [axis, setAxis] = useState('topography'); // 'topography' | 'histology' | 'data_type'
    const [coverage, setCoverage] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [openGroupIds, setOpenGroupIds] = useState(new Set());
    const [expandedRuleRowIds, setExpandedRuleRowIds] = useState(new Set());
    const [copiedId, setCopiedId] = useState(null);
    const [sampleTextByRule, setSampleTextByRule] = useState({});

    const fetchCoverage = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const token = localStorage.getItem('token');
            const endpoint = axis === 'histology'
                ? `${API_BASE_URL}/datasets/filter-rules/histology-coverage`
                : axis === 'data_type'
                    ? `${API_BASE_URL}/datasets/filter-rules/data-type-coverage`
                    : `${API_BASE_URL}/datasets/filter-rules/coverage`;
            const res = await fetch(endpoint, {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            const data = await res.json();
            setCoverage(data);
            // Start with only the top-level group headers visible (sub-codes collapsed)
            setOpenGroupIds(new Set());
            setExpandedRuleRowIds(new Set());
        } catch (err) {
            setError(err.message || 'Failed to load ICD-O rule coverage.');
        } finally {
            setLoading(false);
        }
    }, [axis]);

    useEffect(() => {
        fetchCoverage();
    }, [fetchCoverage]);

    const groupedSections = useMemo(() => {
        if (!coverage?.items) return [];

        const matchesFilters = (item) => {
            const q = query.trim().toLowerCase();
            if (!q) return true;
            return (
                item.filter_id.toLowerCase().includes(q) ||
                item.label.toLowerCase().includes(q)
            );
        };

        const groupMap = new Map();
        for (const item of coverage.items) {
            const gId = getGroupId(item.filter_id);
            if (!groupMap.has(gId)) {
                groupMap.set(gId, { group: null, children: [] });
            }
            const entry = groupMap.get(gId);
            if (item.level === 'group') {
                entry.group = item;
            } else {
                entry.children.push(item);
            }
        }

        const sections = [];
        for (const [gId, entry] of groupMap.entries()) {
            const groupItem = entry.group || {
                filter_id: gId,
                label: gId,
                level: 'group',
                covered: false,
                rules: []
            };
            const matchingChildren = entry.children.filter(matchesFilters);
            const groupMatches = matchesFilters(groupItem);
            if (groupMatches || matchingChildren.length > 0) {
                sections.push({
                    group: groupItem,
                    children: matchingChildren,
                    totalChildren: entry.children.length,
                    coveredChildren: entry.children.filter(c => c.covered).length
                });
            }
        }
        return sections;
    }, [coverage, query]);

    const toggleGroupConcertina = (groupId) => {
        setOpenGroupIds(prev => {
            const next = new Set(prev);
            if (next.has(groupId)) next.delete(groupId);
            else next.add(groupId);
            return next;
        });
    };

    const toggleRuleDetails = (filterId) => {
        setExpandedRuleRowIds(prev => {
            const next = new Set(prev);
            if (next.has(filterId)) next.delete(filterId);
            else next.add(filterId);
            return next;
        });
    };

    const expandAllGroups = () => {
        setOpenGroupIds(new Set(groupedSections.map(s => s.group.filter_id)));
    };

    const collapseAllGroups = () => {
        setOpenGroupIds(new Set());
    };

    const handleCopy = (key, obj) => {
        navigator.clipboard.writeText(JSON.stringify(obj, null, 2));
        setCopiedId(key);
        setTimeout(() => setCopiedId(null), 1800);
    };

    const renderRuleDetails = (item) => {
        if (!expandedRuleRowIds.has(item.filter_id)) return null;
        return (
            <div className="px-4 pb-4 pt-2 bg-gray-50 border-t border-gray-100 space-y-3">
                {item.rules.length === 0 ? (
                    <div className="p-3 rounded border border-rose-200 bg-rose-50 text-rose-800">
                        No rule in <span className="font-mono">helpers/filter_rules.json</span> references{' '}
                        <span className="font-mono font-semibold">{item.filter_id}</span>.
                    </div>
                ) : (
                    item.rules.map((rule, rIdx) => {
                        const ruleKey = `${item.filter_id}_${rIdx}`;
                        const sampleText = sampleTextByRule[ruleKey] || '';
                        const testResult = testRuleAgainstText(rule, sampleText);
                        return (
                            <div key={ruleKey} className="p-3 rounded-lg border border-gray-200 bg-white space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="font-bold text-gray-900">
                                        {rule.name || rule.matched_term || 'Rule'}
                                        <span className="ml-2 text-[10px] font-normal text-gray-500">
                                            case_sensitive: {String(rule.case_sensitive)}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleCopy(ruleKey, rule)}
                                        className="px-2 py-0.5 text-[11px] rounded border border-gray-300 bg-gray-50 hover:bg-gray-100 text-gray-700 font-medium"
                                    >
                                        {copiedId === ruleKey ? 'Copied!' : 'Copy JSON'}
                                    </button>
                                </div>

                                <div>
                                    <div className="text-[10px] font-semibold text-gray-500 uppercase">pattern</div>
                                    <pre className="mt-0.5 p-2.5 rounded bg-slate-50 text-slate-900 border border-slate-200 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all">
                                        {rule.pattern}
                                    </pre>
                                </div>

                                {rule.negative_pattern && (
                                    <div>
                                        <div className="text-[10px] font-semibold text-gray-500 uppercase">negative_pattern</div>
                                        <pre className="mt-0.5 p-2.5 rounded bg-rose-50 text-rose-950 border border-rose-200 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all">
                                            {rule.negative_pattern}
                                        </pre>
                                    </div>
                                )}

                                {rule.rationale && (
                                    <div className="text-[11px] text-gray-600">
                                        <span className="font-semibold">Rationale:</span> {rule.rationale}
                                    </div>
                                )}

                                {/* Live Regex Tester */}
                                <div className="pt-1 flex flex-wrap items-center gap-2">
                                    <input
                                        type="text"
                                        value={sampleText}
                                        onChange={(e) => setSampleTextByRule(prev => ({ ...prev, [ruleKey]: e.target.value }))}
                                        placeholder="Test sample text against this regex..."
                                        className="flex-1 min-w-[220px] bg-white border border-gray-300 rounded px-2.5 py-1 text-[11px] text-gray-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                    />
                                    {testResult && (
                                        <span
                                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                                testResult.matched
                                                    ? 'bg-emerald-100 text-emerald-800'
                                                    : 'bg-gray-100 text-gray-700'
                                            }`}
                                        >
                                            {testResult.reason}
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        );
    };

    if (loading && !coverage) {
        return (
            <div className="p-8 text-center text-xs text-gray-500">
                Loading ICD-O rule coverage...
            </div>
        );
    }

    if (error) {
        return (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs flex items-center justify-between">
                <span>Failed to load rule coverage: {error}</span>
                <button
                    type="button"
                    onClick={fetchCoverage}
                    className="px-2.5 py-1 bg-white border border-rose-300 rounded text-rose-800 font-semibold hover:bg-rose-100"
                >
                    Retry
                </button>
            </div>
        );
    }

    if (!coverage) return null;

    const s = coverage.summary || {};

    return (
        <div className="space-y-4">
            <p className="text-xs text-indigo-950 bg-indigo-50/70 border border-indigo-200 rounded-lg p-3 leading-relaxed">
                <strong>What is shown:</strong> {uiHelpCopy.filterTelemetry.tabs.coverage.whatIsShown}{' '}
                <strong>The point:</strong> {uiHelpCopy.filterTelemetry.tabs.coverage.thePoint}{' '}
                <strong>How to interact:</strong> {uiHelpCopy.filterTelemetry.tabs.coverage.howToInteract}
            </p>

            {/* Axis Switcher, Concertina Controls & Search */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg border border-gray-200">
                        <button
                            type="button"
                            onClick={() => setAxis('topography')}
                            className={`px-3 py-1 rounded text-xs font-semibold transition-all ${
                                axis === 'topography'
                                    ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            ICD-O Topography (142)
                        </button>
                        <button
                            type="button"
                            onClick={() => setAxis('histology')}
                            className={`px-3 py-1 rounded text-xs font-semibold transition-all ${
                                axis === 'histology'
                                    ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            ICD-O Histology (49)
                        </button>
                        <button
                            type="button"
                            onClick={() => setAxis('data_type')}
                            className={`px-3 py-1 rounded text-xs font-semibold transition-all ${
                                axis === 'data_type'
                                    ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            Data Types (127)
                        </button>
                    </div>

                    {(axis === 'topography' || axis === 'data_type') && (
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={expandAllGroups}
                                className="px-2 py-1 text-[11px] font-medium bg-white border border-gray-300 rounded hover:bg-gray-50 text-gray-700"
                            >
                                Expand All
                            </button>
                            <button
                                type="button"
                                onClick={collapseAllGroups}
                                className="px-2 py-1 text-[11px] font-medium bg-white border border-gray-300 rounded hover:bg-gray-50 text-gray-700"
                            >
                                Collapse All
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Query ICD-O code, label, or ID (e.g. C18, C40, Bones)..."
                        className="bg-white border border-gray-300 rounded-md px-3 py-1.5 text-xs text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-72 shadow-sm"
                    />
                    <button
                        type="button"
                        onClick={fetchCoverage}
                        className="px-2.5 py-1.5 text-xs font-medium bg-white border border-gray-300 rounded-md hover:bg-gray-50 text-gray-700"
                    >
                        Refresh
                    </button>
                </div>
            </div>

            {/* Concertina Grouped Results */}
            <div className="space-y-2">
                {groupedSections.length === 0 ? (
                    <div className="p-6 text-center text-xs text-gray-500 border border-gray-200 rounded-lg bg-white">
                        No topographies match your current filter.
                    </div>
                ) : (
                    groupedSections.map(({ group, children, totalChildren, coveredChildren }) => {
                        const isGroupOpen = openGroupIds.has(group.filter_id);
                        const isGroupRuleExpanded = expandedRuleRowIds.has(group.filter_id);

                        return (
                            <div key={group.filter_id} className="border border-gray-200 rounded-lg bg-white overflow-hidden">
                                {/* Top-level Group Header */}
                                <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 hover:bg-slate-100 transition-colors text-xs">
                                    <button
                                        type="button"
                                        onClick={() => toggleGroupConcertina(group.filter_id)}
                                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                                    >
                                        <span className="text-gray-600 text-base leading-none w-5 text-center flex-shrink-0">
                                            {totalChildren > 0 ? (isGroupOpen ? '▾' : '▸') : ''}
                                        </span>
                                        {!group.covered && (
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase flex-shrink-0 bg-rose-100 text-rose-800">
                                                Missing
                                            </span>
                                        )}
                                        <span className="font-mono text-[11px] text-gray-600 bg-white border border-gray-200 px-1.5 py-0.5 rounded flex-shrink-0">
                                            {group.filter_id}
                                        </span>
                                        <span className="font-bold text-gray-900 truncate">
                                            {group.label}
                                        </span>
                                        {totalChildren > 0 && (
                                            <span className="text-[11px] text-gray-500 flex-shrink-0">
                                                ({totalChildren} sub-codes)
                                            </span>
                                        )}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => toggleRuleDetails(group.filter_id)}
                                        className="ml-3 px-2 py-1 text-[11px] font-medium rounded border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 flex-shrink-0"
                                    >
                                        {group.rules.length} {group.rules.length === 1 ? 'rule' : 'rules'} {isGroupRuleExpanded ? '▲' : '▼'}
                                    </button>
                                </div>

                                {renderRuleDetails(group)}

                                {/* Nested Cxx Sub-codes */}
                                {isGroupOpen && children.length > 0 && (
                                    <div className="divide-y divide-gray-100 border-t border-gray-200">
                                        {children.map(child => {
                                            const isChildExpanded = expandedRuleRowIds.has(child.filter_id);
                                            return (
                                                <div key={child.filter_id} className="text-xs">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleRuleDetails(child.filter_id)}
                                                        className="w-full pl-10 pr-4 py-2 flex items-center justify-between text-left hover:bg-gray-50 transition-colors"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            {!child.covered && (
                                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-100 text-rose-800">
                                                                    Missing
                                                                </span>
                                                            )}
                                                            <span className="font-mono text-[11px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                                                {child.filter_id}
                                                            </span>
                                                            <span className="font-medium text-gray-900 truncate">
                                                                {child.label}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-2 flex-shrink-0 text-gray-500">
                                                            <span>{child.rules.length} {child.rules.length === 1 ? 'rule' : 'rules'}</span>
                                                            <span>{isChildExpanded ? '▲' : '▼'}</span>
                                                        </div>
                                                    </button>
                                                    {renderRuleDetails(child)}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default TopographyRuleCoveragePanel;
