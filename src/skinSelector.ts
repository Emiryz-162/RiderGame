import { DEFAULT_MOTORCYCLE_SKIN, getMotorcycleAssetUrl, normalizeMotorcycleSkinKey } from "./assetUrls";

const SKIN_KEY = 'selectedSkin';

const SKIN_GLOW: Record<string, { drop: string; bg: string }> = {
    'blue':   { drop: 'rgba(0, 180, 255, 0.45)',   bg: 'rgba(0, 200, 255, 0.22)' },
    'brown':  { drop: 'rgba(180, 100, 30, 0.45)',  bg: 'rgba(180, 100, 30, 0.22)' },
    'red':    { drop: 'rgba(255, 40, 40, 0.45)',   bg: 'rgba(255, 40, 40, 0.22)' },
    'purple': { drop: 'rgba(160, 0, 255, 0.45)',   bg: 'rgba(160, 0, 255, 0.22)' },
};

function getSelectedSkin(): string {
    const skin = normalizeMotorcycleSkinKey(localStorage.getItem(SKIN_KEY) || DEFAULT_MOTORCYCLE_SKIN);
    localStorage.setItem(SKIN_KEY, skin);
    return skin;
}

export function applySelectedSkin(skinKey: string): void {
    const normalizedSkin = normalizeMotorcycleSkinKey(skinKey);
    localStorage.setItem(SKIN_KEY, normalizedSkin);
    document.querySelectorAll<HTMLElement>('.skin-row').forEach(row => {
        row.classList.toggle('selected', row.dataset.skin === normalizedSkin);
    });
    const hero = document.querySelector<HTMLImageElement>('.moto-hero');
    if (hero) hero.src = getMotorcycleAssetUrl(normalizedSkin);
    const glow = SKIN_GLOW[normalizedSkin] || SKIN_GLOW['blue'];
    document.documentElement.style.setProperty('--moto-glow-drop', glow.drop);
    document.documentElement.style.setProperty('--moto-glow-bg', glow.bg);
}

export function initSkinSelector(): void {
    const skinOverlay = document.getElementById('skin-overlay');
    const skinModal   = document.getElementById('skin-modal');
    const skinClose   = document.getElementById('skin-close');
    const motoSelectBtn = document.getElementById('moto-select-btn');

    const open  = () => { applySelectedSkin(getSelectedSkin()); skinOverlay?.classList.add('visible'); skinModal?.classList.add('visible'); };
    const close = () => { skinOverlay?.classList.remove('visible'); skinModal?.classList.remove('visible'); };

    motoSelectBtn?.addEventListener('click', open);
    skinOverlay?.addEventListener('click', close);
    skinClose?.addEventListener('click', close);

    document.querySelectorAll<HTMLImageElement>('.skin-row img').forEach((img) => {
        const skinKey = img.closest<HTMLElement>('.skin-row')?.dataset.skin;
        if (skinKey) img.src = getMotorcycleAssetUrl(skinKey);
    });

    document.querySelectorAll<HTMLElement>('.skin-row').forEach(row => {
        row.addEventListener('click', () => { if (row.dataset.skin) applySelectedSkin(row.dataset.skin); });
    });

    applySelectedSkin(getSelectedSkin());
}
