declare module '*.css' { const css: string; export default css; }

declare module '*.woff2' {const url:string;export default url}
declare module '*.webp' {const url:string;export default url}
declare const __utilities:string

declare module '*.bin' {const bytes:Uint8Array; export default bytes}

declare module '*.mp3' {const bytes:Uint8Array; export default bytes}

declare const __DEVELOPER__: boolean
declare module '*.svg' {const svg:string; export default svg}
