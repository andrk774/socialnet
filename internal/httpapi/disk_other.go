//go:build !linux

package httpapi

func mediaDisk(string) map[string]any { return nil }
