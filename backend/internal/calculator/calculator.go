// Package calculator performs decimal arithmetic.
//
// It knows nothing about how requests arrive or how results are sent.
package calculator

import (
	"errors"
	"fmt"

	"github.com/cockroachdb/apd/v3"
)

// Operation names a calculation.
type Operation string

// The supported operations.
const (
	Add      Operation = "add"
	Subtract Operation = "subtract"
	Multiply Operation = "multiply"
	Divide   Operation = "divide"
)

// ErrUnknownOperation means that an operation is not supported.
var ErrUnknownOperation = errors.New("unknown operation")

// ErrDivisionByZero means that the divisor is zero, whatever is being divided.
var ErrDivisionByZero = errors.New("division by zero")

// OperandCountError means that an operation got the wrong number of operands.
type OperandCountError struct {
	Operation Operation
	Want, Got int
}

func (e *OperandCountError) Error() string {
	return fmt.Sprintf("operation %q needs %d operands, got %d", e.Operation, e.Want, e.Got)
}

// arithmetic is the shared precision and rounding for every calculation.
var arithmetic = apd.Context{
	Precision:   workingDigits,
	MaxExponent: apd.MaxExponent,
	MinExponent: apd.MinExponent,
	Traps:       apd.DefaultTraps,
	Rounding:    apd.RoundHalfUp,
}

// Calculate applies an operation to its operands, in order.
func Calculate(operation Operation, operands ...Number) (Number, error) {
	switch operation {
	case Add:
		return binary(operation, arithmetic.Add, operands)
	case Subtract:
		return binary(operation, arithmetic.Sub, operands)
	case Multiply:
		return binary(operation, arithmetic.Mul, operands)
	case Divide:
		return binary(operation, divide, operands)
	default:
		return Number{}, ErrUnknownOperation
	}
}

type binaryFunc func(result, x, y *apd.Decimal) (apd.Condition, error)

func binary(operation Operation, apply binaryFunc, operands []Number) (Number, error) {
	if len(operands) != 2 {
		return Number{}, &OperandCountError{Operation: operation, Want: 2, Got: len(operands)}
	}
	var result apd.Decimal
	if _, err := apply(&result, &operands[0].decimal, &operands[1].decimal); err != nil {
		return Number{}, fmt.Errorf("%s: %w", operation, err)
	}
	return newNumber(&result)
}

func divide(result, x, y *apd.Decimal) (apd.Condition, error) {
	if y.IsZero() {
		return 0, ErrDivisionByZero
	}
	return arithmetic.Quo(result, x, y)
}
