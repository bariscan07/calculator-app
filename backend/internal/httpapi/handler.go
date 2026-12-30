// Package httpapi exposes the calculator as a JSON API over HTTP.
package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"

	"calculator-app/backend/internal/calculator"
)

// maxBodyBytes is far above the largest valid request.
const maxBodyBytes = 4 << 10

type calculateRequest struct {
	Operation string   `json:"operation"`
	Operands  []string `json:"operands"`
}

type calculateResponse struct {
	Result  string `json:"result"`
	Display string `json:"display"`
}

type healthResponse struct {
	Status string `json:"status"`
}

// NewHandler returns the handler for the whole API.
func NewHandler(logger *slog.Logger) http.Handler {
	a := &api{logger: logger}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/v1/calculate", a.calculate)
	mux.HandleFunc("GET /healthz", a.health)

	// Less specific patterns, so that these failures use the API's error shape
	// instead of the plain text that ServeMux would send.
	mux.HandleFunc("/api/v1/calculate", a.methodNotAllowed("POST"))
	mux.HandleFunc("/healthz", a.methodNotAllowed("GET, HEAD"))
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		a.writeError(w, errNotFound)
	})
	return a.logAndRecover(mux)
}

type api struct {
	logger *slog.Logger
}

func (a *api) calculate(w http.ResponseWriter, r *http.Request) {
	request, err := decodeCalculateRequest(w, r)
	if err != nil {
		a.writeError(w, err)
		return
	}
	operands := make([]calculator.Number, len(request.Operands))
	for i, text := range request.Operands {
		operands[i], err = calculator.ParseNumber(text)
		if err != nil {
			a.writeError(w, operandError(i+1, err))
			return
		}
	}
	result, err := calculator.Calculate(calculator.Operation(request.Operation), operands...)
	if err != nil {
		a.writeError(w, err)
		return
	}
	a.writeJSON(w, http.StatusOK, calculateResponse{
		Result:  result.String(),
		Display: result.Display(),
	})
}

func (a *api) health(w http.ResponseWriter, _ *http.Request) {
	a.writeJSON(w, http.StatusOK, healthResponse{Status: "ok"})
}

func (a *api) methodNotAllowed(allowed string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Allow", allowed)
		a.writeError(w, errMethodNotAllowed)
	}
}

func decodeCalculateRequest(w http.ResponseWriter, r *http.Request) (calculateRequest, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			return calculateRequest{}, errBodyTooLarge
		}
		return calculateRequest{}, errUnreadableBody
	}
	var request calculateRequest
	if err := json.Unmarshal(body, &request); err != nil {
		var wrongType *json.UnmarshalTypeError
		if errors.As(err, &wrongType) {
			return calculateRequest{}, errWrongType
		}
		return calculateRequest{}, errInvalidJSON
	}
	return request, nil
}

func operandError(position int, err error) error {
	if errors.Is(err, calculator.ErrOutOfRange) {
		return &apiError{http.StatusBadRequest, "invalid_operand",
			fmt.Sprintf("Operand %d is too large or too close to zero.", position)}
	}
	return &apiError{http.StatusBadRequest, "invalid_operand",
		fmt.Sprintf("Operand %d is not a valid number.", position)}
}
