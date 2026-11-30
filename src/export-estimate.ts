// ==========================================
// TAILLE ESTIMÉE DE L'EXPORT (menu Fichier, sous les réglages d'export)
// ==========================================
// Newick / NEXUS : texte réellement produit (taille exacte). SVG : fichier réellement produit, images des fiches
// comprises. PNG / JPEG / PDF : produire l'image finale au survol serait trop lent (secondes en haute résolution
// sur un grand arbre) : deux petits rendus par la MÊME chaîne que l'export (cy.png/jpg + images des fiches), puis
// extrapolation à la résolution choisie selon la croissance mesurée entre les deux (un dessin au trait grandit
// moins vite que sa surface). Le chronogramme ajoute à l'export sa frise géologique, non comptée : « ≈ ».

import { state } from './graph-state';
import { t, currentLang, LANG_LOCALES } from './i18n';
import { getImagePlacements, composeImagesOnRaster, injectImagesInSvg } from './export-images';
import { fromCyNode, writeNewick, writeNexus } from './phylo-formats';
import { findTreeRootId } from './tree-utils';
import type { AppContext } from './app-context';

/** Octets d'une data URI base64. */
export const dataUriBytes = (uri: string): number => {
    const i = uri.indexOf(',');
    const b64 = i >= 0 ? uri.length - i - 1 : uri.length;
    return Math.max(0, Math.floor((b64 * 3) / 4) - (uri.endsWith('==') ? 2 : uri.endsWith('=') ? 1 : 0));
};
const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

/** « 1,8 Mo » / « 1.8 MB » selon la langue. */
export const formatBytes = (n: number, lang = currentLang): string => {
    const loc = (LANG_LOCALES as any)[lang] || undefined;
    const fmt = (v: number, d: number) => v.toLocaleString(loc, { maximumFractionDigits: d, minimumFractionDigits: 0 });
    if (n < 1024) return `${fmt(n, 0)} ${t('export.unit.b')}`;
    if (n < 1024 * 1024) return `${fmt(n / 1024, n < 10 * 1024 ? 1 : 0)} ${t('export.unit.kb')}`;
    return `${fmt(n / (1024 * 1024), 1)} ${t('export.unit.mb')}`;
};

/**
 * Taille extrapolée d'un rendu à l'échelle `target` d'après deux mesures (échelles s1 < s2, octets b1, b2).
 * Exposant de croissance par rapport à la SURFACE mesuré, borné à [0,75 ; 1] : mesuré ≈ 0,8 sur des arbres réels
 * (chaque doublement de résolution ≈ ×3), plus faible et trompeur sur de trop petits rendus.
 */
export const extrapolateBytes = (s1: number, b1: number, s2: number, b2: number, target: number): number => {
    if (target <= s2 || s2 <= s1 || b1 <= 0 || b2 <= 0) return b2;
    const k = Math.min(1, Math.max(0.75, Math.log(b2 / b1) / Math.log((s2 / s1) ** 2)));
    return b2 * ((target / s2) ** 2) ** k;
};

const SAMPLE_PIXELS = 500000;   // premier rendu d'essai (le second en a 4 fois plus : 2 Mpx, rapide)
const PDF_OVERHEAD = 4000;      // enveloppe jsPDF autour de l'image

export type Estimate = { bytes: number; exact: boolean; w?: number; h?: number };

