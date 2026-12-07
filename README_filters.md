# Understanding the CRUK Datahub Filtering Engine & Telemetry
updated 7th December 2026

The website organises searches for datasets around filters by cancer type, data type and access requirements. The filters can be combined in logical expressions.
In order to ensure all datasets have filters, they are automatically suggested when datasets are uploaded using pattern matching on the text against a series of regular expressions.
This is largely effective, but not fool-proof - so to identify potential problems the website includes a page for admin filter telemetry to see when users are rejecting the automatic filters.

This document explains the dataset filtering engine, uploading filters and the automated filter recommendations, and admin filter telemetry.

---

## 1. Shared Filter Data Structures (Frontend & `basic_backend`)

Filter definitions, mappings, and recommendation rules span the database, backend helpers, and frontend:

### Backend (`basic/basic_backend`)
- **`filters` table (`models.Filter`)**: Stores the canonical filter records (`id`, `label`, `category`, `primaryGroup`, `description`, `parentId`, and `path` JSON).
- **`snomed_filters` table (`models.SnomedFilter`)**: Maps SNOMED descriptors (`snomed_descriptor`, `icdo_code`, `topography`, `filter_code`) to filter codes.
- **`cancer_term_mappings` & `cancer_term_id_mappings` (`models.CancerTermMapping`, `models.CancerTermIdMapping`)**: Map `(topography, histology)` pairs to derived `associated_terms` / `extra_filter_ids` resolved on save.
- **`datasets` (`models.Dataset.metadata_blob` / `draft_metadata_blob`)**: Stores each dataset's active/draft `datasetFilters` array.
- **`helpers/filter_rules.json`**: Single source of truth for automated recommendation regexes (`topography_rules`, `histology_rules`, `data_type_rules`, `access_rules`, `hierarchy`).
- **`helpers/topography_taxonomy.json`, `histology_taxonomy.json`, `data_type_taxonomy.json`**: Bundled canonical lists (142 topographies, 49 histology morphology groups, 127 data types) used by `helpers/audit_topography_coverage.py` and the coverage API endpoints.

### Frontend (`CRUK_datahub_landing_page/src/utils`)
- **`getFilterData.js` & `key_label_dict.json`**: Fetch and structure the canonical filter taxonomy (ICD-O Topography, ICD-O Histology, Data Types, and Access Rules).
- **`filter-setup.js`**: Central import hub that builds `filterDetailsMap` (a JavaScript `Map` for `O(1)` lookup by filter ID).
- **`uiHelpCopy.json`**: Centralized JSON for UI tooltips, hover popovers, and guidance banners across the filtering and telemetry interfaces.

---

## 2. The Dataset Filtering Engine

### User Experience
1. On the Datasets browsing page, users check or uncheck filters across **Cancer Type**, **Data Type**, and **Access**.
2. A readable boolean expression (combining `AND` / `OR`) is generated automatically as selections change.
3. Users can optionally open the **Advanced Logic Builder** to toggle `AND`/`OR` operators, wrap terms in `(` `)` brackets, remove individual tokens, or click **Reset to Auto Logic**.
4. Clicking **Find Studies** evaluates the expression and updates the displayed dataset list.

### How It Is Achieved
- **Selection State (`FilterApp.jsx`)**: Checked filter IDs are held in a React `Set` (`selectedFilters`, e.g., `0_0_2_1`).
- **AST Token Generation (`src/utils/logic-utils.js`)**:
  - `calculateLogicTokens()` builds an array of structured JSON tokens (brackets, filters, operators) rather than fragile raw strings.
  - Filters within a group (e.g. Topography or Histology) are `OR`ed together; distinct groups (e.g. Cancer Types vs. Data Types) are `AND`ed together.
  - **Parent-Child Resolution**: `includeParents()` / `plusParents()` expands selected child filters upward to include their parent IDs in the query. Because datasets with sparse metadata may only be tagged at the parent level, upload retains parent tags alongside child tags while search expands upward.
- **Safe Evaluation (`src/utils/filterLogic.js`)**:
  - `executeFilterLogic()` validates token syntax and runs a recursive-descent parser (`parseOr`, `parseAnd`, `parsePrimary`) using native JavaScript `Set` unions and intersections with exact ID matching (`f.id === token.id`). No `eval()` is used.
  - If manual edits produce invalid syntax, the UI opens the Advanced Logic Builder with an error banner prompting a reset.
- **Event Dispatch**: Matching dataset IDs are broadcast via the `apply-dataset-filters` custom browser event, which `DatasetsSection` listens for to update the table.

---

