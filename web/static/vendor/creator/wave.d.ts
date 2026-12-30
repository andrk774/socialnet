export interface WaveControl {
    sync: (offset: number, length: number, limit: number) => void;
}
export declare function waveform(host: HTMLElement, url: string, signal: AbortSignal, onChange: (offset: number, length: number) => void): Promise<WaveControl>;
