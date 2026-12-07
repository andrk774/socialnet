//go:build linux

package androidruntime

import (
	"os"
	"syscall"
)

// ProbeKVM checks the device API and VM creation, not just CPU flags or a filename.
// The empty VM is immediately closed; no guest code or disk is started.
func ProbeKVM() KVMStatus {
	f, err := os.OpenFile("/dev/kvm", os.O_RDWR, 0)
	if err != nil {
		reason := "device_unavailable"
		if os.IsPermission(err) {
			reason = "permission_denied"
		}
		return KVMStatus{Reason: reason}
	}
	defer func() { _ = f.Close() }()
	version, _, errno := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), 0xAE00, 0)
	if errno != 0 || version != 12 {
		return KVMStatus{Reason: "api_unavailable"}
	}
	vm, _, errno := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), 0xAE01, 0)
	if errno != 0 {
		return KVMStatus{Reason: "vm_creation_denied"}
	}
	if err := syscall.Close(int(vm)); err != nil {
		return KVMStatus{Reason: "vm_close_failed"}
	}
	return KVMStatus{Available: true, Reason: "ready"}
}
