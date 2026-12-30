package calculator

import (
	"errors"
	"strings"
	"testing"
)

func mustParse(t *testing.T, text string) Number {
	t.Helper()
	number, err := ParseNumber(text)
	if err != nil {
		t.Fatalf("ParseNumber(%q): %v", text, err)
	}
	return number
}

type binaryTest struct {
	name string
	x, y string
	want string
}

func testBinary(t *testing.T, operation Operation, tests []binaryTest) {
	t.Helper()
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Calculate(operation, mustParse(t, tt.x), mustParse(t, tt.y))
			if err != nil {
				t.Fatalf("Calculate: %v", err)
			}
			if got.String() != tt.want {
				t.Errorf("%s(%s, %s) = %s, want %s", operation, tt.x, tt.y, got, tt.want)
			}
		})
	}
}

func TestAdd(t *testing.T) {
	testBinary(t, Add, []binaryTest{
		{"whole numbers", "2", "3", "5"},
		{"decimals are exact", "0.1", "0.2", "0.3"},
		{"trailing zeros are dropped", "1.50", "1.50", "3"},
		{"zeros in whole numbers are kept", "50", "50", "100"},
		{"zero on the left", "0", "7", "7"},
		{"zero on the right", "7", "0", "7"},
		{"both zero", "0", "0", "0"},
		{"negative result", "2", "-5", "-3"},
		{"two negatives", "-2", "-5", "-7"},
		{"opposites cancel", "1.5", "-1.5", "0"},
		{"negative zeros give plain zero", "-0", "-0", "0"},
		{"integers beyond float64", "9007199254740993", "1", "9007199254740994"},
		{"very small", "1e-300", "2e-300", "3e-300"},
		{"very large", "1e300", "2e300", "3e300"},
		{"keeps 34 digits", "1", "1e-33", "1.000000000000000000000000000000001"},
		{"rounds beyond 34 digits", "1", "1e-34", "1"},
		{"extremes of the range", "1e999", "1e-999", "1e999"},
	})
}

func TestSubtract(t *testing.T) {
	testBinary(t, Subtract, []binaryTest{
		{"whole numbers", "5", "3", "2"},
		{"order matters", "3", "5", "-2"},
		{"decimals are exact", "0.3", "0.1", "0.2"},
		{"zero on the left", "0", "7", "-7"},
		{"zero on the right", "7", "0", "7"},
		{"equal numbers give plain zero", "-1.50", "-1.5", "0"},
		{"subtracting a negative adds", "2", "-5", "7"},
		{"two negatives", "-2", "-5", "3"},
		{"integers beyond float64", "9007199254740993", "1", "9007199254740992"},
		{"very small", "3e-300", "1e-300", "2e-300"},
		{"very large", "3e300", "1e300", "2e300"},
		{"keeps 34 digits", "1", "1e-34", "0.9999999999999999999999999999999999"},
		{"rounds beyond 34 digits", "1", "1e-35", "1"},
	})
}

func TestMultiply(t *testing.T) {
	testBinary(t, Multiply, []binaryTest{
		{"whole numbers", "4", "3", "12"},
		{"decimals are exact", "0.1", "0.2", "0.02"},
		{"trailing zeros are dropped", "2.5", "4", "10"},
		{"by zero", "7", "0", "0"},
		{"negative by zero gives plain zero", "-7", "0", "0"},
		{"by one", "7", "1", "7"},
		{"one negative", "-4", "3", "-12"},
		{"two negatives", "-4", "-3", "12"},
		{"integers beyond float64", "9007199254740993", "3", "27021597764222979"},
		{"very small", "2e-300", "3e-300", "6e-600"},
		{"very large", "2e300", "3e300", "6e600"},
		{"extremes cancel", "1e999", "1e-999", "1"},
		{"rounds beyond 34 digits", "3333333333333333333333333333333333", "11", "3.666666666666666666666666666666666e34"},
	})
}

func TestDivide(t *testing.T) {
	testBinary(t, Divide, []binaryTest{
		{"whole numbers", "12", "3", "4"},
		{"order matters", "3", "12", "0.25"},
		{"decimals are exact", "0.3", "0.1", "3"},
		{"zeros in whole numbers are kept", "1000", "10", "100"},
		{"zero divided", "0", "7", "0"},
		{"zero divided by a negative gives plain zero", "0", "-7", "0"},
		{"by one", "7", "1", "7"},
		{"one negative", "-12", "3", "-4"},
		{"two negatives", "-12", "-3", "4"},
		{"repeating digits stop at 34", "1", "3", "0.3333333333333333333333333333333333"},
		{"repeating digits round up", "2", "3", "0.6666666666666666666666666666666667"},
		{"halves round up", "10000000000000000000000000000000001", "2", "5000000000000000000000000000000001"},
		{"integers beyond float64", "27021597764222979", "3", "9007199254740993"},
		{"very small", "6e-300", "2e300", "3e-600"},
		{"very large", "6e300", "2e-300", "3e600"},
	})
}

func TestDivideByZero(t *testing.T) {
	for _, x := range []string{"5", "-5", "0", "1e999"} {
		for _, y := range []string{"0", "-0", "0.000"} {
			got, err := Calculate(Divide, mustParse(t, x), mustParse(t, y))
			if !errors.Is(err, ErrDivisionByZero) {
				t.Errorf("%s / %s = %s, %v; want ErrDivisionByZero", x, y, got, err)
			}
		}
	}
}

