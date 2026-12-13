// Package androidrelease handles APKs independently from Mango ID.
package androidrelease

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/avast/apkparser"
	"github.com/avast/apkverifier"
)

const Package = "com.socialnet.mobile"

var ErrAPK = errors.New("invalid APK")
var ErrSigner = errors.New("invalid APK signature")

type Release struct {
	PackageName string `json:"packageName"`
	VersionName string `json:"versionName"`
	VersionCode int    `json:"versionCode"`
	MinSDK      int    `json:"minSdk"`
	Channel     string `json:"channel"`
	Signer      string `json:"signer"`
	Size        int64  `json:"size"`
	SHA         string `json:"sha256"`
	Notes       string `json:"notes"`
	URL         string `json:"url,omitempty"`
	Updated     string `json:"updatedAt,omitempty"`
}

type manifest struct {
	Release
	depth            int
	application, sdk bool
}

func (m *manifest) Flush() error { return nil }
func (m *manifest) EncodeToken(token xml.Token) error {
	switch t := token.(type) {
	case xml.StartElement:
		m.depth++
		values := map[string]string{}
		for _, a := range t.Attr {
			if _, exists := values[a.Name.Local]; exists {
				return ErrAPK
			}
			values[a.Name.Local] = a.Value
		}
		switch {
		case m.depth == 1:
			if t.Name.Local != "manifest" || values["split"] != "" || values["versionCodeMajor"] != "" || values["isSplitRequired"] == "true" {
				return ErrAPK
			}
			m.PackageName = values["package"]
			m.VersionName = strings.TrimSpace(values["versionName"])
			m.VersionCode, _ = strconv.Atoi(values["versionCode"])
		case m.depth == 2 && t.Name.Local == "uses-sdk":
			if m.sdk {
				return ErrAPK
			}
			m.sdk = true
			m.MinSDK, _ = strconv.Atoi(values["minSdkVersion"])
		case m.depth == 2 && t.Name.Local == "application":
			if m.application || values["isSplitRequired"] == "true" {
				return ErrAPK
			}
			m.application = true
			switch values["debuggable"] {
			case "true":
				m.Channel = "debug"
			case "false", "":
				m.Channel = "release"
			default:
				return ErrAPK
			}
		}
	case xml.EndElement:
		m.depth--
	}
	return nil
}

// Inspect reads only the bounded manifest. No APK contents are executed or extracted.
func Inspect(path string) (release Release, err error) {
	defer func() {
		if recover() != nil {
			release = Release{}
			err = ErrAPK
		}
	}()
	z, e := zip.OpenReader(path)
	if e != nil {
		return Release{}, ErrAPK
	}
	defer func() { _ = z.Close() }()
	var manifestFile *zip.File
	for _, f := range z.File {
		if f.Name == "AndroidManifest.xml" {
			if manifestFile != nil || f.UncompressedSize64 > 4<<20 {
				return Release{}, ErrAPK
			}
			manifestFile = f
		}
	}
	if manifestFile == nil {
		return Release{}, ErrAPK
	}
	reader, e := manifestFile.Open()
	if e != nil {
		return Release{}, ErrAPK
	}
	defer func() { _ = reader.Close() }()
	data, e := io.ReadAll(io.LimitReader(reader, (4<<20)+1))
	if e != nil || len(data) > 4<<20 || len(data) < 8 || data[0] != 3 || data[1] != 0 {
		return Release{}, ErrAPK
	}
	var m manifest
	if apkparser.ParseXml(bytes.NewReader(data), &m, nil) != nil || !m.application || m.PackageName != Package || m.VersionCode < 1 || m.VersionCode > 2100000000 || m.MinSDK < 1 || m.MinSDK > 1000 || m.VersionName == "" || strings.HasPrefix(m.VersionName, "@") || len(m.VersionName) > 80 || strings.ContainsAny(m.VersionName, "\r\n\x00") {
		return Release{}, ErrAPK
	}
	result, e := apkverifier.Verify(path, nil)
	if e != nil || result.SigningSchemeId < 2 || len(result.SignerCerts) != 1 || len(result.SignerCerts[0]) == 0 {
		return Release{}, ErrSigner
	}
	m.Signer = fmt.Sprintf("%x", sha256.Sum256(result.SignerCerts[0][0].Raw))
	return m.Release, nil
}
