//go:build !linux

package androidrelease

import "socialnet/internal/antivirus"

// The filesystem reports out-of-space errors while writing.
func uploadCapacity(string) (int64, error) { return antivirus.MaxBytes, nil }
