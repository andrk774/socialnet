//go:build !linux

package androidruntime

func ProbeKVM() KVMStatus { return KVMStatus{Reason: "linux_required"} }
