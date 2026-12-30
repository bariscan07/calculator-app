package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const calculatePath = "/api/v1/calculate"

func send(t *testing.T, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	NewHandler(slog.New(slog.DiscardHandler)).ServeHTTP(recorder, request)
	if got := recorder.Header().Get("Content-Type"); got != "application/json" {
		t.Errorf("Content-Type = %q, want application/json", got)
	}
	return recorder
}

func checkError(t *testing.T, response *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	if response.Code != status {
		t.Errorf("status = %d, want %d", response.Code, status)
	}
	var body errorResponse
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("body %q is not JSON: %v", response.Body, err)
	}
	if body.Error.Code != code {
		t.Errorf("code = %q, want %q", body.Error.Code, code)
	}
	if body.Error.Message == "" {
		t.Error("message is empty")
	}
}

func TestCalculate(t *testing.T) {
	tests := []struct{ name, body, want string }{
		{"decimals", `{"operation":"add","operands":["0.1","0.2"]}`, `{"result":"0.3","display":"0.3"}`},
		{"zero is a valid operand", `{"operation":"add","operands":["0","0"]}`, `{"result":"0","display":"0"}`},
		{"subtract", `{"operation":"subtract","operands":["2","5"]}`, `{"result":"-3","display":"-3"}`},
		{"multiply", `{"operation":"multiply","operands":["1.5","-4"]}`, `{"result":"-6","display":"-6"}`},
		{"divide", `{"operation":"divide","operands":["2","3"]}`, `{"result":"0.6666666666666666666666666666666667","display":"0.6666666666666667"}`},
		{"display is rounded", `{"operation":"add","operands":["1","1e-20"]}`, `{"result":"1.00000000000000000001","display":"1"}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			response := send(t, http.MethodPost, calculatePath, tt.body)
			if response.Code != http.StatusOK {
				t.Errorf("status = %d, want 200", response.Code)
			}
			if got := response.Body.String(); got != tt.want {
				t.Errorf("body = %s, want %s", got, tt.want)
			}
		})
	}
}

func TestCalculateErrors(t *testing.T) {
	tests := []struct {
		name   string
		body   string
		status int
		code   string
	}{
		{"empty body", ``, 400, "invalid_json"},
		{"malformed JSON", `{"operation":`, 400, "invalid_json"},
		{"content after the JSON", `{"operation":"add","operands":["1","2"]} extra`, 400, "invalid_json"},
		{"number operands", `{"operation":"add","operands":[1,2]}`, 400, "invalid_request"},
		{"not an object", `["add"]`, 400, "invalid_request"},
		{"missing operation", `{"operands":["1","2"]}`, 400, "unknown_operation"},
		{"unknown operation", `{"operation":"modulo","operands":["1","2"]}`, 400, "unknown_operation"},
		{"missing operands", `{"operation":"add"}`, 400, "wrong_operand_count"},
		{"one operand", `{"operation":"add","operands":["1"]}`, 400, "wrong_operand_count"},
		{"three operands", `{"operation":"add","operands":["1","2","3"]}`, 400, "wrong_operand_count"},
		{"null operand is not zero", `{"operation":"add","operands":["1",null]}`, 400, "invalid_operand"},
		{"empty operand is not zero", `{"operation":"add","operands":["1",""]}`, 400, "invalid_operand"},
		{"text operand", `{"operation":"add","operands":["1","two"]}`, 400, "invalid_operand"},
		{"NaN operand", `{"operation":"add","operands":["NaN","1"]}`, 400, "invalid_operand"},
		{"huge operand", `{"operation":"add","operands":["1e5000","1"]}`, 400, "invalid_operand"},
		{"huge result", `{"operation":"add","operands":["9e999","9e999"]}`, 422, "result_out_of_range"},
		{"division by zero", `{"operation":"divide","operands":["8","0"]}`, 422, "division_by_zero"},
		{"huge body", `{"operation":"` + strings.Repeat("a", maxBodyBytes) + `"}`, 413, "body_too_large"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			checkError(t, send(t, http.MethodPost, calculatePath, tt.body), tt.status, tt.code)
		})
	}
}

func TestOperandErrorNamesThePosition(t *testing.T) {
	response := send(t, http.MethodPost, calculatePath, `{"operation":"add","operands":["1","x"]}`)
	if !strings.Contains(response.Body.String(), "Operand 2") {
		t.Errorf("body = %s, want it to name operand 2", response.Body)
	}
}

func TestWrongMethod(t *testing.T) {
	tests := []struct{ method, path, allow string }{
		{http.MethodGet, calculatePath, "POST"},
		{http.MethodPut, calculatePath, "POST"},
		{http.MethodPost, "/healthz", "GET, HEAD"},
	}
	for _, tt := range tests {
		t.Run(tt.method+" "+tt.path, func(t *testing.T) {
			response := send(t, tt.method, tt.path, "")
			checkError(t, response, http.StatusMethodNotAllowed, "method_not_allowed")
			if got := response.Header().Get("Allow"); got != tt.allow {
				t.Errorf("Allow = %q, want %q", got, tt.allow)
			}
		})
	}
}

func TestUnknownPath(t *testing.T) {
	checkError(t, send(t, http.MethodGet, "/nope", ""), http.StatusNotFound, "not_found")
}

func TestHealth(t *testing.T) {
	response := send(t, http.MethodGet, "/healthz", "")
	if response.Code != http.StatusOK || response.Body.String() != `{"status":"ok"}` {
		t.Errorf("got %d %s", response.Code, response.Body)
	}
}

func TestInternalDetailsStayInside(t *testing.T) {
	const secret = "secret detail"
	a := &api{logger: slog.New(slog.DiscardHandler)}
	handlers := map[string]http.HandlerFunc{
		"unexpected error": func(w http.ResponseWriter, _ *http.Request) { a.writeError(w, errors.New(secret)) },
		"panic":            func(http.ResponseWriter, *http.Request) { panic(secret) },
	}
	for name, handler := range handlers {
		t.Run(name, func(t *testing.T) {
			response := httptest.NewRecorder()
			a.logAndRecover(handler).ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/", nil))
			checkError(t, response, http.StatusInternalServerError, "internal_error")
			if strings.Contains(response.Body.String(), secret) {
				t.Errorf("body reveals the internal error: %s", response.Body)
			}
		})
	}
}
