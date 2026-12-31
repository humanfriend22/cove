import type { ServiceInfo } from '#protocol/browser.ts';
import { STATUS_TEXT, type ServiceState, type ServiceStatus } from '#protocol/plugin.ts';

// How Settings shows each status, worst first. A color is the name of a theme variable
const STATUSES: Record<ServiceStatus, { tag: string; color: string }> = {
  needsSetup: { tag: 'Needs setup', color: '--destructive' },
  crashed: { tag: 'Crashed', color: '--warning' },
  failing: { tag: 'Last check failed', color: '--warning' },
  waiting: { tag: 'Waiting', color: '--muted-foreground' },
  warning: { tag: 'Warning', color: '--warning' },
  off: { tag: 'Off', color: '--muted-foreground' },
  starting: { tag: 'Starting', color: '--muted-foreground' },
  working: { tag: 'Working', color: '--success' },
};
const ORDER = Object.keys(STATUSES);
const rank = ({ state }: ServiceInfo) => ORDER.indexOf(state.status);

export const sortByProblem = (services: ServiceInfo[]) => services.toSorted((a, b) => rank(a) - rank(b));

export function describeState({ status, message }: ServiceState) {
  // Its message says it all, such as "Waiting for Personal"
  if (status === 'waiting' && message) return { ...STATUSES.waiting, tag: message, message: null };
  return { ...STATUSES[status], message };
}

// The user has to know about these right away
export const hasProblem = ({ state }: ServiceInfo) => ['needsSetup', 'crashed', 'failing'].includes(state.status);

// Waiting is only a problem for a card: the sidebar already shows the service that is waited for
export function findWorstProblem(services: ServiceInfo[], includeWaiting = false) {
  const worst = sortByProblem(services)[0];
  if (!worst) return;
  const { id, label, state } = worst;
  const isWaiting = includeWaiting && state.status === 'waiting';
  if (!isWaiting && !hasProblem(worst)) return;
  const text =
    isWaiting && state.message
      ? `${label} is ${state.message.replace('Waiting', 'waiting')}`
      : `${label} ${STATUS_TEXT[state.status]}`;
  return { text, path: `/cove/settings/services/${id}` };
}
