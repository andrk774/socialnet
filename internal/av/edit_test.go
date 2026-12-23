package av

import (
	"path/filepath"
	"testing"
)

func TestClipMixSettings(t *testing.T) {
	v := ClipMix{Start: 1, End: 181, Layout: "duet", Second: "video"}
	if !v.Valid() {
		t.Fatal("valid duet")
	}
	v.End++
	if v.Valid() {
		t.Fatal("duration limit")
	}
	v.End = 20
	v.Layout = "soundtrack"
	if v.Valid() {
		t.Fatal("missing soundtrack")
	}
}

func TestComposeClip(t *testing.T) {
	need(t)
	main := gen(t, "base.mp4", "-f", "lavfi", "-i", "color=blue:s=320x240:r=12:d=2", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-c:v", "libx264", "-c:a", "aac")
	other := gen(t, "face.mp4", "-f", "lavfi", "-i", "color=red:s=240x320:r=12:d=2", "-f", "lavfi", "-i", "sine=frequency=220:duration=2", "-shortest", "-c:v", "libx264", "-c:a", "aac")
	music := gen(t, "music.mp3", "-f", "lavfi", "-i", "sine=frequency=300:duration=2", "-c:a", "libmp3lame")
	for _, mix := range []ClipMix{
		{Layout: "soundtrack", Music: music, Start: .2, End: 1.2, MusicStart: .3},
		{Layout: "duet", Second: other, End: 1},
		{Layout: "mirror", End: 1}, {Layout: "portrait", End: 1}, {Layout: "mono", End: 1},
		{Layout: "reaction", Second: other, Music: music, End: 1},
	} {
		t.Run(mix.Layout, func(t *testing.T) {
			output := filepath.Join(t.TempDir(), "clip.mp4")
			if err := ComposeClip(t.Context(), main, output, mix); err != nil {
				t.Fatal(err)
			}
			result, err := ProbeFile(t.Context(), output)
			if err != nil || result.Video() == nil || result.Audio() == nil || result.Seconds < .8 || result.Seconds > 1.3 {
				t.Fatalf("clip %+v %v", result, err)
			}
			if mix.Layout == "portrait" && (result.Video().Width != 720 || result.Video().Height != 1280) {
				t.Fatal("wrong crop")
			}
		})
	}
}
