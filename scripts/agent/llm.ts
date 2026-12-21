// Thin NVIDIA NIM wrapper. OpenAI-compatible, so only base URL + key change to swap providers.
// The model must support function/tool calling (we force a single tool call and read its JSON
// arguments). NVIDIA_MODEL, if set, is tried first; each retry moves to the next model so one
// stalled endpoint can't sink the run.

const BASE_URL = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODELS = ['qwen/qwen4-35b-a3b', 'nvidia/nemotron-3.5-lightning-30b-a3b', 'minimaxai/minimax-m3.1-flash'];
const MODELS = [...new Set([process.env.NVIDIA_MODEL?.trim(), ...DEFAULT_MODELS].filter((m): m is string => !!m))];
// Healthy models answered in ~2 s; a minute still covers cold starts.
const REQUEST_TIMEOUT_MS = 60_000;
// The tool arguments are small JSON; this caps any runaway generation.
const MAX_TOKENS = 1024;

interface ToolSchema {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
}

interface GenerateOptions {
    system: string;
    user: string;
    tool: ToolSchema;
    temperature?: number;
    maxRetries?: number;
}

function requireKey(): string {
    const key = process.env.NVIDIA_API_KEY;
    if (!key) throw new Error('NVIDIA_API_KEY is not set.');
    return key;
}

// Returns the parsed arguments object from a forced tool call.
export async function generateObject<T>(opts: GenerateOptions): Promise<T> {
    const { system, user, tool, temperature = 0.2, maxRetries = 2 } = opts;
    const key = requireKey();

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const model = MODELS[attempt % MODELS.length]!;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            const response = await fetch(`${BASE_URL}/chat/completions`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${key}`,
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                signal: controller.signal,
                body: JSON.stringify({
                    model,
                    temperature,
                    max_tokens: MAX_TOKENS,
                    messages: [
                        { role: 'system', content: system },
                        { role: 'user', content: user },
                    ],
                    tools: [{ type: 'function', function: tool }],
                    tool_choice: { type: 'function', function: { name: tool.name } },
                }),
            });

            if (!response.ok) {
                const text = await response.text().catch(() => '');
                throw new Error(`NIM HTTP ${response.status}: ${text.slice(0, 200)}`);
            }

            const data: any = await response.json();
            const call = data?.choices?.[0]?.message?.tool_calls?.[0];
            const argsStr = call?.function?.arguments;
            if (!argsStr) throw new Error('Model did not return a tool call.');
            return JSON.parse(argsStr) as T;
        } catch (err: any) {
            const reason = err?.name === 'AbortError' ? `timed out after ${REQUEST_TIMEOUT_MS / 1000} s` : err?.message ?? String(err);
            lastErr = new Error(`${model}: ${reason}`);
            console.warn(`LLM attempt ${attempt + 1} failed (${lastErr.message})`);
        } finally {
            clearTimeout(timeoutId);
        }
    }
    throw lastErr || new Error('LLM call failed.');
}
