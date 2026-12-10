/** Endereço oficial. Em produção a chave não pode ser mandada para outro host. */
export const OPENROUTER_OFFICIAL = "https://openrouter.ai/api/v1";

function isLocalMock(value: string): boolean {
  try {
    const url = new URL(value);
    const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "http:" && loopback;
  } catch {
    return false;
  }
}

/**
 * Em produção o endereço é sempre o oficial.
 * A única exceção é o mock local (localhost / 127.0.0.1), usado pelos checks
 * que sobem o Next já compilado nesta máquina. Qualquer outro host é ignorado.
 * Fora de produção, OPENROUTER_BASE_URL pode apontar para o mock.
 */
export function resolveOpenRouterBaseURL(env: {
  NODE_ENV?: string;
  OPENROUTER_BASE_URL?: string;
} = process.env): string {
  const override = env.OPENROUTER_BASE_URL?.trim();
  if (env.NODE_ENV === "production") {
    if (override && isLocalMock(override)) return override;
    return OPENROUTER_OFFICIAL;
  }
  return override || OPENROUTER_OFFICIAL;
}
