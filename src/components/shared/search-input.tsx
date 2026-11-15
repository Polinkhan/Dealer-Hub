"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { SearchIcon } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";

/** Debounced search box bound to ?q= (or another param). */
export function SearchInput({
  param = "q",
  placeholder,
  className,
}: {
  param?: string;
  placeholder?: string;
  className?: string;
}) {
  const t = useTranslations("common");
  const { get, set } = useUrlState();
  const urlValue = get(param);
  const [value, setValue] = useState(urlValue);

  useEffect(() => {
    if (value === urlValue) return;
    const timer = setTimeout(() => set({ [param]: value.trim() }), 300);
    return () => clearTimeout(timer);
  }, [value, urlValue, param, set]);

  return (
    <InputGroup className={cn("w-full sm:w-64", className)}>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder ?? t("searchPlaceholder")}
        aria-label={t("search")}
      />
    </InputGroup>
  );
}
