export type EmailActionLinkState =
  | { mode: 'verify-email'; token: string }
  | { mode: 'reset-password'; token: string };

/**
 * Reads ?verifyEmailToken= or ?resetPasswordToken= from window.location.search,
 * validates the token string safely, and immediately strips the sensitive query
 * parameter from the visible URL using history.replaceState.
 *
 * Does NOT store tokens in localStorage/sessionStorage and does NOT trigger any
 * network request on page load (immune to email security scanners).
 */
export function captureAndStripEmailActionToken(): EmailActionLinkState | null {
  if (typeof window === 'undefined') return null;

  try {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verifyEmailToken');
    const resetToken = params.get('resetPasswordToken');

    let captured: EmailActionLinkState | null = null;
    if (verifyToken !== null) {
      const cleaned = verifyToken.trim();
      captured = { mode: 'verify-email', token: cleaned };
      params.delete('verifyEmailToken');
    } else if (resetToken !== null) {
      const cleaned = resetToken.trim();
      captured = { mode: 'reset-password', token: cleaned };
      params.delete('resetPasswordToken');
    }

    if (captured) {
      const remaining = params.toString();
      const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
      window.history.replaceState({}, document.title, nextUrl);
    }

    return captured;
  } catch {
    return null;
  }
}

export function isValidActionTokenFormat(token: string): boolean {
  const trimmed = token.trim();
  return trimmed.length >= 16 && trimmed.length <= 256 && !/[\s\r\n]/.test(trimmed);
}
