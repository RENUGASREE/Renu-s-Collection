import React, { useState, useEffect } from "react";
import { getAssetUrl } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import BrandedImagePlaceholder from "./BrandedImagePlaceholder";

// Session-level memory of successfully loaded image URLs. Product cards
// remount on every navigation/filter change — without this each remount
// flashes opacity-0 while the (cached) image "reloads".
const loadedImageSrcs = new Set<string>();

export interface ProductImageProps {
  src?: string | null;
  alt: string;
  name?: string;
  category?: string;
  size?: "sm" | "md" | "lg" | "xl" | "full";
  className?: string;
  imgClassName?: string;
  aspectRatio?: string;
  loading?: "lazy" | "eager";
  onClick?: (e: React.MouseEvent) => void;
  dataTestId?: string;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  name,
  category,
  size = "md",
  className = "",
  imgClassName = "",
  aspectRatio = "aspect-square",
  loading = "lazy",
  onClick,
  dataTestId,
}) => {
  const cleanSrc = (src || "").trim();
  const displayName = (name || alt || "").trim();
  const resolvedSrc = cleanSrc ? getAssetUrl(cleanSrc) : "";

  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(() => loadedImageSrcs.has(resolvedSrc));

  // Reset error & load state when src changes
  useEffect(() => {
    setHasError(false);
    setIsLoaded(loadedImageSrcs.has(resolvedSrc));
  }, [resolvedSrc]);

  const hasCustomWidth = className && /\b(w-\d+|w-\[|size-)/.test(className);
  const hasCustomAspect = className && /\baspect-/.test(className);

  const containerClasses = cn(
    "relative overflow-hidden",
    !hasCustomWidth && "w-full",
    !hasCustomAspect && aspectRatio,
    "bg-secondary/20",
    className
  );

  // If no source is provided or image errored, render the branded placeholder
  if (!cleanSrc || hasError) {
    return (
      <div className={containerClasses} onClick={onClick}>
        <BrandedImagePlaceholder
          name={displayName}
          category={category}
          size={size}
          aspectRatio={aspectRatio}
        />
      </div>
    );
  }

  return (
    <div
      className={containerClasses}
      onClick={onClick}
      data-testid={dataTestId}
    >
      <img
        src={resolvedSrc}
        alt={alt || displayName}
        loading={loading}
        onLoad={() => {
          loadedImageSrcs.add(resolvedSrc);
          setIsLoaded(true);
        }}
        onError={() => {
          if (!hasError) {
            setHasError(true);
          }
        }}
        className={cn(
          "w-full h-full object-cover transition-all duration-500 ease-out",
          isLoaded ? "opacity-100 scale-100" : "opacity-0 scale-95",
          imgClassName
        )}
      />
      {!isLoaded && !hasError && (
        <div className="absolute inset-0 bg-muted/50 dark:bg-muted/30 animate-pulse" />
      )}
    </div>
  );
};

export default ProductImage;
