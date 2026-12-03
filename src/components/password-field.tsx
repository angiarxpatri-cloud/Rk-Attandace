"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui";
import { cn } from "@/lib/utils";

export function PasswordField(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-11", props.className)} />
      <button
        type="button"
        className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-muted"
        aria-label={visible ? "Hide password" : "Show password"}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setVisible(!visible);
        }}
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
