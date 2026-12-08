import { useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ImageIcon, Loader2, ArrowRight } from "lucide-react";
import {
  formatBytes,
  type OptimizedImage,
} from "@/lib/imageOptimizer";

interface ImageOptimizationReviewProps {
  open: boolean;
  items: OptimizedImage[];
  uploading?: boolean;
  onConfirm: (files: File[]) => void;
  onCancel: () => void;
}

/**
 * Shown after an admin picks image(s): displays the optimized preview,
 * original vs optimized sizes and total storage saved. The admin can
 * confirm the upload or cancel and pick a different file. The original
 * file on disk is never touched.
 */
export default function ImageOptimizationReview({
  open,
  items,
  uploading = false,
  onConfirm,
  onCancel,
}: ImageOptimizationReviewProps) {
  const totalOriginal = items.reduce((s, i) => s + i.originalSize, 0);
  const totalOptimized = items.reduce((s, i) => s + i.optimizedSize, 0);
  const totalSaved =
    totalOriginal > 0
      ? Math.max(0, Math.round((1 - totalOptimized / totalOriginal) * 100))
      : 0;
  const anyOptimized = items.some((i) => i.wasOptimized);
  const anyFallback = items.some((i) => !i.wasOptimized);

  // Revoke object URLs when the dialog closes.
  useEffect(() => {
    if (!open) {
      for (const item of items) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !uploading && onCancel()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Review optimized images</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {items.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center gap-3 p-3 rounded-xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card"
            >
              <div className="w-16 h-16 rounded-lg overflow-hidden border border-[#E6D8D0] dark:border-border bg-[#F6EFEA] dark:bg-muted shrink-0 flex items-center justify-center">
                {item.previewUrl ? (
                  <img src={item.previewUrl} alt={item.file.name} className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon className="w-6 h-6 text-[#D8C4BC]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#342824] dark:text-foreground truncate">
                  {item.file.name}
                </p>
                <p className="text-[11px] text-[#756861] dark:text-muted-foreground mt-0.5">
                  {item.width && item.height ? `${item.width}×${item.height}px · ` : ""}
                  {formatBytes(item.originalSize)}
                  <ArrowRight className="inline w-3 h-3 mx-1 -mt-0.5" />
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {formatBytes(item.optimizedSize)}
                  </span>
                  {item.savedPercent > 0 && (
                    <Badge className="ml-2 text-[10px] bg-emerald-100 text-emerald-700 border-0 dark:bg-emerald-950/40 dark:text-emerald-400">
                      −{item.savedPercent}%
                    </Badge>
                  )}
                </p>
                {!item.wasOptimized && (
                  <p className="text-[10px] text-[#756861]/80 mt-0.5">
                    Already optimized — will be stored as WebP.
                  </p>
                )}
              </div>
            </div>
          ))}

          {anyOptimized && (
            <p className="text-xs text-center text-[#756861] dark:text-muted-foreground">
              Total: {formatBytes(totalOriginal)} →{" "}
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {formatBytes(totalOptimized)}
              </span>{" "}
              — saving <span className="font-semibold">{totalSaved}%</span> of storage.
            </p>
          )}
          {anyFallback && !anyOptimized && (
            <p className="text-xs text-center text-[#756861] dark:text-muted-foreground">
              Images will be optimized on the server during upload.
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onCancel} disabled={uploading}>
            Cancel
          </Button>
          <Button
            onClick={() => onConfirm(items.map((i) => i.file))}
            disabled={uploading}
            className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Uploading…
              </>
            ) : (
              `Upload ${items.length} image${items.length > 1 ? "s" : ""}`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
