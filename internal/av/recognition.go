package av

import (
	"context"
	"encoding/binary"
	"math"
	"math/bits"
	"time"
)

// RecognitionSignature only reads the server's transcoded MP3. Its output
// never contains samples. One 32-bit word per 32 ms, see RecognitionFingerprint.kt.
func RecognitionSignature(ctx context.Context, path string) ([]byte, error) {
	args := append(baseArgs(), "-nostdin", "-f", "mp3", "-i", "file:"+path,
		"-map", "0:a:0", "-vn", "-sn", "-dn", "-t", "1200", "-ac", "1", "-ar", "8000",
		"-f", "s16le", "pipe:1")
	pcm, err := run(ctx, time.Minute, "ffmpeg", args...)
	if err != nil {
		return nil, err
	}
	return audioSignature(ctx, pcm)
}

const fftSize = 1024

// 33 logarithmically spaced bands between 156 and 3125 Hz. For each
// adjacent band pair store whether its energy ratio increased over 64 ms.
// Suppresses level and stable microphone/speaker response differences.
func audioSignature(ctx context.Context, pcm []byte) ([]byte, error) {
	edges := [...]int{20, 22, 24, 26, 29, 31, 34, 38, 41, 45, 50, 54, 59, 65, 71, 78, 85, 94, 102, 112, 123, 135, 147, 161, 177, 193, 212, 232, 254, 278, 305, 334, 365, 400}
	var window [fftSize]float64
	var factors [fftSize / 2]complex128
	for i := range window {
		window[i] = .5 - .5*math.Cos(2*math.Pi*float64(i)/(fftSize-1))
	}
	for i := range factors {
		s, c := math.Sincos(-2 * math.Pi * float64(i) / fftSize)
		factors[i] = complex(c, s)
	}
	var history [2][33]float64
	var bins [fftSize]complex128
	signature := make([]byte, 0, len(pcm)/128)
	for offset := 0; offset+fftSize*2 <= len(pcm); offset += 512 {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		for i, w := range window {
			sample := int16(binary.LittleEndian.Uint16(pcm[offset+2*i:]))
			bins[bits.Reverse16(uint16(i))>>6] = complex(w*float64(sample), 0)
		}
		for half := 1; half < fftSize; half *= 2 {
			for start := 0; start < fftSize; start += 2 * half {
				for j := 0; j < half; j++ {
					a, b := bins[start+j], bins[start+j+half]*factors[j*(fftSize/2/half)]
					bins[start+j], bins[start+j+half] = a+b, a-b
				}
			}
		}
		var energy [33]float64
		for i := range energy {
			for _, v := range bins[edges[i]:edges[i+1]] {
				energy[i] += real(v)*real(v) + imag(v)*imag(v)
			}
		}
		prev := &history[(offset/512)%2]
		if offset >= 1024 {
			var word uint32
			for j := 0; j < 32; j++ {
				if energy[j]*prev[j+1] > energy[j+1]*prev[j] {
					word |= 1 << j
				}
			}
			signature = binary.LittleEndian.AppendUint32(signature, word)
		}
		*prev = energy
	}
	return signature, nil
}
