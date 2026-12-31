import type * as THREE from 'three';

export const OUTFITS: ReadonlyArray<{ name: string }>;
export function build(three: typeof THREE, outfit: { name: string }): THREE.Group;
