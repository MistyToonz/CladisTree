// ==========================================
// « COMPILER LES DONNÉES » : colonnes du tableau, de l'export CSV et de l'export Excel
// ==========================================
// Une SEULE définition des colonnes pour les trois sorties (aperçu HTML, CSV, XLSX), qui suit les rubriques
// de la fiche : ajouter une rubrique à la fiche = ajouter une colonne ici.

import { t } from './i18n';

export type CompileColumn = {
    title: string;
    width: number;                       // largeur de colonne Excel (caractères)
    get: (n: any) => string;
};

/** Libellé traduit d'une valeur canonique (« Valide » → data.valide), sinon la valeur telle quelle. */
const translated = (prefix: string, v: string | undefined) => {
    if (!v) return '';
    const key = prefix + v;
    return t(key) !== key ? t(key) : v;
};

/** Crédits / légendes des illustrations de la fiche (principale puis secondaires), séparés par « ; ». */
const creditsOf = (n: any): string => {
    const out: string[] = [];
    if (n.data('sheetImage') && n.data('imgCredits')) out.push(String(n.data('imgCredits')));
    ((n.data('extraImages') || []) as any[]).forEach(i => { if (i && i.role !== 'tree' && i.credits) out.push(String(i.credits)); });
    return out.join(' ; ');
};

/** Colonnes, dans l'ordre de la fiche. `cy` : pour retrouver le nom du taxon valide d'un synonyme. */
export const compileColumns = (cy: any): CompileColumn[] => [
    { title: t('label.name'), width: 34, get: n => (n.data('extinct') ? '† ' : '') + (n.data('name') || '') },
    { title: t('label.status'), width: 16, get: n => statusLabel(statusOf(n)) },
    { title: t('label.rank'), width: 22, get: n => translated('rank.', n.data('rank')) },
    { title: t('label.synonym_of'), width: 28, get: n => { const id = n.data('synonymTargetId'); const tn = id ? cy.$id(id) : null; return tn && tn.length ? tn.data('name') || '' : ''; } },
    { title: t('label.period'), width: 18, get: n => n.data('period') || '' },
    { title: t('label.author'), width: 20, get: n => n.data('author') || '' },
    { title: t('label.date'), width: 14, get: n => n.data('discoveryDate') || '' },
    { title: t('label.size'), width: 14, get: n => n.data('size') || '' },
    { title: t('label.mass'), width: 12, get: n => n.data('mass') || '' },
    { title: t('label.dist'), width: 36, get: n => n.data('distribution') || '' },
    { title: t('label.iucn'), width: 24, get: n => n.data('iucn') || '' },
    { title: t('label.diagnose'), width: 46, get: n => n.data('diagnose') || '' },
    { title: t('label.synapo'), width: 46, get: n => n.data('synapomorphies') || '' },
    { title: t('label.notes'), width: 46, get: n => n.data('notes') || '' },
    { title: t('label.biblio'), width: 36, get: n => n.data('biblio') || '' },
    { title: t('table.col.credits'), width: 36, get: creditsOf },
    { title: t('table.col.linked'), width: 24, get: n => n.data('linkedFileName') || '' },
    { title: t('media.audio'), width: 24, get: n => { const a = n.data('audio'); return a ? String(a.name || String(a.path || '').split(/[\\/]/).pop() || '') : ''; } },
];

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escapeCsv = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** Les trois sorties d'un même ensemble de nœuds (nœuds sans nom et boîtes déjà exclus par l'appelant). */
export const compileTable = (cy: any, nodes: any[]) => {
    const cols = compileColumns(cy);
    const rows = nodes.map(n => cols.map(c => c.get(n)));
    const cell = 'padding:6px; border:1px solid var(--border-color);';
    const headHtml = cols.map(c => `<th style="${cell}">${escapeHtml(c.title)}</th>`).join('');
    const bodyHtml = rows.map((r, i) => {
        const n = nodes[i];
        return `<tr style="border-bottom:1px solid var(--border-color);">` + r.map((v, ci) =>
            `<td style="${cell}${ci === 0 ? ` font-style:${n.data('isItalic') ? 'italic' : 'normal'}; font-weight:${n.data('isBold') ? 'bold' : 'normal'};` : ''}">${escapeHtml(v)}</td>`).join('') + '</tr>';
    }).join('');
    const csv = cols.map(c => escapeCsv(c.title)).join(';') + '\n' + rows.map(r => r.map(escapeCsv).join(';')).join('\n') + (rows.length ? '\n' : '');
    const xlsxCols = cols.map(c => ({ title: c.title, width: c.width }));
    const xlsxRows = rows.map((r, i) => r.map((v, ci) => (ci === 0 ? { v, italic: !!nodes[i].data('isItalic') } : { v })));
    return { headHtml, bodyHtml, csv, xlsxCols, xlsxRows };
};

// ------------------------------------------
// Sélection des taxons à compiler (fenêtre « Compiler les données »)
// ------------------------------------------
export type CompileOptions = {
    kind: 'all' | 'terminal' | 'internal';   // tous / taxons terminaux / clades (nœuds internes)
    rank: string;                             // '' = tous les rangs
    status: string;                           // '' = tous les statuts
    age: 'all' | 'extinct' | 'extant';
    sheetOnly: boolean;                       // feuille du taxon de départ seulement (sans les sous-feuilles)
    includeSelf: boolean;                     // taxon de départ compris
    sort: 'tree' | 'alpha' | 'age';
};

const childrenOf = (n: any) => n.outgoers('node').not('.box, .romer-spindle')
    .sort((a: any, b: any) => (a.data('sortIndex') || 0) - (b.data('sortIndex') || 0));
