package androidruntime

type KVMStatus struct {
	Available bool   `json:"available"`
	Reason    string `json:"reason"`
}

type Capabilities struct {
	Available   bool      `json:"available"`
	KVM         KVMStatus `json:"kvm"`
	RootApps    []string  `json:"root_apps"`
	MaxSessions int       `json:"max_sessions"`
}

func (s *Service) capabilities() Capabilities {
	kvm := KVMStatus{Available: s.driver.Available(), Reason: "driver_unavailable"}
	if d, ok := s.driver.(interface{ KVM() KVMStatus }); ok {
		kvm = d.KVM()
	}
	if kvm.Available {
		kvm.Reason = "ready"
	}
	roots := []string{}
	for id, a := range s.cfg.Apps {
		if a.RootImage != "" {
			roots = append(roots, id)
		}
	}
	return Capabilities{Available: kvm.Available && s.driver.Available(), KVM: kvm, RootApps: roots, MaxSessions: s.cfg.MaxSessions}
}
