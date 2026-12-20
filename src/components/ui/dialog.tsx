"use client"

import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"

import { cn } from "@/lib/utils"
import { useModalBackButton } from "@/hooks/useModalBackButton"

type DialogProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Root> & {
  enableBackButtonClose?: boolean;
  keepUrlOnClose?: boolean;
}

function Dialog({
  open: openProp,
  defaultOpen,
  onOpenChange,
  enableBackButtonClose = true,
  keepUrlOnClose = false,
  ...props
}: DialogProps) {
  const isControlled = typeof openProp === "boolean"
  const [internalOpen, setInternalOpen] = React.useState<boolean>(defaultOpen ?? false)
  const open = isControlled ? openProp : internalOpen

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) setInternalOpen(nextOpen)
      onOpenChange?.(nextOpen)
    },
    [isControlled, onOpenChange]
  )

  useModalBackButton(Boolean(enableBackButtonClose && open), () => handleOpenChange(false), { keepUrlOnClose })

  return <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange} {...props} />
}

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-rpg-dialog-overlay
    className={cn(
      "fixed inset-0 z-[9999] bg-slate-950/45 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    onPointerDown={() => {
      // Prevent click-through to underlying UI when closing a dialog via overlay click.
      // Radix closes on pointerdown/outside; the subsequent click event may land on the element
      // that was behind the overlay if the dialog unmounts between pointerdown and click.
      const handler = (event: MouseEvent) => {
        document.removeEventListener("click", handler, true);
        // On touch Radix dismisses on this very click, listening on document — let it through.
        if (isFromAnyDialogLayer(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(event as any).stopImmediatePropagation?.();
      };

      document.addEventListener("click", handler, true);
      window.setTimeout(() => {
        document.removeEventListener("click", handler, true);
      }, 800);
    }}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

function isFromAnyDialogLayer(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("[data-rpg-dialog-content], [data-rpg-dialog-overlay]"));
}

/// Лоток кубиків живе поза модалкою, але кидок зі статблоку в модалці керується саме з нього.
function isFromAnyDialogContent(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("[data-rpg-dialog-content], [data-dice-tray]"));
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    showClose?: boolean;
    closeLabel?: string;
  }
>(
  (
    {
      className,
      children,
      showClose = true,
      closeLabel = "Закрити",
      onPointerDownOutside,
      onInteractOutside,
      onFocusOutside,
      ...props
    },
    ref
  ) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      data-rpg-dialog-content
      data-safe-dialog
      className={cn(
        "fixed left-[50%] top-[50%] z-[9999] grid w-full max-w-lg max-h-[90vh] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-2xl border border-white/10 bg-gradient-to-b from-slate-950/28 to-slate-950/18 p-6 text-slate-50 backdrop-blur-lg [@media(pointer:coarse)]:backdrop-blur-none [@media(pointer:coarse)]:from-slate-950 [@media(pointer:coarse)]:to-slate-950 duration-200 outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]",
        className
      )}
      // Radix must receive pointerdown on document to reset its outside-click tracking.
      onClick={(e) => e.stopPropagation()}
      onPointerDownOutside={(e) => {
        // If another dialog is stacked on top, interactions with it should NOT dismiss this one.
        // Allow clicking the overlay to dismiss; only block clicks inside another dialog content.
        if (isFromAnyDialogContent(e.target)) e.preventDefault();
        onPointerDownOutside?.(e);
      }}
      onInteractOutside={(e) => {
        if (isFromAnyDialogContent(e.target)) e.preventDefault();
        onInteractOutside?.(e);
      }}
      onFocusOutside={(e) => {
        if (isFromAnyDialogContent(e.target)) e.preventDefault();
        onFocusOutside?.(e);
      }}
      {...props}
    >
      {children}
      {showClose ? (
        <DialogPrimitive.Close className="absolute right-2 top-2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 md:h-8 md:w-8 bg-slate-900/90 text-slate-300 shadow-md shadow-black/40 transition-colors hover:bg-slate-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 disabled:pointer-events-none">
        <X className="h-4 w-4" />
        <span className="sr-only">{closeLabel}</span>
        </DialogPrimitive.Close>
      ) : null}
    </DialogPrimitive.Content>
  </DialogPortal>
  )
)
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)}
    {...props}
  />
)
DialogHeader.displayName = "DialogHeader"

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
)
DialogFooter.displayName = "DialogFooter"

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      "font-rpg-display text-lg font-semibold uppercase leading-none tracking-wider text-slate-200",
      className
    )}
    {...props}
  />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
