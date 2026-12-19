import type { ReactNode } from "react";
import { Info, CheckCircle2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export interface AuthNoticeState {
  title: string;
  message: string;
  tone?: "info" | "success";
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

export function AuthNoticeDialog({
  notice,
  onClose,
  extraFooter,
}: {
  notice: AuthNoticeState | null;
  onClose: () => void;
  extraFooter?: ReactNode;
}) {
  const isSuccess = notice?.tone === "success";

  return (
    <AlertDialog open={Boolean(notice)} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="max-w-md border-[#E6D8D0] dark:border-border bg-[#FFFDFB] dark:bg-card">
        <AlertDialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-full bg-[#FBF3EF] dark:bg-muted border border-[#E6D8D0] dark:border-border flex items-center justify-center shrink-0">
              {isSuccess ? (
                <CheckCircle2 className="w-5 h-5 text-[#B66F72]" />
              ) : (
                <Info className="w-5 h-5 text-[#B66F72]" />
              )}
            </div>
            <AlertDialogTitle className="font-serif text-xl text-[#3E2F2A] dark:text-foreground text-left">
              {notice?.title}
            </AlertDialogTitle>
          </div>
          <AlertDialogDescription className="text-sm text-[#6B5B54] dark:text-muted-foreground leading-relaxed text-left pl-[52px]">
            {notice?.message}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2 gap-2 sm:gap-2">
          {extraFooter}
          {notice?.secondaryLabel && notice.onSecondary && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const fn = notice.onSecondary;
                onClose();
                fn?.();
              }}
              className="border-[#E6D8D0] text-[#3E2F2A] dark:text-foreground hover:bg-[#FBF7F4]"
            >
              {notice.secondaryLabel}
            </Button>
          )}
          <AlertDialogAction
            onClick={() => {
              const fn = notice?.onPrimary;
              onClose();
              fn?.();
            }}
            className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
          >
            {notice?.primaryLabel || "OK"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
