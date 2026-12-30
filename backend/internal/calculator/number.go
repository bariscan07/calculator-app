package calculator

import (
	"errors"
	"regexp"
	"strings"

	"github.com/cockroachdb/apd/v3"
)

const (
	// workingDigits is how many significant digits calculations keep.
	workingDigits = 34
	// displayDigits is how many significant digits people are shown. It is lower
	// than workingDigits so that rounding hides the error left by results that
	// have no exact decimal form.
	displayDigits = 16

	// maxInputLength and maxMagnitude bound the work one request can cause.
	// maxMagnitude is the largest power of ten, positive or negative, that a
	// number may reach.
	maxInputLength = 64
	maxMagnitude   = 999

	// smallestPlainMagnitude is the smallest power of ten written without an
	// exponent, so 0.0000001 is plain and anything smaller is scientific.
	smallestPlainMagnitude = -7
)

// ErrInvalidNumber means that a text is not a number in the accepted format.
var ErrInvalidNumber = errors.New("invalid number")

// ErrOutOfRange means that a number is too large or too close to zero.
var ErrOutOfRange = errors.New("number out of range")

var numberPattern = regexp.MustCompile(`^-?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?$`)

// Number is a decimal number that is always finite and within range.
// The zero value is 0.
type Number struct {
	decimal apd.Decimal
}

// ParseNumber reads a decimal number such as "12", "-0.5" or "1.5e-20".
func ParseNumber(text string) (Number, error) {
	if len(text) > maxInputLength || !numberPattern.MatchString(text) {
		return Number{}, ErrInvalidNumber
	}
	decimal, _, err := apd.NewFromString(text)
	if err != nil {
		// The pattern has already matched, so only the exponent can be at fault.
		return Number{}, ErrOutOfRange
	}
	return newNumber(decimal)
}

// String returns the number with every digit that calculations keep.
// ParseNumber accepts the output.
func (n Number) String() string {
	return n.format(workingDigits)
}

// Display returns the number rounded for people to read.
func (n Number) Display() string {
	return n.format(displayDigits)
}

func newNumber(decimal *apd.Decimal) (Number, error) {
	if decimal.Form != apd.Finite {
		return Number{}, ErrOutOfRange
	}
	if decimal.IsZero() {
		return Number{}, nil // also turns -0 into 0
	}
	if m := magnitude(decimal); m > maxMagnitude || m < -maxMagnitude {
		return Number{}, ErrOutOfRange
	}
	return Number{decimal: *decimal}, nil
}

// format rounds to the given number of significant digits and drops trailing
// zeros. It uses scientific notation when plain notation would need more digits
// than that, or would start with a long run of zeros.
func (n Number) format(digits uint32) string {
	var rounded apd.Decimal
	// Rounding a finite number within range cannot fail.
	_, _ = arithmetic.WithPrecision(digits).Round(&rounded, &n.decimal)
	rounded.Reduce(&rounded)

	m := magnitude(&rounded)
	if m >= smallestPlainMagnitude && m < int64(digits) {
		return rounded.Text('f')
	}
	return strings.Replace(rounded.Text('e'), "e+", "e", 1)
}

// magnitude returns the power of ten of the leading digit: 2 for 123, -2 for 0.05.
func magnitude(decimal *apd.Decimal) int64 {
	return decimal.NumDigits() + int64(decimal.Exponent) - 1
}
