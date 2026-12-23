import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

/** Runs the registration ceremony in the browser with the server's options JSON. */
export function registerPasskey(optionsJSON: unknown): Promise<unknown> {
  return startRegistration({
    optionsJSON: optionsJSON as Parameters<typeof startRegistration>[0]['optionsJSON'],
  });
}

/** Runs the authentication ceremony (discoverable credential, no autofill). */
export function authenticatePasskey(optionsJSON: unknown): Promise<unknown> {
  return startAuthentication({
    optionsJSON: optionsJSON as Parameters<typeof startAuthentication>[0]['optionsJSON'],
    useBrowserAutofill: false,
  });
}
