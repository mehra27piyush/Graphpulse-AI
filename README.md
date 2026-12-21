# GraphPulse AI: Dynamic Task-Graph & Workload Copilot

> **"Missed one day? See what falls next."**  
> A deterministic, client-side dependency-aware scheduling and rescue-planning copilot for syllabus, exam, and multi-stage project workloads.

---

## Abstract & Core Thesis

Academic and engineering schedules rarely fail from a single missing hour; they fail from **unmodeled prerequisite cascades**. Conventional to-do lists treat tasks as independent flat items, while calendar-first planners break down when a missed day invalidates downstream deadlines.

**GraphPulse AI** models coursework as a directed dependency graph and computes deterministic **slip propagation**, **rescue plans**, and **workload pressure** locally in the browser—with zero authentication walls, zero backend latency, and `localStorage` persistence.

---

## Key Capabilities

* **Dependency-Aware Task Graph (`TaskGraphCanvas.tsx`):** Custom SVG visualization of tasks, prerequisite edges, and downstream blast radius when a node slips.
* **Deterministic Heuristic Scheduler (`src/engine/scheduler.ts`):** Client-side recomputation of affected chains, slack/buffer consumption, and recovery ordering without opaque LLM variance.
* **Rescue Plan Synthesis (`RescuePlan.tsx`):** Actionable re-sequencing recommendations after a missed day or capacity drop.
* **Workload HUD & Manager (`WorkloadHud.tsx`, `TaskManager.tsx`):** Real-time load inspection, task CRUD, and syllabus state transitions.
* **Shareable Summary Artifact (`ShareCard.tsx`):** Compact status card for rapid peer/mentor or challenge review.
* **Privacy-First Local Persistence (`src/utils/storage.ts`):** Zero-login operation backed by `localStorage` and deterministic date helpers (`src/utils/dates.ts`).

---

## System Architecture

```text
Graphpulse-AI/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── .gitignore
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── index.css
    ├── types/index.ts
    ├── data/sampleSyllabus.ts
    ├── engine/
    │   ├── scheduler.ts          # Core DAG propagation & heuristic rescue engine
    │   └── scheduler.test.ts     # Automated scheduling invariants & edge cases
    ├── components/
    │   ├── TaskGraphCanvas.tsx   # Custom SVG dependency graph renderer
    │   ├── TaskManager.tsx       # Task creation, editing & completion controls
    │   ├── WorkloadHud.tsx       # Capacity & pressure telemetry
    │   ├── RescuePlan.tsx        # Recovery sequencing view
    │   └── ShareCard.tsx         # Exportable/shareable progress summary
    └── utils/
        ├── dates.ts            # Deterministic date arithmetic
        └── storage.ts          # localStorage serialization & hydration
```

---

## Scheduling Model & Design Guarantees

1. **Determinism Over Stochasticity:** Given identical graph state, completion flags, and missed-day inputs, the scheduler produces identical downstream impact sets—essential for auditability and unit testing.
2. **Explainable Cascade Tracing:** Every rescued or deferred item is traceable to explicit upstream dependencies rather than black-box rescoring.
3. **Zero-Friction Reproducibility:** Runs entirely on the client (React 19 + TypeScript + Vite + Tailwind CSS), eliminating server cold starts and credential barriers during evaluation.

---

## Getting Started

### Prerequisites
* Node.js (LTS recommended) and `npm`

### Installation & Local Development
```bash
npm install
npm run dev
```

### Production Build & Verification
```bash
npm run build
npm test
```

---

## Scope, Assumptions & Limitations

* **Client-Only State:** Persistence is scoped to browser `localStorage`; cross-device sync and multi-user collaboration are intentionally out of scope.
* **Heuristic vs. Exact Optimization:** Priority/rescue ordering uses deterministic heuristics suited for interactive UI responsiveness rather than multi-resource Integer Linear Programming (ILP) solvers.
* **Cycle & Input Hygiene:** Syllabus graphs are expected to represent valid prerequisite structures; malformed external imports should be validated at the boundary.

---

## Repository & Submission Notes

* **Repository:** `[https://github.com/mehra27piyush/Graphpulse-AI](https://github.com/mehra27piyush/Graphpulse-AI)` (branch: `main`)[span_0](start_span)[span_0](end_span)[span_1](start_span)[span_1](end_span)[span_2](start_span)[span_2](end_span)
* **Build Artifacts:** `node_modules/` and `dist/` are excluded via `.gitignore` to keep source history clean; generate `dist/` via `npm run build` prior to static hosting[span_3](start_span)[span_3](end_span).
*
