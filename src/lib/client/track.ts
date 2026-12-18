"use client";

// Заглушка аналитики: в проде ничего не делает, в dev пишет в консоль. Провайдер подключим позже.
export function track(event: string, props: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV !== "production") console.info("[track]", event, props);
}
