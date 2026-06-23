# LineHold Refund Agent

LineHold is a fully functional AI customer support agent for e-commerce refunds. It uses a raw function-calling agent loop, 15 mock CRM profiles, a strict refund policy document, a React/Vite customer support console, browser voice controls, and a live admin dashboard that shows the agent reasoning trace in real time.

The demo is built for the challenge prompt: the agent can approve a normal refund, deny a policy violation while "holding the line", and escalate a risky-but-otherwise-eligible request to manual review.

## What was completed

- Added a 15-profile CRM database with realistic order types: physical goods, digital products, subscriptions, final-sale items, chargebacks, prior refunds, lost shipments, price adjustments, and duplicate refund states.
- Added a strict policy document with rule IDs from `P0` through `P6`.
- Built a backend agent loop that dynamically calls tools for request normalization, CRM lookup, order lookup, retry recovery, policy retrieval, deterministic policy evaluation, action execution, and customer reply composition.
- Added live Server-Sent Events reasoning logs for the admin panel.
- Rebuilt the frontend from vanilla HTML/CSS/DOM scripting into a component-based React UI powered by Vite and Lucide icons.
- Added customer chat, scenario shortcuts, reset flow, browser speech-to-text input, and optional text-to-speech replies.
- Improved the UI/UX with CRM context, visible risk chips, optimized panel layouts, a professional case summary band, composer prompt suggestions, decision cards, policy citations, validator rationale, action status, confidence, and newest-first tool logs.
- Hardened API validation for malformed JSON, oversized payloads, blank chat messages, missing order IDs, and demo reset behavior.
- Added a self-contained smoke test that starts the local server, verifies approve/deny/escalate paths, and shuts the server down.

## Run locally

Requirements:

- Node.js 20 or newer
- npm

Install dependencies:

```bash
npm install
```

Build the React UI into `public/`:

```bash
npm run build
```

Start the app:

```bash
npm start
```

Open:

```text
http://localhost:3000
```

For frontend development, run the API server and Vite dev server in two terminals:

```bash
npm start
```

```bash
npm run dev
```

Then open:

```text
http://127.0.0.1:5173
```

If your API server is on another port:

```bash
API_PROXY_TARGET=http://127.0.0.1:3737 npm run dev
```

On Windows PowerShell:

```powershell
$env:API_PROXY_TARGET="http://127.0.0.1:3737"; npm run dev
```

Use another port:

```bash
node server.js --port 3737
```

Open:

```text
http://localhost:3737
```

## Test

Run the smoke test:

```bash
npm test
```

By default the test starts the app on port `3999`, runs three refund scenarios, and stops the server. To test a server that is already running:

```bash
BASE_URL=http://localhost:3000 npm test
```

On Windows PowerShell:

```powershell
$env:BASE_URL="http://localhost:3000"; npm test
```

## Demo scenarios

Use the scenario buttons in the chat header.

| Scenario | Customer | Expected result | What to show |
| --- | --- | --- | --- |
| Standard | Maya Chen, `C-1001` | `APPROVE` | Unopened physical item inside 30 days. Action becomes a cash refund. |
| Violation | Liam Carter, `C-1008` | `DENY` | Missing order ID causes failed exact lookup, retry candidate search, accessed digital item, then denial under `P2.1` and `P2.3`. |
| Risk Review | Elena Petrova, `C-1007` | `ESCALATE` | Item is eligible, but high risk and 4 refunds in 90 days trigger `P0.2` manual review. |

Voice input uses the browser Web Speech API when supported. The `Speak` toggle uses `speechSynthesis` to read the agent response aloud.

## Architecture

```text
.
|-- data/
|   |-- crm.json                 # 15 mock CRM profiles and orders
|   `-- refund-policy.md         # Strict refund policy with rule IDs
|-- frontend/
|   |-- index.html               # Vite entrypoint
|   |-- vite.config.js           # React build and API proxy config
|   `-- src/
|       |-- App.jsx              # Component-based support console
|       |-- main.jsx             # React root
|       `-- styles.css           # Responsive operational UI
|-- public/
|   |-- index.html               # Built production UI
|   `-- assets/                  # Built JS/CSS assets
|-- scripts/
|   `-- smoke-test.js            # Self-starting approve/deny/escalate verification
|-- src/
|   |-- agent.js                 # Raw function-calling loop and log stream
|   |-- policyEvaluator.js       # Deterministic policy validator
|   |-- store.js                 # In-memory CRM and policy store
|   `-- tools.js                 # Tool registry used by the agent
|-- package.json
|-- server.js                    # HTTP API and static file server
`-- README.md
```

## Agent loop

The backend intentionally uses raw function calling so reviewers can inspect every step without framework magic:

1. `normalize_refund_request` extracts order ID, reason, condition claims, and risk signals.
2. `lookup_customer_profile` loads the selected CRM profile.
3. `get_order_by_id` verifies the exact order.
4. If exact lookup fails, `search_candidate_orders` retries against CRM order history.
5. `retrieve_policy_sections` fetches relevant policy sections from `data/refund-policy.md`.
6. `evaluate_refund_policy` returns `APPROVE`, `DENY`, or `ESCALATE`.
7. `execute_refund_action` processes the constrained action: cash refund, store credit, denial record, or manual review ticket.
8. `compose_customer_reply` writes the final customer-facing response with policy citations.

Every tool call emits a log event to `/api/logs/stream`, and the admin panel renders those events live.

## API

- `GET /api/customers` returns CRM profiles for the UI.
- `GET /api/policy` returns the strict refund policy document.
- `GET /api/logs` returns recent reasoning events.
- `GET /api/logs/stream` streams live reasoning events over SSE.
- `POST /api/chat` runs the refund agent. Body: `{ "customerId": "C-1001", "message": "..." }`.
- `POST /api/reset` restores CRM data and clears the live reasoning stream.

## Loom walkthrough outline

Target length: 7 to 10 minutes.

1. Show the UI: CRM queue, chat, scenario controls, decision panel, and live reasoning logs.
2. Run `Standard`. Show approval, refund action, citations, and validator rationale.
3. Run `Violation`. Highlight the failed exact order lookup, retry through candidate search, digital access evidence, and firm denial.
4. Run `Risk Review`. Show the underlying eligibility and the `P0.2` manual review gate.
5. Demonstrate voice input/output if your browser supports Web Speech APIs.
6. Code tour: `server.js`, `src/agent.js`, `src/tools.js`, `src/policyEvaluator.js`, `data/refund-policy.md`, and `frontend/src/App.jsx`.
7. Run or mention `npm test`.
8. Close with the public GitHub repository link and Loom or Google Drive video link.

## Submission checklist

- Record the 7-10 minute Loom or Google Drive walkthrough.
- Push this folder to a public GitHub repository.
- Replace this placeholder before submission:

```text
https://github.com/your-user/linehold-refund-agent
```
