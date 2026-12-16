// Browsers call window "popstate" listeners in registration order, so a component can never get
// ahead of the app router. The root layout registers this listener inline, before any bundle runs,
// and the page with unsaved edits plugs its handler in while it needs one.

type LeaveGuard = (e: PopStateEvent) => void;

declare global {
  interface Window {
    __leaveGuard?: LeaveGuard | null;
  }
}

export const LEAVE_GUARD_SCRIPT =
  'addEventListener("popstate",function(e){window.__leaveGuard&&window.__leaveGuard(e)})';

export const setLeaveGuard = (guard: LeaveGuard | null) => {
  window.__leaveGuard = guard;
};
