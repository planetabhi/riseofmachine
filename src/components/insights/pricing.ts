// Chart 3: pricing mix by category. 100% stacked bars, one row per category, sorted by tool count.

import { select } from 'd3-selection';
import 'd3-transition';
import { scaleLinear } from 'd3-scale';
import { byCategory, PRICING, PRICING_SLUG, type CategoryStat, type Pricing } from './aggregate.ts';
import { duration, ensureTabStop, fmtInt, fmtPct, roving, Tooltip, type Chart, type Handlers } from './shared.ts';

interface Segment {
    key: string;
    cat: CategoryStat;
    pricing: Pricing;
    n: number;
    x0: number;
    x1: number;
}

const ROW = 22;
const GAP = 10;

export function createPricing(host: HTMLElement, h: Handlers): Chart {
    const svg = select(host).append('svg').attr('class', 'ins-svg');
    const rowsG = svg.append('g');
    const tip = new Tooltip(host);

    const describe = (s: Segment): [string, string[]] => [
        `${s.cat.title} · ${s.pricing}`,
        [`${fmtInt(s.n)} of ${fmtInt(s.cat.count)} tools (${fmtPct(s.n / s.cat.count)})`],
    ];
    const open = (s: Segment) => {
        tip.hide();
        h.open({ cat: s.cat.id, pricing: s.pricing }, `${s.cat.title} · ${s.pricing}`);
    };
    roving(host, '.ins-seg', (el) => open(select<Element, Segment>(el).datum()));

    return {
        draw(state) {
            const stats = byCategory(state.rows, state.data.categories);
            const width = Math.max(280, host.clientWidth);
            const narrow = width < 560;
            const labelW = narrow ? 112 : 168;
            const countW = 44;
            const height = stats.length * (ROW + GAP);
            const x = scaleLinear().domain([0, 1]).range([labelW, width - countW]);

            svg.attr('viewBox', `0 0 ${width} ${Math.max(height, 1)}`).attr('width', width).attr('height', Math.max(height, 1))
                .attr('role', 'group').attr('aria-label', `Pricing mix for ${stats.length} categories`);

            const t = svg.transition().duration(duration());
            const rows = rowsG.selectAll<SVGGElement, CategoryStat>('g.ins-row')
                .data(stats, (d) => d.id)
                .join((enter) => {
                    const g = enter.append('g').attr('class', 'ins-row');
                    g.append('text').attr('class', 'ins-row-label');
                    g.append('text').attr('class', 'ins-row-count');
                    return g;
                });
            rows.transition(t).attr('transform', (_d, i) => `translate(0,${i * (ROW + GAP)})`);
            rows.select('.ins-row-label')
                .attr('x', labelW - 8).attr('y', ROW / 2 + 4).attr('text-anchor', 'end')
                .text((d) => d.title);
            rows.select('.ins-row-count')
                .attr('x', width - countW + 6).attr('y', ROW / 2 + 4)
                .text((d) => fmtInt(d.count));

            rows.selectAll<SVGGElement, Segment>('g.ins-seg-g')
                .data((d) => {
                    let acc = 0;
                    return PRICING.filter((p) => d.pricing[p] > 0).map((p) => {
                        const x0 = acc;
                        acc += d.pricing[p] / d.count;
                        return { key: p, cat: d, pricing: p, n: d.pricing[p], x0, x1: acc };
                    });
                }, (s) => s.key)
                .join((enter) => {
                    const g = enter.append('g').attr('class', 'ins-seg-g');
                    g.append('rect')
                        .attr('class', (s) => `ins-seg ins-p-${PRICING_SLUG[s.pricing]}`)
                        .attr('rx', 2)
                        .attr('tabindex', '-1')
                        .attr('role', 'button')
                        .attr('height', ROW)
                        .attr('x', labelW)
                        .attr('width', 0);
                    g.append('text').attr('class', 'ins-seg-text').attr('aria-hidden', 'true').attr('y', ROW / 2 + 4);
                    return g;
                })
                .each(function (s) {
                    const g = select(this);
                    g.select<SVGRectElement>('rect')
                        .attr('aria-label', `${describe(s)[0]}: ${describe(s)[1][0]}. Press Enter to list tools.`)
                        .on('pointerenter pointermove', (e: PointerEvent) => tip.showAtPointer(e, ...describe(s)))
                        .on('pointerleave', () => tip.hide())
                        .on('focus', function () { tip.showAtElement(this, ...describe(s)); })
                        .on('blur', () => tip.hide())
                        .on('click', () => open(s))
                        .transition(t)
                        .attr('x', x(s.x0))
                        .attr('width', Math.max(0, x(s.x1) - x(s.x0) - 1));
                    const w = x(s.x1) - x(s.x0);
                    g.select('text')
                        .attr('x', x(s.x0) + w / 2)
                        .attr('text-anchor', 'middle')
                        .text(w >= 36 ? fmtPct(s.n / s.cat.count) : '');
                });
            ensureTabStop(host, '.ins-seg');
        },
    };
}
