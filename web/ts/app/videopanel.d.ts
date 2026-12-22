import type { ComponentChildren, VNode } from "../vendor/preact/index.js";

export function VideoSheet(props: { title: string; close: () => void; children: ComponentChildren }): VNode;
export function transcript(vtt: string): { from: number; to: number; text: string }[];
