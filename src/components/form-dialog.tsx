"use client";

import type { ReactNode } from "react";
import { Dialog } from "@/components/ui";

export function FormDialog({
  open,
  title,
  description,
  onClose,
  children,
  wide,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog open={open} title={title} description={description} onClose={onClose} wide={wide}>
      {children}
    </Dialog>
  );
}
