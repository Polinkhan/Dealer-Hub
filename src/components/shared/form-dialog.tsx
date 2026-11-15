"use client";

import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface FormDialogProps {
  /** Element that opens the dialog. Omit when controlling `open` yourself. */
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Render prop receives `close` so the form can shut the dialog after saving. */
  children: (helpers: { close: () => void }) => ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** "sheet" slides in from the right; better for long forms. */
  variant?: "dialog" | "sheet";
  className?: string;
}

/**
 * React bubbles events through portals to the React parent. When a dialog's
 * form sits inside another form (e.g. "add customer" inside a sale memo),
 * its submit would also submit the outer form; stop it at the dialog.
 */
const stopSubmit = (e: React.FormEvent) => e.stopPropagation();

/**
 * A dialog or side sheet that hosts a form. Each feature wraps it in its own
 * client component, e.g. <CustomerFormDialog />.
 */
export function FormDialog({
  trigger,
  title,
  description,
  children,
  open: openProp,
  onOpenChange,
  variant = "dialog",
  className,
}: FormDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = (value: boolean) => {
    setInternalOpen(value);
    onOpenChange?.(value);
  };
  const close = () => setOpen(false);

  if (variant === "sheet") {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
        <SheetContent className={cn("w-full overflow-y-auto sm:max-w-lg", className)}>
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            {description && <SheetDescription>{description}</SheetDescription>}
          </SheetHeader>
          <div className="px-4 pb-6" onSubmit={stopSubmit}>
            {open && children({ close })}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className={cn("max-h-[90svh] overflow-y-auto sm:max-w-lg", className)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div onSubmit={stopSubmit}>{open && children({ close })}</div>
      </DialogContent>
    </Dialog>
  );
}
