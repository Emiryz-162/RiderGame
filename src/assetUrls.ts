export type MotorcycleSkin = "blue" | "brown" | "red" | "purple";

export const DEFAULT_MOTORCYCLE_SKIN: MotorcycleSkin = "blue";

const LEGACY_SKIN_KEY_MAP: Record<string, MotorcycleSkin> = {
    motorcycle_blue: "blue",
    motorcycle_brown: "brown",
    motorcycle_red: "red",
    motorcycle_neon_purple: "purple",
};

const MOTORCYCLE_SKINS: MotorcycleSkin[] = ["blue", "brown", "red", "purple"];

function getBaseUrl(): string {
    const baseUrl = import.meta.env.BASE_URL || "./";
    return baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
}

export function getAssetUrl(path: string): string {
    return `${getBaseUrl()}${path.replace(/^\/+/, "")}`;
}

export function normalizeMotorcycleSkinKey(value: string | null | undefined): MotorcycleSkin {
    const candidate = value ?? DEFAULT_MOTORCYCLE_SKIN;

    if (candidate in LEGACY_SKIN_KEY_MAP) {
        return LEGACY_SKIN_KEY_MAP[candidate];
    }

    if ((MOTORCYCLE_SKINS as string[]).includes(candidate)) {
        return candidate as MotorcycleSkin;
    }

    return DEFAULT_MOTORCYCLE_SKIN;
}

export function getMotorcycleAssetUrl(skin: string | null | undefined): string {
    const normalizedSkin = normalizeMotorcycleSkinKey(skin);
    return getAssetUrl(`assets/Motorcycles/${normalizedSkin}.png`);
}

export function getMotorcycleTextureKey(skin: string | null | undefined): string {
    return `motorcycle_${normalizeMotorcycleSkinKey(skin)}`;
}
