import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { Button, type ButtonProps } from "./button";
import { cn } from "@/lib/utils";

export function IconButton({ icon: Icon, label, title = label, danger, className, variant = "ghost", ...props }: Omit<ButtonProps, "asChild" | "children" | "size" | "aria-label"> & {
  icon: LucideIcon;
  label: string;
  danger?: boolean;
}) {
  return <Button type="button" {...props} variant={variant} size="icon" aria-label={label} title={title} className={cn("shrink-0 shadow-none", danger && "text-error", className)}>
    <Icon size={18} aria-hidden="true" />
  </Button>;
}

export function IconLink({ icon: Icon, label, ...props }: Omit<ComponentProps<typeof Link>, "children" | "aria-label"> & { icon: LucideIcon; label: string }) {
  return <Button asChild variant="ghost" size="icon" className="shrink-0 shadow-none">
    <Link aria-label={label} title={label} {...props}><Icon size={18} aria-hidden="true" /></Link>
  </Button>;
}
