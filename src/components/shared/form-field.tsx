"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  Controller,
  type Control,
  type ControllerFieldState,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** Shows a validation message; "v.xxx" messages are translation keys under `validation`. */
export function FormError({ message, className }: { message?: string; className?: string }) {
  const t = useTranslations("validation");
  if (!message) return null;
  const text = message.startsWith("v.") ? t(message.slice(2) as "required") : message;
  return (
    <p role="alert" className={cn("text-sm text-destructive", className)}>
      {text}
    </p>
  );
}

interface FormFieldProps<T extends FieldValues, N extends FieldPath<T>> {
  control: Control<T>;
  name: N;
  label?: ReactNode;
  description?: ReactNode;
  required?: boolean;
  className?: string;
  /** "horizontal" for switches and checkboxes. */
  orientation?: "vertical" | "horizontal";
  children: (field: ControllerRenderProps<T, N> & { id: string; "aria-invalid": boolean }, state: ControllerFieldState) => ReactNode;
}

/**
 * One labelled form control bound to react-hook-form.
 *
 *   <FormField control={form.control} name="phone" label={t("common.phone")}>
 *     {(field) => <Input {...field} value={field.value ?? ""} />}
 *   </FormField>
 */
export function FormField<T extends FieldValues, N extends FieldPath<T>>({
  control,
  name,
  label,
  description,
  required,
  className,
  orientation = "vertical",
  children,
}: FormFieldProps<T, N>) {
  const id = `field-${String(name).replace(/\./g, "-")}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) =>
        orientation === "horizontal" ? (
          // Switch/checkbox first, then label and hint stacked beside it.
          <Field data-invalid={fieldState.invalid} orientation="horizontal" className={className}>
            {children({ ...field, id, "aria-invalid": fieldState.invalid }, fieldState)}
            <FieldContent>
              {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
              {description && <FieldDescription>{description}</FieldDescription>}
              <FormError message={fieldState.error?.message} />
            </FieldContent>
          </Field>
        ) : (
          <Field data-invalid={fieldState.invalid} orientation="vertical" className={className}>
            {label && (
              <FieldLabel htmlFor={id}>
                {label}
                {required && <span className="text-destructive">*</span>}
              </FieldLabel>
            )}
            {children({ ...field, id, "aria-invalid": fieldState.invalid }, fieldState)}
            {description && <FieldDescription>{description}</FieldDescription>}
            <FormError message={fieldState.error?.message} />
          </Field>
        )
      }
    />
  );
}
