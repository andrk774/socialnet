export interface Decoration {
    id: number;
    label: string;
    color: string;
    x: number;
    y: number;
    angle: number;
    size: number;
    image?: HTMLImageElement;
}
export declare function paintLayers(ctx: CanvasRenderingContext2D, items: Decoration[]): void;