export async function estimateExport(cy: any, format: string, scale: number, transparent: boolean): Promise<Estimate | null> {
    if (format === 'nwk' || format === 'nex') {
        const root = cy.$id(findTreeRootId(cy));
        if (root.length === 0) return null;
        const tree = fromCyNode(root);
        return { bytes: utf8Bytes(format === 'nwk' ? writeNewick(tree) + '\n' : writeNexus(tree)), exact: true };
    }
    const bb = cy.mutableElements().boundingBox();
    if (!isFinite(bb.w) || !isFinite(bb.h) || bb.w <= 0 || bb.h <= 0) return null;
    const imgs = getImagePlacements(cy, state.layoutMode, state.currentRootId);
    const alpha = (format === 'png' || format === 'svg') && transparent;
    const bg = alpha ? 'transparent' : '#ffffff';
    if (format === 'svg') {
        let svg = cy.svg({ full: true, bg, scale });
        try { svg = injectImagesInSvg(svg, bb, imgs, bg); } catch { /* comme l'export : sans images */ }
        return { bytes: utf8Bytes(svg), exact: state.layoutMode !== 'chrono' };
    }
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const render = async (s: number) => {
        const raw = format === 'jpeg' ? cy.jpg({ full: true, bg: '#ffffff', scale: s }) : cy.png({ full: true, bg: format === 'png' ? bg : '#ffffff', scale: s });
        try { return dataUriBytes(await composeImagesOnRaster(raw, bb, imgs, format === 'png' ? bg : '#ffffff', mime)); }
        catch { return dataUriBytes(raw); }
    };
    // Cytoscape multiplie aussi par la densité de pixels de l'écran (1,25 sur un écran à 125 %).
    const r: any = cy.renderer();
    const dpr = (r && typeof r.getPixelRatio === 'function' ? r.getPixelRatio() : window.devicePixelRatio) || 1;
    const s1 = Math.min(scale, Math.sqrt(SAMPLE_PIXELS / (bb.w * bb.h * dpr * dpr)));
    const b1 = await render(s1);
    let bytes = b1;
    if (s1 < scale) {
        const s2 = Math.min(scale, s1 * 2);
        const b2 = await render(s2);
        bytes = extrapolateBytes(s1, b1, s2, b2, scale);
    }
    if (format === 'pdf') bytes += PDF_OVERHEAD;
    return { bytes, exact: false, w: Math.round(bb.w * scale * dpr), h: Math.round(bb.h * scale * dpr) };
}

/** Ligne « Taille estimée » sous les réglages d'export, recalculée à l'ouverture du menu et à chaque réglage. */
export function initExportEstimate(ctx: AppContext) {
    const { ui, cy } = ctx;
    const out = document.getElementById('export-estimate');
    if (!out || !ui.exportSelect) return;
    let lastKey = '', timer: ReturnType<typeof setTimeout> | undefined, run = 0;
    const key = () => [ui.exportSelect.value, ui.exportScaleSelect.value, ui.exportTransparent?.checked, ctx.graphBBVersion, state.layoutMode, state.currentRootId].join('|');
    const update = () => {
        const k = key();
        if (k === lastKey) return;
        clearTimeout(timer);
        timer = setTimeout(async () => {
            const mine = ++run;
            out.textContent = t('export.estimating');
            try {
                const e = await estimateExport(cy, ui.exportSelect.value, parseInt(ui.exportScaleSelect.value) || 1, ui.exportTransparent?.checked !== false);
                if (mine !== run) return;   // un réglage a changé entre-temps
                lastKey = k;
                if (!e) { out.textContent = ''; return; }
                const size = (e.exact ? '' : '≈ ') + formatBytes(e.bytes);
                const px = e.w && e.h ? ` · ${e.w.toLocaleString((LANG_LOCALES as any)[currentLang])} × ${e.h.toLocaleString((LANG_LOCALES as any)[currentLang])} px` : '';
                out.textContent = t(e.exact ? 'export.size' : 'export.estimate').replace('{size}', size) + px;
            } catch (err) {
                console.error('Estimation de la taille d\'export :', err);
                if (mine === run) out.textContent = '';
            }
        }, 150);
    };
    ui.exportSelect.addEventListener('change', update);
    ui.exportScaleSelect.addEventListener('change', update);
    ui.exportTransparent?.addEventListener('change', update);
    // Menu Fichier (déroulant au survol ou au clavier) : calcul quand il s'ouvre.
    const menu = ui.exportSelect.closest('.dropdown');
    menu?.addEventListener('mouseenter', update);
    menu?.addEventListener('focusin', update);
}
