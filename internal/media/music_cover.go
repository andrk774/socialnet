package media

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"image"
	"image/jpeg"
	"io"
)

// CoverVariants keeps the source resolution, with EXIF stripped. Derivatives
// never upscale a small source. Versioned files make replacement cache-safe.
type CoverVariants struct {
	Original, Large, Thumb []byte
	Width, Height          int
	Version                string
}

func ProcessCoverVariants(r io.Reader) (*CoverVariants, error) {
	original, err := ProcessCover(r)
	if err != nil {
		return nil, err
	}
	img, _, err := image.Decode(bytes.NewReader(original))
	if err != nil {
		return nil, err
	}
	encode := func(side, quality int) ([]byte, error) {
		if img.Bounds().Dx() <= side && img.Bounds().Dy() <= side {
			return original, nil
		}
		var b bytes.Buffer
		err := jpeg.Encode(&b, resizeToFit(img, side), &jpeg.Options{Quality: quality})
		return b.Bytes(), err
	}
	large, err := encode(1600, 92)
	if err != nil {
		return nil, err
	}
	thumb, err := encode(320, 85)
	if err != nil {
		return nil, err
	}
	hash := sha256.Sum256(original)
	return &CoverVariants{Original: original, Large: large, Thumb: thumb, Width: img.Bounds().Dx(), Height: img.Bounds().Dy(), Version: hex.EncodeToString(hash[:])}, nil
}
