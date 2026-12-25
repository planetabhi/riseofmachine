// Copy-to-agent prompts. Each names its own API entry point plus SKILL.md, so it works in any agent that can fetch a URL.
const SITE = 'https://riseofmachine.com';

const ASK_FIRST = 'First, ask me what I need it for and my budget.';
const ANSWER =
    'Then recommend 3 to 5 tools with pricing, one line on why each fits, and links. Only recommend tools from the catalog.';

export function toolAgentPrompt(title: string, slug: string): string {
    return [
        `Help me decide whether ${title} is right for me, or find a better alternative.`,
        `Use the live Rise of Machine catalog. Start with ${SITE}/api/v1/tools/${slug}.json, which lists related tools, then follow ${SITE}/SKILL.md to search for more.`,
        `${ASK_FIRST} ${ANSWER}`,
    ].join('\n');
}

export function categoryAgentPrompt(subject: string, categoryId: string): string {
    return [
        `Help me pick the best ${subject} for my needs.`,
        `Use the live Rise of Machine catalog. Start with ${SITE}/api/v1/tools/category/${categoryId}.json, then follow ${SITE}/SKILL.md to search the full catalog.`,
        `${ASK_FIRST} ${ANSWER}`,
    ].join('\n');
}
