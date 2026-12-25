import type { APIRoute } from 'astro';
import { renderAgentsMarkdown } from '../components/agents/markdown';

export const prerender = true;

export const GET: APIRoute = () =>
    new Response(renderAgentsMarkdown(), {
        headers: { 'content-type': 'text/markdown; charset=utf-8' },
    });
