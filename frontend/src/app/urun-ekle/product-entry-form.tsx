"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { useI18n } from "@/features/i18n/LocaleProvider";
import {
    createCustomerProduct,
    uploadProductImages,
} from "@/features/products/client-api";
import { apiFetch } from "@/lib/api/client";

import {
    buildCategoryGroups,
    type CategoryRecord,
    type ResolvedCategoryGroup,
    type ResolvedCategoryOption,
} from "./category-config";

interface SubmittedProduct {
    name: string;
    price: string;
    stock: number;
    categoryName: string | null;
}

interface ImagePreview {
    file: File;
    url: string;
}

interface FieldErrors {
    name?: string;
    description?: string;
    price?: string;
    stock?: string;
    categoryGroup?: string;
    categoryItem?: string;
}

const MAX_PRICE = 10000000;
const MAX_STOCK = 1000000;
const MAX_IMAGES = 5;
const MAX_IMAGE_SIZE_MB = 5;

function fieldErrorClasses(hasError: boolean): string {
    return hasError ? "border-danger-solid focus:border-danger-solid" : "";
}

function parsePrice(raw: string): number {
    return Number(raw.replace(",", "."));
}

export function ProductEntryForm() {
    const { t } = useI18n();
    const { user, loading, isAuthenticated } = useAuth();

    const [categories, setCategories] = useState<CategoryRecord[]>([]);

    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [categoryGroupSlug, setCategoryGroupSlug] = useState("");
    const [categorySlug, setCategorySlug] = useState("");
    const [price, setPrice] = useState("");
    const [stock, setStock] = useState("1");
    const [imageFiles, setImageFiles] = useState<File[]>([]);

    const [errors, setErrors] = useState<FieldErrors>({});
    const [imageErrors, setImageErrors] = useState<string[]>([]);
    const [formError, setFormError] = useState("");
    const [uploadingImages, setUploadingImages] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState<SubmittedProduct | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isAuthenticated) {
            return;
        }

        let cancelled = false;

        (async () => {
            try {
                const data = await apiFetch<CategoryRecord[]>("/categories");

                if (!cancelled) {
                    setCategories(data);
                }
            } catch {
                // DB kategorileri yuklenemese de yerlesik kategoriler slug ile gonderilir.
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [isAuthenticated]);

    const categoryGroups = useMemo<ResolvedCategoryGroup[]>(
        () => buildCategoryGroups(categories, t),
        [categories, t],
    );

    const selectedGroup = useMemo<ResolvedCategoryGroup | undefined>(
        () => categoryGroups.find((group) => group.slug === categoryGroupSlug),
        [categoryGroups, categoryGroupSlug],
    );

    const selectedOption = useMemo<ResolvedCategoryOption | undefined>(
        () =>
            selectedGroup?.options.find(
                (option) => option.slug === categorySlug,
            ),
        [selectedGroup, categorySlug],
    );

    const imagePreviews = useMemo<ImagePreview[]>(
        () => imageFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
        [imageFiles],
    );

    useEffect(() => {
        return () => {
            for (const preview of imagePreviews) {
                URL.revokeObjectURL(preview.url);
            }
        };
    }, [imagePreviews]);

    function clearError(field: keyof FieldErrors) {
        setErrors((current) => {
            if (!current[field]) {
                return current;
            }

            const next = { ...current };
            delete next[field];
            return next;
        });
    }

    function validate(): FieldErrors {
        const nextErrors: FieldErrors = {};

        if (name.trim().length < 3) {
            nextErrors.name = t("addProduct.errName");
        }

        if (description.trim().length < 10) {
            nextErrors.description = t("addProduct.errDescription");
        }

        const priceValue = parsePrice(price);

        if (
            price.trim() === "" ||
            Number.isNaN(priceValue) ||
            priceValue <= 0 ||
            priceValue > MAX_PRICE
        ) {
            nextErrors.price = t("addProduct.errPrice");
        }

        const stockValue = Number(stock);

        if (
            stock.trim() === "" ||
            !Number.isInteger(stockValue) ||
            stockValue < 0 ||
            stockValue > MAX_STOCK
        ) {
            nextErrors.stock = t("addProduct.errStock");
        }

        if (categoryGroupSlug === "") {
            nextErrors.categoryGroup = t("addProduct.errCategoryGroup");
        } else if (!selectedOption) {
            nextErrors.categoryItem = t("addProduct.errCategoryItem");
        }

        return nextErrors;
    }

    function handleGroupChange(nextGroupSlug: string) {
        setCategoryGroupSlug(nextGroupSlug);
        setCategorySlug("");
        clearError("categoryGroup");
        clearError("categoryItem");
    }

    function handleCategorySelect(slug: string) {
        setCategorySlug(slug);
        clearError("categoryItem");
    }

    function handleFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
        const selected = Array.from(event.target.files ?? []);
        event.target.value = "";

        if (selected.length === 0) {
            return;
        }

        const nextImageErrors: string[] = [];
        const accepted: File[] = [];

        for (const file of selected) {
            if (imageFiles.length + accepted.length >= MAX_IMAGES) {
                nextImageErrors.push(t("addProduct.imageMaxReached"));
                break;
            }

            if (!file.type.toLowerCase().startsWith("image/")) {
                nextImageErrors.push(
                    t("addProduct.imageTypeError", { name: file.name }),
                );
                continue;
            }

            if (file.size > MAX_IMAGE_SIZE_MB * 1024 * 1024) {
                nextImageErrors.push(
                    t("addProduct.imageSizeError", { name: file.name }),
                );
                continue;
            }

            accepted.push(file);
        }

        setImageErrors(nextImageErrors);

        if (accepted.length > 0) {
            setImageFiles((previous) => [...previous, ...accepted]);
        }
    }

    function removeImage(index: number) {
        setImageFiles((previous) =>
            previous.filter((_, itemIndex) => itemIndex !== index),
        );
        setImageErrors([]);
    }

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setFormError("");
        setImageErrors([]);

        const validationErrors = validate();
        setErrors(validationErrors);

        if (Object.keys(validationErrors).length > 0 || !selectedOption) {
            setFormError(t("addProduct.errForm"));
            return;
        }

        setSubmitting(true);

        try {
            let imageUrls: string[] = [];

            if (imageFiles.length > 0) {
                setUploadingImages(true);

                try {
                    imageUrls = await uploadProductImages(imageFiles);
                } finally {
                    setUploadingImages(false);
                }
            }

            // DB kategorisi yuklenmisse ID gonder; henuz seed edilmemisse slug ile
            // gonder — backend yerlesik kategoriyi otomatik olusturur.
            const categoryRef =
                selectedOption.id !== null
                    ? { category_id: selectedOption.id }
                    : { category_slug: selectedOption.slug };

            const product = await createCustomerProduct({
                name: name.trim(),
                description: description.trim(),
                price: parsePrice(price),
                stock: Number(stock),
                ...categoryRef,
                image_urls: imageUrls,
            });

            setSubmitted({
                name: product.name,
                price: product.price,
                stock: product.stock,
                categoryName: selectedOption.label,
            });
        } catch (submitError) {
            setFormError(
                submitError instanceof Error
                    ? submitError.message
                    : t("addProduct.errServer"),
            );
        } finally {
            setSubmitting(false);
        }
    }

    if (loading) {
        return (
            <p className="text-foreground-muted">{t("myProducts.loading")}</p>
        );
    }

    if (!isAuthenticated || !user) {
        return (
            <div className="rounded-2xl border border-border bg-surface p-6">
                <h2 className="text-xl font-semibold">
                    {t("addProduct.loginTitle")}
                </h2>

                <p className="mt-3 text-foreground-muted">
                    {t("addProduct.loginDescription")}
                </p>

                <Link
                    href="/login"
                    className="mt-6 inline-flex rounded-full border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-2"
                >
                    {t("common.login")}
                </Link>
            </div>
        );
    }

    if (submitted) {
        return (
            <SubmittedProductSummary
                submitted={submitted}
                t={t}
            />
        );
    }

    return (
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
            {formError && (
                <Notice tone="error" role="alert">
                    {formError}
                </Notice>
            )}

            {/* Urun adi */}
            <div>
                <label
                    htmlFor="product-name"
                    className="mb-2 block text-sm font-semibold"
                >
                    {t("addProduct.fieldName")}{" "}
                    <span className="text-danger-solid">*</span>
                </label>

                <input
                    id="product-name"
                    name="name"
                    type="text"
                    value={name}
                    onChange={(event) => {
                        setName(event.target.value);
                        clearError("name");
                    }}
                    placeholder={t("addProduct.namePlaceholder")}
                    maxLength={255}
                    aria-invalid={Boolean(errors.name)}
                    className={`w-full px-4 py-2.5 ${fieldErrorClasses(Boolean(errors.name))}`}
                />

                {errors.name ? (
                    <p className="mt-1.5 text-sm text-danger-fg">{errors.name}</p>
                ) : (
                    <p className="mt-1.5 text-sm text-foreground-subtle">
                        {t("addProduct.nameHelp")}
                    </p>
                )}
            </div>

            {/* Aciklama */}
            <div>
                <label
                    htmlFor="product-description"
                    className="mb-2 block text-sm font-semibold"
                >
                    {t("addProduct.fieldDescription")}{" "}
                    <span className="text-danger-solid">*</span>
                </label>

                <textarea
                    id="product-description"
                    name="description"
                    value={description}
                    onChange={(event) => {
                        setDescription(event.target.value);
                        clearError("description");
                    }}
                    placeholder={t("addProduct.descriptionPlaceholder")}
                    rows={5}
                    maxLength={5000}
                    aria-invalid={Boolean(errors.description)}
                    className={`w-full px-4 py-2.5 ${fieldErrorClasses(Boolean(errors.description))}`}
                />

                {errors.description ? (
                    <p className="mt-1.5 text-sm text-danger-fg">
                        {errors.description}
                    </p>
                ) : (
                    <p className="mt-1.5 text-sm text-foreground-subtle">
                        {t("addProduct.descriptionHelp")}
                    </p>
                )}
            </div>

            {/* Kategori: 2 asama (ana kategori -> aciklamali alt kategori) */}
            <CategoryStageSelector
                groups={categoryGroups}
                selectedGroup={selectedGroup}
                selectedGroupSlug={categoryGroupSlug}
                selectedCategorySlug={categorySlug}
                groupError={errors.categoryGroup}
                itemError={errors.categoryItem}
                onGroupChange={handleGroupChange}
                onCategorySelect={handleCategorySelect}
                t={t}
            />

            {/* Fiyat + stok */}
            <div className="grid gap-6 sm:grid-cols-2">
                <div>
                    <label
                        htmlFor="product-price"
                        className="mb-2 block text-sm font-semibold"
                    >
                        {t("addProduct.fieldPrice")}{" "}
                        <span className="text-danger-solid">*</span>
                    </label>

                    <input
                        id="product-price"
                        name="price"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0.01"
                        value={price}
                        onChange={(event) => {
                            setPrice(event.target.value);
                            clearError("price");
                        }}
                        placeholder="349.90"
                        aria-invalid={Boolean(errors.price)}
                        className={`w-full px-4 py-2.5 ${fieldErrorClasses(Boolean(errors.price))}`}
                    />

                    {errors.price ? (
                        <p className="mt-1.5 text-sm text-danger-fg">
                            {errors.price}
                        </p>
                    ) : (
                        <p className="mt-1.5 text-sm text-foreground-subtle">
                            {t("addProduct.priceHelp")}
                        </p>
                    )}
                </div>

                <div>
                    <label
                        htmlFor="product-stock"
                        className="mb-2 block text-sm font-semibold"
                    >
                        {t("addProduct.fieldStock")}{" "}
                        <span className="text-danger-solid">*</span>
                    </label>

                    <input
                        id="product-stock"
                        name="stock"
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="0"
                        value={stock}
                        onChange={(event) => {
                            setStock(event.target.value);
                            clearError("stock");
                        }}
                        aria-invalid={Boolean(errors.stock)}
                        className={`w-full px-4 py-2.5 ${fieldErrorClasses(Boolean(errors.stock))}`}
                    />

                    {errors.stock ? (
                        <p className="mt-1.5 text-sm text-danger-fg">
                            {errors.stock}
                        </p>
                    ) : (
                        <p className="mt-1.5 text-sm text-foreground-subtle">
                            {t("addProduct.stockHelp")}
                        </p>
                    )}
                </div>
            </div>

            {/* Urun gorselleri */}
            <div>
                <p className="mb-2 block text-sm font-semibold">
                    {t("addProduct.fieldImage")}
                </p>

                <div className="flex flex-wrap items-center gap-3">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={imageFiles.length >= MAX_IMAGES || uploadingImages}
                    >
                        {t("addProduct.imageUploadButton")}
                    </Button>

                    <span className="text-sm text-foreground-muted">
                        {t("addProduct.imageCount", { count: imageFiles.length })}
                    </span>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleFilesSelected}
                        className="hidden"
                        aria-label={t("addProduct.fieldImage")}
                    />
                </div>

                {imageErrors.length > 0 ? (
                    <div className="mt-1.5 space-y-1">
                        {imageErrors.map((imageError) => (
                            <p
                                key={imageError}
                                className="text-sm text-danger-fg"
                            >
                                {imageError}
                            </p>
                        ))}
                    </div>
                ) : (
                    <p className="mt-1.5 text-sm text-foreground-subtle">
                        {t("addProduct.imageHelp")}
                    </p>
                )}

                {imagePreviews.length > 0 && (
                    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                        {imagePreviews.map((preview, index) => (
                            <li
                                key={preview.url}
                                className="relative overflow-hidden rounded-xl border border-border bg-surface"
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={preview.url}
                                    alt={`${t("addProduct.imagePreviewAlt")} ${index + 1}`}
                                    className="h-36 w-full object-cover"
                                />

                                {index === 0 && (
                                    <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                                        {t("addProduct.imageCoverBadge")}
                                    </span>
                                )}

                                <button
                                    type="button"
                                    onClick={() => removeImage(index)}
                                    aria-label={t("addProduct.imageRemove")}
                                    className="absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-full bg-surface/90 text-foreground shadow-sm transition hover:bg-surface-2"
                                >
                                    ✕
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={submitting || uploadingImages}
                >
                    {submitting
                        ? uploadingImages
                            ? t("addProduct.imageUploading")
                            : t("addProduct.submitting")
                        : t("addProduct.submit")}
                </Button>
            </div>
        </form>
    );
}

function CategoryStageSelector({
    groups,
    selectedGroup,
    selectedGroupSlug,
    selectedCategorySlug,
    groupError,
    itemError,
    onGroupChange,
    onCategorySelect,
    t,
}: {
    groups: ResolvedCategoryGroup[];
    selectedGroup: ResolvedCategoryGroup | undefined;
    selectedGroupSlug: string;
    selectedCategorySlug: string;
    groupError?: string;
    itemError?: string;
    onGroupChange: (slug: string) => void;
    onCategorySelect: (slug: string) => void;
    t: ReturnType<typeof useI18n>["t"];
}) {
    return (
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <p className="text-sm font-semibold">
                {t("addProduct.categoryStage1Label")}{" "}
                <span className="text-danger-solid">*</span>
            </p>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {groups.map((group) => {
                    const isSelected = group.slug === selectedGroupSlug;

                    return (
                        <button
                            key={group.slug}
                            type="button"
                            onClick={() => onGroupChange(group.slug)}
                            aria-pressed={isSelected}
                            className={`rounded-xl border p-4 text-left transition ${
                                isSelected
                                    ? "border-primary bg-primary-soft"
                                    : "border-border bg-surface hover:bg-surface-2"
                            }`}
                        >
                            <span className="flex items-center gap-2 font-semibold">
                                <span
                                    aria-hidden
                                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                                        isSelected
                                            ? "bg-primary"
                                            : "border border-border-strong bg-surface"
                                    }`}
                                />
                                {group.label}
                            </span>

                            <span className="mt-1.5 block text-sm text-foreground-muted">
                                {group.help}
                            </span>
                        </button>
                    );
                })}
            </div>

            {groupError ? (
                <p className="mt-2 text-sm text-danger-fg">{groupError}</p>
            ) : null}

            {selectedGroup ? (
                <div
                    role="radiogroup"
                    aria-label={t("addProduct.categoryStage2Label")}
                    className="mt-5"
                >
                    <p className="text-sm font-semibold">
                        {t("addProduct.categoryStage2Label")}{" "}
                        <span className="text-danger-solid">*</span>
                    </p>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {selectedGroup.options.map((option) => {
                            const isSelected = option.slug === selectedCategorySlug;

                            return (
                                <label
                                    key={option.slug}
                                    className={`cursor-pointer rounded-xl border p-4 transition ${
                                        isSelected
                                            ? "border-primary bg-primary-soft"
                                            : "border-border bg-surface hover:bg-surface-2"
                                    }`}
                                >
                                    <span className="flex items-start gap-2">
                                        <input
                                            type="radio"
                                            name="product-category"
                                            value={option.slug}
                                            checked={isSelected}
                                            onChange={() =>
                                                onCategorySelect(option.slug)
                                            }
                                            className="mt-1 size-4 accent-primary"
                                        />

                                        <span className="text-sm font-semibold">
                                            {option.label}
                                        </span>
                                    </span>

                                    <span className="mt-2 block text-sm text-foreground-muted">
                                        {option.description}
                                    </span>
                                </label>
                            );
                        })}
                    </div>

                    {itemError ? (
                        <p className="mt-2 text-sm text-danger-fg">
                            {itemError}
                        </p>
                    ) : (
                        <p className="mt-2 text-sm text-foreground-subtle">
                            {t("addProduct.categoryHelp")}
                        </p>
                    )}
                </div>
            ) : (
                <p className="mt-4 rounded-xl bg-surface-2 px-4 py-3 text-sm text-foreground-muted">
                    {t("addProduct.categoryStage2Placeholder")}
                </p>
            )}
        </div>
    );
}

function SubmittedProductSummary({
    submitted,
    t,
}: {
    submitted: SubmittedProduct;
    t: ReturnType<typeof useI18n>["t"];
}) {
    return (
        <div className="space-y-6">
            <Notice tone="success">
                <p className="text-base font-semibold">
                    {t("addProduct.successTitle")}
                </p>
            </Notice>

            <div className="rounded-2xl border border-border bg-surface p-6">
                <dl className="space-y-4">
                    <div>
                        <dt className="text-sm text-foreground-muted">
                            {t("addProduct.summaryName")}
                        </dt>
                        <dd className="mt-1 font-medium">{submitted.name}</dd>
                    </div>

                    <div>
                        <dt className="text-sm text-foreground-muted">
                            {t("addProduct.summaryCategory")}
                        </dt>
                        <dd className="mt-1 font-medium">
                            {submitted.categoryName ??
                                t("addProduct.unknownCategory")}
                        </dd>
                    </div>

                    <div>
                        <dt className="text-sm text-foreground-muted">
                            {t("addProduct.summaryPrice")}
                        </dt>
                        <dd className="mt-1 font-medium">
                            {submitted.price} ₺
                        </dd>
                    </div>

                    <div>
                        <dt className="text-sm text-foreground-muted">
                            {t("addProduct.summaryStock")}
                        </dt>
                        <dd className="mt-1 font-medium">{submitted.stock}</dd>
                    </div>
                </dl>
            </div>

            <p className="text-sm text-foreground-muted">
                {t("addProduct.successDescription")}
            </p>

            <p className="text-sm text-foreground-muted">
                {t("addProduct.successNote")}
            </p>

            <div className="flex flex-wrap gap-3">
                <Link href="/urunlerim">
                    <Button variant="primary">
                        {t("addProduct.myProductsCta")}
                    </Button>
                </Link>

                <Link href="/">
                    <Button variant="secondary">
                        {t("addProduct.homeCta")}
                    </Button>
                </Link>
            </div>
        </div>
    );
}

export default ProductEntryForm;
