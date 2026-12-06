const boundFetch = (...args: Parameters<typeof globalThis.fetch>) =>
  globalThis.fetch(...args);

export default boundFetch;
export const fetch = boundFetch;
export const Headers = globalThis.Headers;
export const Request = globalThis.Request;
export const Response = globalThis.Response;
