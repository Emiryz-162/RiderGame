const SKIN_KEY = 'selectedSkin';
const DEFAULT_SKIN = 'blue';
const SKIN_KEY_MAP: Record<string, string> = {
    'motorcycle_blue': 'blue',
    'motorcycle_brown': 'brown',
    'motorcycle_red': 'red',
    'motorcycle_neon_purple': 'purple',
};

const SKIN_GLOW: Record<string, { drop: string; bg: string }> = {
    'blue':   { drop: 'rgba(0, 180, 255, 0.45)',   bg: 'rgba(0, 200, 255, 0.22)' },
    'brown':  { drop: 'rgba(180, 100, 30, 0.45)',  bg: 'rgba(180, 100, 30, 0.22)' },
    'red':    { drop: 'rgba(255, 40, 40, 0.45)',   bg: 'rgba(255, 40, 40, 0.22)' },
    'purple': { drop: 'rgba(160, 0, 255, 0.45)',   bg: 'rgba(160, 0, 255, 0.22)' },
};

function getSelectedSkin(): string {
    let skin = localStorage.getItem(SKIN_KEY) || DEFAULT_SKIN;
    if (SKIN_KEY_MAP[skin]) {
        skin = SKIN_KEY_MAP[skin];
        localStorage.setItem(SKIN_KEY, skin);
    }
    return skin;
}

export function applySelectedSkin(skinKey: string): void {
    localStorage.setItem(SKIN_KEY, skinKey);
    document.querySelectorAll<HTMLElement>('.skin-row').forEach(row => {
        row.classList.toggle('selected', row.dataset.skin === skinKey);
    });
    const hero = document.querySelector<HTMLImageElement>('.moto-hero');
    if (hero) hero.src = `/assets/Motorcycles/${skinKey}.png?t=${Date.now()}`;
    const glow = SKIN_GLOW[skinKey] || SKIN_GLOW['blue'];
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

    document.querySelectorAll<HTMLElement>('.skin-row').forEach(row => {
        row.addEventListener('click', () => { if (row.dataset.skin) applySelectedSkin(row.dataset.skin); });
    });

    applySelectedSkin(getSelectedSkin());
}
