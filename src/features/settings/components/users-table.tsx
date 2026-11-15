"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { KeyRoundIcon, PencilIcon, PlusIcon } from "lucide-react";
import type { Role } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FormDialog } from "@/components/shared/form-dialog";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { applyFieldErrors, useAction } from "@/hooks/use-action";
import { createUser, resetPassword, updateUser } from "../actions";
import {
  passwordResetSchema,
  userCreateSchema,
  userUpdateSchema,
  type PasswordResetInput,
  type UserCreateInput,
  type UserUpdateInput,
} from "../schema";
import type { UserRow } from "../service";

const ROLES: Role[] = ["OWNER", "MANAGER", "STAFF"];

function FormActions({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  const t = useTranslations("common");
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={onCancel}>
        {t("cancel")}
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? t("saving") : t("save")}
      </Button>
    </div>
  );
}

function CreateUserForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations();
  const form = useForm<UserCreateInput>({
    resolver: zodResolver(userCreateSchema),
    defaultValues: { name: "", username: "", password: "", role: "STAFF", phone: "" },
  });
  const { run, pending } = useAction(createUser);
  const roleOptions = ROLES.map((r) => ({ value: r, label: t(`enums.role.${r}`) }));
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) =>
        run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }),
      )}
    >
      <FieldGroup>
        <FormField control={form.control} name="name" label={t("common.name")} required>
          {(field) => <Input {...field} autoFocus />}
        </FormField>
        <FormField control={form.control} name="username" label={t("auth.username")} required description={t("settings.usernameHint")}>
          {(field) => <Input {...field} autoComplete="off" />}
        </FormField>
        <FormField control={form.control} name="password" label={t("auth.password")} required description={t("settings.passwordHint")}>
          {(field) => <Input {...field} type="password" autoComplete="new-password" />}
        </FormField>
        <FormField control={form.control} name="role" label={t("settings.role")} required description={t("settings.roleHint")}>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v)} options={roleOptions} />}
        </FormField>
        <FormField control={form.control} name="phone" label={t("common.phone")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
      </FieldGroup>
      <FormActions pending={pending} onCancel={onDone} />
    </form>
  );
}

function EditUserForm({ user, onDone }: { user: UserRow; onDone: () => void }) {
  const t = useTranslations();
  const form = useForm<UserUpdateInput>({
    resolver: zodResolver(userUpdateSchema),
    defaultValues: { id: user.id, name: user.name, role: user.role, phone: user.phone ?? "", isActive: user.isActive },
  });
  const { run, pending } = useAction(updateUser);
  const roleOptions = ROLES.map((r) => ({ value: r, label: t(`enums.role.${r}`) }));
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) =>
        run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }),
      )}
    >
      <FieldGroup>
        <FormField control={form.control} name="name" label={t("common.name")} required>
          {(field) => <Input {...field} />}
        </FormField>
        <FormField control={form.control} name="role" label={t("settings.role")} required>
          {(field) => <SelectField id={field.id} value={field.value} onChange={(v) => field.onChange(v)} options={roleOptions} />}
        </FormField>
        <FormField control={form.control} name="phone" label={t("common.phone")}>
          {(field) => <Input {...field} value={field.value ?? ""} />}
        </FormField>
        <FormField control={form.control} name="isActive" label={t("common.active")} orientation="horizontal">
          {({ value, onChange, ...field }) => <Switch id={field.id} checked={value} onCheckedChange={onChange} />}
        </FormField>
      </FieldGroup>
      <FormActions pending={pending} onCancel={onDone} />
    </form>
  );
}

function PasswordForm({ user, onDone }: { user: UserRow; onDone: () => void }) {
  const t = useTranslations();
  const form = useForm<PasswordResetInput>({
    resolver: zodResolver(passwordResetSchema),
    defaultValues: { id: user.id, password: "" },
  });
  const { run, pending } = useAction(resetPassword);
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((v) =>
        run(v, { success: t("common.saved"), onSuccess: onDone, onError: (f) => void applyFieldErrors(form, f) }),
      )}
    >
      <FormField control={form.control} name="password" label={t("settings.newPassword")} required description={t("settings.passwordHint")}>
        {(field) => <Input {...field} type="password" autoComplete="new-password" autoFocus />}
      </FormField>
      <FormActions pending={pending} onCancel={onDone} />
    </form>
  );
}

export function UsersTable({ users }: { users: UserRow[] }) {
  const t = useTranslations();
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);

  const columns: Column<UserRow>[] = [
    { key: "name", header: t("common.name"), cell: (u) => <span className="font-medium">{u.name}</span> },
    { key: "username", header: t("auth.username"), cell: (u) => <code className="text-xs">{u.username}</code> },
    { key: "role", header: t("settings.role"), cell: (u) => <Badge variant="outline">{t(`enums.role.${u.role}`)}</Badge> },
    { key: "phone", header: t("common.phone"), cell: (u) => u.phone ?? "—", hideOnMobile: true },
    {
      key: "status",
      header: t("common.status"),
      cell: (u) =>
        u.isActive ? (
          <Badge variant="secondary" className="bg-success/12 text-success">
            {t("common.active")}
          </Badge>
        ) : (
          <Badge variant="outline">{t("common.inactive")}</Badge>
        ),
    },
    {
      key: "actions",
      header: <span className="sr-only">{t("common.actions")}</span>,
      align: "right",
      cell: (u) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => setEditing(u)} aria-label={t("common.edit")}>
            <PencilIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setResetting(u)} aria-label={t("settings.resetPassword")} title={t("settings.resetPassword")}>
            <KeyRoundIcon />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{t("settings.tabs.users")}</h2>
          <p className="text-sm text-muted-foreground">{t("settings.usersHint")}</p>
        </div>
        <FormDialog
          title={t("settings.addUser")}
          trigger={
            <Button size="sm">
              <PlusIcon data-icon="inline-start" />
              {t("common.add")}
            </Button>
          }
        >
          {({ close }) => <CreateUserForm onDone={close} />}
        </FormDialog>
      </div>
      <DataTable columns={columns} data={users} rowKey={(u) => u.id} rowMuted={(u) => !u.isActive} />
      <FormDialog title={t("settings.editUser")} open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {() => editing && <EditUserForm user={editing} onDone={() => setEditing(null)} />}
      </FormDialog>
      <FormDialog
        title={t("settings.resetPassword")}
        description={resetting?.name}
        open={!!resetting}
        onOpenChange={(o) => !o && setResetting(null)}
      >
        {() => resetting && <PasswordForm user={resetting} onDone={() => setResetting(null)} />}
      </FormDialog>
    </div>
  );
}
