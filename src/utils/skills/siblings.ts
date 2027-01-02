// Starts after the current skill and wraps, so links spread across the whole repo.
export function repoSiblings(slugs: string[], current: string): string[] {
    const i = slugs.indexOf(current);
    return i < 0 ? slugs : [...slugs.slice(i + 1), ...slugs.slice(0, i)];
}
