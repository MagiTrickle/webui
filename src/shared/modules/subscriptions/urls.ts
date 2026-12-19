export function normalizeSubscriptionUrl(value: string) {
  return value.trim();
}

export function validateSubscriptionUrl(value: string) {
  const normalized = normalizeSubscriptionUrl(value);
  if (!normalized) return false;

  try {
    new URL(normalized);
    return true;
  } catch {
    return false;
  }
}

export function subscriptionUrlErrors(subscriptions: readonly { id: string; url: string }[]) {
  const errors = new Map<string, string>();
  const idsByUrl = new Map<string, string[]>();

  for (const subscription of subscriptions) {
    const normalizedUrl = normalizeSubscriptionUrl(subscription.url ?? "");

    if (!validateSubscriptionUrl(normalizedUrl)) {
      errors.set(subscription.id, "Invalid URL");
      continue;
    }

    const ids = idsByUrl.get(normalizedUrl) ?? [];
    ids.push(subscription.id);
    idsByUrl.set(normalizedUrl, ids);
  }

  for (const ids of idsByUrl.values()) {
    if (ids.length <= 1) continue;
    for (const id of ids) {
      errors.set(id, "Subscription already exists");
    }
  }

  return errors;
}
