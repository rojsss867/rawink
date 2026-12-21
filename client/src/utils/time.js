/** "2 minutes ago" / "yesterday" / "Jun 24" style relative time, used across the app. */
export function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr)) / 1000;
  if (diff < 60)      return 'just now';
  if (diff < 3600)    return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400)   return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Sent just now" / "Sent 3 minutes ago" / "Sent yesterday" / "Sent on Jun 24" */
export function formatSent(dateStr) {
  return `Sent ${relativeMessageTime(dateStr)}`;
}

/** "Seen just now" / "Seen 2 minutes ago" / etc — same phrasing, different verb. */
export function formatSeen(dateStr) {
  return `Seen ${relativeMessageTime(dateStr)}`;
}

function relativeMessageTime(dateStr) {
  const date = new Date(dateStr);
  const now  = new Date();
  const diff = (now - date) / 1000;

  if (diff < 60)   return 'just now';
  if (diff < 3600) {
    const m = Math.floor(diff / 60);
    return `${m} minute${m === 1 ? '' : 's'} ago`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (isSameDay(date, now)) {
    const h = Math.floor(diff / 3600);
    return `${h} hour${h === 1 ? '' : 's'} ago`;
  }
  if (isSameDay(date, yesterday)) return 'yesterday';

  return `on ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

/** Short timestamp for a bubble, e.g. "3:42 PM" */
export function formatClock(dateStr) {
  return new Date(dateStr).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Day divider label: "Today" / "Yesterday" / "June 24, 2026" */
export function formatDayDivider(dateStr) {
  const date = new Date(dateStr);
  const now  = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (isSameDay(date, now)) return 'Today';
  if (isSameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
}
