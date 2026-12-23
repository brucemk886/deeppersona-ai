"use client";

import { useState } from "react";

export function PasswordField({ name, label }: {
  name: "password" | "newPassword" | "confirm";
  label: string;
}) {
  const [visible, setVisible] = useState(false);
  const [length, setLength] = useState(0);
  const creating = name !== "password";
  const action = visible ? "隐藏" : "显示";
  return (
    <div style={{ display: "grid", gap: 7 }}>
      <label htmlFor={name} style={{ display: "flex", justifyContent: "space-between" }}>
        {label}
        {name === "newPassword" && (
          <span aria-live="polite" style={{ fontWeight: 400 }}>
            {length === 0 ? "至少 12 位" : length < 12 ? "还差 " + (12 - length) + " 位" : "已输入 " + length + " 位"}
          </span>
        )}
      </label>
      <div style={{ position: "relative" }}>
        <input id={name} name={name} type={visible ? "text" : "password"} required
          autoComplete={creating ? "new-password" : "current-password"}
          minLength={creating ? 12 : undefined} maxLength={creating ? 256 : undefined}
          onInput={name === "newPassword" ? event => setLength(event.currentTarget.value.length) : undefined}
          style={{ width: "100%", boxSizing: "border-box", paddingRight: 64 }} />
        <button type="button" aria-label={action + label} aria-controls={name}
          onClick={() => setVisible(value => !value)}
          style={{ position: "absolute", right: 4, top: 4, bottom: 4, margin: 0, width: 52,
            border: 0, borderRadius: 7, background: "transparent", color: "#16523f",
            fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
          {action}
        </button>
      </div>
    </div>
  );
}
