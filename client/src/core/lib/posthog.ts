import type { PostHog, PostHogConfig } from 'posthog-js';

// Analytics arrive after the page: the library is 177 kB of script that used to
// be read before anything was drawn. What happens meanwhile waits here, in order.
type Method = 'capture' | 'identify' | 'reset' | 'register' | 'group' | 'setPersonProperties';
let real: PostHog | null = null;
let waiting: Array<[Method, any[]]> | null = null;

const call = (method: Method) => (...args: any[]) => {
  if (real) (real[method] as (...a: any[]) => unknown)(...args);
  else waiting?.push([method, args]); // no key, nothing started: nothing to keep
};

export const posthog = {
  capture: call('capture'), identify: call('identify'), reset: call('reset'),
  register: call('register'), group: call('group'), setPersonProperties: call('setPersonProperties'),
};

/** Fetches the library once the page has loaded, then sends what waited. */
export function startPosthog(key: string, options: Partial<PostHogConfig>) {
  waiting = [];
  const load = () => import('posthog-js').then(m => {
    m.default.init(key, options);
    real = m.default;
    for (const [method, args] of waiting ?? []) (real[method] as (...a: any[]) => unknown)(...args);
    waiting = null;
  }).catch(() => { waiting = null; }); // blocked by the browser: the app does not need it
  if (document.readyState === 'complete') load();
  else window.addEventListener('load', load, { once: true });
}
