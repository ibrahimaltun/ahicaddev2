import type { TranslationKey } from "@/lib/i18n/dictionary";

export interface CategoryRecord {
    id: number;
    name: string;
    slug: string;
}

interface StaticCategoryOption {
    slug: string;
    nameKey: TranslationKey;
    descriptionKey: TranslationKey;
}

interface StaticCategoryGroup {
    slug: string;
    labelKey: TranslationKey;
    helpKey: TranslationKey;
    options: StaticCategoryOption[];
}

export interface ResolvedCategoryOption {
    slug: string;
    id: number | null;
    label: string;
    description: string;
}

export interface ResolvedCategoryGroup {
    slug: string;
    label: string;
    help: string;
    options: ResolvedCategoryOption[];
}

/**
 * 2 asamali kategori secimi:
 * 1. asama -> ana kategori (grup), 2. asama -> aciklamali alt kategori.
 * Backend'deki category_catalog.py ile birebir eslenir.
 */
const STATIC_CATEGORY_GROUPS: StaticCategoryGroup[] = [
    {
        slug: "cicek-bitki",
        labelKey: "addProduct.categoryGroupCicekBitki",
        helpKey: "addProduct.categoryStage1Help",
        options: [
            {
                slug: "el-yapimi-yapay-cicekler",
                nameKey: "addProduct.catElYapimiYapayCicekler",
                descriptionKey: "addProduct.catElYapimiYapayCiceklerDesc",
            },
            {
                slug: "buket-cicekler",
                nameKey: "addProduct.catBuketCicekler",
                descriptionKey: "addProduct.catBuketCiceklerDesc",
            },
            {
                slug: "saksi-bitkileri",
                nameKey: "addProduct.catSaksiBitkileri",
                descriptionKey: "addProduct.catSaksiBitkileriDesc",
            },
            {
                slug: "celenk-ozel-gun",
                nameKey: "addProduct.catCelenkOzelGun",
                descriptionKey: "addProduct.catCelenkOzelGunDesc",
            },
        ],
    },
];

type TranslateFn = (key: TranslationKey) => string;

/**
 * Statik ana/alt kategori yapisini /categories yanitindaki DB kayitlariyla birlestirir.
 * DB'de henuz seed edilmemis varsayilan kategoriler id=null olarak kalir ve
 * gonderimde `category_slug` ile sunucu tarafinda otomatik cozumlenir.
 */
export function buildCategoryGroups(
    dbCategories: CategoryRecord[],
    t: TranslateFn,
): ResolvedCategoryGroup[] {
    const bySlug = new Map(dbCategories.map((cat) => [cat.slug, cat]));
    const staticSlugs = new Set<string>();

    const groups: ResolvedCategoryGroup[] = STATIC_CATEGORY_GROUPS.map(
        (group) => ({
            slug: group.slug,
            label: t(group.labelKey),
            help: t(group.helpKey),
            options: group.options.map((option) => {
                staticSlugs.add(option.slug);
                const dbMatch = bySlug.get(option.slug);

                return {
                    slug: option.slug,
                    id: dbMatch?.id ?? null,
                    label: t(option.nameKey),
                    description: t(option.descriptionKey),
                };
            }),
        }),
    );

    const extraCategories = dbCategories.filter(
        (category) => !staticSlugs.has(category.slug),
    );

    if (extraCategories.length > 0) {
        groups.push({
            slug: "diger-kategoriler",
            label: t("addProduct.categoryGroupOther"),
            help: t("addProduct.categoryGroupOtherHelp"),
            options: extraCategories.map((category) => ({
                slug: category.slug,
                id: category.id,
                label: category.name,
                description: t("addProduct.categoryOtherItemDesc"),
            })),
        });
    }

    return groups;
}
