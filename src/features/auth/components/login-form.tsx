"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { LogInIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldGroup } from "@/components/ui/field";
import { FormError, FormField } from "@/components/shared/form-field";
import { useAction } from "@/hooks/use-action";
import { login } from "../actions";
import { loginSchema, type LoginInput } from "../schema";

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations("auth");
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });
  const loginWithNext = (values: LoginInput) => login(values, next);
  const { run, pending } = useAction(loginWithNext);

  return (
    <form
      onSubmit={form.handleSubmit((values) =>
        run(values, {
          onError: (failure) => {
            form.setError("root", { message: failure.error });
            return true;
          },
        }),
      )}
      className="space-y-5"
      noValidate
    >
      <FieldGroup>
        <FormField control={form.control} name="username" label={t("username")}>
          {(field) => <Input {...field} autoComplete="username" autoFocus />}
        </FormField>
        <FormField control={form.control} name="password" label={t("password")}>
          {(field) => <Input {...field} type="password" autoComplete="current-password" />}
        </FormField>
      </FieldGroup>
      <FormError message={form.formState.errors.root?.message} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        <LogInIcon data-icon="inline-start" />
        {t("submit")}
      </Button>
    </form>
  );
}
