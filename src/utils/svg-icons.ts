const SHAPE = /<(path|circle|ellipse|line|polyline|polygon|rect)\b([^>]*?)(\/?)>/g;

// Strips Illustrator/SVGO cruft and makes the icon inherit `currentColor`.
function clean(svg: string, className: string): string {
    const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 48 48';
    const inner = (svg.match(/<svg\b[^>]*>([\s\S]*)<\/svg>/)?.[1] ?? '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<title>[\s\S]*?<\/title>/g, '')
        .replace(/<defs>[\s\S]*?<\/defs>/g, '')
        .replace(/<style[\s\S]*?<\/style>/g, '')
        .replace(/\s(id|data-name)="[^"]*"/g, '')
        // Source shapes are either outlines (class or inline `fill:none`) or solid dots; normalize both to currentColor.
        .replace(SHAPE, (_m, tag: string, attrs: string, self: string) => {
            const outline = /\sclass="|fill:\s*none|\sfill="none"/.test(attrs);
            const rest = attrs.replace(/\s(class|style|fill|stroke|stroke-width|stroke-miterlimit)="[^"]*"/g, '');
            return outline
                ? `<${tag}${rest}${self}>`
                : `<${tag}${rest} fill="currentColor" stroke="none"${self}>`;
        })
        .replace(/\s+/g, ' ')
        .trim();
    return `<svg class="${className}" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
}

// Maps an `import.meta.glob` result (raw SVG strings) to cleaned markup keyed by file name.
export function loadIcons(files: Record<string, string>, className: string): Record<string, string> {
    const icons: Record<string, string> = {};
    for (const [path, svg] of Object.entries(files)) {
        icons[path.split('/').pop()!.replace(/\.svg$/, '')] = clean(svg, className);
    }
    return icons;
}
