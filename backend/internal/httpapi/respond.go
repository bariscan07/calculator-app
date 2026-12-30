package httpapi

import (
	"encoding/json"
	"net/http"
	"runtime/debug"
	"time"
)

type errorResponse struct {
	Error errorBody `json:"error"`
}

type errorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (a *api) writeJSON(w http.ResponseWriter, status int, body any) {
	encoded, err := json.Marshal(body)
	if err != nil {
		// Every response is a struct of strings, so this is a programmer mistake.
		panic(err)
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	if _, err := w.Write(encoded); err != nil {
		a.logger.Warn("could not write response", "error", err)
	}
}

func (a *api) writeError(w http.ResponseWriter, err error) {
	visible := toAPIError(err)
	if visible == errInternal {
		a.logger.Error("unexpected error", "error", err)
	}
	a.writeJSON(w, visible.status, errorResponse{errorBody{Code: visible.code, Message: visible.message}})
}

// logAndRecover logs every request and turns a panic into an error response.
func (a *api) logAndRecover(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		defer func() {
			if cause := recover(); cause != nil {
				a.logger.Error("panic", "cause", cause, "stack", string(debug.Stack()))
				a.writeError(recorder, errInternal)
			}
			a.logger.Info("request", "method", r.Method, "path", r.URL.Path,
				"status", recorder.status, "duration", time.Since(start))
		}()
		next.ServeHTTP(recorder, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

// Unwrap lets the standard library reach the original writer.
func (r *statusRecorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }
