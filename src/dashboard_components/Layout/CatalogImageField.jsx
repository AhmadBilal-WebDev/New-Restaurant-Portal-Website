import { useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, Replace, X } from "lucide-react";
import { uploadCatalogImage, apiMessage } from '@/shared/lib/catalogApi';

const CatalogImageField = ({
  label,
  imageUrl,
  showUrlInput = true,
  onImageChange,
  uploadType,
  frontendDomainUrl,
  onError,
  variant = "thumb",
  required = false,
  emptyHint
}) => {
  const bannerEmptyTitle =
    emptyHint ||
    (uploadType === "product" ? "Upload product banner" : "Upload category banner");
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleFileSelect = async (file) => {
    if (!file) return;
    if (!String(file.type || "").startsWith("image/")) {
      onError?.("Please choose an image file.");
      return;
    }
    setUploading(true);
    const result = await uploadCatalogImage(file, uploadType, frontendDomainUrl);
    setUploading(false);
    if (!result.ok || !result.imageUrl) {
      onError?.(apiMessage(result.data, "Image could not be uploaded."));
      return;
    }
    onImageChange(result.imageUrl);
  };

  const openPicker = () => fileInputRef.current?.click();

  const onDrop = (event) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer?.files?.[0];
    void handleFileSelect(file);
  };

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(e) => {
        void handleFileSelect(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );

  if (variant === "banner") {
    return (
      <div className="space-y-2">
        {label ? (
          <p className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
            {label}
            {required ? " *" : ""}
          </p>
        ) : null}
        <div
          role="button"
          tabIndex={0}
          onClick={openPicker}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openPicker();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={`relative aspect-[16/9] w-full cursor-pointer overflow-hidden rounded-2xl border transition-all ${
            dragOver
              ? "border-[var(--color-admin-accent,#FF5A1F)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_10%,transparent)]"
              : "border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)] hover:border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_45%,transparent)]"
          }`}
        >
          {imageUrl ? (
            <>
              <img src={imageUrl} alt="Banner preview" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/10" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4">
                <p className="rounded-lg bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm backdrop-blur-sm">
                  Banner ready — click to replace
                </p>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/40 bg-[#FF5A1F] px-2.5 py-1.5 text-[11px] font-bold text-white shadow-md shadow-black/30">
                    {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Replace className="h-3.5 w-3.5" />}
                    {uploading ? "Uploading…" : "Replace"}
                  </span>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={(e) => {
                      e.stopPropagation();
                      onImageChange("");
                    }}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/50 bg-white text-red-600 shadow-md shadow-black/25 hover:bg-red-50 disabled:opacity-50"
                    title="Remove image"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_12%,transparent)] text-[var(--color-admin-accent,#FF5A1F)]">
                {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
              </div>
              <p className="text-sm font-bold text-[var(--admin-text,#fff)]">
                {uploading ? "Uploading banner…" : bannerEmptyTitle}
              </p>
              <p className="max-w-xs text-[11px] text-[var(--admin-faint,#737373)]">
                Drag & drop or click to browse. JPG/PNG recommended for storefront cards.
              </p>
            </div>
          )}
          {fileInput}
        </div>
        {showUrlInput ? (
          <input
            type="text"
            value={imageUrl || ""}
            onChange={(e) => onImageChange(e.target.value)}
            placeholder="Or paste image URL…"
            className="mt-1.5 w-full rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)] px-3.5 py-2.5 text-sm text-[var(--admin-text,#fff)] placeholder:text-[var(--admin-faint,#737373)] focus:border-[var(--color-admin-accent,#FF5A1F)] focus:outline-none"
          />
        ) : null}
      </div>
    );
  }

  return (
    <div>
      {label ? (
        <label className="mb-1 block font-bold text-[var(--admin-muted,#D4D4D4)]">
          {label}
          {required ? " *" : ""}
        </label>
      ) : null}
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-end">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Preview"
            className="h-32 w-32 rounded-xl border border-[var(--admin-border,#292D35)] object-cover"
          />
        ) : (
          <div className="flex h-32 w-32 items-center justify-center rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)]">
            <ImageIcon className="h-5 w-5 text-[var(--admin-faint,#737373)]" />
          </div>
        )}

        <div className="space-y-2">
          {showUrlInput ? (
            <input
              type="text"
              value={imageUrl || ""}
              onChange={(e) => onImageChange(e.target.value)}
              placeholder="https://... or upload an image"
              className="w-full rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] px-3 py-2 text-[var(--admin-text,#fff)] focus:border-[var(--color-admin-accent,#FF5A1F)] focus:outline-none"
            />
          ) : null}
          {fileInput}
          <button
            type="button"
            disabled={uploading}
            onClick={openPicker}
            title="Upload photo"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--admin-hover,#252830)] px-3 py-1.5 text-[11px] font-bold text-[var(--admin-muted,#D4D4D4)] transition-all hover:text-[var(--admin-text,#fff)] disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
            <span>{uploading ? "Uploading..." : "Upload Photo"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export { CatalogImageField };