## 3. Uploading Filters & Automated Filter Recommendations

### User Experience
1. When a custodian creates or edits a dataset (`SchemaPage.jsx`), the system automatically scans the title, abstract, documentation, and other metadata in the background and surfaces recommended filters for review—without silently writing them into the saved dataset.
2. If the custodian dismisses a suggested filter and later edits other metadata fields, that dismissed filter is **not** re-suggested during the session.
3. If unreviewed suggestions are still pending when the custodian clicks **Save Draft** or **Make Active**, a modal asks whether to **Accept All & Save** or **Review Filters** (which jumps straight to the **Dataset Filters** section). There is no "Reject All" bypass.

### How It Is Achieved
- **Backend Recommendation Engine (`basic_backend/routers/datasets.py` & `helpers/filter_recommender.py`)**:
  - `POST /datasets/recommend-filters` runs `FilterRecommender.scan_metadata()` against `helpers/filter_rules.json`, covering **142** ICD-O topographies (18 groups + 124 `Cxx` codes), **49** ICD-O histology morphology groups, and **127** Data Type filters.
  - **Pan Cancer filter**: Where datasets refer to 4 or more types of cancer, or alternatively none at all, or when explicit pan/multi-cancer phrasing appears a pan-cancer filter is included.
  - **Extra Terms on Save**: The CRUK and TCGA cancer terms are generated from the other filters. In some cases e.g. 'breast cancer in men' other information is used. This is generated via`POST /datasets/extra-terms` (called by `UploadTopBar.jsx` via `src/utils/getExtra.js`) resolves `(topography, histology)` pairs against `cancer_term_mappings` / `cancer_term_id_mappings`.
- **Frontend Hook & Save Gate (`src/hooks/useFilterRecommendations.js`, `UploadTopBar.jsx`, `FilterRecommendationModal.jsx`)**:
  - A debounced `useEffect` (1500ms) triggers `handleGenerateSuggestions({ silent: true })` as metadata changes, staging novel tags in `suggestedFilters`.
  - Dismissed filter IDs are persisted per dataset in `sessionStorage` (`cruk_rejected_filters_<id>`) and excluded from subsequent scans.
  - `UploadTopBar.jsx` intercepts **Save Draft** / **Make Active** when `suggestedFilters.length > 0`, opening `FilterRecommendationModal` in `review_pending` mode.

---

## 4. Admin Filter Telemetry & Cancer Filters Explorer

### User Experience
In **Manage the Hub → Filter Telemetry**, administrators see an overview of how the recommender is performing and can switch between three sub-tabs (each with an instant hover tooltip and an inline summary explaining what is shown, why it matters, and how to interact):
1. **Rejected Filters**: Shows which recommended filters custodians dismissed most often, which datasets triggered them, the matched text snippets, and the exact regex rule JSON.
2. **Manual Additions (AI Blind Spots)**: Shows which filters custodians added by hand because the recommender missed them, with a rule-drafting modal to help create new entries for `filter_rules.json`.
3. **Rules for Filter Automation**: Lets admins see the regular expressions that underpin generation of different rules. Admins can switch between **ICD-O Topography (142)**, **ICD-O Histology (49)**, and **Data Types (127)** 
You can search any filter, view its exact `pattern` / `negative_pattern` / `rationale`, copy JSON, and test sample text live.

### How It Is Achieved
- **Frontend (`ManageHub.jsx`, `FilterTelemetryTab.jsx`, `TopographyRuleCoveragePanel.jsx`, `src/utils/filterModificationsTelemetry.js`)**:
  - Telemetry events (impressions, dismissals, manual additions) are recorded by `filterModificationsTelemetry.js` to the middlelayer service (`VITE_MIDDLELAYER_URL`, default `http://localhost:8002`).
  - `FilterTelemetryTab.jsx` queries `/filter-modifications/rejections` and `/filter-modifications/manual-additions` on the middlelayer.
  - `TopographyRuleCoveragePanel.jsx` queries `basic_backend` for live rule definitions and runs client-side `RegExp` evaluation for the live sample-text tester.
- **Backend Coverage Endpoints (`basic_backend/routers/datasets.py` & `helpers/audit_topography_coverage.py`)**:
  - `GET /datasets/filter-rules/coverage` (Topography)
  - `GET /datasets/filter-rules/histology-coverage` (Histology)
  - `GET /datasets/filter-rules/data-type-coverage` (Data Types)
  - Offline/CI verification: running `python basic/basic_backend/helpers/audit_topography_coverage.py` verifies 100% rule coverage and compiles every regex across all sections of `filter_rules.json`.
