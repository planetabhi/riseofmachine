// Domain endings among new tools: 100% stacked columns, one per domain registration year.

import { select } from 'd3-selection';
import 'd3-transition';
import { scaleBand, scaleLinear } from 'd3-scale';
import { axisLeft } from 'd3-axis';
import { ENDING_LABELS, ENDINGS, endingsByYear, type Ending, type EndingYear } from './aggregate.ts';
import { duration, ensureTabStop, fmtInt, fmtPct, roving, Tooltip, type Chart, type Handlers } from './shared.ts';

interface Segment {
    key: Ending;
    col: EndingYear;
    n: number;
    y0: number;
    y1: number;
}

// Years with fewer domains would show misleading 100% columns.
const MIN_YEAR_TOTAL = 10;

export function createEndings(host: HTMLElement, h: Handlers): Chart {
    const svg = select(host).append('svg').attr('class', 'ins-svg');
    const gy = svg.append('g').attr('class', 'ins-axis');
    const colsG = svg.append('g');
    const tip = new Tooltip(host);

    const label = (s: Segment) => `${ENDING_LABELS[s.key]} · registered in ${s.col.year}`;
    const describe = (s: Segment): [string, string[]] => [
        label(s),
        [`${fmtInt(s.n)} of ${fmtInt(s.col.total)} domains (${fmtPct(s.n / s.col.total)})`],
    ];
    const open = (s: Segment) => {
        tip.hide();
        h.open({ year: s.col.year, ending: s.key }, label(s));
    };
    roving(host, '.ins-seg', (el) => open(select<Element, Segment>(el).datum()));

    return {
        draw(state) {
            const years = endingsByYear(state.rows, state.year).filter((d) => d.total >= MIN_YEAR_TOTAL);
            const width = Math.max(280, host.clientWidth);
            const height = 300;
            const m = { top: 8, right: 0, bottom: 44, left: 40 };
            const x = scaleBand<number>().domain(years.map((d) => d.year)).range([m.left, width - m.right]).padding(0.2);
            const y = scaleLinear().domain([0, 1]).range([height - m.bottom, m.top]);

            svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', width).attr('height', height)
                .attr('role', 'group').attr('aria-label', `Domain endings by registration year, ${years.length} years`);
            gy.attr('transform', `translate(${m.left},0)`)
                .call(axisLeft(y).ticks(4).tickSize(-(width - m.left - m.right)).tickPadding(8).tickFormat((v) => fmtPct(v as number)))
                .call((g) => g.select('.domain').remove());

            const t = svg.transition().duration(duration());
            const cols = colsG.selectAll<SVGGElement, EndingYear>('g.ins-col')
                .data(years, (d) => String(d.year))
                .join((enter) => {
                    const g = enter.append('g').attr('class', 'ins-col');
                    g.append('text').attr('class', 'ins-row-label').attr('text-anchor', 'middle');
                    g.append('text').attr('class', 'ins-row-count').attr('text-anchor', 'middle');
                    return g;
                });
            cols.select('.ins-row-label')
                .attr('x', (d) => (x(d.year) ?? 0) + x.bandwidth() / 2).attr('y', height - m.bottom + 16)
                .text((d) => String(d.year));
            cols.select('.ins-row-count')
                .attr('x', (d) => (x(d.year) ?? 0) + x.bandwidth() / 2).attr('y', height - m.bottom + 32)
                .text((d) => fmtInt(d.total));

            cols.selectAll<SVGGElement, Segment>('g.ins-seg-g')
                .data((d) => {
                    let acc = 0;
                    return ENDINGS.filter((e) => d.counts[e] > 0).map((e) => {
                        const y0 = acc;
                        acc += d.counts[e] / d.total;
                        return { key: e, col: d, n: d.counts[e], y0, y1: acc };
                    });
                }, (s) => s.key)
                .join((enter) => {
                    const g = enter.append('g').attr('class', 'ins-seg-g');
                    g.append('rect')
                        .attr('class', (s) => `ins-seg ins-d-${s.key}`)
                        .attr('rx', 2)
                        .attr('tabindex', '-1')
                        .attr('role', 'button')
                        .attr('y', y(0))
                        .attr('height', 0);
                    g.append('text').attr('class', 'ins-seg-text').attr('aria-hidden', 'true').attr('text-anchor', 'middle');
                    return g;
                })
                .each(function (s) {
                    const g = select(this);
                    const x0 = x(s.col.year) ?? 0;
                    const top = y(s.y1);
                    const hgt = Math.max(0, y(s.y0) - y(s.y1) - 1);
                    g.select<SVGRectElement>('rect')
                        .attr('x', x0)
                        .attr('width', x.bandwidth())
                        .attr('aria-label', `${describe(s)[0]}: ${describe(s)[1][0]}. Press Enter to list tools.`)
                        .on('pointerenter pointermove', (e: PointerEvent) => tip.showAtPointer(e, ...describe(s)))
                        .on('pointerleave', () => tip.hide())
                        .on('focus', function () { tip.showAtElement(this, ...describe(s)); })
                        .on('blur', () => tip.hide())
                        .on('click', () => open(s))
                        .transition(t)
                        .attr('y', top)
                        .attr('height', hgt);
                    g.select('text')
                        .attr('x', x0 + x.bandwidth() / 2)
                        .attr('y', top + hgt / 2 + 4)
                        .text(hgt >= 16 && x.bandwidth() >= 32 ? fmtPct(s.n / s.col.total) : '');
                });
            ensureTabStop(host, '.ins-seg');
        },
    };
}
