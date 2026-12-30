package httpapi

import (
	"errors"
	"fmt"
	"net/http"

	"calculator-app/backend/internal/calculator"
)

// apiError is a failure that is safe to show to the client. Clients may rely on
// the code; the message is for people and may change.
type apiError struct {
	status  int
	code    string
	message string
}

func (e *apiError) Error() string { return e.message }

var (
	errNotFound         = &apiError{http.StatusNotFound, "not_found", "There is nothing at this address."}
	errMethodNotAllowed = &apiError{http.StatusMethodNotAllowed, "method_not_allowed", "This address does not support that HTTP method."}
	errBodyTooLarge     = &apiError{http.StatusRequestEntityTooLarge, "body_too_large", "The request body is too large."}
	errUnreadableBody   = &apiError{http.StatusBadRequest, "invalid_json", "The request body could not be read."}
	errInvalidJSON      = &apiError{http.StatusBadRequest, "invalid_json", "The request body is not valid JSON."}
	errWrongType        = &apiError{http.StatusBadRequest, "invalid_request", "The operation must be a string and the operands must be a list of strings."}
	errUnknownOperation = &apiError{http.StatusBadRequest, "unknown_operation", "The operation is missing or not supported."}
	errDivisionByZero   = &apiError{http.StatusUnprocessableEntity, "division_by_zero", "Can't divide by zero."}
	errOutOfRange       = &apiError{http.StatusUnprocessableEntity, "result_out_of_range", "The result is too large or too close to zero."}
	errInternal         = &apiError{http.StatusInternalServerError, "internal_error", "Something went wrong in the calculator service."}
)

// toAPIError decides what the client sees. Anything unexpected becomes a
// general error, so internal details never leave the service.
func toAPIError(err error) *apiError {
	var known *apiError
	var count *calculator.OperandCountError
	switch {
	case errors.As(err, &known):
		return known
	case errors.As(err, &count):
		return &apiError{http.StatusBadRequest, "wrong_operand_count",
			fmt.Sprintf("Wrong number of operands: expected %d, got %d.", count.Want, count.Got)}
	case errors.Is(err, calculator.ErrUnknownOperation):
		return errUnknownOperation
	case errors.Is(err, calculator.ErrDivisionByZero):
		return errDivisionByZero
	case errors.Is(err, calculator.ErrOutOfRange):
		return errOutOfRange
	default:
		return errInternal
	}
}
