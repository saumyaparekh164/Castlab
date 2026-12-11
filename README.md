# CastLab

A private research workspace for Chitosan × Geopolymer. The repository contains a Next.js UI and FastAPI service, with a separate durable-job worker for cloud deployment.

## Local demonstration

Use Node.js 22 or newer and Python 3.12. The demo seeds a clearly labelled sample project and stores changes in local SQLite and disk files. It is intentionally available only as a local preview.

In one PowerShell terminal:

```powershell
py -3.12 -m pip install -r requirements.txt
$env:LAB_DEMO = '1'
py -3.12 -m uvicorn backend.main:app --host 127.0.0.1 --port 8080
```

In a second terminal:

```powershell
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [CastLab at localhost](http://127.0.0.1:3000). Use the account menu to switch between demo collaborators. Demo figures and photographs are illustrative. Start with a new data directory via `LAB_DATA_DIR` for an isolated rehearsal. Never enable demo mode on an internet-facing service.

## Private managed cloud

1. Create a Supabase project and a private Storage bucket named `lab-originals`. Configure SMTP and redirect allowlists for the app origin. Disable public user signups. Create the initial collaborator’s confirmed account using Supabase Auth.
2. Create the `castlab-private` Render environment group and set the backend values from `.env.example`. Use the backend-only Postgres connection with TLS and the private Storage service key. Set `LAB_DEMO=0` and configure `LAB_FIRST_MEMBER_EMAIL` for the initial collaborator. Existing deployments can keep their legacy bootstrap setting. API routes authenticate through Supabase and check project membership. Application tables have RLS enabled and browser roles have no direct access.
3. Deploy the FastAPI and worker services from `render.yaml`. Set the frontend variables in the Next.js deployment on Vercel. Point `LAB_API_URL` and `NEXT_PUBLIC_LAB_API_URL` to the HTTPS API origin. The browser uses the direct API origin for photo uploads. Set `LAB_PUBLIC_URL` on the API to the exact frontend origin. Use separate provider secrets for the backend and public client. Never put the service role key or database URL in any variable with a `NEXT_PUBLIC_` prefix.
4. Sign in with the initial collaborator’s account and invite the team from Project settings. Every invited collaborator can edit project records, upload and download files, and invite colleagues. Access revocation is handled in the private hosting environment by removing the user’s project membership. Only members can read records or files through the authenticated API.
5. Back up PostgreSQL and the private bucket independently. Restore the database and originals together into a separate private environment and compare a casting-day export against the source. Verify the private membership boundary, email delivery, phone camera access on HTTPS, and representative upload sizes before using real records.

## Finding your way around

- **Today** opens the casting schedule, tests and recent changes. **Casting** opens batches, specimen tracking and photographs.
- **Results**, **Crack healing**, and **Files** open the corresponding lab work and exports.
- **Lab tools** opens formulations, material lots, the mix calculator, DOE, calibration and analysis tools.
- **Activity** shows who changed each record and its revisions. **Find anything** or `Ctrl+K` opens quick actions and common records.

## Research workflow

- Configure design fields, units and protocols before reviewing a DOE import. Native Design-Expert import keeps the original .dxpx, source run order, blocks, factor units and imported response cells.
- In **Lab tools → Experiment design (DOE)**, import a native Design-Expert `.dxpx` project and check its factor units and run selection, or save the project-specific chitosan pilot and download its native `.dxpx` file. Original response values remain references. Pilot settings are screening assumptions, and the template does not contain measured data.
- Register each independent mix as its own batch. Record planned and weighed quantities by material and lot, and enter the actual casting date before confirming a batch as cast. Register each specimen and record its curing conditions as dated events. Enable automatic compressive-strength calculation on a method that uses force in N and measured loaded area in mm².
- Freeze a dataset from recorded tests. Comparisons weight independent batches equally and calculate a Welch interval when the batch data support it. Blocked comparisons pair treatments within the same DOE block, or casting date for non-DOE batches. A report pins its dataset and analysis revisions before exporting its interpretation and reproducibility package. The regression tools use standardised independent numeric factors and screen for aliasing with casting dates and lot sets. The two-factor surface masks points outside the observed convex hull and can rank the supported evaluation grid. Evidence bundles include exact dependency versions and a script to recompute analyses and 300 DPI figures.
- Capture simulated and real records in separate environments. Use documented material fractions, density bases and environmental factors. The DOE tools schedule saved matrices. The optimiser ranks supplied feasible candidates. A candidate with modelled outcomes still needs independent confirmation. Image processing saves a proposed measurement for a researcher to check against the photograph. Scanned documents require Tesseract on the worker. Text PDFs and Office files use their existing text and cells.

## Checks

Run `npm run typecheck`, `npm run build` and `py -3.12 -m unittest discover -s tests`.
