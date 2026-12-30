# Calculator App

A full-stack calculator: a React frontend that talks over HTTP to a Go microservice, which does the arithmetic. The domain is simple on purpose, so the quality of the project shows in clear boundaries, correct edge cases, good tests, and code that is easy to read. Aim for production-quality work at a calculator's scale.

## Status

Building, in five steps. Update this section when a step is finished.

1. Done: addition end to end, with keyboard input and the loading, error, and service-unreachable states.
2. Done: subtract, multiply, divide.
3. Next: percent, square root, power.
4. Done, ahead of step 3: Docker, with one Dockerfile per side plus a compose file.
5. Final pass: follow the README from a fresh clone, regenerate the coverage reports, and check every deliverable.

## Deliverables

The project brief asks for these. All of them must be in the repository before the project is finished.

- Frontend and backend code. The brief requires the four basic operations; percent, square root, power, and Docker are optional there but in scope here.
- A root `README.md` with setup instructions, API usage with example requests and responses (errors included), and the design decisions with their reasons.
- Unit tests for both sides, and a coverage report for each that anyone can regenerate with a documented command.
- Docker files that run the frontend and backend together with one command.

## Decided

- Frontend: React with TypeScript in strict mode.
- Backend: a single Go microservice.
- The backend is the only place that calculates. The frontend handles input, display, and request state, and never computes a result itself, not even as a fallback when the API is down.
- One repository, with `frontend/` and `backend/` independently buildable and testable. They share nothing except the HTTP contract.
- Operations: add, subtract, multiply, divide, percent, square root, power. Keyboard input is supported. No history or memory keys.
- API: one operation per request, sent as `operation` plus `operands`. There is no expression parser, so chained input runs left to right: `2 + 3 × 4` gives `20`.
- Numbers: decimal, not `float64`, so `0.1 + 0.2` is exactly `0.3`. Numbers travel as JSON strings in both directions.
- Percent: `%` always divides by 100, so `200 + 10%` gives `200.1`.
- Precision: `cockroachdb/apd`, working to 34 significant digits. A response carries the full `result`, which the frontend sends back when chaining, and a `display` value rounded to 16 digits, so the frontend never rounds.
- Origin: the frontend server (Vite in development, the web server in Docker) forwards `/api` to the backend, so there is no CORS handling.
- Division by zero, including `0 ÷ 0`: status 422 with the code `division_by_zero`.
- Negative numbers: the minus key only subtracts, and an operator pressed after another replaces it. A `±` key is a candidate for step 3.
- Docker: `compose.yaml` publishes only the frontend, on `127.0.0.1:3000`. nginx serves the page and forwards `/api`. The backend image is built from `scratch`, so it has no shell. Neither container runs as root.
- Persistence: none.
- Tooling: Vite, Vitest with React Testing Library, plain CSS modules. Docker runs both services together, but each side must also run without it.

## Open: settle these with the user during planning

Do not pick one silently while writing code. Recommend an option with a short reason, then move the outcome to "Decided".

Nothing is open right now.

## How to work

- Agree on a plan before building a feature. Skip this for small fixes and for changes the user has fully specified.
- Build in thin vertical slices: one operation working from button to API and back, with tests, before adding the next.
- Change the API contract first when a feature needs it, then bring both sides in line in the same piece of work.
- Build what was asked for. If you notice something else worth doing, mention it instead of adding it.
- Add a dependency only when it clearly beats a small amount of our own code, and say why when you add it. On the backend, start from the standard library: `net/http` routing, `encoding/json`, `log/slog`, `testing`.
- Commit only when the user asks.

## Backend