func TestDividingAndMultiplyingBackDisplaysTheOriginal(t *testing.T) {
	third, err := Calculate(Divide, mustParse(t, "1"), mustParse(t, "3"))
	if err != nil {
		t.Fatal(err)
	}
	got, err := Calculate(Multiply, third, mustParse(t, "3"))
	if err != nil {
		t.Fatal(err)
	}
	if got.Display() != "1" {
		t.Errorf("1 / 3 * 3 displays %s, want 1", got.Display())
	}
}

func TestCalculateOutOfRange(t *testing.T) {
	tests := []struct {
		name      string
		operation Operation
		x, y      string
	}{
		{"sum too large", Add, "9e999", "9e999"},
		{"sum too negative", Add, "-9e999", "-9e999"},
		{"sum too close to zero", Add, "1.5e-999", "-1.4e-999"},
		{"difference too large", Subtract, "9e999", "-9e999"},
		{"difference too close to zero", Subtract, "1.5e-999", "1.4e-999"},
		{"product too large", Multiply, "1e500", "1e500"},
		{"product too close to zero", Multiply, "1e-500", "1e-500"},
		{"quotient too large", Divide, "1e500", "1e-500"},
		{"quotient too close to zero", Divide, "1e-500", "1e500"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Calculate(tt.operation, mustParse(t, tt.x), mustParse(t, tt.y))
			if !errors.Is(err, ErrOutOfRange) {
				t.Errorf("got %s, %v; want ErrOutOfRange", got, err)
			}
		})
	}
}

func TestCalculateUnknownOperation(t *testing.T) {
	for _, operation := range []Operation{"", "ADD", "modulo"} {
		if _, err := Calculate(operation, Number{}, Number{}); !errors.Is(err, ErrUnknownOperation) {
			t.Errorf("Calculate(%q) error = %v, want ErrUnknownOperation", operation, err)
		}
	}
}

func TestCalculateOperandCount(t *testing.T) {
	for _, operation := range []Operation{Add, Subtract, Multiply, Divide} {
		for _, operands := range [][]Number{nil, make([]Number, 1), make([]Number, 3)} {
			_, err := Calculate(operation, operands...)
			var countErr *OperandCountError
			if !errors.As(err, &countErr) {
				t.Fatalf("%s, %d operands: error = %v, want OperandCountError", operation, len(operands), err)
			}
			if countErr.Want != 2 || countErr.Got != len(operands) {
				t.Errorf("%s, %d operands: got %+v", operation, len(operands), *countErr)
			}
		}
	}
}

func TestParseNumberRejects(t *testing.T) {
	tests := []struct {
		name string
		text string
		want error
	}{
		{"empty", "", ErrInvalidNumber},
		{"space", " 1", ErrInvalidNumber},
		{"trailing newline", "1\n", ErrInvalidNumber},
		{"letters", "abc", ErrInvalidNumber},
		{"not a number", "NaN", ErrInvalidNumber},
		{"infinity", "Infinity", ErrInvalidNumber},
		{"negative infinity", "-Inf", ErrInvalidNumber},
		{"hexadecimal", "0x10", ErrInvalidNumber},
		{"comma", "1,5", ErrInvalidNumber},
		{"two points", "1.2.3", ErrInvalidNumber},
		{"no digit before the point", ".5", ErrInvalidNumber},
		{"no digit after the point", "5.", ErrInvalidNumber},
		{"plus sign", "+5", ErrInvalidNumber},
		{"other digits", "٣", ErrInvalidNumber},
		{"too long", strings.Repeat("1", maxInputLength+1), ErrInvalidNumber},
		{"too large", "1e1000", ErrOutOfRange},
		{"too close to zero", "1e-1000", ErrOutOfRange},
		{"exponent beyond the library", "1e999999999", ErrOutOfRange},
		{"exponent beyond an integer", "1e99999999999999999999", ErrOutOfRange},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got, err := ParseNumber(tt.text); !errors.Is(err, tt.want) {
				t.Errorf("ParseNumber(%q) = %s, %v; want %v", tt.text, got, err, tt.want)
			}
		})
	}
}

func TestNumberFormats(t *testing.T) {
	tests := []struct {
		name        string
		text        string
		wantString  string
		wantDisplay string
	}{
		{"zero", "0", "0", "0"},
		{"zero with decimals", "0.000", "0", "0"},
		{"zero with a huge exponent", "0e5000", "0", "0"},
		{"leading zeros", "007", "7", "7"},
		{"whole with zeros", "1200", "1200", "1200"},
		{"small exponent becomes plain", "1.5e3", "1500", "1500"},
		{"rounds repeating digits up", "0.9999999999999999999999999999999999", "0.9999999999999999999999999999999999", "1"},
		{"rounds halves up", "1.0000000000000005", "1.0000000000000005", "1.000000000000001"},
		{"longest plain display", "1234567890123456", "1234567890123456", "1234567890123456"},
		{"too long for plain display", "12345678901234567", "12345678901234567", "1.234567890123457e16"},
		{"smallest plain", "0.0000001", "0.0000001", "0.0000001"},
		{"below smallest plain", "0.00000001", "1e-8", "1e-8"},
		{"negative", "-2.5e-20", "-2.5e-20", "-2.5e-20"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			number := mustParse(t, tt.text)
			if got := number.String(); got != tt.wantString {
				t.Errorf("String() = %s, want %s", got, tt.wantString)
			}
			if got := number.Display(); got != tt.wantDisplay {
				t.Errorf("Display() = %s, want %s", got, tt.wantDisplay)
			}
			if again := mustParse(t, number.String()); again.String() != number.String() {
				t.Errorf("parsing String() again gave %s, want %s", again, number)
			}
		})
	}
}
