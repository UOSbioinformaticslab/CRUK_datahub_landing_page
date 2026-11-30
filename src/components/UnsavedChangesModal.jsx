import React from 'react';

/**
 * UnsavedChangesModal
 *
 * CRUK branded confirmation dialog displayed when a user attempts
 * to navigate away with unpersisted form modifications.
 */
export const UnsavedChangesModal = ({
    isOpen,
    onStay,
    onDiscard,
    onSaveAndLeave = null,
    recordType = 'record'
}) => {
    if (!isOpen) return null;

    const isSandbox = localStorage.getItem('isSandboxTeam') === 'true';

    return (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div 
                className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 text-left border border-gray-100 transform transition-all scale-100"
                role="dialog"
                aria-modal="true"
                aria-labelledby="unsaved-modal-title"
            >
                {/* Header Icon + Title */}
                <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center flex-shrink-0">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                    </div>
                    <div>
                        <h3 id="unsaved-modal-title" className="text-xl font-bold text-gray-900">
                            Unsaved Changes
                        </h3>
                        <p className="mt-2 text-sm text-gray-600 leading-relaxed">
                            You have modified this {recordType} without saving. If you leave now, your new inputs and changes will be lost.
                        </p>
                    </div>
                </div>

                {/* Sandbox Info Callout */}
                {isSandbox ? (
                    <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-normal flex items-start gap-2">
                        <span className="text-base flex-shrink-0">🏖️</span>
                        <div>
                            <span className="font-semibold block">Viewing in Sandbox Mode:</span>
                            Saving to the database is disabled, but you can click <strong>"Stay on Page"</strong> and use <strong>"Export Progress JSON"</strong> to download a copy of your work locally.
                        </div>
                    </div>
                ) : null}

                {/* Action Buttons */}
                <div className="mt-6 flex flex-col sm:flex-row-reverse gap-2 sm:gap-3">
                    <button
                        type="button"
                        onClick={onStay}
                        className="w-full sm:w-auto px-5 py-2.5 bg-[#00468C] hover:bg-blue-800 text-white font-semibold rounded-lg text-sm transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                    >
                        Stay on Page
                    </button>

                    {onSaveAndLeave && !isSandbox && (
                        <button
                            type="button"
                            onClick={onSaveAndLeave}
                            className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-lg text-sm transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
                        >
                            Save Draft & Leave
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onDiscard}
                        className="w-full sm:w-auto px-4 py-2.5 bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 font-medium rounded-lg text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-gray-300"
                    >
                        Discard & Leave
                    </button>
                </div>
            </div>
        </div>
    );
};

export default UnsavedChangesModal;