- Keep calculation separate from transport. The calculator package takes values and returns a value or an error, and knows nothing about HTTP or JSON. Handlers decode, validate, call it, and encode.
- Treat every request as untrusted, because the frontend's checks can be bypassed: limit body size, reject unknown operations and missing operands, and distinguish a missing operand from zero.
- Return errors as values. Reserve panics for programmer mistakes.
- Give expected failures such as division by zero a stable machine-readable code and a readable message, in one JSON error shape used by every endpoint. Never return internal error text to the client.
- Never let `NaN` or `Inf` reach a response. `encoding/json` cannot encode them, so turn them into a proper error first.
- Take configuration such as the listen address from environment variables with working local defaults. Set server timeouts and shut down gracefully.

## Frontend

- Put all API calls in one typed client module. Components do not call `fetch` directly.
- Avoid `any`. Response data is unknown until checked at the client boundary.
- Keep the input logic (digits, decimal point, chained operations, clear) in pure functions or a reducer, so it can be tested without rendering.
- Design the loading, error, and service-unreachable states along with the success state. A slow or failed request must not lose what the user typed, and a late response must not overwrite a newer one.
- Validate input as it is entered, such as a second decimal point or a missing operand, and explain problems in plain words. The backend still validates everything.
- Make the layout responsive: usable from a 320px-wide phone up to desktop, with touch-sized keys and long numbers that never overflow the display.
- Use real buttons with accessible names, support the keyboard, and announce results and errors to screen readers.

## Testing

- Calculator package: table-driven tests covering normal cases and the edges, including division by zero, negatives, zero operands, decimals, and very large or very small values.
- Handlers: `httptest` tests for success, each error code, malformed JSON, and wrong methods.
- Frontend: test what the user sees and does, with the API mocked at the network or client boundary. Cover the failure states too.
- A bug fix comes with a test that failed before the fix.
- Use coverage to find untested behavior, not as a number to chase. Do not write tests that only raise it.

## Documentation

- Write the README for someone who has just cloned the repository and has no other context, on any operating system.
- Update it in the same piece of work as the change it describes. Run every command and API example in it before calling it done.
- Record the reason behind each design decision and what was given up, not just the choice.

## Before calling work done

Run the formatter, linter or vet, type check, tests, and build for each side you touched. If the change crosses the API, also run both services and exercise the feature through the UI. Report what you ran and what happened, including anything that failed or that you could not check.

## Environment

- Windows 11. The primary shell is PowerShell 5.1, which has no `&&`; Git Bash is also available.
- `make` is not installed, so do not make it the only way to run something.
- Check that `go`, `node`, and `npm` resolve before relying on them. Ask before installing tools or changing the system PATH.
- Docker Engine runs inside WSL 2 (Ubuntu), not Docker Desktop, so `docker` does not resolve in PowerShell or Git Bash. Run it as `wsl -d Ubuntu -- docker ...`, or from an Ubuntu terminal.
- WSL stops Ubuntu, and every container in it, soon after its last session closes. Keep an Ubuntu terminal open or run `docker compose up` in the foreground.

## Commands

Keep these current. In PowerShell, quote Go flags that contain a dot, as shown.

In `backend/`:

- Run: `go run ./cmd/server` (listens on `127.0.0.1:8080`, or `ADDR`)
- Format: `gofmt -l .` lists unformatted files, `gofmt -w .` fixes them
- Vet: `go vet ./...`
- Test: `go test ./...`
- Coverage: `go test "-coverprofile=coverage.out" ./...`, then `go tool cover "-html=coverage.out" -o coverage.html`
- Build: `go build -o bin/ ./cmd/server`

In `frontend/`:

- Install: `npm ci`
- Run: `npm run dev` (opens on `http://localhost:5173` and forwards `/api` to the backend, or `API_URL`)
- Format: `npm run format:check`, `npm run format`
- Lint: `npm run lint`
- Type check: `npm run typecheck`
- Test: `npm test`, or one file with `npm test -- src/api`
- Coverage: `npm run coverage`
- Build: `npm run build`

In the repository root, from an Ubuntu terminal:

- Run both in Docker: `docker compose up --build` (opens on `http://localhost:3000`)
- Remove the containers: `docker compose down`
