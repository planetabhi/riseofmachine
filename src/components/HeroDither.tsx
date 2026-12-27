import { useEffect, useState } from "react";
import { Dithering } from "@paper-design/shaders-react";

const INK_TOKEN = "--background-secondary";
const FALLBACK_INK = "#2a2a2a";

let probeCtx: CanvasRenderingContext2D | null = null;

// Paper parses only hex/rgb/hsl, and theme tokens are oklch, so paint the
// computed colour into a 1px canvas and read the sRGB bytes back.
function tokenToHex(name: string): string | null {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    probe.style.display = "none";
    document.body.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    if (!resolved) return null;

    probeCtx ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!probeCtx) return null;
    probeCtx.fillStyle = "#000";
    probeCtx.fillStyle = resolved;
    probeCtx.fillRect(0, 0, 1, 1);
    const [r, g, b] = probeCtx.getImageData(0, 0, 1, 1).data;
    const hex = (n: number) => n.toString(16).padStart(2, "0");
    return `#${hex(r!)}${hex(g!)}${hex(b!)}`;
}

function hasWebGL2(): boolean {
    try {
        const gl = document.createElement("canvas").getContext("webgl2");
        // Browsers cap live WebGL contexts; free the probe so Paper's own canvas isn't the one evicted.
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
        return !!gl;
    } catch {
        return false;
    }
}

export default function HeroDither() {
    const [supported] = useState(hasWebGL2);
    const [ink, setInk] = useState(() => tokenToHex(INK_TOKEN) ?? FALLBACK_INK);
    const [still, setStill] = useState(
        () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );

    useEffect(() => {
        const themeObserver = new MutationObserver(() => {
            setInk(tokenToHex(INK_TOKEN) ?? FALLBACK_INK);
        });
        themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["data-new-ui-theme"],
        });

        const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
        const onMotion = () => setStill(motion.matches);
        motion.addEventListener("change", onMotion);

        return () => {
            themeObserver.disconnect();
            motion.removeEventListener("change", onMotion);
        };
    }, []);

    if (!supported) return null;

    return (
        <Dithering
            colorBack="rgba(0, 0, 0, 0)"
            colorFront={ink}
            shape="warp"
            type="4x4"
            size={2}
            scale={0.6}
            speed={still ? 0 : 0.15}
            style={{ width: "100%", height: "100%" }}
        />
    );
}
