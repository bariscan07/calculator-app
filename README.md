# Calculator

A calculator with a React frontend and a Go backend. The backend does all the arithmetic, in decimal, so `0.1 + 0.2` is exactly `0.3`. The frontend handles input and display, and calls the backend over a small JSON API.

Addition, subtraction, multiplication and division work today. Percent, square root and power are planned.

There are two ways to run it. Docker needs nothing else installed; running without Docker is better for changing the code.

## Run it with Docker

You need Docker with Compose, for example [Docker Desktop](https://docs.docker.com/get-started/get-docker/) or [Docker Engine](https://docs.docker.com/engine/install/). In the repository root:

```sh
docker compose up --build
```

Open <http://localhost:3000>. Press `Ctrl+C` to stop, then remove the containers with:

```sh
docker compose down
```

Only this computer can connect. If port 3000 is taken, change `3000` in `compose.yaml`. The API is on the same port, so in the [examples below](#api) replace `http://127.0.0.1:8080` with `http://localhost:3000`. `/healthz` is not available from outside the containers.

If Docker Engine runs inside WSL on Windows, run these commands in the Linux terminal and leave it open. WSL shuts down soon after its last terminal closes, which stops the containers.

## Run it without Docker

You need [Go](https://go.dev/dl/) 1.27 or later and [Node.js](https://nodejs.org/) 26 or later (developed and tested with 26.15). Use two terminals, both starting in the repository root.

**1. Backend**

```sh
cd backend
go run ./cmd/server
```

**2. Frontend**

```sh
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. You can click the keys or type: digits, `.` or `,`, `+`, `-`, `*`, `/`, `Enter` or `=`, `Backspace`, and `Escape` to clear.

If PowerShell refuses to run `npm`, use `npm.cmd` instead.

### Configuration

Both settings are optional environment variables for running without Docker.

| Variable  | Used by  | Default                 | Meaning                                                               |
| --------- | -------- | ----------------------- | --------------------------------------------------------------------- |
| `ADDR`    | backend  | `127.0.0.1:8080`        | Address to listen on. The default accepts only this computer.         |
| `API_URL` | frontend | `http://127.0.0.1:8080` | Where the development server forwards `/api`. Change it with `ADDR`. |

## Test it

Run these in `backend/`:

```sh
go vet ./...
go test ./...
```

Run these in `frontend/`:

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

### Coverage reports

In `backend/`, this writes `coverage.html`. The quotes are needed in PowerShell.

```sh
go test "-coverprofile=coverage.out" ./...
go tool cover "-html=coverage.out" -o coverage.html
```

In `frontend/`, this prints a summary and writes `coverage/index.html`:

```sh
npm run coverage
```

## API

### `POST /api/v1/calculate`

Applies one operation to its operands.

| Field       | Type            | Meaning                                        |
| ----------- | --------------- | ---------------------------------------------- |
| `operation` | string          | `add`, `subtract`, `multiply` or `divide`      |
| `operands`  | list of strings | Two numbers such as `"12"`, `"-0.5"`, `"1e20"` |

The order of the operands matters: `subtract` takes the second from the first, and `divide` divides the first by the second.

An operand can have up to 64 characters, and its size must be between `1e-999` and `1e999`, or zero. Numbers are strings because many JSON parsers, including the one in browsers, read JSON numbers as floating point and lose digits.

With curl in a Unix-style shell:

```sh
curl -X POST http://127.0.0.1:8080/api/v1/calculate -d '{"operation":"add","operands":["0.1","0.2"]}'
```

In PowerShell:

```powershell
Invoke-RestMethod -Method Post http://127.0.0.1:8080/api/v1/calculate -Body '{"operation":"add","operands":["0.1","0.2"]}'
```

Response, with status 200:

```json
{ "result": "0.3", "display": "0.3" }
```

- `result` has up to 34 significant digits. Use it as an operand to calculate further.
- `display` is the same number rounded to 16 digits, for people to read.

The two differ when the exact answer is longer, as in `2 ÷ 3`:

```sh
curl -X POST http://127.0.0.1:8080/api/v1/calculate -d '{"operation":"divide","operands":["2","3"]}'
```

```json
{ "result": "0.6666666666666666666666666666666667", "display": "0.6666666666666667" }
```

### Errors

Every error has the same shape. Programs can rely on `code`; the wording of `message` may change.

```sh
curl -X POST http://127.0.0.1:8080/api/v1/calculate -d '{"operation":"add","operands":["1","two"]}'
```

```json
{ "error": { "code": "invalid_operand", "message": "Operand 2 is not a valid number." } }
```

| Status | Code                  | Cause                                                          |
| ------ | --------------------- | -------------------------------------------------------------- |
| 400    | `invalid_json`        | The body is not valid JSON or could not be read                |
| 400    | `invalid_request`     | A field has the wrong type, such as a number instead of a string |
| 400    | `unknown_operation`   | The operation is missing or not supported                      |
| 400    | `wrong_operand_count` | Too few or too many operands                                   |
| 400    | `invalid_operand`     | An operand is not a number, or is out of range                 |
| 404    | `not_found`           | Unknown address                                                |
| 405    | `method_not_allowed`  | Wrong HTTP method; the `Allow` header lists the right ones     |
| 413    | `body_too_large`      | The body is over 4 KiB                                         |
| 422    | `division_by_zero`    | The request is valid, but the second operand of `divide` is zero |
| 422    | `result_out_of_range` | The request is valid, but the result is too large or too close to zero |
| 500    | `internal_error`      | A fault in the service; details appear only in its log         |

### `GET /healthz`

Returns `{"status":"ok"}` while the service is running.

## How it is organized

```
compose.yaml              runs both sides together
backend/
  Dockerfile              builds the server into an otherwise empty image
  cmd/server/             starts and stops the server
  internal/calculator/    number parsing, arithmetic and rounding; no HTTP
  internal/httpapi/       JSON, validation, error codes and logging
frontend/
  Dockerfile              builds the page and serves it with nginx
  nginx.conf              caching, and forwarding /api to the backend
  src/api/                the only code that calls the backend
  src/calculator/         input logic, keyboard and components
```

## Design decisions

**Only the backend calculates.** There is one implementation of the arithmetic to test and trust. The cost is that the calculator needs the backend for every result, so the frontend handles a slow or missing backend carefully.

**Decimal numbers, not floating point.** People expect `0.1 + 0.2` to be `0.3`. Go's standard library has no decimal type, so this uses [apd](https://github.com/cockroachdb/apd), chosen because it also provides decimal square root and power. It is the backend's only dependency. Decimal arithmetic is slower than `float64`, which does not matter here.

**Separate `result` and `display` values.** Some numbers, such as one third, have no exact decimal form. Calculating with 34 digits and showing 16 hides the tiny errors this causes, so `1 ÷ 3 × 3` shows `1`. Subtracting nearly equal numbers can still reveal one: `1 ÷ 3 × 3 − 1` shows `-1e-34`, not `0`. The backend does the rounding, so the frontend never does arithmetic.

**One endpoint, one operation per request.** All operations share the same validation and errors, and adding one does not add a route. No expression parser is needed. In exchange, there is no operator precedence: calculations run left to right, as on a pocket calculator, so `2 + 3 × 4` gives `20`.

**The minus key only subtracts.** Pressing an operator right after another replaces it, which makes a mistaken key easy to correct. The cost is that a negative second number cannot be typed: `5 × −3` becomes `5 − 3`. The API does accept negative operands.

**Typing never waits for the network.** The frontend queues each step and sends them one at a time. A step leaves the queue only when its result arrives, so a failed request loses nothing and can be retried. While the backend is unreachable, typing a new number after `=` does not replace the waiting calculation; you retry or clear it first. Answers to cancelled steps are ignored.

**Limits on number size.** A short request such as `1e999999999` plus `1` could otherwise demand a huge amount of memory.

**No CORS handling.** The frontend's server forwards `/api` to the backend, so the browser sees a single origin. A page hosted elsewhere cannot use the API directly.

**Small images that do not run as root.** The Go and Node tools stay in the build stage. The backend image holds only the server program, which leaves little to attack or update. The cost is that it has no shell to open for debugging, so use `docker compose logs backend`.

**Only the frontend is reachable in Docker.** nginx serves the page and forwards `/api`, as Vite does in development. There is one address to open and still a single origin. nginx looks up the backend's address again every few seconds, so the backend can be replaced without restarting the frontend. This ties `nginx.conf` to Docker's own DNS server, so the frontend image needs changes to run elsewhere.