const statusOf = (n: any): string => n.data('status') || 'Valide';
/** Libellé d'un statut, comme dans la fiche. */
export const statusLabel = (s: string) => (s === 'Valide' ? t('status.valid') : s === 'Synonyme' ? t('status.synonym') : s);
/** Âge de début (Ma) d'un champ « période », ou null. */
const startAge = (n: any): number | null => {
    const m = String(n.data('period') || '').match(/([\d.,]+)\s*(?:-\s*([\d.,]+))?/);
    if (!m) return null;
    const a = parseFloat(m[1].replace(',', '.')), b = m[2] ? parseFloat(m[2].replace(',', '.')) : a;
    return isFinite(a) ? Math.max(a, isFinite(b) ? b : a) : null;
};

/** Taxons du clade, dans l'ordre de l'arbre (préfixe, `sortIndex`) ; boîtes et fuseaux exclus. */
export const compileCandidates = (start: any, sheetOnly: boolean): any[] => {
    const out: any[] = [];
    const walk = (n: any) => {
        out.push(n);
        // Feuille seulement : l'entrée d'une sous-feuille est gardée (elle est dessinée ici), pas son contenu.
        if (sheetOnly && n !== start && n.data('hasNewSheet')) return;
        childrenOf(n).forEach(walk);
    };
    walk(start);
    return out;
};

/** Taxons retenus selon les options (sans nom : ignorés, comme avant). */
export const compileSelect = (start: any, o: CompileOptions): any[] => {
    const picked = compileCandidates(start, o.sheetOnly).filter(n => {
        if (!(n.data('name') || '').trim()) return false;
        if (n === start && !o.includeSelf) return false;
        const terminal = childrenOf(n).length === 0;
        if (o.kind === 'terminal' && !terminal) return false;
        if (o.kind === 'internal' && terminal) return false;
        if (o.rank && n.data('rank') !== o.rank) return false;
        if (o.status && statusOf(n) !== o.status) return false;
        if (o.age === 'extinct' && !n.data('extinct')) return false;
        if (o.age === 'extant' && n.data('extinct')) return false;
        return true;
    });
    if (o.sort === 'alpha') picked.sort((a, b) => String(a.data('name')).localeCompare(String(b.data('name')), undefined, { sensitivity: 'base' }));
    if (o.sort === 'age') {
        // Du plus ancien au plus récent ; sans date à la fin, dans l'ordre de l'arbre.
        const order = new Map(picked.map((n, i) => [n, i]));
        picked.sort((a, b) => { const x = startAge(a), y = startAge(b);
            if (x === null && y === null) return order.get(a)! - order.get(b)!;
            if (x === null) return 1; if (y === null) return -1; return y - x || order.get(a)! - order.get(b)!; });
    }
    return picked;
};

/**
 * Fenêtre « Compiler les données » : remplit les listes (rangs et statuts PRÉSENTS dans le clade, avec leur
 * nombre), affiche le nombre de taxons retenus, et renvoie les options choisies.
 */
export const setupCompileDialog = (getStart: () => any) => {
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
    const read = (): CompileOptions => ({
        kind: (($<HTMLSelectElement>('compile-kind')?.value) || 'all') as CompileOptions['kind'],
        rank: $<HTMLSelectElement>('compile-rank')?.value || '',
        status: $<HTMLSelectElement>('compile-status')?.value || '',
        age: (($<HTMLSelectElement>('compile-age')?.value) || 'all') as CompileOptions['age'],
        sheetOnly: !!$<HTMLInputElement>('compile-sheet')?.checked,
        includeSelf: $<HTMLInputElement>('compile-self')?.checked !== false,
        sort: (($<HTMLSelectElement>('compile-sort')?.value) || 'tree') as CompileOptions['sort'],
    });
    const updateCount = () => {
        const start = getStart(); const el = $('compile-count');
        if (!start || !el) return;
        const n = compileSelect(start, read()).length;
        el.textContent = t(n === 1 ? 'compile.count_one' : 'compile.count').replace('{n}', String(n));
        const go = $<HTMLButtonElement>('compile-generate'); if (go) go.disabled = n === 0;
    };
    const fillSelect = (id: string, allLabel: string, values: Map<string, number>, label: (v: string) => string) => {
        const sel = $<HTMLSelectElement>(id); if (!sel) return;
        const keep = sel.value;
        sel.innerHTML = `<option value="">${allLabel}</option>` + [...values].map(([v, c]) =>
            `<option value="${v.replace(/"/g, '&quot;')}">${label(v).replace(/</g, '&lt;')} (${c})</option>`).join('');
        sel.value = values.has(keep) ? keep : '';
    };
    const open = () => {
        const start = getStart(); if (!start) return;
        const all = compileCandidates(start, false).filter(n => (n.data('name') || '').trim());
        const ranks = new Map<string, number>(), statuses = new Map<string, number>();
        all.forEach(n => { const r = n.data('rank') || ''; if (r) ranks.set(r, (ranks.get(r) || 0) + 1); const s = statusOf(n); statuses.set(s, (statuses.get(s) || 0) + 1); });
        fillSelect('compile-rank', t('compile.rank_all'), ranks, r => translated('rank.', r));
        fillSelect('compile-status', t('compile.status_all'), statuses, statusLabel);
        updateCount();
    };
    ['compile-kind', 'compile-rank', 'compile-status', 'compile-age', 'compile-sheet', 'compile-self', 'compile-sort']
        .forEach(id => $(id)?.addEventListener('change', updateCount));
    return { open, read };
};
